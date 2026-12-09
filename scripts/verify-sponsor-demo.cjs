const assert = require('node:assert/strict');
const fs = require('node:fs');
const read = p => fs.readFileSync(p, 'utf8');
const auth = read('src/lib/sponsorDemoServer.ts');
const route = read('src/app/api/contribute/sponsor-demo/route.ts');
const drawer = read('src/components/yatstats/ContributeDrawer.tsx');
const card = read('src/components/yatstats/SponsorFlipCard.tsx');
const page = read('src/app/[hsid]/page.tsx');
assert.match(auth, /role\.role === 'publisher' && role\.hsid === null && role\.playerid === null/);
assert.match(auth, /'SPR' \+ String\(id\)\.padStart\(6, '0'\)/);
assert.ok(route.indexOf('if (!isSponsorDemoAdmin(who)') < route.indexOf('await req.formData()'), 'Authorization must precede mutation or upload');
const photoFlow=read('src/components/yatstats/ContributePhotoFlow.tsx');
assert.match(drawer,/sponsorAllowed=\{sponsorAllowed\}/);
assert.match(photoFlow,/t\.id === 'other_photo' && sponsorAllowed && hubSchool/);
assert.match(photoFlow,/SPONSOR FLIP CARD/);
assert.match(photoFlow,/sponsorMode && sponsorAllowed && hubSchool/);
assert.doesNotMatch(drawer,/sponsorAllowed && <button[^>]+type="button"/);
assert.match(card, /sponsor\.demo \? 'DEMO' : 'FOUNDING PARTNER'/);
assert.match(page, /sponsorCardsFor\(String\(resolvedHsid\), section\)/);
assert.match(page, /card\.sections\.includes\(section\)/);
assert.match(auth, /public\.mlb_sponsor_mascots/);
assert.match(auth, /public\.team_schedules/);
assert.match(auth, /public\.flip_card_front_stage/);
assert.match(card, /sponsor\.mlb \? <MlbSponsorCardFront/);
assert.match(read('src/components/yatstats/MlbSponsorCardFront.tsx'), /FLIP FOR TICKETS/);
assert.match(page, /getSponsorDemoForSchool\(String\(resolvedHsid\)\)/);
assert.doesNotMatch(route, /INSERT INTO (public\.)?(yat_registry|player_hsids|sponsor_orders)/i);
assert.match(read('migrations/20261202_sponsor_gallery_demos.sql'), /ON public\.sponsor_gallery_demos\(hsid\) WHERE active/);
console.log('PASS school-scoped admin sponsor demo source guards');

