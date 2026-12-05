import { bracketAliveAt, addStoredRunResults, LEADERBOARD_NOTE, regionLeaders, type LeaderSide, type RunStand } from './regionBoard';

type Row = Record<string, any>;
type Database = { query(sql: string, values?: any[]): Promise<{ rows: Row[] }> };
export type DailyRunsSnapshot = { season: string; date: string; week: number; throughInning: number | null; standings: (RunStand & { name: string })[] };
export type DailyRunsBoard = { left: LeaderSide; right: LeaderSide; date: string; week: number; throughInning: number | null; note: string };
const day = (v: unknown) => (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10);
export const dailyRunsFile = (date: string, hsid: number) => `leaders/${date}/${hsid}.png`;

/** Read the race at the finished reporting day. Only prior weekly publications
 * and the day's one cumulative score per game count. Reuse the Gazette's
 * existing accumulator. The standings view supplies field/region/seed only.
 * No player logs, scoring engine, new tables, or writes.
 */
export async function readDailyRunsSnapshot(db: Database, date: string, season: string, scores?: Row[]): Promise<DailyRunsSnapshot | null> {
  const daily = scores ?? (await db.query('SELECT * FROM daily_game_scores WHERE stats_date=$1 AND season_key=$2 ORDER BY region, game_id', [date, season])).rows;
  if (daily.length !== 512) return null;
  const week = Number(daily[0].week);
  if (!Number.isInteger(week) || week < 1 || week > 30 || daily.some(g => Number(g.week) !== week || day(g.stats_date) !== date || String(g.season_key) !== season)) return null;
  const fieldRows = (await db.query('SELECT hsid, region, seed, school_name FROM total_runs_standings WHERE season_key=$1 ORDER BY hsid', [season])).rows;
  const field = fieldRows.map(r => ({ hsid: Number(r.hsid), region: Number(r.region), seed: Number(r.seed), rf: 0, ra: 0, w: 0 }));
  const fieldIds = new Set(field.map(r => r.hsid));
  if (field.length !== 1024 || fieldIds.size !== 1024 || [1,2,3,4,5,6,7,8].some(r => field.filter(f => f.region === r).length !== 128)) return null;
  const key = (g: Row) => [g.week, g.region, g.game_id].join('/');
  const validGames = (games: Row[]) => games.length === 512 && new Set(games.map(key)).size === 512
    && new Set(games.flatMap(g => [Number(g.home_hsid), Number(g.away_hsid)])).size === fieldIds.size
    && games.every(g => fieldIds.has(Number(g.home_hsid)) && fieldIds.has(Number(g.away_hsid))
      && g.home_runs != null && g.away_runs != null && Number.isSafeInteger(Number(g.home_runs)) && Number(g.home_runs) >= 0
      && Number.isSafeInteger(Number(g.away_runs)) && Number(g.away_runs) >= 0);
  if (!validGames(daily)) return null;
  const finalDay = daily.every(g => g.is_final === true);
  if (!finalDay && daily.some(g => g.is_final === true || Number(g.through_inning) !== Number(daily[0].through_inning))) return null;
  if (!finalDay && !(Number(daily[0].through_inning) >= 1 && Number(daily[0].through_inning) <= 7)) return null;
  const weekly = (await db.query('SELECT week, region, game_id, home_hsid, away_hsid, home_runs, away_runs, winner_hsid, period_end, round_name FROM weekly_box_scores WHERE season_key=$1 AND period_end<=$2 AND week<=$3 ORDER BY week, region, game_id', [season, date, week])).rows;
  const prior: Row[] = [];
  for (let w=1; w<week; w++) {
    const games = weekly.filter(g => Number(g.week) === w && day(g.period_end) < date);
    if (!validGames(games) || games.some(g => ![Number(g.home_hsid), Number(g.away_hsid)].includes(Number(g.winner_hsid)))) return null;
    prior.push(...games);
  }
  const final = new Map(weekly.filter(g => Number(g.week) === week && day(g.period_end) === date).map(g => [key(g), g]));
  if (finalDay && (final.size !== 512 || daily.some(g => {
    const w = final.get(key(g));
    return !w || Number(w.home_hsid) !== Number(g.home_hsid) || Number(w.away_hsid) !== Number(g.away_hsid)
      || Number(w.home_runs) !== Number(g.home_runs) || Number(w.away_runs) !== Number(g.away_runs)
      || ![Number(g.home_hsid),Number(g.away_hsid)].includes(Number(w.winner_hsid));
  }))) return null;
  const labels = new Map<number,string>();
  for (const g of daily) {
    labels.set(Number(g.home_hsid), String(g.home_label || ''));
    labels.set(Number(g.away_hsid), String(g.away_label || ''));
  }
  const names = new Map(fieldRows.map(r => [Number(r.hsid), labels.get(Number(r.hsid)) || String(r.school_name || '').replace(/\s*\(.*\)\s*$/, '')]));
  const alive = bracketAliveAt(finalDay ? [...prior, ...final.values()] : prior, week);
  const standings = addStoredRunResults(field, [...prior, ...daily.map(g => ({ ...g, winner_hsid: finalDay ? final.get(key(g))!.winner_hsid : null }))])
    .map(s => ({ ...s, name: names.get(s.hsid) || '', bracketAlive: alive(s.hsid) }));
  if (standings.some(s => !s.name)) return null;
  return { season, date, week, throughInning: finalDay ? null : Number(daily[0].through_inning), standings };
}

