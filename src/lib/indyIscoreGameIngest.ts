// Shared raw iScore game ingestion: cron and one-time backfill.
import crypto from 'crypto';
import { gunzipSync } from 'zlib';
import type { Pool } from 'pg';
import { iscoreBoxScoreGame, iscoreBoxScoreLines } from './indyIscoreBoxScore';

export const ISCORE_API_BASE = 'https://api.microservices.iscoresports.com/api';
const SOURCE_SYSTEM = 'iscore_central';
const DEFAULT_TIMEOUT_MS = 25000;
type FetchResult = { url: string; payload: unknown };
export type IndyQuery = (sql: string, params?: any[]) => Promise<{ rows: any[]; rowCount?: number | null }>;
export type IndyLeagueConfig = {
  league_code: string;
  league_name: string;
  season_year: number;
  season_id: string;
  league_id: string;
  stats_base_url?: string | null;
  active?: boolean | null;
};

export const DEFAULT_LEAGUES: IndyLeagueConfig[] = [
  {
    league_code: 'ALPB',
    league_name: 'Atlantic League',
    season_year: 2026,
    season_id: '9843025b-3dd7-4b1b-8776-a6b53a3bdb7a',
    league_id: 'df9fb9cc-0fdb-4b79-8a3c-ad5d7b415a56',
  },
  {
    league_code: 'AAPB',
    league_name: 'American Association',
    season_year: 2026,
    season_id: 'aeab1d47-af95-4818-b69a-1943bd18800f',
    league_id: '661d9b4b-0e17-412a-bb93-981ca40f021a',
  },
  {
    league_code: 'FL',
    league_name: 'Frontier League',
    season_year: 2026,
    season_id: 'f97588ea-7bc2-47ae-9bca-ca9ddc470c3f',
    league_id: '1e909dc0-2136-47c3-b4a5-df7eccaa504e',
  },
  {
    league_code: 'CPL',
    league_name: 'Coastal Plain League',
    season_year: 2026,
    season_id: 'd7bafd19-85fb-4607-a7a7-d9e8909034cc',
    league_id: '61a894f0-7e75-4e5f-a717-f755efac0cfb',
  },
  {
    league_code: 'DBL',
    league_name: 'MLB Draft League',
    season_year: 2026,
    season_id: 'abd0f707-3c93-45ba-ab40-360515234b64',
    league_id: 'aee2072d-909c-405a-9ef0-ed65e236f896',
  },
  {
    league_code: 'SFCBL',
    league_name: 'SFCBL',
    season_year: 2026,
    season_id: '1a8ebd76-1702-4d2e-af70-88ad3a3a9040',
    league_id: '541ef447-c3d8-497d-811e-54bf6d5d9478',
  },
];


function stableHash(payload: unknown): string {
  return crypto.createHash('sha256').update(JSON.stringify(payload ?? null)).digest('hex');
}
export async function fetchJson(url: URL): Promise<FetchResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      cache: 'no-store',
      signal: controller.signal,
      headers: {
        accept: 'application/json, text/plain, */*',
        origin: 'https://pro.iscorecentral.com',
        referer: 'https://pro.iscorecentral.com/',
        'user-agent': 'YATSTATS iScore indy ingestion/1.0',
      },
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`HTTP ${res.status} ${res.statusText} from ${url.toString()}: ${text.slice(0, 160)}`);
    }
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('gzip')) {
      const buffer = Buffer.from(await res.arrayBuffer());
      const text = gunzipSync(buffer).toString('utf8');
      return { url: url.toString(), payload: JSON.parse(text) };
    }
    return { url: url.toString(), payload: await res.json() };
  } finally {
    clearTimeout(timeout);
  }
}

export function gameSummaryUrl(gameId: string) {
  return new URL(`${ISCORE_API_BASE}/games/${gameId}/summary`);
}

export function boxScoreUrl(gameId: string) {
  return new URL(`${ISCORE_API_BASE}/public/games/${gameId}/boxScore/gzip`);
}

export async function saveIndyRawPayload(query: IndyQuery, input: {
  leagueCode?: string | null;
  payloadType: string;
  sourceUrl: string;
  payload: unknown;
  sourcePlayerId?: string | null;
  sourceGameId?: string | null;
}) {
  const hash = stableHash(input.payload);
  const { rows } = await query(
    `insert into public.indy_iscore_raw_payloads (
       source_system, league_code, payload_type, source_url, source_player_id, source_game_id, payload, payload_hash, fetched_at
     ) values ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, now())
     on conflict (source_system, payload_type, source_url, payload_hash) do update set fetched_at = now()
     returning id`,
    [SOURCE_SYSTEM, input.leagueCode || null, input.payloadType, input.sourceUrl, input.sourcePlayerId || null, input.sourceGameId || null, JSON.stringify(input.payload ?? null), hash]
  );
  return Number(rows[0]?.id);
}


