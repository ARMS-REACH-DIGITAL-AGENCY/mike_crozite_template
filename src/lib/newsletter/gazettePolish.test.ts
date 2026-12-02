import { test } from 'node:test';
import assert from 'node:assert/strict';
import { titleCase } from './weeklyGazetteLayout';

// Pete, Dec 1 2026: every headline word starts with a capital letter.
test('titleCase capitalizes every word, "Vs." too (Pete, Dec 2 2026: no lowercase headline words)', () => {
  assert.equal(titleCase('teammates turned rivals: st. louis cardinals'), 'Teammates Turned Rivals: St. Louis Cardinals');
  assert.equal(titleCase('hamilton vs. pinnacle'), 'Hamilton Vs. Pinnacle');
  assert.equal(titleCase('the top seed is gone and one moves on to round 6'), 'The Top Seed Is Gone And One Moves On To Round 6');
});

test('titleCase changes only the label inside a link tag', () => {
  assert.equal(titleCase('big league names: the [[s:5004|hamilton]] alumni'), 'Big League Names: The [[s:5004|Hamilton]] Alumni');
});

test('titleCase leaves possessives alone', () => {
  assert.equal(titleCase("region 1's elite eight is set"), "Region 1's Elite Eight Is Set");
  assert.equal(titleCase("o'brien's big night"), "O'brien's Big Night");
  assert.equal(titleCase("the 'remember' story"), "The 'Remember' Story");
});
