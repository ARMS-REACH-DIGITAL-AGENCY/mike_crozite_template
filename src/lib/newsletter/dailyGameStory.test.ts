import test from 'node:test';
import assert from 'node:assert/strict';
import { dailyGameStory, type DailyStoryFacts } from './dailyGameStory';

const base: DailyStoryFacts = {
  key: '2027/3/101', k: 0,
  school: { name: 'Hamilton', seed: 5, place: 'Chandler, AZ', nickname: 'Huskies' }, opponent: { name: 'Campo Verde', seed: 12, place: 'Gilbert, AZ' },
  schoolHome: true, stage: 'Round 3', bracket: true, gameNo: 2, series: { mine: 1, theirs: 0 },
  mineBefore: 0, theirsBefore: 0, mine: 1, theirs: 0,
  myStars: [{ name: 'Cody Bellinger', kind: 'bat', value: 372, club: 'Yankees', level: 'MLB', line: '2-for-4, HR, 2 RBI', homers: 1, featured: true }],
  theirStars: [],
};

test('the Digest story names seeds, hometowns, the real-life day and the series stakes (Pete, Nov 30 2026)', () => {
  const { title, story } = dailyGameStory(base);
  assert.equal(title, 'BELLINGER GOES DEEP, HAMILTON TAKES THE LEAD');
  assert.match(story, /^In our alumni fantasy baseball tournament, your Hamilton Huskies are playing No\. 12 Campo Verde \(Gilbert, AZ\) this week in Round 3 of a season-long, 10-round tournament that culminates with a bang! /);
  assert.match(story, /Cody Bellinger [^.]+ the Yankees \(MLB\): 2-for-4, HR, 2 RBI\./);
  assert.match(story, /a run in the bottom of the 1st to take a 1-0 lead/);
  assert.match(story, /Hamilton leads 1-0 after 1\./);
  assert.doesNotMatch(story, /Monday|days of real games|Total Runs/);
  assert.match(story, /Hamilton won Game 1; a win here sweeps the series\./);
  // The same game and day always read the same.
  assert.deepEqual(dailyGameStory(base), { title, story });
});

test('a quiet day, a weak line and a Total Runs game', () => {
  const quiet = dailyGameStory({ ...base, k: 3, mine: 0, theirs: 0, mineBefore: 3, theirsBefore: 0, bracket: false, stage: 'Round 3', series: undefined,
    myStars: [{ name: 'Drew Swift', kind: 'bat', value: 90, club: 'Las Vegas Aviators', level: 'TRIPLE-A', line: '1-for-4, 2B' }] });
  assert.doesNotMatch(quiet.story, /Swift/, 'only a day worth bragging about leads a story');
  assert.match(quiet.story, /Hamilton leads 3-0 after 4\.$/);
  const still = dailyGameStory({ ...base, k: 5, mine: 0, theirs: 1, mineBefore: 5, theirsBefore: 0, myStars: [] });
  assert.equal(still.title, 'HAMILTON STILL LEADS 5-1');
  const g3 = dailyGameStory({ ...base, gameNo: 3, series: { mine: 1, theirs: 1 }, mine: 0, theirs: 2, myStars: [],
    theirStars: [{ name: 'Joe Schiefer', kind: 'pit', value: 40, club: 'Somerset Patriots', level: 'DOUBLE-A', line: '6.0 IP, 2 H, 0 ER, 8 K, W' }] });
  assert.equal(g3.title, 'SCHIEFER AND CAMPO VERDE TAKE THE LEAD');
  assert.match(g3.story, /two runs in the top of the 1st to take a 2-0 lead/);
  assert.match(g3.story, /Series tied 1-1: this one decides who moves on\./);
});

test('the final day is told in fantasy terms only: late innings, the final, the series (Pete, Nov 30 2026)', () => {
  const fin = dailyGameStory({ ...base, k: 7, gameNo: 3, series: { mine: 1, theirs: 1 }, mineBefore: 5, theirsBefore: 1, mine: 0, theirs: 0, myStars: [], theirStars: [],
    final: { round: 3, late: [{ inning: 8, mine: 1, theirs: 1 }, { inning: 9, mine: 0, theirs: 1 }], won: true } });
  assert.equal(fin.title, 'HAMILTON WINS THE SERIES');
  assert.match(fin.story, /^In our alumni fantasy baseball tournament, your Hamilton Huskies are playing/);
  assert.match(fin.story, /Hamilton led 5-1 after seven\./);
  assert.match(fin.story, /Final: Hamilton 6, Campo Verde 3\. Hamilton wins the series 2-1 and moves on to Round 4\.$/);
  assert.doesNotMatch(fin.story, /real clubs|W-L|week totals|OPS\+|FIP-/, 'no scoring mechanics inside the story');
});
