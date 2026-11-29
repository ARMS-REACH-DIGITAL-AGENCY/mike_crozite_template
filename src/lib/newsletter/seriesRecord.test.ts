import test from 'node:test';
import assert from 'node:assert/strict';
import { seriesRecord } from './newsletterImages';

// Hamilton (5004) vs Campo Verde (15525), a Total Runs series (QA replay, Round 3).
const g = (game_no: number, week: number, end: string, winner: number | null) =>
  ({ stage: 'total_runs', region: 0, round: 3, series_no: 99, game_no, week, game_end_date: end, winner_hsid: winner });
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
