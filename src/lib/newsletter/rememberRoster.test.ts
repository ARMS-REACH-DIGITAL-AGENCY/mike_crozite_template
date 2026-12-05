// Pete, Dec 1 2026: the 2017 Remember story lists the 23 who played at the next level, each
// linked to his profile, and its button opens the All-Time list with the 2017 team filter on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gazetteFeatures, featureHref, rosterPlayerUrl, withRememberCareerHighs, readRememberCareerHighs, defaultRemember } from './gazetteFeatures';

test('the 2017 Remember story: 23 players linked to their profiles, the 2017 team filter', () => {
  const r = gazetteFeatures(5004).remember!;
  assert.equal(r.roster?.players.length, 23);
  assert.equal(new Set(r.roster!.players.map((p) => p.yatid)).size, 23, 'one YAT ID each');
  assert.ok(r.roster!.players.every((p) => /^YAT\d{6}$/.test(p.yatid)));
  assert.equal(rosterPlayerUrl(r.roster!, r.roster!.players[0]), 'https://hamilton.az.yatstats.com/5004/player/YAT110830/dom-hamel');
  assert.equal(rosterPlayerUrl(r.roster!, { name: 'J.D. McLaughlin', yatid: 'YAT113675' }), 'https://hamilton.az.yatstats.com/5004/player/YAT113675/j-d-mclaughlin');
  assert.equal(featureHref(r.link!.href, 'https://hamilton.az.yatstats.com/', r.link!.hash, r.link!.team), 'https://hamilton.az.yatstats.com/?team=2017#sec-alltime');
  // The last out: Pete's corrected link (2017 Hamilton v Pinnacle), not the 2016 video.
  assert.equal(r.video?.url, 'https://youtu.be/q6MKuGiOEGw');
  // Without a team, the All-Time link is unchanged.
  assert.equal(featureHref('alltime', 'https://dobson.az.yatstats.com/'), 'https://dobson.az.yatstats.com/?view=alltime#sec-alltime');
});

test('Remember uses career highs for active and retired alumni, never current level',async()=>{
  const story=gazetteFeatures(5004).remember!;
  const highs=await readRememberCareerHighs({query:async(sql,values)=>{
    assert.match(sql,/f\.highest_level_label/);
    assert.doesNotMatch(sql,/f\.(?:current_level_label|level_label)/);
    assert.equal(values?.[0].length,23);
    return {rows:[{yatid:'YAT110830',highest_level_label:'MLB',level_label:'DOUBLE-A'},{yatid:'YAT113675',highest_level_label:'TRIPLE-A',level_label:'INDY'},{yatid:'YAT103290',highest_level_label:'MLB',level_label:'TRIPLE-A'}]};
  }},story);
  const out=withRememberCareerHighs(story,highs);
  assert.equal(out.roster!.players.length,23);
  assert.equal(out.roster!.players.find(p=>p.yatid==='YAT110830')?.level,'MLB');
  assert.equal(out.roster!.players.find(p=>p.yatid==='YAT113675')?.level,'TRIPLE-A');
  assert.equal(out.roster!.players.find(p=>p.yatid==='YAT103290')?.level,'MLB');
  assert.equal(story.roster!.players.find(p=>p.yatid==='YAT103290')?.level,'TRIPLE-A');
  assert.equal(out.roster!.players.find(p=>p.yatid==='YAT000008')?.level,'NCAA-D1');
});
test('default Remember is only an All-Time Next-Level List link',()=>{
  const story=defaultRemember('Dobson');
  assert.equal(story.title,'All-Time Next-Level List');
  assert.deepEqual(story.paragraphs,[]);
  assert.equal(featureHref(story.link!.href,'https://dobson.az.yatstats.com/'),'https://dobson.az.yatstats.com/?view=alltime#sec-alltime');
});
