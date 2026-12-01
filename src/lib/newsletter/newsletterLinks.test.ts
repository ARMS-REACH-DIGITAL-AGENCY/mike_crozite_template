// Links, the shared footer and the logo bars (Pete, Dec 1 2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { linkTags, playerUrl, tagPlayer, tagSchool, tagTeam, tagsIn, teamUrl, untag, type LinkBook } from './newsletterLinks';
import { brandBar, chromeAssets, sharedFooter } from './newsletterChrome';
import { featureHref, defaultRemember, WOODS_PROFILE } from './gazetteFeatures';

const book: LinkBook = { schools: { '5004': 'https://hamilton.az.yatstats.com', '2623': 'https://dobson.az.yatstats.com/' }, hub: 'https://hamilton.az.yatstats.com/' };

test('names are tagged with their identity, and the words survive untouched', () => {
  const text = `${tagSchool(5004, 'No. 2 Hamilton (Chandler, AZ)')} beat ${tagSchool(2623, 'Dobson')}; ${tagPlayer('YAT000072', 5004, 'Mike Woods')} of the ${tagTeam('C5004', 'Hamilton Huskies')}.`;
  assert.equal(untag(text), 'No. 2 Hamilton (Chandler, AZ) beat Dobson; Mike Woods of the Hamilton Huskies.');
  assert.deepEqual(tagsIn(text), [{ kind: 's', id: '5004' }, { kind: 's', id: '2623' }, { kind: 'p', id: 'YAT000072', hsid: 5004 }, { kind: 't', id: 'C5004' }]);
  // Without an identity there is no tag: never a guessed link.
  assert.equal(tagSchool(null, 'Somewhere'), 'Somewhere');
  assert.equal(tagPlayer('12345', 5004, 'Old Number'), 'Old Number');
});

test('players go to their profile, schools to their saved address, teams to Global Search', () => {
  assert.equal(playerUrl(book, 'YAT000072', 5004, 'Mike Woods'), WOODS_PROFILE);
  assert.equal(teamUrl(book, '4432'), 'https://hamilton.az.yatstats.com/?teamSearch=4432');
  const html = linkTags(`${tagSchool(2623, 'Dobson')} &amp; ${tagPlayer('YAT000072', 5004, 'Mike Woods')} &amp; ${tagSchool(9999, 'Unknown HS')}`, book);
  assert.match(html, /<a href="https:\/\/dobson\.az\.yatstats\.com\/"[^>]*>Dobson<\/a>/);
  assert.match(html, /<a href="https:\/\/hamilton\.az\.yatstats\.com\/5004\/player\/YAT000072\/mike-woods"[^>]*>Mike Woods<\/a>/);
  // A school whose address isn't saved stays plain words.
  assert.match(html, /&amp; Unknown HS$/);
  assert.doesNotMatch(html, /google\.com\/maps|\[\[/);
});

test('feature buttons: Contribute page, Coach Woods, the All-Time list', () => {
  const hub = 'https://corona-del-sol.az.yatstats.com/';
  assert.equal(featureHref('contribute', hub), 'https://corona-del-sol.az.yatstats.com/connect-contribute');
  assert.equal(featureHref('alltime', hub), 'https://corona-del-sol.az.yatstats.com/?view=alltime#sec-alltime');
  assert.equal(featureHref('woods', hub), 'https://hamilton.az.yatstats.com/5004/player/YAT000072/mike-woods');
  assert.equal(featureHref('school', hub, 'sec-fantasy'), 'https://corona-del-sol.az.yatstats.com/#sec-fantasy');
  const r = defaultRemember('Corona del Sol');
  assert.equal(r.link?.href, 'alltime');
  assert.match(r.paragraphs[0], /Every Corona del Sol player/);
});

test('the shared footer: Pete\'s Dec 1 layout, the opt-out, phone and info@ only', () => {
  const assets = chromeAssets(p => 'https://hamilton.az.yatstats.com/' + p);
  const f = sharedFooter({ schoolName: 'Hamilton', hub: 'https://hamilton.az.yatstats.com/', assets });
  assert.ok(f.text.includes("Tracking yesterday's high school stars competing as college and professionals today!"));
  // In Pete's order, top to bottom.
  const order = ['yatstats-bar-logo.png', 'CONNECT. CONTRIBUTE. REMEMBER.', 'Tracking yesterday&#39;s high school stars', 'Take A Tour to Learn More about each of these Roles',
    'https://yatstats.com/fans/', 'https://yatstats.com/players/', 'https://yatstats.com/programs/', 'https://yatstats.com/partners/',
    'icons/facebook.png', 'icons/instagram.png', 'icons/x.png', 'icons/messages.png', 'icons/email.png',
    'connects high school baseball programs, alumni players, and hometown fans', 'registered as a Fan on the', 'YAT?STATS Hamilton Hub',
    'operated by Primary Source LLC dba YATSTATS', 'Mailing address:', 'PO Box 11861, Chandler, AZ 85248, United States', '(928)928-2228', 'mailto:info@yatstats.com',
    'https://yatstats.com/privacy-policy/', 'https://yatstats.com/terms-and-conditions/', 'Contact YAT?STATS', '>Unsubscribe<'];
  let at = -1;
  for (const want of order) { const i = f.html.indexOf(want, at + 1); assert.ok(i > at, want); at = i; }
  assert.match(f.html, /facebook\.com\/sharer/);
  assert.match(f.html, /href="sms:\?&amp;body=/);
  assert.doesNotMatch(f.html + f.text, /pete@|YaTi\.png/i);
  assert.match(f.text, /Fans: https:\/\/yatstats\.com\/fans\//);
  assert.match(f.text, /Unsubscribe: mailto:info@yatstats\.com/);
  // The green bar: logo left, gold title right, on two lines.
  const bar = brandBar(['Active Alumni', 'Fantasy Baseball', 'Bracket Tournament'], assets.logo);
  assert.match(bar, /<img src="https:\/\/hamilton\.az\.yatstats\.com\/img\/newsletter\/yatstats-bar-logo\.png"/);
  assert.match(bar, /white-space:nowrap">Active Alumni<br>Fantasy Baseball<br>Bracket Tournament/);
});