export type IndyRawGame = {
  gameId: string;
  date: string | null;
  row: Record<string, unknown>;
  homeAbbrev: string | null;
  awayAbbrev: string | null;
  status: string | null;
};
export type LegacyLine = {
  sourcePlayerId: string; statType: string; teamAbbrev: string | null;
  opponentAbbrev: string | null; rawStats: unknown;
};

/** One transaction per game, including the box-score checkpoint. */
export async function withIndyGameTransaction<T>(pool: Pick<Pool, 'connect'>, work: (query: IndyQuery) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work((sql, params) => client.query(sql, params));
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally { client.release(); }
}

export function requireFinalBox(gameId: string, payload: unknown) {
  const info = iscoreBoxScoreGame(payload);
  // QA source schedule rows: gameStatusId 3 = Final, 1 = Scheduled.
  // A list entry alone must not certify the returned box score.
  if (info.gameId !== gameId || info.gameStatusId !== 3)
    throw new Error('Box score does not confirm the requested final game: ' + gameId);
  if (!iscoreBoxScoreLines(payload).length) throw new Error('Final box score has no overall player lines: ' + gameId);
}

/** Caller must run in a transaction. No player identity/mapping writes. */
export async function persistIndyGameBoxScore(query: IndyQuery, league: IndyLeagueConfig, game: IndyRawGame, box: FetchResult,
  legacy?: (payload: unknown) => LegacyLine[]): Promise<number> {
  const gamePayloadId = await saveIndyRawPayload(query, {
    leagueCode: league.league_code, payloadType: 'game_summary',
    sourceUrl: gameSummaryUrl(game.gameId).toString(), sourceGameId: game.gameId, payload: game.row,
  });
  await query(`
    insert into public.indy_iscore_games_raw (
      source_system, league_code, season_id, league_id, source_game_id, game_date,
      home_team_abbrev, away_team_abbrev, status, raw_payload, raw_payload_id, updated_at
    ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,now())
    on conflict (source_system, league_code, season_id, source_game_id) do update set
      game_date = coalesce(excluded.game_date, public.indy_iscore_games_raw.game_date),
      home_team_abbrev = coalesce(excluded.home_team_abbrev, public.indy_iscore_games_raw.home_team_abbrev),
      away_team_abbrev = coalesce(excluded.away_team_abbrev, public.indy_iscore_games_raw.away_team_abbrev),
      status = coalesce(excluded.status, public.indy_iscore_games_raw.status),
      raw_payload = excluded.raw_payload, raw_payload_id = excluded.raw_payload_id, updated_at = now()`,
    [SOURCE_SYSTEM, league.league_code, league.season_id, league.league_id, game.gameId, game.date,
      game.homeAbbrev, game.awayAbbrev, game.status, JSON.stringify(game.row), gamePayloadId]);
  const rawPayloadId = await saveIndyRawPayload(query, {
    leagueCode: league.league_code, payloadType: 'box_score',
    sourceUrl: box.url, sourceGameId: game.gameId, payload: box.payload,
  });
  const lines = iscoreBoxScoreLines(box.payload);
  const rows: LegacyLine[] = lines.length ? lines.map(line => ({
    sourcePlayerId: line.sourcePlayerId, statType: line.statType,
    teamAbbrev: line.teamSide === 'HOME' ? game.homeAbbrev : line.teamSide === 'AWAY' ? game.awayAbbrev : null,
    opponentAbbrev: line.teamSide === 'HOME' ? game.awayAbbrev : line.teamSide === 'AWAY' ? game.homeAbbrev : null,
    rawStats: { overall: line.stats, teamId: line.sourceTeamId, teamSide: line.teamSide, game: iscoreBoxScoreGame(box.payload) },
  })) : (legacy?.(box.payload) || []);
  // Match the old sequential upsert's last-row-wins behavior for legacy shapes.
  const unique = [...new Map(rows.map(row => [JSON.stringify([row.sourcePlayerId, row.statType]), row])).values()];
  if (unique.length) await query(`
    insert into public.indy_iscore_player_game_stats_raw (
      source_system, league_code, season_id, source_game_id, source_player_id, stat_type,
      game_date, team_abbrev, opponent_abbrev, raw_stats, raw_payload_id, updated_at
    )
    select $1,$2,$3,$4,r."sourcePlayerId",r."statType",$5::date,r."teamAbbrev",r."opponentAbbrev",r."rawStats",$6,now()
    from jsonb_to_recordset($7::jsonb) as r("sourcePlayerId" text,"statType" text,"teamAbbrev" text,"opponentAbbrev" text,"rawStats" jsonb)
    on conflict (source_system, league_code, season_id, source_game_id, source_player_id, stat_type) do update set
      game_date = coalesce(excluded.game_date, public.indy_iscore_player_game_stats_raw.game_date),
      team_abbrev = coalesce(excluded.team_abbrev, public.indy_iscore_player_game_stats_raw.team_abbrev),
      opponent_abbrev = coalesce(excluded.opponent_abbrev, public.indy_iscore_player_game_stats_raw.opponent_abbrev),
      raw_stats = excluded.raw_stats, raw_payload_id = excluded.raw_payload_id, updated_at = now()`,
    [SOURCE_SYSTEM, league.league_code, league.season_id, game.gameId, game.date, rawPayloadId, JSON.stringify(unique)]);
  // Only a committed transaction exposes this resume checkpoint.
  await query(`
    insert into public.indy_iscore_box_scores_raw (
      source_system, league_code, season_id, source_game_id, raw_payload, raw_payload_id, updated_at
    ) values ($1,$2,$3,$4,$5::jsonb,$6,now())
    on conflict (source_system, league_code, season_id, source_game_id) do update set
      raw_payload = excluded.raw_payload, raw_payload_id = excluded.raw_payload_id, updated_at = now()`,
    [SOURCE_SYSTEM, league.league_code, league.season_id, game.gameId, JSON.stringify(box.payload), rawPayloadId]);
  return unique.length;
}

