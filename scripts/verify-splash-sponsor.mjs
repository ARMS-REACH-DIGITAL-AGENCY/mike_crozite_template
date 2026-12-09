// Fast, dependency-free release guard for browser inline scripts that Next's
// TypeScript compile cannot syntax-check. Runs during every Vercel build.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Script, runInNewContext } from 'node:vm';

const splash = readFileSync('src/components/yatstats/shell/SchoolSplash.tsx', 'utf8');
const root = readFileSync('src/app/layout.tsx', 'utf8');
const school = readFileSync('src/app/[hsid]/layout.tsx', 'utf8');
const route = readFileSync('src/app/api/splash-sponsor/[hsid]/route.ts', 'utf8');
const selection = readFileSync('src/lib/splashSponsors.ts', 'utf8');
const sql = readFileSync('migrations/20261021_school_splash_sponsorships.sql', 'utf8');

function templateBody(source, name) {
  const marker = `const ${name} = \``;
  const i = source.indexOf(marker);
  assert.ok(i !== -1, `missing ${name}`);
  const start = i + marker.length, end = source.indexOf('`;', start);
  assert.ok(end > start, `unclosed ${name}`);
  return runInNewContext('`' + source.slice(start, end) + '`');
}
for (const name of ['FIT_WORDS']) {
  new Script(templateBody(splash, name), { filename: name });
}
new Script(templateBody(root, 'SPLASH_BOOTSTRAP'), { filename: 'SPLASH_BOOTSTRAP' });