const mlbBack = read('src/components/yatstats/SponsorMlbCardBack.tsx');
assert.match(mlbBack,/renderPlayerRows\(roster\[level\]/);
assert.match(mlbBack,/NEXT GAME/);
assert.match(mlbBack,/next\?\.springTraining\?'Spring Training'/);
assert.match(mlbBack,/payload\?\.affiliates\?\.\[level\]/);
assert.match(mlbBack,/affiliate\?\.destinationUrl/);
assert.match(mlbBack,/setSelectedAffiliate\(null\);setLevel\(tab\)/);
const sponsorRoster=read('src/lib/mlbSponsorRoster.ts');
assert.match(sponsorRoster,/game_type IN \('S','R','E'\)/);
assert.match(sponsorRoster,/https:\/\/www\.mlb\.com\/dbacks\/schedule\//);
assert.match(sponsorRoster,/https:\/\/www\.milb\.com\/reno\/tickets/);
assert.doesNotMatch(sponsorRoster,/nextHomestand\(/);
assert.match(sponsorRoster,/VIEW SCHEDULE/);
assert.match(mlbBack,/SPONSOR_ROSTER_LEVELS\.map/);
assert.match(card,/sponsor\.mlb \? <SponsorMlbCardBack/);
assert.match(read('src/lib/mlbSponsorRoster.ts'),/public\.mlb_sponsor_mascots/);
assert.doesNotMatch(read('src/lib/mlbSponsorRoster.ts'),/\b(?:INSERT INTO|UPDATE public\.|DELETE FROM)\b/i);

assert.doesNotMatch(read('src/components/yatstats/MlbSponsorCardFront.tsx'), /^\s*\.yat-front-/m, 'Sponsor CSS must not change player faces');

assert.match(sponsorRoster,/logoUrl:sponsorArtwork\('team',row\.teamid\)/);
assert.match(sponsorRoster,/crestUrl:sponsorArtwork\('school',row\.hsid\)/);
const sponsorArt=read('src/app/api/sponsors/artwork/route.ts');
assert.match(sponsorArt,/yatstats\/YaTi\.png/);
assert.match(sponsorArt,/new NextResponse\(data,/);
assert.doesNotMatch(sponsorArt,/searchParams\.get\('url'\)/);
assert.match(mlbBack,/left:36\.8%;top:23\.5%/);
assert.match(mlbBack,/left:1\.8%;bottom:3%/);
assert.match(mlbBack,/right:2\.3%;top:5\.1%/);
assert.match(mlbBack,/object-position:right top;filter:invert\(1\)/);
assert.match(mlbBack,/right:0;top:21%;width:27%/);
assert.match(mlbBack,/\/img\/yati-placeholders\/yati-running-field\.webp/);
assert.ok(fs.existsSync('public/img/yati-placeholders/yati-running-field.webp'),'Existing user-approved mascot asset');
assert.match(mlbBack,/yatstats\/yslogo\.png/);
assert.match(mlbBack,/flex:1 1 0%;height:0;min-height:0;overflow-x:hidden;overflow-y:auto/);
assert.match(mlbBack,/onTouchMove=\{e=>e\.stopPropagation\(\)\}/);
const sponsorFront=read('src/components/yatstats/MlbSponsorCardFront.tsx');
assert.match(sponsorFront,/yat-sponsor-org-spacer/);
assert.doesNotMatch(sponsorFront,/font-size:clamp\(15px,10cqi,40px\)/);
assert.doesNotMatch(mlbBack,/yati-standing-hips/);
assert.match(sponsorRoster,/g\.game_time_utc/);
assert.match(mlbBack,/game\.timeLine/);
assert.match(mlbBack,/affiliate\?\.logoUrl/);
assert.match(mlbBack,/SponsorBallparkBackdrop scene=/);
assert.match(auth,/schoolTimeZone: row\.school_timezone/);
const display=read('src/lib/sponsorGameDisplay.ts');
assert.match(display,/timeZoneName:'short'/);
assert.match(display,/hour>=6&&hour<17\?'day':'night'/);
assert.match(read('src/components/yatstats/SponsorBallparkBackdrop.tsx'),/useId\(\)/);

assert.match(auth,/d\.mlb_team_id=s\.preferred_mlb_team_id/);
assert.match(auth,/logoUrl: '\/api\/sponsors\/artwork\?kind=team&id=' \+ logoId/);
assert.match(card,/data-sponsor-team-logo=\{sponsor\.mlb\?\.logoUrl\}/);
assert.match(card,/data-sponsor-mlb-team-id=\{sponsor\.mlb\?\.teamId\}/);
const rail=read('src/components/yatstats/Row3MirrorGuard.tsx');
assert.match(rail,/syncSponsorSlot\(stripInner, sectionKey, visibleCards\)/);
assert.match(rail,/wrapper\?\.dataset\.sponsorTeamLogo/);
assert.match(rail,/alignPlayerBelowRow3\(target\)/);
assert.match(rail,/preceding - 1/);
assert.match(read('src/components/yatstats/SponsorCardPlacer.tsx'),/items\[lastPro \+ 1\]/);
assert.match(mlbBack,/level==='MLB'\?sponsor\.mlb\?\.logoUrl/);
console.log('PASS database-linked MLB sponsor and independent Row 3 navigation guards');

// The website role can read published artwork only, not private admin columns.
assert.doesNotMatch(auth,/SELECT\s+(?:d\.)?\*\s+FROM public\.sponsor_gallery_demos/i);
assert.match(auth,/SELECT d\.id, d\.sponsor_name, d\.message, d\.destination_url,\s+d\.front_key, d\.back_key, d\.mlb_team_id\s+FROM public\.sponsor_gallery_demos d/);
console.log('PASS sponsor lookup uses published columns only');

// Every MLB and full-season MiLB club has its own published ticket link.
const sponsorTicketSource = require('node:fs').readFileSync(require('node:path').join(process.cwd(),'src/lib/mlbSponsorRoster.ts'),'utf8');
const fullSeasonTicketIds = [...sponsorTicketSource.matchAll(/\b(\d+):\{url:'https:\/\/www\.(?:mlb|milb)\.com\/[^/]+\/tickets',label:'BUY TICKETS'\}/g)].map(m=>m[1]);
if(fullSeasonTicketIds.length!==150 || new Set(fullSeasonTicketIds).size!==150) throw new Error('Expected 150 unique official professional club ticket destinations');
console.log('PASS 150 unique official ticket destinations');

// Staged MLB artwork must never be visible on a production deployment.
assert.match(auth,/const includeStagedMlb = process\.env\.VERCEL_ENV === 'preview'/);
assert.ok(auth.includes("d.active OR ($2::boolean AND d.mlb_team_id IS NOT NULL AND d.front_key LIKE 'sponsor-demos/mlb/%')"));
assert.ok(auth.includes("[hsid, includeStagedMlb, localOnly]"));
assert.ok(auth.includes("includeStagedMlb ? 'preview' : 'published'"));
console.log('PASS staged MLB artwork preview-only guard');

// The owner-approved defaults are exclusive unless an administrator explicitly adds a card. The existing gallery
// table, including its legacy SPR identity, is authoritative for overrides.
assert.match(auth, /FROM public\.sponsor_gallery_cards/);
assert.match(auth, /sponsorDemoId\(row\.legacy_demo_id\)/);
assert.match(auth, /ORDER BY \(hsid IS NULL\), gallery, id/);
assert.ok(page.indexOf('const sponsorSelection =') < page.indexOf('const [activeRosterResult'));
assert.ok(page.includes('eager={Boolean(card.mlb) || at < 4}'));
assert.doesNotMatch(sponsorFront, /yat-sponsor-badge|['"]DEMO['"]/);
assert.match(read('src/lib/sponsorFlipCards.ts'), /id: 'payroll-impact-2026',[\s\S]*?sections: \['current'\]/);
const selection = page.match(/const withDemo = \(section: SponsorSection\) => \{([\s\S]*?)\n  \};/);
assert.ok(selection, 'Gallery selection function must exist');
const select = new Function('section', 'sponsorCardsFor', 'resolvedHsid', 'schoolSponsorDemo', 'galleryAssignments', selection[1].replace(/ as const/g,''));
const payroll = {id:'payroll-impact-2026', sections:['current']};
const mccabe = {id:'SPR000002', sections:['alltime']};
const noErrors = {id:'NO_ERRORS_FIXTURE', sections:['alltime'],schoolIds:'*'};
const mlb = {id:'SPR000001', mlb:{teamId:109}, sections:['active']};
const choose = (section, mlbCard, assignments, partners=[payroll]) => select(section, (_hsid,s)=>partners.filter(c=>c.sections.includes(s)), '1450', mlbCard, assignments).map(card=>card.id);
assert.deepEqual(choose('active', mlb, [mccabe,noErrors]), [mlb.id]);
assert.deepEqual(choose('alltime', mlb, [mccabe,noErrors]), [mccabe.id]);
assert.deepEqual(choose('current', mlb, [mccabe,noErrors]), [payroll.id]);
assert.deepEqual(choose('alltime', mlb, [noErrors]), [noErrors.id]);
assert.deepEqual(choose('active', mlb, [noErrors]), [mlb.id]);
assert.deepEqual(choose('alltime', mlb, []), []);
assert.deepEqual(choose('active', null, [mccabe]), []);
assert.deepEqual(choose('current', mlb, [], []), []);
console.log('PASS exclusive gallery defaults and Corona del Sol All-Time override; canonical SPR IDs preserved');

const extra={id:'SPR000032',sections:['active'],placement:'add',schoolIds:['1450']};
const replaceMlb={id:'SPR000033',sections:['active'],placement:'replace',schoolIds:['1450']};
assert.deepEqual(choose('active',mlb,[extra]),[mlb.id,extra.id]);
assert.deepEqual(choose('active',mlb,[replaceMlb,extra]),[replaceMlb.id,extra.id]);
assert.deepEqual(choose('active',mlb,[{...extra,id:mlb.id}]),[mlb.id]);
const manager=read('src/components/yatstats/SponsorDemoForm.tsx');
assert.match(manager,/Edit Existing Sponsor/);
assert.match(manager,/Replace default sponsor/);
assert.match(manager,/Add as additional sponsor/);
assert.match(manager,/Update Sponsor/);
assert.match(manager,/Publish Sponsor/);
assert.doesNotMatch(manager,/I approve this proof|Review both sides and assignments|Approve & test submission|Proof validated/);
assert.match(route,/UPDATE public\.sponsor_gallery_demos SET sponsor_name/);
assert.match(route,/WHERE id=\$1::bigint AND active AND mlb_team_id IS NULL/);
assert.match(route,/VERCEL_ENV==='preview'/);
assert.doesNotMatch(route,/form\.get\('approved'\)|dryRun/);
assert.ok(route.indexOf('if(!(await canWrite()))')<route.indexOf('await storeSponsorDemoArt('),'Non-live environments cannot write artwork or records');
assert.doesNotMatch(route,/UPDATE public\.sponsor_gallery_demos SET active=false/);
assert.match(read('migrations/20261206_sponsor_manager_assignments.sql'),/sponsor_gallery_cards_one_active_assignment/);
assert.doesNotMatch(read('migrations/20261206_sponsor_manager_assignments.sql'),/CREATE TABLE/i);
console.log('PASS explicit add/replace, existing identity edit and proof-only preview guards');

const prepare=read('src/lib/prepareSponsorImage.ts');
assert.match(prepare,/WEBP/);
assert.match(prepare,/canvas\.toBlob/);
assert.match(manager,/prepareSponsorImage\(file\)/);
assert.match(manager,/uploadBlocked/);
assert.match(manager,/Baseball card text/);
assert.match(manager,/Position \/ status/);
assert.doesNotMatch(manager,/dryRun|Preview submission validated/);
assert.match(route,/action==='edit-artwork'/);
assert.match(route,/SET front_key=\$2,back_key=\$3 WHERE id=\$1::bigint/);
assert.match(route,/CASE WHEN \$4 THEN \$2 ELSE front_key END/);
console.log('PASS actual file normalization, front-only editing and safe preview submit guards');

// Creator artwork receives the standard frame even when no text overlay is configured.
const creatorFace=read('src/components/yatstats/SponsorArtworkFace.tsx');
assert.match(card,/brandFrame=\{Boolean\(sponsor\.creator\)\}/);
assert.match(creatorFace,/\(overlay\|\|brandFrame\)&&<>/);
assert.match(creatorFace,/\{overlay&&<div className="yat-shade"\/>\}/,'Frame-only creator artwork must not be darkened');
assert.match(creatorFace,/yat-front-print-frame/);
assert.match(creatorFace,/yatstats-logo-stacked-white\.svg/);

assert.match(creatorFace,/const creatorFront=brandFrame&&side==='front'/);
assert.match(creatorFace,/className="yat-creator-white-frame"[^\n]*zIndex:5/,'White frame must be above the artwork');
assert.match(creatorFace,/<path d="M 105 0 H 500 V 700 H 0 V 64" fill="none" stroke="#fff" strokeWidth="1.5" vectorEffect="non-scaling-stroke"\/>/,'Opaque white frame, not a translucent background gradient');
assert.match(creatorFace,/\.yat-creator-front-framed \.yat-sponsor-design-image\{z-index:0\}/);
assert.match(creatorFace,/yat-creator-frame-logo/);