/** Use the public season endpoint and the same window-splitting strategy as
 * indySchedules.ts. The provider caps a response at take=1000. */
export async function fetchIscoreSeasonGames(league: IndyLeagueConfig, request = fetchJson) {
  const pages: { url: string; payload: unknown[] }[] = [];
  const take = 1000;
  async function collect(start: number, end: number, depth = 0): Promise<void> {
    const url = new URL(ISCORE_API_BASE + '/public/games');
    url.searchParams.set('leagueId', league.league_id);
    url.searchParams.set('startDateFrom', new Date(start).toISOString());
    url.searchParams.set('startDateTo', new Date(end).toISOString());
    url.searchParams.set('take', String(take));
    const result = await request(url);
    if (!Array.isArray(result.payload)) throw new Error('iScore season response is not a game array');
    if (result.payload.length >= take) {
      if (depth >= 12 || end - start < 86400000) throw new Error('iScore date window still exceeds page limit');
      const middle = Math.floor((start + end) / 2);
      await collect(start, middle, depth + 1);
      await collect(middle + 1, end, depth + 1);
    } else pages.push({ url: result.url, payload: result.payload });
  }
  await collect(Date.parse(league.season_year + '-01-01T00:00:00Z'), Date.parse(league.season_year + '-12-31T23:59:59.999Z'));
  return pages;
}

type ScheduleRecord = Record<string, any>;
export function selectIscoreSeasonGames(pages: {payload: unknown[]}[], league: IndyLeagueConfig) {
  const games = new Map<string, ScheduleRecord>();
  const unknownStatuses: string[] = [];
  for (const item of pages.flatMap(page => page.payload)) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const row = item as ScheduleRecord;
    if (row.leagueId !== league.league_id || row.season?.id !== league.season_id) continue;
    if (/do[ -]?not[ -]?use|test|exhibition/i.test(String(row.season?.name || ''))) continue;
    if (typeof row.gameGuid !== 'string' || !row.gameGuid || typeof row.scheduledDate !== 'string'
      || !/(?:Z|[+-]\d{2}:\d{2})$/i.test(row.scheduledDate) || !Number.isFinite(Date.parse(row.scheduledDate)))
      throw new Error('Invalid source game ID or scheduled date in ' + league.league_code);
    if (new Date(row.scheduledDate).getUTCFullYear() !== league.season_year) continue;
    const previous = games.get(row.gameGuid);
    if (previous && JSON.stringify(previous) !== JSON.stringify(row)) throw new Error('Conflicting source records: ' + row.gameGuid);
    games.set(row.gameGuid, row);
    if (![1,2,3].includes(row.gameStatusId)) unknownStatuses.push(row.gameGuid + ':' + String(row.gameStatusId));
  }
  return { gamesFound: games.size, finished: [...games.values()].filter(row => row.gameStatusId === 3), unknownStatuses };
}