// Execute the actual head bootstrap with deterministic timers, fake browser
// cookies, delayed server markup and controlled image load. Preserve the
// original 30-day per-school rule without reintroducing click-to-enter.
const splashBoot = new Script(templateBody(root, 'SPLASH_BOOTSTRAP'), { filename: 'SPLASH_BOOTSTRAP_COOKIE_AND_EXIT_TEST' });
function splashVisit({
  hostname = 'hamilton.az.yatstats.com', pathname = '/', search = '',
  cookie = '', hasSponsor = true, logoDelay = 0, logoFails = false,
  mountDelay = 0, hasSplash = true, reducedMotion = false,
} = {}) {
  let now = 100000, nextId = 0, style, redirect, replacedHistory;
  let splashMounted = hasSplash && mountDelay === 0;
  let observer, observerActive = false;
  const epoch = now, events = new Map(), jobs = new Map(), writes = [];
  const logo = {
    get complete() { return now >= epoch + mountDelay + logoDelay; },
    get naturalWidth() { return this.complete && !logoFails ? 200 : 0; },
  };
  const element = {
    getAttribute(key) { return key === 'data-yat-has-sponsor' ? (hasSponsor ? '1' : '0') : null; },
    querySelector() { return hasSponsor ? logo : null; },
  };
  const doc = {
    documentElement: {},
    head: { appendChild(el) { style = el; } },
    createElement() { return { textContent: '', id: '' }; },
    getElementById(id) { return id === 'yatSplash' && splashMounted ? element : null; },
    get cookie() { return cookie; },
    set cookie(raw) { writes.push(raw); },
  };
  function schedule(fn, delay = 0) {
    const id = ++nextId;
    jobs.set(id, { id, time: now + delay, fn });
    return id;
  }
  function advance(ms) {
    const until = now + ms;
    for (let steps = 0; ; steps++) {
      assert.ok(steps < 1000, 'timer must not spin indefinitely');
      const next = [...jobs.values()].filter(job => job.time <= until).sort((a,b) => a.time-b.time || a.id-b.id)[0];
      if (!next) break;
      jobs.delete(next.id); now = next.time; next.fn();
    }
    now = until;
  }
  splashBoot.runInNewContext({
    document: doc,
    location: { hostname, pathname, search, protocol: 'https:', hash: '#sec-active', replace(url) { redirect = url; } },
    history: { state: null, replaceState(_state, _title, url) { replacedHistory = url; } },
    URLSearchParams,
    matchMedia() { return { matches: reducedMotion }; },
    addEventListener(name, callback) { events.set(name, callback); },
    MutationObserver: class {
      constructor(callback) { observer = callback; }
      observe() { observerActive = true; }
      disconnect() { observerActive = false; }
    },
    setTimeout: schedule,
    clearTimeout(id) { jobs.delete(id); },
    Date: { now: () => now },
  });
  assert.ok(style, 'bootstrap installs splash style state');
  const hidden = () => style.textContent.includes('display:none!important');
  const initiallyHidden = hidden();
  if (hasSplash && mountDelay > 0) schedule(() => { splashMounted = true; if (observerActive) observer(); }, mountDelay);
  return { initiallyHidden, hidden, advance, writes, redirect: () => redirect, history: () => replacedHistory,
    creditHidden: () => style.textContent.includes('visibility:hidden!important'), };
}
for (const [label, options, cookieKey] of [
  ['Hamilton first visit', {}, 'yat_splash_seen'],
  ['New school after visiting another', { hostname: 'perry.az.yatstats.com' }, 'yat_splash_seen'],
  ['Preview school', { hostname: 'preview.vercel.app', pathname: '/5004' }, 'yat_splash_seen_5004'],
  ['Other preview school', { hostname: 'preview.vercel.app', pathname: '/5005', cookie: 'yat_splash_seen_5004=1' }, 'yat_splash_seen_5005'],
  ['Reduced motion', { reducedMotion: true }, 'yat_splash_seen'],
]) {
  const v = splashVisit(options);
  assert.equal(v.initiallyHidden, false, label + ' opens');
  assert.equal(v.writes.length, 1, label + ' marks a genuine visit once');
  assert.ok(v.writes[0].startsWith(cookieKey + '=1;path=/;max-age=2592000;'), '30-day school-only cookie');
  assert.doesNotMatch(v.writes[0], /domain=/i, 'no platform-wide suppression');
  v.advance(5300);
  assert.equal(v.hidden(), false, 'sponsor has time to display');
  v.advance(1000);
  assert.equal(v.hidden(), true, 'automatically enters gallery without page-ready signal');
  assert.equal(v.redirect(), undefined, 'ordinary school homepage must not reload');
}
for (const options of [
  { cookie: 'yat_splash_seen=1' },
  { cookie: 'yat_splash_seen=1', pathname: '/player/YAT123/name' },
  { hostname: 'preview.vercel.app', pathname: '/5004', cookie: 'yat_splash_seen_5004=1' },
  { search: '?join=1' },
  { search: '?teamSearch=42' },
  { search: '?search=1' },
]) {
  const v = splashVisit(options);
  assert.equal(v.initiallyHidden, true, 'returning or explicit search/signup navigation skips');
  assert.equal(v.writes.length, 0, 'ordinary navigation must not renew cookie');
}
const forced = splashVisit({ search: '?splash=1&view=active', cookie: 'yat_splash_seen=1' });
assert.equal(forced.initiallyHidden, false, 'explicit outreach link still replays');
forced.advance(6300);
assert.equal(forced.hidden(), true, 'forced outreach auto exits');
assert.equal(forced.history(), '/?view=active#sec-active', 'forced flag consumed so browsing does not replay it');
assert.equal(forced.writes.length, 0, 'explicit replay does not extend existing cookie');
for (const options of [{ hasSponsor: false }, { logoFails: true }, { logoDelay: 20000 }]) {
  const v = splashVisit(options);
  v.advance(4300);
  assert.equal(v.hidden(), true, 'missing/broken/slow logo cannot cause a nine-second blank splash');
}
const delayed = splashVisit({ mountDelay: 7000 });
delayed.advance(7000);
assert.equal(delayed.hidden(), false, 'actual streamed mount starts its own timer');
delayed.advance(6300);
assert.equal(delayed.hidden(), true, 'streamed splash automatically exits');
for (const [pathname, hostname, expected] of [
  ['/splash', 'hamilton.az.yatstats.com', '/?splash=done#sec-active'],
  ['/replay/5004', 'preview.vercel.app', '/5004?splash=done#sec-active'],
]) {
  const v = splashVisit({ pathname, hostname, cookie: 'yat_splash_seen=1' });
  v.advance(6300);
  assert.equal(v.redirect(), expected, 'standalone replay navigates automatically exactly once');
}
const handoff = splashVisit({ search: '?splash=done&view=active', hasSplash: false });
assert.equal(handoff.initiallyHidden, true, 'handoff prevents immediate second splash');
assert.equal(handoff.history(), '/?view=active#sec-active', 'consume only replay marker');
assert.equal(handoff.writes.length, 0, 'handoff does not renew cookie');
const corporate = splashVisit({ hostname: 'yatstats.com', hasSplash: false });
corporate.advance(12000);
assert.equal(corporate.redirect(), undefined, 'permanent corporate landing must not navigate');
assert.equal(corporate.writes.length, 0, 'corporate landing never sets school cookie');
assert.ok(!root.includes('location.reload()'), 'browser back/forward must not reload and replay');

