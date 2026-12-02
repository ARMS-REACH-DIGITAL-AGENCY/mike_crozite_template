import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SQL_INDY_LINES, SQL_INDY_LINE_DAYS, SQL_INDY_SCHEDULE, indyBat, indyBracketLeagues, indyPit } from './indyBracketLines';

// Pete, Dec 2 2026: off unless leagues are listed; the ATLANTIC LEAGUE first.
test('INDY leagues are off unless listed', () => {
  assert.deepEqual(indyBracketLeagues(undefined), []);
  assert.deepEqual(indyBracketLeagues(''), []);
  assert.deepEqual(indyBracketLeagues(' alpb , ALPB,'), ['ALPB']);
  assert.deepEqual(indyBracketLeagues("ALPB;DROP TABLE x,FL"), ['FL']);
});

// A real Sep 13 2026 ATLANTIC LEAGUE line shape (iScore "overall").
test('iScore lines become the bracket\'s batting and pitching arrays', () => {
  assert.deepEqual(indyBat({ PA: 5, AB: 4, H: 2, '2B': 1, HR: 1, BB: 1, SO: 1, RBI: 2 }), [5, 4, 2, 1, 0, 1, 1, 0, 0]);
  assert.deepEqual(indyBat({ PA: 4, AB: 2, SAC_FLY: 1, HBP: 1 }), [4, 2, 0, 0, 0, 0, 0, 1, 1]);
  assert.deepEqual(indyPit({ OUTS_PITCHED: 18, H: 8, R: 7, ER: 7, BB: 2, SO: 3, HR: 3 }), [18, 3, 2, 0, 3, 8, 7, 7]);
});

test('the team and level come from teamid_universe_mapping, never the source', () => {
  for (const sql of [SQL_INDY_LINES, SQL_INDY_SCHEDULE]) {
    assert.match(sql, /JOIN public\.teamid_universe_mapping/);
    assert.match(sql, /league_code = ANY\(\$4::text\[\]\)/);
  }
  assert.match(SQL_INDY_LINES, /m\.yatid AS playerid/);
  assert.match(SQL_INDY_LINES, /t\.level_label AS level/);
  assert.match(SQL_INDY_LINES, /t\.current_team_name AS team/);
});

// Codex review, Dec 2 2026: the nightly job keeps the first box it saw, which
// can be mid-game; only a box that itself says Final (status 3) counts.
test('only finished box scores count', () => {
  for (const sql of [SQL_INDY_LINES, SQL_INDY_LINE_DAYS]) assert.match(sql, /raw_stats->'game'->>'gameStatusId' = '3'/);
});
