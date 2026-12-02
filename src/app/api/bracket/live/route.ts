import { NextResponse, type NextRequest } from 'next/server';
import { getSeasonUsageByPlayerIds, query } from '@/lib/db';
import { isFantasyRosterStatus, releasedDuringPeriod } from '@/lib/galleryStatuses';
import { BRACKET_LIVE_BATCH_SIZE } from '@/lib/bracket/fetchLiveBatches';
import type { ClubStint } from '@/components/bracket/liveSeason';
import {
  allowClubResultFallback, isBracketGameDone as isDone, isBracketGameFinal as isFinal, isBracketGameType,
  missingScheduleGameIds, scheduleAuthority, type ScheduleFact,
} from '@/lib/bracket/scheduleAuthority';
import { SQL_INDY_LINES, SQL_INDY_LINE_DAYS, SQL_INDY_SCHEDULE, indyBat, indyBracketLeagues, indyPit } from '@/lib/bracket/indyBracketLines';

// Live bracket lines: every game line (player_game_logs - the 10-minute MLB
// feed plus the 4-hourly game-log sync, Arizona Fall League included) that a
// school's active alumni posted from `start` for `weeks` weeks, and the
// results of their clubs' games (the W-L inning).
//
// The roster is the school's Active Baseball Alumni flip-card gallery - the
// same players the drawer lists (/api/players/[hsid]) - so the scoreboard and
// the drawer always count the same people.
//
//   GET /api/bracket/live?start=2026-10-05&weeks=3&h=25,1546,...
//
// Response:
//   roster: { [hsid]: [yatid, name, level, isPitcher (0|1), club][] }
//   lines:  [hsid, yatid, day, 'b'|'p', stats[], gameId, club, final (0|1), level][]
//           level: the game's level per MLB's feed (MLB, AAA, AA, A+, A,
//           ROK, IND, WIN), '' when the line's source doesn't say
//           day: 0 = start; batting stats [PA AB H 2B 3B HR BB HBP SF],
//           pitching [outs HR BB HBP K H R ER]
//   clubs:  { [club]: [day, gameId, won (0|1), runDiff][] } - finished games
//           only; runDiff = runs scored - allowed (0 when only the result is
//           known), for the run-differential tiebreak
//   games:  { [club]: [day, gameId, done (0|1), started (0|1)][] } - every
//           scheduled pro game (team_schedules, refreshed every 10 minutes):
//           done = final, postponed or cancelled; started = under way or done;
//           start = scheduled first pitch (ms, 0 if unknown).
//   fans:   { [hsid]: number[] } - registered fans (YAT?STATS accounts with
//           that home school) as each week went final, week 1 first: the
//           fan-base tiebreak, frozen at 4 a.m. Arizona the Monday after.

export const dynamic = 'force-dynamic';

type StageRow = {
  playerid: string; yatid: string | null; hsid: string; display_name: string | null; first_name: string | null; last_name: string | null;
  status_label: string | null; level_label: string | null; display_level_label: string | null;
  position: string | null; current_team_name: string | null; last_transaction_date: string | Date | null;
};
type LineRow = { playerid: string; day: number; stat_type: string; stats: Record<string, unknown>; game: string; team: string | null; status: string | null; level: string | null; game_type?: string | null };
type SchedRow = ScheduleFact & { home: string; away: string; home_runs: number | null; away_runs: number | null; start: string | null };
type ClubRow = { team: string; game: string; day: number; is_win: boolean; game_type?: string | null };

const n = (v: unknown) => (typeof v === 'number' ? v : Number(v) || 0);
// "6.2" innings = 20 outs.
function outsFromIp(ip: unknown) {
  const [w, f] = String(ip ?? '0').split('.');
  return n(w) * 3 + n(f);
}
const batOf = (s: Record<string, unknown>) => [
  n(s.plateAppearances), n(s.atBats), n(s.hits), n(s.doubles), n(s.triples), n(s.homeRuns), n(s.baseOnBalls), n(s.hitByPitch), n(s.sacFlies),
];
const pitOf = (s: Record<string, unknown>) => [
  outsFromIp(s.inningsPitched), n(s.homeRuns), n(s.baseOnBalls), n(s.hitByPitch), n(s.strikeOuts), n(s.hits), n(s.runs), n(s.earnedRuns),
];
const text = (v: unknown) => String(v ?? '').trim();
const isHighSchool = (r: StageRow) => [r.level_label, r.display_level_label].some((v) => /^(HIGH SCHOOL|HS)$/i.test(text(v)));
// Under way or over: anything but a game still waiting for its first pitch.
const isStarted = (status: unknown) => isDone(status) || (text(status) !== '' && !/^(scheduled|pre-game|pregame|warmup|delayed start)/i.test(text(status)));
const isPitcher = (position: unknown) => /(^|[^A-Z])(P|RHP|LHP|PITCHER)([^A-Z]|$)/.test(text(position).toUpperCase());

