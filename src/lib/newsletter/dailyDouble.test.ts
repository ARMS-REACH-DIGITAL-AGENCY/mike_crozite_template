import assert from 'node:assert/strict';
import test from 'node:test';
import { dailyDouble } from './dailyDouble';

test('a school with its own announcement gets its flyer; every other school gets its default card (Pete, Nov 30 2026)', () => {
  const hamilton = dailyDouble(5004);
  assert.deepEqual(hamilton.art.wide?.cells.map(c => c.link), ['news', 'partner']);
  assert.deepEqual(hamilton.art.stack.cells.map(c => c.link), ['news', 'partner']);
  const other = dailyDouble(2623);
  assert.equal(other.news, undefined);
  // The default card is drawn per school with its masthead; the edition fills in its address.
  assert.deepEqual(other.art.wide?.cells.map(c => [c.path, c.link, c.default]), [['', 'news', 'left'], ['img/newsletter/daily-double/pair-partner.jpg', 'partner', undefined]]);
  assert.deepEqual(other.art.stack.cells.map(c => [c.path, c.link, c.default]), [['', 'news', 'stack'], ['img/newsletter/daily-double/stack-partner.jpg', 'partner', undefined]]);
});

// Pete, Dec 2 2026: a school's own announcement card opens its ACTIVE ALUMNI NEWS too.
test('every program announcement card opens the school news section', async () => {
  const { dailyDouble } = await import('./dailyDouble');
  assert.match(dailyDouble(5004).news!.url, /#sec-news$/);
});
