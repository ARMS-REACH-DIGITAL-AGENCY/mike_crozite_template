// Run: npx tsx --test scripts/master-bracket-national-seeding.test.ts
// Focused chronological fixture: the regional winners are known after Week
// 20, but national seeding depends on all finalized runs through Week 21.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Live } from '../src/components/bracket/liveSeason';
import { computeSeason, reseed, ROUND_8, ROUNDS_9_10, type Row, type Season } from './master-bracket-results';

const season: Season = {
  season_key: '2027', is_test: false, opening_day: '2026-03-23', last_day: '2026-11-15',
  weeks: 34, regions: 8, schools_per_region: 128,
};
const date = (day: number) => new Date(Date.parse(`${season.opening_day}T00:00:00Z`) + day * 86400000).toISOString().slice(0, 10);
const hot = [4, 4, 2, 0, 0, 1, 0, 0, 0];
const cold = [4, 4, 0, 0, 0, 0, 0, 0, 0];

function fixture() {
  const rows: Row[] = [];
  const live: Live = { asOf: date(21 * 7), roster: {}, lines: [], clubs: {} };
  for (let region = 1; region <= 8; region++) {
    const home = region, away = 100 + region;
    const homeId = `YAT${String(home).padStart(6, '0')}`, awayId = `YAT${String(away).padStart(6, '0')}`;
    live.roster[String(home)] = [[homeId, `Winner ${region}`, 'MLB', 0, `H${region}`]];
    live.roster[String(away)] = [[awayId, `Runner-up ${region}`, 'MLB', 0, `A${region}`]];
    for (let game = 1; game <= 3; game++) {
      const week = 18 + game;
      rows.push({
        stage: 'bracket', region, round: 7, series_no: 1, game_no: game, game_id: region * 100 + week, week,
        home_hsid: home, away_hsid: away, home_seed: region === 2 ? 42 : region - 1 || 1, away_seed: 128,
        home_school_name: `Winner ${region}`, away_school_name: `Runner-up ${region}`,
        status: 'scheduled', innings: null, winner_hsid: null, decided_by: null, locked_at: null,
      });
      // Winner 1 leads Winner 2 in runs after two wins each. In the final
      // week Winner 2 overtakes it; both still win their regional series.
      const hotDays = region === 1 ? (game < 3 ? 4 : 0) : region === 2 ? (game < 3 ? 3 : 7) : 3;
      for (let d = 0; d < 7; d++) {
        const day = (week - 1) * 7 + d;
        live.lines.push(
          [String(home), homeId, day, 'b', d < hotDays ? hot : cold, `h${region}:${day}`, `H${region}`, 1, 'MLB'],
          [String(away), awayId, day, 'b', cold, `a${region}:${day}`, `A${region}`, 1, 'MLB'],
        );
      }
    }
  }
  for (let series = 1; series <= 4; series++) for (let game = 1; game <= 3; game++) rows.push({
    stage: 'bracket', region: 0, round: 8, series_no: series, game_no: game, game_id: 8000 + series * 10 + game, week: 21 + game,
    home_hsid: null, away_hsid: null, home_seed: ROUND_8[series - 1][0], away_seed: ROUND_8[series - 1][1],
    home_school_name: null, away_school_name: null, status: 'tbd', innings: null,
    winner_hsid: null, decided_by: null, locked_at: null,
  });
  return { rows, live };
}

const score = (rows: Row[], live: Live, asof: string) => computeSeason(season, rows, [], live, asof, true);

test('Round 8 waits for Week 21 totals even when all regional winners clinch in Week 20', () => {
  const { rows, live } = fixture();
  const out = score(rows, live, date(20 * 7)); // Monday beginning Week 21
  assert.equal(out.results.filter((r) => r.lock).length, 16, 'all eight regional winners have two final wins');
  const fills = out.fills.filter((f) => f.game_id >= 8000);
  assert.equal(fills.length, 0, 'Week 21 can still change national seeding; Round 8 must not be stored yet');
  assert.deepEqual(out.decisions.filter((d) => d.kind === 'reseed_tie' || d.ref.startsWith('2027:bracket:8:')), []);
});

test('the last final Game 3 completes Round 7 and ranks different original seeds by every Week 21 run', () => {
  const { rows, live } = fixture();
  const asof = date(21 * 7); // Monday beginning Week 22
  const finals = score(rows, live, asof).results;
  // All but one regional game is already final in storage. The current
  // pass finalizes the remaining Game 3 and can then fill Round 8.
  for (const result of finals.filter((r) => r.game_id !== 821)) {
    Object.assign(rows.find((r) => r.game_id === result.game_id)!, result, { locked_at: `${asof}T11:00:00Z` });
  }
  const out = score(rows, live, asof);
  assert.deepEqual(out.results.map((r) => r.game_id), [821]);
  assert.equal(out.results[0].lock, true);
  assert.equal(out.fills.length, 12);
  const first = out.fills.find((f) => f.game_id === 8011);
  assert.equal(first?.home_hsid, 2, 'Winner 2 overtakes Winner 1 despite its worse original seed, using all finalized Round 7 runs');
  assert.equal(first?.home_seed, 1);
  assert.equal(out.decisions.length, 0);
});

