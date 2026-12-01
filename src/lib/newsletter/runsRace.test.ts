// The regional runs race in the write-ups (Pete, Dec 1 2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seasonStands, standingOf } from './regionBoard';
import { dailyGameStory, type DailyStoryFacts } from './dailyGameStory';
import { untag } from './newsletterLinks';

const r1 = (h: number, a: number, region = 3) => ({ stage: 'bracket', round: 1, region, week: 1, home_hsid: h, away_hsid: a, home_seed: h, away_seed: a, status: 'final', home_runs: 0, away_runs: 0, winner_hsid: h });
const tr = (week: number, h: number, a: number, hr: number, ar: number) => ({ stage: 'total_runs', round: 2, region: 0, week, home_hsid: h, away_hsid: a, status: 'final', home_runs: hr, away_runs: ar, winner_hsid: hr > ar ? h : a });

test('standings: place, runs and the team just ahead, the leaderboard\'s own count', () => {
  const games = [r1(1, 2), r1(3, 4), r1(5, 6), r1(7, 8), tr(2, 1, 2, 10, 2), tr(2, 3, 4, 8, 1), tr(2, 5, 6, 7, 0), tr(3, 1, 3, 9, 9)];
  const s2 = standingOf(seasonStands(games, 2), 3)!;
  assert.deepEqual([s2.place, s2.runs, s2.ahead?.hsid, s2.ahead?.runs, s2.teams], [2, 8, 1, 10, 8]);
  // Week 3 isn't counted until it is.
  assert.equal(standingOf(seasonStands(games, 3), 3)!.runs, 17);
  assert.equal(standingOf(seasonStands(games, 2), 1)!.ahead, undefined);
});

test('a non-bracket Digest story is the runs race, never the series', () => {
  const f: DailyStoryFacts = { key: 'k', k: 0, school: { name: 'Corona del Sol', seed: 24, hsid: 1450 }, opponent: { name: 'Hamilton', seed: 1, hsid: 5004 }, schoolHome: false,
    stage: 'Round 4', bracket: false, gameNo: 2, series: { mine: 0, theirs: 1 }, mineBefore: 0, theirsBefore: 0, mine: 1, theirs: 0, myStars: [], theirStars: [],
    board: { region: 3, place: 6, runs: 66, ahead: { name: 'Glendora', hsid: 9, runs: 70, place: 5 } } };
  const day = untag(dailyGameStory(f).story);
  assert.match(day, /^In our alumni fantasy baseball tournament, your Corona del Sol alumni are out of the bracket but still chasing the Region 3 Total Runs title, where every run counts\. This week they are playing No\. 1 Hamilton in a non-bracket Round 4 matchup of a season-long, 10-round tournament that culminates with a bang!/);
  assert.match(day, /Corona del Sol entered the week 6th in Region 3 with 66 runs, 4 runs behind the Glendora Alumni in 5th\./);
  assert.doesNotMatch(day, /series|sweep|winner-take-all/i);
  const fin = dailyGameStory({ ...f, final: { round: 4, late: [], won: false }, mineBefore: 4, theirsBefore: 5, mine: 0, theirs: 0 });
  assert.equal(fin.title, 'CORONA DEL SOL ADDS 4 RUNS IN THE REGION 3 TOTAL RUNS RACE');
  assert.match(untag(fin.story), /This week's four runs make it 70\.$/);
  assert.doesNotMatch(untag(fin.story), /series/i);
});
