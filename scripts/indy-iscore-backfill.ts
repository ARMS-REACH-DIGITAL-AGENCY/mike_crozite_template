// One-time 2026 raw game-line backfill. Use the companion local TypeScript launcher.
import { Pool } from 'pg';
import { writeFileSync } from 'node:fs';
import {
  DEFAULT_LEAGUES, boxScoreUrl, fetchJson, fetchIscoreSeasonGames, selectIscoreSeasonGames,
  persistIndyGameBoxScore, requireFinalBox, saveIndyRawPayload, withIndyGameTransaction,
  type IndyLeagueConfig, type IndyQuery,
} from '../src/lib/indyIscoreGameIngest';
import { iscoreBoxScoreLines } from '../src/lib/indyIscoreBoxScore';

const QA_HOST = 'ep-shy-forest-a4s3qsv6.us-east-1.aws.neon.tech';
const QA_POOLER = QA_HOST.replace('.us-east-1', '-pooler.us-east-1');
const PROD_HOST = 'ep-tiny-bird-a44r67gp.us-east-1.aws.neon.tech';
const PROD_POOLER = PROD_HOST.replace('.us-east-1', '-pooler.us-east-1');
const SOURCE = 'iscore_central';
const args = process.argv.slice(2);
const isQa = args.length === 1 && args[0] === '--qa';
const isProd = args.length === 2 && args[0] === '--production' && args[1] === '--confirm-production';
if (!isQa && !isProd) throw new Error('Use --qa or --production --confirm-production (only after Pete approves).');
const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error('Explicit DATABASE_URL is required; no environment fallback.');
const host = new URL(connectionString).hostname;
if (isQa && host !== QA_HOST && host !== QA_POOLER) throw new Error('Refusing non-QA database host.');
if (isProd && (!process.env.ISCORE_BACKFILL_PRODUCTION_HOST || host !== process.env.ISCORE_BACKFILL_PRODUCTION_HOST
  || (host !== PROD_HOST && host !== PROD_POOLER))) throw new Error('Refusing unconfirmed production database host.');
const pool = new Pool({ connectionString, max: 1, ssl: { rejectUnauthorized: false }, connectionTimeoutMillis: 15000 });
const query: IndyQuery = (sql, params) => pool.query(sql, params);
const delay = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
const str = (x: unknown) => typeof x === 'string' && x.trim() ? x.trim() : null;
const errorText = (e: unknown) => e instanceof Error ? e.message : String(e);
const report: { target: string; leagues: any[]; unmatched: any[]; errors: string[] } = {
  target: isQa ? 'QA br-falling-wind-a4ew8f1p' : 'approved production', leagues: [], unmatched: [], errors: [],
};

