// PIPELINE: INDY game lines in the bracket (Pete, Dec 2 2026).
//
// The bracket's lines come from player_game_logs, which only the MLB feed
// writes. INDY leagues keep their box scores in the iScore tables
// (indy_iscore_player_game_stats_raw, one row per player, game and kind).
// This adds the approved leagues' lines to the scoreboard's live data:
//
//   - Off unless BRACKET_INDY_LEAGUES lists league codes (e.g. "ALPB"). Pete's
//     first test is the ATLANTIC LEAGUE in the 2026 replay; production stays
//     off until he approves a league (and iScore's permission is in hand).
//   - The player is his YAT ID from the iScore player map; no other key.
//   - The team comes from the line's own iScore team ID, through the season's
//     team map, to its row in teamid_universe_mapping: that row's name and
//     level. A line whose team has no row there is not counted (never a guess).
//   - A line counts only from a box score that says the game is over (iScore
//     gameStatusId 3); a box saved mid-game never counts, even after the
//     schedule calls the game Final.
//   - The club W-L inning reads the same league's final scores.
//   - Locked weeks are never re-scored (master-bracket-results.ts), so turning
//     a league on changes only the weeks still open.

/** League codes turned on for the bracket, from the environment. */
export function indyBracketLeagues(value: string | undefined = process.env.BRACKET_INDY_LEAGUES): string[] {
  return [...new Set(String(value || '').split(',').map((s) => s.trim().toUpperCase()).filter((s) => /^[A-Z]{2,8}$/.test(s)))];
}

const n = (v: unknown) => (typeof v === 'number' ? v : Number(v) || 0);

/** An iScore batting line as the bracket's [PA AB H 2B 3B HR BB HBP SF]. */
export function indyBat(o: Record<string, unknown>): number[] {
  return [n(o.PA), n(o.AB), n(o.H), n(o['2B']), n(o['3B']), n(o.HR), n(o.BB), n(o.HBP), n(o.SF ?? o.SAC_FLY)];
}

/** An iScore pitching line as the bracket's [outs HR BB HBP K H R ER]. */
export function indyPit(o: Record<string, unknown>): number[] {
  return [n(o.OUTS_PITCHED), n(o.HR), n(o.BB), n(o.HBP), n(o.SO), n(o.H), n(o.R), n(o.ER)];
}

// $1 YAT IDs, $2 start date, $3 days, $4 league codes.
const LINE_JOINS = `
    FROM public.indy_iscore_player_game_stats_raw g
    JOIN public.indy_iscore_player_source_map m
      ON m.source_system = g.source_system AND m.league_code = g.league_code
     AND m.season_id = g.season_id AND m.source_player_id = g.source_player_id
    JOIN public.indy_iscore_games_raw gm
      ON gm.source_system = g.source_system AND gm.league_code = g.league_code
     AND gm.season_id = g.season_id AND gm.source_game_id = g.source_game_id
    JOIN public.indy_iscore_team_source_map ts
      ON ts.source_system = g.source_system AND ts.league_code = g.league_code
     AND ts.season_id = g.season_id AND ts.source_team_id = g.raw_stats->>'teamId'
    JOIN public.teamid_universe_mapping t ON t.teamid::text = ts.teamid::text
   WHERE g.league_code = ANY($4::text[]) AND m.yatid = ANY($1::text[])
     AND g.game_date >= $2::date AND g.game_date < $2::date + $3::int
     AND g.stat_type IN ('batting', 'pitching')
     -- Only a box score that itself says the game is over (iScore status 3):
     -- the nightly job keeps the first box it saw, which can be mid-game.
     AND g.raw_stats->'game'->>'gameStatusId' = '3'
     AND NULLIF(btrim(t.current_team_name), '') IS NOT NULL`;

/** The days each player has an INDY line (for "a stat line beats any status"). */
export const SQL_INDY_LINE_DAYS = `SELECT m.yatid, array_agg(DISTINCT (g.game_date::date - $2::date))::int[] AS days${LINE_JOINS}
   GROUP BY m.yatid`;

/** One row per player, game and kind: the newest copy. */
export const SQL_INDY_LINES = `SELECT DISTINCT ON (m.yatid, g.source_game_id, g.stat_type)
         m.yatid AS playerid, (g.game_date::date - $2::date) AS day, g.stat_type, g.raw_stats->'overall' AS stats,
         g.source_game_id::text AS game, t.current_team_name AS team, gm.status, t.level_label AS level, gm.game_type${LINE_JOINS}
   ORDER BY m.yatid, g.source_game_id, g.stat_type, g.updated_at DESC`;

/** Every game of these clubs in the window, both sides named from teamid_universe_mapping.
 *  $1 club names, $2 start date, $3 days, $4 league codes. */
export const SQL_INDY_SCHEDULE = `SELECT gm.source_game_id::text AS game, (gm.game_date::date - $2::date) AS day, gm.status, gm.game_type,
         gm.game_time_utc AS start, th.current_team_name AS home, ta.current_team_name AS away,
         gm.home_score AS home_runs, gm.away_score AS away_runs
    FROM public.indy_iscore_games_raw gm
    JOIN public.indy_iscore_team_source_map hs
      ON hs.source_system = gm.source_system AND hs.league_code = gm.league_code
     AND hs.season_id = gm.season_id AND hs.source_team_id = gm.home_source_team_id
    JOIN public.teamid_universe_mapping th ON th.teamid::text = hs.teamid::text
    JOIN public.indy_iscore_team_source_map hv
      ON hv.source_system = gm.source_system AND hv.league_code = gm.league_code
     AND hv.season_id = gm.season_id AND hv.source_team_id = gm.away_source_team_id
    JOIN public.teamid_universe_mapping ta ON ta.teamid::text = hv.teamid::text
   WHERE gm.league_code = ANY($4::text[])
     AND gm.game_date >= $2::date AND gm.game_date < $2::date + $3::int
     AND (th.current_team_name = ANY($1::text[]) OR ta.current_team_name = ANY($1::text[]))`;