/** Pete, Dec 3: exactly 16 unique schools from ONE region. Reserve the
 * home school and the same-region members of its saved seven nearest schools.
 * Fill the rest with the highest regional ranks, skipping any reserved team.
 * The complete selection is displayed in leaderboard order, eight per column.
 * No extra geography lookups, cross-region substitutions or reseeding.
 */
export function dailyRunsBoard(snapshot: DailyRunsSnapshot | null, homeHsid: number, nearest: number[]): DailyRunsBoard | null {
  if (!snapshot || nearest.length !== 7 || new Set(nearest).size !== 7 || nearest.includes(homeHsid)) return null;
  const byId = new Map(snapshot.standings.map(s => [s.hsid,s]));
  const home = byId.get(homeHsid);
  if (!home || nearest.some(h => !byId.has(h))) return null;
  const ranked = regionLeaders(snapshot.standings, home.region, null, 128).rows;
  if (ranked.length !== 128) return null;
  const selected = new Set([homeHsid, ...nearest.filter(h => byId.get(h)!.region === home.region)]);
  for (const s of ranked) {
    if (selected.size === 16) break;
    selected.add(s.hsid);
  }
  const rows = ranked.filter(s => selected.has(s.hsid)).map(s => ({
    place: s.place, seed: s.seed, name: byId.get(s.hsid)!.name, runs: s.rf, framed: s.hsid === homeHsid, bracketAlive: s.bracketAlive,
  }));
  if (rows.length !== 16) return null;
  return { date: snapshot.date, week: snapshot.week, throughInning: snapshot.throughInning, note: LEADERBOARD_NOTE,
    left: { label: 'Region ' + home.region, rows: rows.slice(0,8), summary: '16 of 128 schools shown.' },
    right: { label: 'Region ' + home.region + ' (cont.)', rows: rows.slice(8), summary: 'Home school and same-region nearby schools included.' } };
}

/** Human-readable boundary of the SAVED reporting day, not the send date.
 * A completed game includes all extra innings; the final caption has no inning.
 */
export function dailyRunsThrough(week: number, throughInning: number | null): string {
  const round = Math.ceil(week / 3), game = ((week - 1) % 3) + 1;
  return 'ROUND ' + round + ' - GAME ' + game + (throughInning === null ? '' : ' - INNING ' + throughInning);
}