async function runLeague(league: IndyLeagueConfig) {
  const summary = { league: league.league_code, gamesFound: null as number | null, finished: null as number | null,
    fetched: 0, savedGames: 0, playerLinesSaved: 0, skippedExisting: 0, existingIncomplete: [] as string[],
    failures: [] as { gameId: string | null; error: string }[], unknownStatuses: [] as string[],
    storedLines: null as number | null, matchedLines: null as number | null, unmatchedLines: null as number | null };
  report.leagues.push(summary);
  const params = [SOURCE, league.league_code, league.season_id];
  try {
    const pages = await fetchIscoreSeasonGames(league);
    const selected = selectIscoreSeasonGames(pages, league);
    summary.gamesFound = selected.gamesFound;
    summary.finished = selected.finished.length;
    summary.unknownStatuses = selected.unknownStatuses;
    if (!selected.gamesFound) throw new Error('No games matched the configured 2026 league/season; verify season settings.');
    for (const page of pages) await saveIndyRawPayload(query, { leagueCode: league.league_code, payloadType: 'league_games', sourceUrl: page.url, payload: page.payload });
    const existing = await query('select source_game_id from public.indy_iscore_box_scores_raw where source_system=$1 and league_code=$2 and season_id=$3', params);
    const known = new Set(existing.rows.map(row => row.source_game_id));
    const schedule = await query('select source_game_id, game_date::text as game_date, home_team_abbrev, away_team_abbrev from public.indy_iscore_games_raw where source_system=$1 and league_code=$2 and season_id=$3', params);
    const scheduleById = new Map(schedule.rows.map(row => [row.source_game_id, row]));
    for (const row of selected.finished) {
      const gameId = row.gameGuid as string;
      try {
        if (known.has(gameId)) {
          summary.skippedExisting++;
          // Respect the skip rule; surface old or partial checkpoints instead of silently claiming completion.
          const existingBox = await query('select raw_payload from public.indy_iscore_box_scores_raw where source_system=$1 and league_code=$2 and season_id=$3 and source_game_id=$4', [...params, gameId]);
          const stored = await query('select source_player_id, stat_type from public.indy_iscore_player_game_stats_raw where source_system=$1 and league_code=$2 and season_id=$3 and source_game_id=$4', [...params, gameId]);
          const expected = iscoreBoxScoreLines(existingBox.rows[0]?.raw_payload);
          const keys = new Set(stored.rows.map(x => JSON.stringify([x.source_player_id, x.stat_type])));
          if (!expected.length || expected.some(x => !keys.has(JSON.stringify([x.sourcePlayerId, x.statType])))) summary.existingIncomplete.push(gameId);
          continue;
        }
        // One box-score request per second or slower, including after failures.
        await delay(1000);
        const box = await fetchJson(boxScoreUrl(gameId));
        summary.fetched++;
        requireFinalBox(gameId, box.payload);
        const old = scheduleById.get(gameId);
        const lines = await withIndyGameTransaction(pool, tx => persistIndyGameBoxScore(tx, league, {
          gameId, row, date: old?.game_date || row.scheduledDate.slice(0, 10),
          homeAbbrev: old?.home_team_abbrev || str(row.homeTeam?.shortName) || str(row.homeTeam?.abbreviation),
          awayAbbrev: old?.away_team_abbrev || str(row.awayTeam?.shortName) || str(row.awayTeam?.abbreviation),
          status: 'Final',
        }, box));
        summary.savedGames++;
        summary.playerLinesSaved += lines;
      } catch (e) {
        summary.failures.push({ gameId, error: errorText(e) });
        console.error(league.league_code, gameId, errorText(e));
      }
      if ((summary.savedGames + summary.failures.length) % 50 === 0) console.log(JSON.stringify({ league: summary.league, fetched: summary.fetched, savedGames: summary.savedGames, playerLinesSaved: summary.playerLinesSaved, failures: summary.failures.length }));
    }
  } catch (e) { summary.failures.push({ gameId: null, error: errorText(e) }); }

  try {
    const coverage = await query(`
      select count(*)::int as stored_lines,
        count(*) filter (where exists (select 1 from public.yat_registry_ids r where r.source='iscore' and r.source_id=s.source_player_id))::int as matched_lines,
        count(*) filter (where not exists (select 1 from public.yat_registry_ids r where r.source='iscore' and r.source_id=s.source_player_id))::int as unmatched_lines
      from public.indy_iscore_player_game_stats_raw s
      where s.source_system=$1 and s.league_code=$2 and s.season_id=$3
    `, params);
    const c = coverage.rows[0];
    summary.storedLines = c.stored_lines; summary.matchedLines = c.matched_lines; summary.unmatchedLines = c.unmatched_lines;
    const unmatched = await query(`
      select s.league_code, s.source_player_id, count(*)::int as lines,
        (select min(m.source_player_name) from public.indy_iscore_player_source_map m where
          m.source_system=s.source_system and m.league_code=s.league_code and m.season_id=s.season_id and m.source_player_id=s.source_player_id) as source_player_name
      from public.indy_iscore_player_game_stats_raw s
      where s.source_system=$1 and s.league_code=$2 and s.season_id=$3
        and not exists (select 1 from public.yat_registry_ids r where r.source='iscore' and r.source_id=s.source_player_id)
      group by s.source_system,s.league_code,s.season_id,s.source_player_id order by s.source_player_id
    `, params);
    report.unmatched.push(...unmatched.rows);
  } catch (e) { summary.failures.push({ gameId: null, error: 'coverage: ' + errorText(e) }); }
  console.log(JSON.stringify(summary));
  writeFileSync('indy-iscore-backfill-report.json', JSON.stringify(report, null, 2) + '\n');
  if (summary.failures.length || summary.existingIncomplete.length || summary.unknownStatuses.length) process.exitCode = 1;
}

async function main() {
  // Explicit 2026 UUIDs from the existing cron configuration, not mutable active-season settings.
  for (const league of DEFAULT_LEAGUES) await runLeague(league);
}
main().catch(e => { report.errors.push(errorText(e)); console.error(errorText(e)); process.exitCode = 1; })
  .finally(async () => {
    try { writeFileSync('indy-iscore-backfill-report.json', JSON.stringify(report, null, 2) + '\n'); }
    finally { await pool.end(); }
  });
