import { test } from 'node:test';
import assert from 'node:assert/strict';
import { titleCase } from './weeklyGazetteLayout';

// Pete, Dec 1 2026: every headline word starts with a capital letter.
test('titleCase capitalizes every word and keeps "vs."', () => {
  assert.equal(titleCase('teammates turned rivals: st. louis cardinals'), 'Teammates Turned Rivals: St. Louis Cardinals');
  assert.equal(titleCase('hamilton vs. pinnacle'), 'Hamilton vs. Pinnacle');
});

test('titleCase changes only the label inside a link tag', () => {
  assert.equal(titleCase('big league names: the [[s:5004|hamilton]] alumni'), 'Big League Names: The [[s:5004|Hamilton]] Alumni');
});
