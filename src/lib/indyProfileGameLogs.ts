// Read-only profile adapter. Raw iScore game lines remain untouched and
// do not enter bracket/newsletter scoring through this reader.
export const INDY_PROFILE_GAME_LOGS_SQL = `
WITH person AS MATERIALIZED (
  SELECT public.yat_id_for($1) AS yatid
), verified AS MATERIALIZED (
  SELECT r.yatid AS playerid, s.source_system AS source, s.source_game_id,
         s.raw_stats->>'teamId' AS source_team_id, s.stat_type,
         coalesce(g.game_date, s.game_date) AS game_date,
         'Final'::text AS game_status,
         CASE s.raw_stats->>'teamSide'
           WHEN 'HOME' THEN coalesce(g.home_team_name, g.raw_payload#>>'{homeTeam,name}')
           WHEN 'AWAY' THEN coalesce(g.away_team_name, g.raw_payload#>>'{awayTeam,name}')
         END AS team_name,
         CASE s.raw_stats->>'teamSide'
           WHEN 'HOME' THEN coalesce(g.away_team_name, g.raw_payload#>>'{awayTeam,name}')
           WHEN 'AWAY' THEN coalesce(g.home_team_name, g.raw_payload#>>'{homeTeam,name}')
         END AS opponent_name,
         CASE s.raw_stats->>'teamSide' WHEN 'HOME' THEN 'home' ELSE 'away' END AS home_away,
         s.raw_stats->'overall' AS overall,
         b.raw_payload->'gameStatState'->'players'->s.source_player_id->'stats'->'running'->'overall' AS running,
         coalesce(g.home_score, (b.raw_payload#>>'{gameStatState,teams,HOME,stats,batting,overall,R}')::integer) AS home_score,
         coalesce(g.away_score, (b.raw_payload#>>'{gameStatState,teams,AWAY,stats,batting,overall,R}')::integer) AS away_score,
         g.game_type AS raw_game_type,
         count(*) OVER (PARTITION BY s.source_system,s.source_game_id,s.stat_type) AS copies
  FROM person p
  JOIN public.yat_registry_ids r ON r.yatid=p.yatid AND r.source='iscore'
  JOIN public.indy_iscore_player_game_stats_raw s ON s.source_player_id=r.source_id AND s.source_system='iscore_central'
  JOIN public.indy_iscore_games_raw g USING(source_system,league_code,season_id,source_game_id)
  JOIN public.indy_iscore_box_scores_raw b USING(source_system,league_code,season_id,source_game_id)
  WHERE s.stat_type IN ('batting','pitching')
    AND s.raw_stats#>>'{game,gameStatusId}'='3'
    AND s.raw_stats#>>'{game,gameId}'=s.source_game_id
    AND b.raw_payload#>>'{gameInformation,gameStatusId}'='3'
    AND b.raw_payload#>>'{gameInformation,gameGuid}'=s.source_game_id
    AND jsonb_typeof(s.raw_stats->'overall')='object'
    AND s.raw_stats->>'teamSide' IN ('HOME','AWAY')
    AND s.raw_stats->>'teamId'=CASE s.raw_stats->>'teamSide'
      WHEN 'HOME' THEN coalesce(g.home_source_team_id,g.raw_payload#>>'{homeTeam,id}')
      WHEN 'AWAY' THEN coalesce(g.away_source_team_id,g.raw_payload#>>'{awayTeam,id}') END
    AND coalesce(g.game_date,s.game_date) IS NOT NULL
)
SELECT playerid, source, source_game_id, source_team_id, stat_type, game_date, game_status,
       team_name, opponent_name, home_away, overall, running,
       CASE WHEN home_score=away_score THEN NULL
            WHEN home_away='home' THEN (home_score>away_score)::text
            ELSE (away_score>home_score)::text END AS is_win,
       NULL::text AS opponent_mlb_id, raw_game_type
FROM verified WHERE copies=1
ORDER BY game_date,source_game_id,stat_type`;

// iScore omits zero counting stats in its sparse individual overall block.
// Never use season totals or synthesize a line for an absent player.
type Counts = Record<string, unknown>;
type IndyRow = Record<string, unknown> & {
  playerid: string;
  source: string;
  source_game_id: string;
  stat_type: string;
  game_date: string | Date;
  overall: Counts;
  running?: Counts | null;
};
const count = (block: Counts, key: string): number => {
  const value = block[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
};
export function normalizeIndyProfileGameLog(row: IndyRow) {
  const { overall, running, ...metadata } = row;
  const n = (key: string) => count(overall, key);
  let stats: Record<string, number>;
  let line_summary: string;
  if (row.stat_type === 'pitching') {
    stats = {
      wins: n('W'), losses: n('L'), gamesStarted: n('GS'), completeGames: n('CG'),
      shutouts: n('SHO'), gamesFinished: n('GF'), saves: n('SV'), outs: n('OUTS_PITCHED'),
      hits: n('H'), runs: n('R'), earnedRuns: n('ER'), homeRuns: n('HR'), baseOnBalls: n('BB'),
      strikeOuts: n('SO'), wildPitches: n('WP'), balks: n('BK'), hitBatsmen: n('HBP'),
    };
    line_summary = Math.floor(stats.outs / 3) + '.' + (stats.outs % 3) + ' IP, ' +
      stats.hits + ' H, ' + stats.earnedRuns + ' ER, ' + stats.baseOnBalls + ' BB, ' + stats.strikeOuts + ' K';
  } else {
    stats = {
      atBats: n('AB'), runs: n('R'), hits: n('H'), doubles: n('2B'), triples: n('3B'),
      homeRuns: n('HR'), rbi: n('RBI'), stolenBases: count(running || {}, 'SB'),
      caughtStealing: count(running || {}, 'CS'), baseOnBalls: n('BB'), strikeOuts: n('SO'),
      hitByPitch: n('HBP'), sacBunts: n('SH'), sacFlies: n('SF'), intentionalWalks: n('IBB'),
      groundIntoDoublePlay: n('GIDP'), totalBases: n('TB'), plateAppearances: n('PA'),
    };
    line_summary = stats.hits + '-' + stats.atBats + ', ' + stats.rbi + ' RBI' +
      (stats.homeRuns ? ', ' + stats.homeRuns + ' HR' : '');
  }
  return { ...metadata, stats, line_summary };
}
