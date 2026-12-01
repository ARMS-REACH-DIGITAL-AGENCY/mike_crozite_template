// Pete, Dec 1 2026: the 2017 Remember story lists the 23 who played at the next level, each
// linked to his profile, and its button opens the All-Time list with the 2017 team filter on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gazetteFeatures, featureHref, rosterPlayerUrl } from './gazetteFeatures';

test('the 2017 Remember story: 23 players linked to their profiles, the 2017 team filter', () => {
  const r = gazetteFeatures(5004).remember!;
  assert.equal(r.roster?.players.length, 23);
  assert.equal(new Set(r.roster!.players.map((p) => p.yatid)).size, 23, 'one YAT ID each');
  assert.ok(r.roster!.players.every((p) => /^YAT\d{6}$/.test(p.yatid)));
  assert.equal(rosterPlayerUrl(r.roster!, r.roster!.players[0]), 'https://hamilton.az.yatstats.com/5004/player/YAT103290/drew-swift');
  assert.equal(rosterPlayerUrl(r.roster!, { name: 'J.D. McLaughlin', yatid: 'YAT113675' }), 'https://hamilton.az.yatstats.com/5004/player/YAT113675/j-d-mclaughlin');
  assert.equal(featureHref(r.link!.href, 'https://hamilton.az.yatstats.com/', r.link!.hash, r.link!.team), 'https://hamilton.az.yatstats.com/?team=2017#sec-alltime');
  // The last out: Pete's corrected link (2017 Hamilton v Pinnacle), not the 2016 video.
  assert.equal(r.video?.url, 'https://youtu.be/q6MKuGiOEGw');
  // Without a team, the All-Time link is unchanged.
  assert.equal(featureHref('alltime', 'https://dobson.az.yatstats.com/'), 'https://dobson.az.yatstats.com/?view=alltime#sec-alltime');
});
