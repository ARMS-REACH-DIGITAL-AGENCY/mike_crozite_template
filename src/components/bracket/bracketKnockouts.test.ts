import assert from 'node:assert/strict';
import test from 'node:test';
import type { Index, GameRow } from './gallery';
import { bracketKnockouts, bracketWinner } from './gallery';

const day = (n: number) => new Date(Date.UTC(2027, 1, 1) + n * 86400000).toISOString().slice(0, 10);
const weeks = Array.from({ length: 34 }, (_, i) => [day(i * 7), day(i * 7 + 6)] as [string, string]);
const g = (week: number, winner: number): GameRow => [week, week, 2, 1, 'runs', [], winner];

test('a school is out of the bracket the week of its second loss, not after game 3', () => {
  const index = {
    season: 2027, weeks, schools: { 1: ['Campo Verde', 3, 128], 2: ['Hamilton', 3, 1], 3: ['Mesquite', 3, 64], 4: ['Dobson', 3, 65] },
    rounds: [{ r: 1, name: 'Round 1', start: weeks[0][0], end: weeks[2][1], series: [
      // Hamilton wins games 1 and 2: Campo Verde is out in week 2, though game 3 (week 3) is still played.
      [3, 2, 1, 1, 128, 2, [2, 1], [g(1, 2), g(2, 2), g(3, 1)]],
      // Split the first two, Dobson takes game 3: Mesquite is out in week 3.
      [3, 3, 4, 64, 65, 4, [1, 2], [[4, 1, 3, 4, 'runs', [], 3], [5, 2, 3, 4, 'runs', [], 4], [6, 3, 3, 4, 'runs', [], 4]]],
    ] }],
    lbt: [], gf: [], champion: 0, lbLeaders: [], lbChampion: 0, grandChampion: 0,
  } as unknown as Index;
  const out = bracketKnockouts(index);
  assert.deepEqual(out.get(1), { round: 1, week: 2 });
  assert.deepEqual(out.get(3), { round: 1, week: 3 });
  assert.equal(out.has(2), false);
  assert.equal(out.has(4), false);
});

test('a game not yet decided knocks no one out', () => {
  const index = { season: 2027, weeks, schools: {}, rounds: [{ r: 1, name: 'Round 1', start: '', end: '', series: [
    [3, 2, 1, 1, 128, 2, [1, 0], [g(1, 2), [2, 2, 2, 1, 'runs', [], null] as GameRow]]] }] } as unknown as Index;
  assert.equal(bracketKnockouts(index).size, 0);
});

test('the bracket winner gets the trophy once the other finalist has lost twice', () => {
  // Round 10, weeks 28-30: school 2 wins games 1 and 2.
  const final = [[28, 28, 2, 1, 'runs', [], 2], [29, 29, 2, 1, 'runs', [], 2], [30, 30, 2, 1, 'runs', [], 1]] as GameRow[];
  const index = { season: 2027, weeks, schools: {}, rounds: [
    { r: 9, name: 'Round 9', start: '', end: '', series: [[0, 2, 3, 1, 4, 2, [2, 0], [[25, 25, 2, 3, 'runs', [], 2], [26, 26, 2, 3, 'runs', [], 2]]], [0, 1, 4, 2, 3, 1, [2, 0], [[25, 25, 1, 4, 'runs', [], 1], [26, 26, 1, 4, 'runs', [], 1]]]] },
    { r: 10, name: 'Round 10', start: '', end: '', series: [[0, 2, 1, 1, 2, 2, [2, 1], final]] },
  ] } as unknown as Index;
  assert.equal(bracketWinner(index, 28), null);
  assert.equal(bracketWinner(index, 29), 2);
  assert.equal(bracketWinner(index, 30), 2);
});

test('Region 8 July 19 snapshot: no third game necessary for knockout',()=>{
  const index = {season:2027,weeks,schools:{},rounds:[{r:6,name:'Round 6',start:'',end:'',series:[
    [8,549,10872,1,20,549,[2,0],[[3019,16,549,10872,'runs',[],549],[3020,17,549,10872,'runs',[],549],[3021,18,549,10872,'',[],null]]],
    [8,1198,2441,42,54,2441,[0,2],[[3022,16,1198,2441,'runDiff',[],2441],[3023,17,1198,2441,'runs',[],2441],[3024,18,1198,2441,'',[],null]]]
  ]}]} as unknown as Index;
  const out=bracketKnockouts(index);
  assert.deepEqual(out.get(10872),{round:6,week:17});
  assert.deepEqual(out.get(1198),{round:6,week:17});
  assert.equal(out.has(549),false);assert.equal(out.has(2441),false);
});