function rosterPitcherFlag(row: StageRow, usage: Record<string, { ab: number; pg: number }>): boolean {
  const u = usage[row.playerid];
  if (!u) return isPitcher(row.position);
  const hasBatting = u.ab > 0;
  const hasPitching = u.pg > 0;
  if (hasPitching && !hasBatting) return true;
  if (hasBatting && !hasPitching) return false;
  if (hasPitching && hasBatting) return true;
  return isPitcher(row.position);
}

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const start = sp.get('start') || '';
  const weeks = Math.min(40, Math.max(1, Number(sp.get('weeks')) || 1));
  const hsids = [...new Set((sp.get('h') || '').split(',').map((x) => x.trim()).filter((x) => /^\d{1,7}$/.test(x)))];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !hsids.length) {
    return NextResponse.json({ error: 'start=YYYY-MM-DD and h=<hsid,...> are required' }, { status: 400 });
  }
  if (hsids.length > BRACKET_LIVE_BATCH_SIZE) {
    return NextResponse.json({ error: `Maximum ${BRACKET_LIVE_BATCH_SIZE} schools per live request; send batches.` }, { status: 400 });
  }

  try {
    const { rows: stage } = await query<StageRow>(
      `SELECT playerid::text AS playerid, yatid, hsid::text AS hsid, display_name, first_name, last_name, status_label,
              level_label, display_level_label, position, current_team_name, last_transaction_date
         FROM flip_card_front_stage
        WHERE hsid::text = ANY($1)`,
      [hsids],
    );
    // A stat line beats any status (Pete, Nov 24 2026): an alum with a game
    // line on a day counts for his school that day, whatever his card says
    // (FREE AGENT, RETIRED, ...): the line means he is playing for someone.
    // From that day on he is on that team. A player released during these
    // weeks keeps the games he played before his release; his club W-L stops
    // at the release until a new game line puts him back on a team.
    const alumni = stage.filter((r) => !isHighSchool(r) && r.yatid);
    const { rows: firstLines } = alumni.length
      ? await query<{ yatid: string; days: number[] }>(
        `SELECT yatid, array_agg(DISTINCT (game_date::date - $2::date))::int[] AS days
           FROM player_game_logs
          WHERE yatid = ANY($1::text[]) AND game_date >= $2::date AND game_date < $2::date + $3::int
            AND stat_type IN ('batting', 'pitching')
          GROUP BY yatid`,
        [alumni.map((r) => r.yatid), start, weeks * 7],
      )
      : { rows: [] as { yatid: string; days: number[] }[] };
    // INDY lines (Pete, Dec 2 2026): only the leagues turned on (indyBracketLines.ts).
    const indyLeagues = indyBracketLeagues();
    const { rows: indyDays } = alumni.length && indyLeagues.length
      ? await query<{ yatid: string; days: number[] }>(SQL_INDY_LINE_DAYS, [alumni.map((r) => r.yatid), start, weeks * 7, indyLeagues])
      : { rows: [] as { yatid: string; days: number[] }[] };
    const lineDays = new Map<string, number[]>();
    for (const r of [...firstLines, ...indyDays]) {
      lineDays.set(r.yatid, [...new Set([...(lineDays.get(r.yatid) || []), ...(r.days || []).map(Number)])].sort((a, b) => a - b));
    }
    const offFrom = new Map<string, number>();
    const backOn = new Map<string, number>();
    const dayOf = (iso: string) => Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86400000);
    const active = stage.filter((r) => {
      if (isHighSchool(r) || !r.yatid) return false;
      if (isFantasyRosterStatus(r.status_label)) return true;
      const released = releasedDuringPeriod(r.status_label, r.last_transaction_date, start);
      const days = lineDays.get(r.yatid) || [];
      if (!released && !days.length) return false;
      // Off a team from his release (during these weeks) or from before them.
      const off = released ? dayOf(released) : -1;
      offFrom.set(r.yatid, off);
      const back = days.find((d) => d >= off);
      if (back != null) backOn.set(r.yatid, back);
      return true;
    });
    // Use season evidence before the stale display position. Braden Montgomery
    // is still labeled "P" in the stage table, but his 2026 evidence is
    // batting-only, so the live test bracket must not create zero pitching
    // rows for his off days. Pitching-only "UT" players still stay pitchers.
    const usage = await getSeasonUsageByPlayerIds(active.map((r) => r.playerid)).catch(() => ({} as Record<string, { ab: number; pg: number }>));
    const roster: Record<string, [string, string, string, 0 | 1, string, ...number[]][]> = Object.fromEntries(hsids.map((id) => [id, []]));
    // The YAT Registry owns player identity. A TBC/Presto/MLB number is an
    // external source reference, not a second bracket player. Historical
    // source keys survive in the separate aliases map for deep links.
    const schoolOf = new Map<string, string>();
    const yatIdentityBySourceId: Record<string, string> = {};
    for (const r of active) {
      if (r.yatid) yatIdentityBySourceId[r.playerid] = r.yatid;
    }
    for (const r of active) {
      // Never silently score an unresolved identity or invent a YAT ID.
      // A registered source whose stage mapping failed is an audit failure.
      if (!r.yatid) throw new Error('Bracket roster has missing YAT ID for source player ' + r.playerid);
      const name = text(r.display_name) || [text(r.first_name), text(r.last_name)].filter(Boolean).join(' ') || r.playerid;
      (roster[r.hsid] ||= []).push([r.yatid, name, text(r.level_label ?? r.display_level_label), rosterPitcherFlag(r, usage) ? 1 : 0,
        text(r.current_team_name),
        ...(offFrom.has(r.yatid) ? [offFrom.get(r.yatid)!, ...(backOn.has(r.yatid) ? [backOn.get(r.yatid)!] : [])] as number[] : [] as number[])] as [string, string, string, 0 | 1, string, ...number[]]);
      const existingSchool = schoolOf.get(r.yatid);
      if (existingSchool && existingSchool !== r.hsid) {
        // Multiple simultaneous active school affiliations must be adjudicated,
        // never assigned by the iteration order of a 64-school API batch.
        throw new Error('Conflicting active school affiliations for YAT player ' + r.yatid);
      }
      schoolOf.set(r.yatid, r.hsid);
    }

    const ids = [...schoolOf.keys()];
    const { rows: logRows } = ids.length
      ? await query<LineRow>(
        // One row per player, game and stat type: the newest copy.
        `SELECT DISTINCT ON (yatid, source, source_game_id, stat_type)
                yatid AS playerid, (game_date::date - $2::date) AS day, stat_type, stats,
                source_game_id::text AS game, team_name AS team, game_status AS status,
                CASE WHEN source = 'mlb_api' AND upper(btrim(coalesce(raw_payload->>'gameType',''))) IN ('S','E')
                  THEN (SELECT sl.level FROM public.stat_lines sl
                        WHERE sl.source = player_game_logs.source AND sl.source_line_id = player_game_logs.id::text
                          AND sl.removed_at IS NULL AND sl.hold_reason IS NULL)
                  ELSE raw_payload->'sport'->>'abbreviation' END AS level,
                raw_payload->>'gameType' AS game_type
           FROM player_game_logs
          WHERE yatid = ANY($1::text[]) AND game_date >= $2::date AND game_date < $2::date + $3::int
            AND stat_type IN ('batting', 'pitching')
          ORDER BY yatid, source, source_game_id, stat_type, updated_at DESC`,
        [ids, start, weeks * 7],
      )
      : { rows: [] as LineRow[] };
    const { rows: indyRows } = ids.length && indyLeagues.length
      ? await query<LineRow>(SQL_INDY_LINES, [ids, start, weeks * 7, indyLeagues])
      : { rows: [] as LineRow[] };
    // The same dated roster history used by the player Game Log. A current
    // flip-card club cannot be credited before the player joined it. Include
    // future/expired stints for identity of known gaps; the scorer only uses
    // a stint covering the reached day. A game line still overrides its day.
    const { rows: stintRows } = ids.length
      ? await query<{ yatid: string; first_day: number; last_day: number | null; club: string }>(
        `SELECT yatid, (stint_start - $2::date)::int AS first_day,
                 (stint_end - $2::date)::int AS last_day, team_name AS club
            FROM public.player_team_stints
           WHERE yatid = ANY($1::text[]) AND stint_start IS NOT NULL
             AND level IS DISTINCT FROM 'HIGH SCHOOL'
             AND NULLIF(btrim(team_name), '') IS NOT NULL
             AND (stint_end IS NULL OR stint_end >= $2::date - interval '1 year')
           ORDER BY yatid, stint_start, team_name, stint_end`,
        [ids, start],
      )
      : { rows: [] };
    const clubStints: Record<string, ClubStint[]> = {};
    for (const row of stintRows) {
      (clubStints[row.yatid] ||= []).push([Number(row.first_day), row.last_day == null ? null : Number(row.last_day), text(row.club)]);
    }
    // Every game line counts (a stat line beats any status).
    // Club results: every finished game of every club these alumni play
    // for, from any line that carries the result (isWin).
    const clubNames = [...new Set([
      ...logRows.map((r) => text(r.team)),
      ...indyRows.map((r) => text(r.team)),
      ...Object.values(clubStints).flat().filter(([from, to]) => from < weeks * 7 && (to == null || to >= 0)).map(([, , club]) => club),
      ...Object.values(roster).flat().map((p) => p[4]),
    ].filter(Boolean))];
    const { rows: clubRows } = clubNames.length
      ? await query<ClubRow>(
        `SELECT DISTINCT ON (team_name, source_game_id)
                team_name AS team, source_game_id::text AS game, (game_date::date - $2::date) AS day,
                (raw_payload->>'isWin')::boolean AS is_win, raw_payload->>'gameType' AS game_type
           FROM player_game_logs
          WHERE team_name = ANY($1) AND game_date >= $2::date AND game_date < $2::date + $3::int
            AND raw_payload ? 'isWin' AND jsonb_typeof(raw_payload->'isWin') = 'boolean'
          ORDER BY team_name, source_game_id, updated_at DESC`,
        [clubNames, start, weeks * 7],
      )
      : { rows: [] as ClubRow[] };
    const clubs: Record<string, [number, string, 0 | 1, number][]> = {};
    const seen = new Set<string>();
    const result = (club: string, day: number, game: string, won: boolean, runDiff = 0) => {
      if (seen.has(`${club}:${game}`)) return;
      seen.add(`${club}:${game}`);
      (clubs[club] ||= []).push([day, game, won ? 1 : 0, runDiff]);
    };

    // The pro schedule: each club's games and their state; a final score
    // is that club's result (the W-L inning) as soon as the game ends.
    const { rows: sched } = clubNames.length
      ? await query<SchedRow>(
        `SELECT game_pk::text AS game, (game_date::date - $2::date) AS day, status, game_type, game_time_utc AS start,
                home_team_name AS home, away_team_name AS away, home_score AS home_runs, away_score AS away_runs
           FROM team_schedules
          WHERE (home_team_name = ANY($1) OR away_team_name = ANY($1))
            AND game_date >= $2::date AND game_date < $2::date + $3::int`,
        [clubNames, start, weeks * 7],
      )
      : { rows: [] as SchedRow[] };
    const want = new Set(clubNames);
    const games: Record<string, [number, string, 0 | 1, 0 | 1, number][]> = {};
    for (const r of sched) {
      if (!isBracketGameType(r.game_type)) continue;
      for (const [club, mine, theirs] of [[r.home, r.home_runs, r.away_runs], [r.away, r.away_runs, r.home_runs]] as const) {
        if (!want.has(club)) continue;
        (games[club] ||= []).push([Number(r.day), r.game, isDone(r.status) ? 1 : 0, isStarted(r.status) ? 1 : 0, r.start ? Date.parse(String(r.start)) || 0 : 0]);
        if (isFinal(r.status) && mine !== null && theirs !== null && mine !== theirs) result(club, Number(r.day), r.game, mine > theirs, Number(mine) - Number(theirs));
      }
    }
    // INDY clubs: their league's schedule and final scores (iScore), the same
    // way as the pro schedule above. Their game IDs never collide with MLB's.
    const { rows: indySched } = clubNames.length && indyLeagues.length
      ? await query<SchedRow>(SQL_INDY_SCHEDULE, [clubNames, start, weeks * 7, indyLeagues])
      : { rows: [] as SchedRow[] };
    for (const r of indySched) {
      if (!isBracketGameType(r.game_type)) continue;
      for (const [club, mine, theirs] of [[r.home, r.home_runs, r.away_runs], [r.away, r.away_runs, r.home_runs]] as const) {
        if (!want.has(club)) continue;
        (games[club] ||= []).push([Number(r.day), r.game, isDone(r.status) ? 1 : 0, isStarted(r.status) ? 1 : 0, r.start ? Date.parse(String(r.start)) || 0 : 0]);
        if (isFinal(r.status) && mine !== null && theirs !== null && mine !== theirs) result(club, Number(r.day), r.game, mine > theirs, Number(mine) - Number(theirs));
      }
    }
    // The schedule decides whether a pro game is over: the 4-hourly game-log
    // sync stamps every line it saves "Final" with MLB's in-game isWin
    // (false until the game ends), so a line alone can call a game still
    // being played over, and lost.
    // A game log can retain its original date after its schedule moves.
    // Missing from this window does not mean missing from the schedule:
    // inspect all remaining source game IDs, including lines without isWin.
    // These extra facts govern authority only; never emit their out-of-window
    // games/results or move the dates of the actual player statistics.
    const missingIds = missingScheduleGameIds(
      [...logRows.map(r => r.game), ...clubRows.map(r => r.game)], sched.map(r => r.game),
    );
    const { rows: otherSchedule } = missingIds.length
      ? await query<ScheduleFact>(
        `SELECT game_pk::text AS game, (game_date::date - $2::date) AS day, status, game_type
           FROM team_schedules WHERE game_pk = ANY($1::bigint[])`,
        [missingIds, start],
      )
      : { rows: [] as ScheduleFact[] };
    const schedState = scheduleAuthority([...sched, ...otherSchedule], weeks * 7);
    // Keep excluded schedule facts in the authority map so an old or
    // untyped log cannot reintroduce an intrasquad or All-Star result through fallback.
    const lines = logRows.filter(r => isBracketGameType(r.game_type) && schedState.get(r.game)?.eligible !== false).map(r => {
      const st = schedState.get(r.game);
      return [
        schoolOf.get(r.playerid)!, r.playerid, Number(r.day), r.stat_type === 'batting' ? 'b' : 'p',
        r.stat_type === 'batting' ? batOf(r.stats || {}) : pitOf(r.stats || {}), r.game, text(r.team),
        (st ? st.done : isDone(r.status)) ? 1 : 0, text(r.level),
      ];
    });
    // INDY lines: final when their game is (iScore status), at their team's level.
    for (const r of indyRows) {
      if (!isBracketGameType(r.game_type)) continue;
      lines.push([
        schoolOf.get(r.playerid)!, r.playerid, Number(r.day), r.stat_type === 'batting' ? 'b' : 'p',
        r.stat_type === 'batting' ? indyBat(r.stats || {}) : indyPit(r.stats || {}), r.game, text(r.team),
        isDone(r.status) ? 1 : 0, text(r.level),
      ]);
    }
    // Clubs off the pro schedule (Fall League ...): the result on the lines -
    // never for a known game outside this window or one that isn't final.
    for (const r of clubRows) {
      const st = schedState.get(r.game);
      if (isBracketGameType(r.game_type) && allowClubResultFallback(st)) result(r.team, Number(r.day), r.game, r.is_win);
    }

    // Registered fans as each week went final (4 a.m. Arizona = 11:00 UTC
    // the Monday after the week), for the fan-base tiebreak.
    const { rows: fanRows } = await query<{ hsid: string; w: number; n: string }>(
      `SELECT home_hsid::text AS hsid, w, count(*)::text AS n
         FROM user_profiles, generate_series(1, $3::int) AS w
        WHERE home_hsid::text = ANY($1) AND created_at < ($2::date + w * 7) + interval '11 hours'
        GROUP BY 1, 2`,
      [hsids, start, weeks],
    ).catch(() => ({ rows: [] as { hsid: string; w: number; n: string }[] }));
    const fans: Record<string, number[]> = {};
    for (const r of fanRows) (fans[r.hsid] ||= Array(weeks).fill(0))[Number(r.w) - 1] = Number(r.n);

    return NextResponse.json(
      { asOf: new Date().toISOString(), start, weeks, roster, lines, clubs, games, fans, clubStints,
        yatIdentityBySourceId },
      { headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=60' } },
    );
  } catch (error) {
    console.error('[bracket/live]', error);
    return NextResponse.json({ error: 'live lines unavailable' }, { status: 500 });
  }
}
