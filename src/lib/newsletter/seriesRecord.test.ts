import test from 'node:test';
import assert from 'node:assert/strict';
import { seriesRecord, seriesStatus } from './newsletterImages';

// Hamilton (5004) vs Campo Verde (15525), a Total Runs series (QA replay, Round 3).
const g = (game_no: number, week: number, end: string, winner: number | null) =>
  ({ stage: 'total_runs', region: 0, round: 3, series_no: 99, game_no, week, game_end_date: end, winner_hsid: winner, home_hsid: 5004, away_hsid: 15525 });
const series = [g(1, 7, '2026-05-10', 5004), g(2, 8, '2026-05-17', 15525), g(3, 9, '2026-05-24', null)];

test('a Total Runs game shows its best-of-3 series record, like a bracket game (Pete, Nov 29 2026)', () => {
  assert.equal(seriesRecord(series, series[1], 5004, '2026-05-15'), '1-0');
  assert.equal(seriesRecord(series, series[1], 15525, '2026-05-15'), '0-1');
  // Evened on the Sunday game 2 ends.
  assert.equal(seriesRecord(series, series[1], 5004, '2026-05-17'), '1-1');
});

test('a bracket series never counts a Total Runs game with the same numbers', () => {
  const bracketGame = { ...series[1], stage: 'bracket' };
  assert.equal(seriesRecord([...series, bracketGame], bracketGame, 5004, '2026-05-15'), '0-0');
});

test('the board marks bracket games with the bracket icon, Total Runs games without it (Pete, Nov 29 2026)', async () => {
  const { regionBoardHtml } = await import('./regionBoard');
  const side = (name: string, series: string) => ({ seed: 1, name, series, innings: [0], runs: 0 });
  const status = { lines: ['HAMILTON', 'LEADS 1-0'] as [string, string] };
  const html = (bracket: boolean) => regionBoardHtml({ label: 'Region 0', fontCss: '', bracketIcon: 'data:image/png;base64,AAAA',
    games: [{ away: side('Campo Verde', '0-1'), home: side('Hamilton', '1-0'), bracket, status }] });
  assert.match(html(true), /mask:url\('data:image\/png;base64,AAAA'\)/);
  assert.doesNotMatch(html(false), /data:image\/png;base64,AAAA/);
  // One line of words for the game, not a record per row (Pete, Nov 29 2026).
  assert.match(html(false), />HAMILTON<\/div><div[^>]*>LEADS 1-0</);
  assert.doesNotMatch(html(false), /\(1-0\)|GOLD CHECK/);
});

test('the series in words: leads, tied, wins; Game 3 always counts, so a finished series adds up to 3 (Pete, Dec 1 2026)', () => {
  const st = (asOf: string, rows = series) => seriesStatus(rows, rows[1], asOf, 'HAMILTON', 'CAMPO VERDE');
  assert.deepEqual(st('2026-05-15'), { lines: ['HAMILTON', 'LEADS 1-0'], final: false });
  assert.deepEqual(st('2026-05-17'), { lines: ['SERIES', 'TIED 1-1'] });
  const swept = [g(1, 7, '2026-05-10', 5004), g(2, 8, '2026-05-17', 5004), g(3, 9, '2026-05-24', 15525)];
  // 2-0, then lost Game 3: still the series winner, 2-1 (Hamilton - Corona del Sol, Week 12).
  assert.deepEqual(seriesStatus(swept, swept[2], '2026-05-24', 'HAMILTON', 'CAMPO VERDE'), { lines: ['HAMILTON', 'WINS 2-1'], final: true });
  // After Game 2 the sweep reads 2-0; won Game 3 too: 3-0 (Basha - Queen Creek).
  assert.deepEqual(seriesStatus(swept, swept[1], '2026-05-17', 'HAMILTON', 'CAMPO VERDE'), { lines: ['HAMILTON', 'WINS 2-0'], final: true });
  const sweep3 = [g(1, 7, '2026-05-10', 5004), g(2, 8, '2026-05-17', 5004), g(3, 9, '2026-05-24', 5004)];
  assert.deepEqual(seriesStatus(sweep3, sweep3[2], '2026-05-24', 'HAMILTON', 'CAMPO VERDE'), { lines: ['HAMILTON', 'WINS 3-0'], final: true });
  assert.deepEqual(seriesStatus(series, series[0], '2026-05-08', 'HAMILTON', 'CAMPO VERDE'), { lines: ['GAME 1', 'OF 3'] });
});