test('an unfinished Round 7 cannot produce a premature reseeding tie decision', () => {
  const { rows, live } = fixture();
  // Match Winners 1 and 2 through Week 20 while keeping their decisive
  // Week 21 difference. A tie is only actionable after all three games.
  for (const line of live.lines) if (line[0] === '1' && line[2] < 20 * 7 && line[2] % 7 === 3) line[4] = cold;
  const out = score(rows, live, date(20 * 7));
  assert.equal(out.fills.length, 0);
  assert.deepEqual(out.decisions.filter((d) => d.kind === 'reseed_tie'), []);
});

test('chronological scoring reaches Week 22 without changing already-stored Round 8 opponents', () => {
  const { rows, live } = fixture();
  const asof = date(20 * 7);
  const early = score(rows, live, asof);
  for (const result of early.results) {
    const row = rows.find((r) => r.region === result.region && r.game_id === result.game_id)!;
    Object.assign(row, result, {
      computed_at: `${date(20 * 7 + 1)}T10:59:59Z`, locked_at: result.lock ? `${asof}T11:00:00Z` : null,
      box_in_progress: result.box,
    });
  }
  for (const fill of early.fills) Object.assign(rows.find((r) => r.region === fill.region && r.game_id === fill.game_id)!, fill, { status: 'scheduled' });
  const after = score(rows, live, date(21 * 7));
  const changed = after.decisions.filter((d) => d.kind === 'pairing_changed' && d.ref.startsWith('2027:bracket:8:'));
  assert.deepEqual(changed.map((d) => d.details), [], 'the Week 21 cutoff must not invalidate stored national pairings');
});

test('national reseed uses runs first, then run differential, then original regional seed', () => {
  const champs = [
    { id: 1, seed: 1, runs: 90, runDiff: 80 },
    { id: 2, seed: 128, runs: 120, runDiff: -3 },
    { id: 3, seed: 4, runs: 100, runDiff: 20 },
    { id: 4, seed: 2, runs: 100, runDiff: 19 },
    { id: 5, seed: 9, runs: 100, runDiff: 20 },
    { id: 6, seed: 3, runs: 70, runDiff: 30 },
    { id: 7, seed: 50, runs: 60, runDiff: 5 },
    { id: 8, seed: 8, runs: 80, runDiff: 5 },
  ];
  const { ranked, tie } = reseed(champs);
  assert.deepEqual(ranked.map(t => t.id), [2, 3, 5, 4, 1, 8, 6, 7]);
  assert.equal(tie, -1);
  assert.deepEqual(ROUND_8.map(([h,a]) => [ranked[h-1].id, ranked[a-1].id]), [[2,7],[4,1],[5,8],[3,6]]);
  assert.deepEqual(champs.map(t => t.id), [1,2,3,4,5,6,7,8], 'input is not mutated');
  assert.equal(reseed([champs[0], {...champs[0], id: 9}]).tie, 1, 'exact tie remains a commissioner decision');
});

test('keep the existing eight-champion consolation structure and championship feeders', () => {
  assert.deepEqual(ROUNDS_9_10, [
    [9,5,[8,1,'W'],[8,2,'W']], [9,6,[8,3,'W'],[8,4,'W']],
    [9,7,[8,1,'L'],[8,2,'L']], [9,8,[8,3,'L'],[8,4,'L']],
    [10,9,[9,5,'W'],[9,6,'W']], [10,10,[9,5,'L'],[9,8,'W']],
    [10,11,[9,6,'L'],[9,7,'W']], [10,12,[9,7,'L'],[9,8,'L']],
  ]);
});

test('national seeds include previously locked season runs, not just the regional final', () => {
  const { rows, live } = fixture();
  const asof = date(21 * 7);
  const finals = score(rows, live, asof).results;
  // Freeze the regional final's results exactly as the scorer returned them.
  for (const result of finals) {
    Object.assign(rows.find(r => r.game_id === result.game_id)!, result, { locked_at: asof+'T11:00:00Z' });
  }
  // A completed earlier game contributes to the season ledger; its score is
  // already locked and must never be recomputed from the live fixture.
  rows.push({
    ...rows.find(r => r.region === 1 && r.round === 7)!,
    round: 1, series_no: 1, game_no: 1, week: 1, game_id: 901,
    status: 'final', home_runs: 100, away_runs: 0, winner_hsid: 1,
    decided_by: 'runs', innings: [100,0], locked_at: date(7)+'T11:00:00Z',
  });
  const out = score(rows, live, asof);
  assert.equal(out.results.some(r => r.game_id === 901), false);
  assert.equal(out.fills.find(f => f.game_id === 8011)?.home_hsid, 1);
  assert.equal(out.fills.find(f => f.game_id === 8011)?.home_seed, 1);
});
