import assert from 'node:assert/strict';
import test from 'node:test';
import { dailyDouble } from './dailyDouble';

test('a school with its own announcement gets both layouts; a sponsor-only school is one card wide', () => {
  const hamilton = dailyDouble(5004);
  assert.deepEqual(hamilton.art.wide?.cells.map(c => c.link), ['news', 'partner']);
  assert.deepEqual(hamilton.art.stack.cells.map(c => c.link), ['news', 'partner']);
  const other = dailyDouble(2623);
  assert.equal(other.news, undefined);
  assert.equal(other.art.wide, undefined);
  assert.deepEqual(other.art.stack.cells.map(c => [c.path, c.link]), [['img/newsletter/daily-double/partner-stack-1.jpg', 'partner']]);
});