// Evaluate the exact SSR decision, rather than just checking for cookie text.
const decisionStart = school.indexOf("  const forceSplash =");
const decisionEnd = school.indexOf("  const splashPartner =", decisionStart);
assert.ok(decisionStart >= 0 && decisionEnd > decisionStart, 'SSR splash decision must exist');
const decision = new Script(school.slice(decisionStart, decisionEnd) + '\nshowSplash');
function serverShows({ host = 'hamilton.az.yatstats.com', pathname = '/', hsid = '5004', search = '', force = false, join = false, team = false, global = false, cookie = '' } = {}) {
  return decision.runInNewContext({
    host, pathname, hsid, URLSearchParams, openJoin: join, teamSearch: team, globalSearch: global,
    headersList: new Map([['x-search', search], ['x-yat-force-splash', force ? '1' : ''], ['cookie', cookie]]),
  });
}
assert.equal(serverShows(), true, 'SSR first visit renders');
assert.equal(serverShows({ cookie: 'yat_splash_seen=1' }), false, 'SSR returning visit skips');
assert.equal(serverShows({ cookie: 'yat_seen=1' }), true, 'ignore old platform-wide cookie');
assert.equal(serverShows({ host: 'preview.vercel.app', pathname: '/5004', cookie: 'yat_splash_seen_5004=1' }), false, 'SSR preview return skips');
assert.equal(serverShows({ host: 'preview.vercel.app', pathname: '/5005', hsid: '5005', cookie: 'yat_splash_seen_5004=1' }), true, 'SSR another preview school opens');
assert.equal(serverShows({ search: '?splash=1', force: true, cookie: 'yat_splash_seen=1' }), true, 'SSR forced outreach opens');
assert.equal(serverShows({ search: '?splash=done', force: true }), false, 'SSR handoff skips just this navigation');
assert.equal(serverShows({ search: '?join=1', join: true }), false, 'JOIN bypasses the overlay');
assert.equal(serverShows({ pathname: '/player/YAT123/name' }), false, 'player links bypass opener');
assert.equal(serverShows({ team: true }), false, 'team search retains destination');
assert.equal(serverShows({ global: true }), false, 'global search retains destination');
assert.match(school, /showSplash \? \(await getSplashSponsor\(splashHsid\)/, 'look up one sponsor only on a real splash');
assert.match(school, /partner=\{splashPartner\}/, 'render selected sponsor server-side');
assert.doesNotMatch(splash, /fetch\('\/api\/splash-sponsor/, 'no browser-side second sponsor lookup');
assert.match(splash, /data-yat-has-sponsor=\{partner \? '1' : '0'\}/, 'SSR declares sponsor availability');
const middleware = readFileSync('src/middleware.ts', 'utf8');
assert.ok(middleware.includes("request.nextUrl.pathname === '/splash'"), 'middleware must force replay SSR');
assert.ok(!middleware.includes("    path === '/splash' ||"), 'replay must bypass expensive middleware school-host rewrite');
const dedicatedSplash = readFileSync('src/app/splash/page.tsx', 'utf8');
assert.ok(dedicatedSplash.includes('export default async function SplashReplayPage'), 'standalone replay route must exist');
const idReplay = readFileSync('src/app/replay/[hsid]/page.tsx', 'utf8');
assert.ok(idReplay.includes('getSchoolByHsid(hsid)'), 'replay by ID must not depend on hostname resolution');
assert.ok(dedicatedSplash.includes("getSchoolByUrl('https://' + host)"), 'replay must resolve school dynamically');
assert.ok(dedicatedSplash.includes("requestHeaders.get('x-yat-splash-school-host')"), 'replay must read forwarded canonical school host');
assert.ok(middleware.includes("requestHeaders.set('x-yat-splash-school-host', host)"), 'middleware must forward canonical school host');
console.log('[splash schools] 30-day suppression, automatic exit, slow/broken sponsor, streaming, JOIN and replay handoff verified');

const rotate = splash.match(/const ROTATE_SPLASH_PLAYERS = ("(?:\\.|[^"\\])*");/);
assert.ok(rotate, 'missing rotating splash player script');
new Script(runInNewContext(rotate[1]), { filename: 'ROTATE_SPLASH_PLAYERS' });

const css = templateBody(splash, 'SPLASH_CSS');
assert.ok(!css.includes('\\n#yatSplash'), 'splash CSS contains literal escaped newlines');
assert.ok(!/<\/div>\\n\s*<div/.test(splash), 'splash JSX contains accidental escaped newlines');
assert.match(css, /yat-splash-credit\{opacity:1;animation:yatSplashFadeIn \.5s ease 2\.2s both\}/, 'server-rendered sponsor reveal survives hydration');
// The duplicated foreground layer with a diagonal clip produced a visible
// straight seam across the field. It must not be reintroduced.
assert.doesNotMatch(css, /yat-splash-swoosh-foreground/, 'no duplicated splash foreground');
assert.doesNotMatch(splash, /className="yat-splash-swoosh-foreground"/, 'no diagonal foreground element');
assert.doesNotMatch(css, /mix-blend-mode:screen/, 'no lightened seam from overlay blending');
// Preserve the placement immediately before PR #568; do not change it
// as part of unrelated splash layout or imagery fixes.
assert.equal(css.split('splash-field-reference.webp').length - 1, 1, 'field background image rendered exactly once');
assert.match(root, /logo\.naturalWidth/, 'wait only for a loaded sponsor image');
// The caption is deliberately anchored low beside the player's feet rather
// than growing upward into a multi-line text column on phones.
assert.match(css, /yat-splash-player-caption\{[^}]*left:calc\(100% - 14px\);bottom:clamp\(12px,2\.1vh,28px\)/, 'desktop player caption stays low');
assert.match(css, /yat-splash-player-caption\{left:calc\(100% - 30px\);right:auto;bottom:clamp\(8px,1\.25vh,16px\)/, 'phone player caption matches approved lower-left reference');
assert.match(css, /yat-splash-player-caption-name\{font-weight:800;text-transform:uppercase/, 'player name stays small and uppercase');
assert.match(css, /yatSplashNameFlash \.75s ease-out 1\.4s/, 'name glint follows YAT wordmark glint');
assert.match(css, /@keyframes yatSplashNameFlash/, 'caption glint keyframes exist');
assert.match(splash, /function fitCaption\(caption\)/, 'long team names fit without clipping');

// A player selected while the school roster streams must NOT disappear when
// React restores server-authored classes during hydration. This is essential
// on schools without a preconfigured featured-player roster.
assert.match(css, /yat-splash-player\{[^}]*opacity:1;pointer-events:none/, 'player wrapper must stay visible even if hydration resets is-visible class');
assert.match(css, /yat-splash-player \.yat-splash-player-caption-name\{animation:yatSplashNameFlash/, 'name flash must not depend on hydration-prone is-visible class');
assert.doesNotMatch(css, /yat-splash-player\{[^}]*opacity:0/, 'never hide selected cutout behind hydration-controlled class');

// On Chrome Android an image with no src may draw an outlined empty box, even
// with alt="". Keep the loaded cutout visible, but never display its empty
// placeholder while a school is waiting for its first verified player image.
assert.match(css, /yat-splash-player img:not\(\[src\]\)/, 'hide empty player image elements on splash');
assert.match(css, /yat-splash-player img\[src=""\]/, 'hide empty src player images');
assert.ok(splash.includes("picture.addEventListener('error'"), 'hide cutout if a previously valid image fails to render');
assert.ok(splash.includes("picture.removeAttribute('src')"), 'clear failed image src to avoid broken image rectangle');

// Player profiles do not render InteractionStrip, so these independent,
// school-wide queries must not block navigation from Favorites.
assert.match(school, /const isProfileRoute = /, 'profile route fast-path must be scoped to player pages');
assert.match(school, /isProfileRoute\s*\? Promise\.resolve\(\[\] as string\[\]\)/, 'avoid season coverage query on profiles');
assert.match(school, /isProfileRoute\s*\? Promise\.resolve\(\{ playerIds:/, 'avoid current-year summary query on profiles');
assert.match(school, /teamSeasonResults = !isProfileRoute &&/, 'avoid team-season query on profiles');
assert.match(school, /\[stripFrontImageMap, stripHeadshotMap\] = isProfileRoute/, 'avoid unused two gallery image queries on profiles');
assert.match(school, /stripPlayers = \(isProfileRoute \? \[\] : allStripRows\)/, 'do not serialize gallery images on profiles');

assert.match(css, /yat-splash-player\{[^}]*left:26%;bottom:3px;/, 'desktop player position restored to pre-568 baseline');
assert.match(css, /@media\(max-width:600px\)\{#yatSplash \.yat-splash-player\{left:22%;bottom:3px;/, 'mobile player position restored to pre-568 baseline');
assert.ok(root.includes("hardTimer=setTimeout(finish,6000)"), 'independent six-second hard watchdog starts on actual splash mount');
assert.ok(root.includes("addEventListener('DOMContentLoaded'"), 'automatic mount cannot wait for slow third-party images');
assert.match(root, /elapsed>=3200/, 'cap time waiting on an unavailable sponsor');
assert.match(root, /logoAt\?Math.max\(mounted\+5500,logoAt\+2200\)/, 'preserve normal sponsor read time');
assert.ok(!root.includes('sponsorTimer='), 'sponsor timer must start from actual splash mount');
assert.match(school, /splashRosterJson/);
assert.match(school, /sortActivePlayers\(\[\.\.\.activeAlumniRows\]\)/, 'splash candidates must follow the Active Alumni gallery sort');
assert.match(school, /featuredSplashIds\.length : 4/, 'non-curated schools must use at most four candidates');
assert.match(school, /const splashOtherIds: string\[\] = \[\]/, 'no full-roster image-probing fallback');
assert.match(school, /missingSplashDetails\.delete\(id\)/, 'send only curated caption data');
const featured = JSON.parse(readFileSync('src/config/splash-featured-players.json', 'utf8'));
assert.deepEqual(featured['5004'].ids, ['320111','317316','180827','213884','225132','233197','284749','YAT000067'], 'Hamilton curated list must stay exactly eight');
assert.ok(featured['5004'].confirmedCutouts.every(id => featured['5004'].ids.includes(id)), 'verified cutouts must be inside approved pool');
assert.ok(featured['5004'].confirmedCutouts.includes('YAT000067'), 'preserve working Ben Ball cutout as fast fallback');

assert.deepEqual(Object.keys(featured['5004'].details).sort(), featured['5004'].ids.slice().sort(), 'all featured players require captions');
assert.equal(featured['5004'].details['YAT000067'].name, 'Ben Ball', 'known-good cutout name');
assert.equal(featured['5004'].details['YAT000067'].team, 'University of Arizona', 'known-good cutout school');
assert.match(splash, /data-featured-details=\{JSON\.stringify\(featuredPlayerDetails\)\}/, 'first-paint captions in server markup');
assert.match(splash, /className="yat-splash-player-caption-name">\{initialPlayerDetails\.name\}/, 'server-render initial player name');
assert.match(splash, /className="yat-splash-player-caption-team">\{initialPlayerDetails\.team\}/, 'server-render initial player team');
assert.match(school, /featuredPlayerDetails=\{splashOverride\?\.details \?\? \{\}\}/, 'use reusable data-driven school caption schema');

assert.match(splash, /data-featured-ids=\{featuredPlayerIds\.join/, 'render approved IDs before DB roster loads');
assert.match(splash, /data-confirmed-ids=\{confirmedCutoutIds\.join/, 'render confirmed cutout IDs before DB roster loads');
assert.match(splash, /className="yat-splash-player"/, 'player wrapper has a stable hydration-safe class');
assert.match(splash, /src=\{undefined\}/, 'do not pre-render a fixed cutout before per-school rotation');
assert.match(splash, /if\(staticIds\.length\)begin\(staticIds,staticConfirmed\)/, 'start curated splash image loading immediately');
assert.match(school, /window\.__yatSplashRoster=/, 'save streamed roster event to prevent missed listeners');
assert.match(school, /featuredPlayerIds=\{splashOverride\?\.ids \?\? \[\]\}/, 'pass generic school configuration to shared splash');

assert.match(selection, /WHERE s\.hsid = \$1/);

// The database stores the eligible pool but must NOT cache the chosen logo.
// Each real splash load selects independently, within the same priority tier.
assert.match(selection, /eligibleSponsorPool = unstable_cache/, 'cache sponsor inventory, not a single chosen logo');
assert.match(selection, /function selectSplashSponsor\(/, 'select a brand for each eligible splash request');
assert.match(selection, /Math\.random/, 'choose independently for each fan');
assert.match(selection, /seen\.add\(String\(row\.id\)\)/, 'one brand with multiple campaigns gets one vote');
assert.match(selection, /highest = Math\.max/, 'do not rotate lower-priority tiers with premium entitlements');
assert.match(selection, /sponsor_order_id IS NULL OR EXISTS/, 'exclude linked unpaid orders');
assert.match(route, /Cache-Control': 'private, no-store'/, 'do not edge-cache a random sponsor selection');
assert.match(route, /await getAssignedSplashSponsor\(hsid\)/, 'API shares server selection');
assert.match(selection, /getAssignedSplashSponsor\(hsid\),/, 'SSR shares server selection');
assert.doesNotMatch(route, /s-maxage=120/, 'edge cache must never pin one logo for two minutes');

assert.match(sql, /REFERENCES public\.sponsor_orders\(id\)/);
assert.match(sql, /v_school_splash_sponsor_assignments/);
// Protect the previously approved Alumni News preview from being silently
// replaced by an older layout when a separate feature branch is deployed.
const newsGallery = readFileSync('src/components/yatstats/NewsGallery.tsx', 'utf8');
const newsRails = readFileSync('src/components/yatstats/DrawerRailController.tsx', 'utf8');
const newsStyles = readFileSync('src/components/yatstats/YatStyles.tsx', 'utf8');
const newsRoute = readFileSync('src/app/api/news/[hsid]/route.ts', 'utf8');
const newsImages = readFileSync('src/lib/playerImage.ts', 'utf8');
assert.match(newsGallery, /container:yp-news \/ inline-size/, 'preserve container-aware Alumni News layout');
assert.match(newsGallery, /@container yp-news \(max-width:840px\)/, 'preserve responsive Alumni News sponsor tower');
assert.match(newsRails, /\(hover: none\) and \(pointer: coarse\)/, 'preserve touch-device drawer-width fix');
assert.match(newsStyles, /@media\(max-width:779px\)/, 'preserve mobile full-width rows');
assert.match(newsRoute, /chooseNewsDisplayImage/, 'preserve verified Alumni News image selection in API');
assert.match(newsImages, /export function chooseNewsDisplayImage/, 'preserve shared news image verification');
console.log('[news preview] article imagery and responsive mobile layout baseline verified');

console.log('[splash sponsors] inline JS syntax, reveal timing, CSS and DB mapping verified');

assert.ok(splash.includes("yat_splash_rotation_v2_"), 'per-school rotation deck persists across visits');
assert.ok(!splash.includes('<p className="yat-splash-partner-name">'), 'sponsor file-name caption must stay hidden');
