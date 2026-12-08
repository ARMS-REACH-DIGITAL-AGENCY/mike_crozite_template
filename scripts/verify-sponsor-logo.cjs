// Sponsor Logo upload (Pete, Dec 8 2026): guard the rules of the feature.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const read = p => fs.readFileSync(p, 'utf8');

// Helpers: key format, never enlarge, keep proportions.
const src = read('src/lib/sponsorLogos.ts');
const mod = { exports: {} };
new Function('module', 'exports', ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText)(mod, mod.exports);
const L = mod.exports;
const key = L.sponsorLogoKey('SPR000034', new Date('2026-12-08T15:30:00.123Z'), '1a2b3c4d');
assert.equal(key, 'sponsor-logos/SPR000034/logo-20261208T153000Z-1a2b3c4d.png');
assert.ok(L.isSponsorLogoKey(key));
assert.ok(!L.isSponsorLogoKey('sponsor-demos/abc/front.webp'));
assert.throws(() => L.sponsorLogoKey('SPR34', new Date(), '1a2b3c4d'));
assert.equal(L.sprId('SPR000032'), 'SPR000032');
assert.equal(L.sprId('32'), '');
assert.deepEqual(L.logoSize(300, 298), { width: 300, height: 298 });
assert.deepEqual(L.logoSize(3200, 1600), { width: 1600, height: 800 });

// The S3 writer and the database agree on the key format.
const server = read('src/lib/contributeServer.ts');
const migration = read('migrations/20261208_sponsor_logo_library.sql');
assert.ok(server.includes("sponsor-logos\\/SPR\\d{6}\\/logo-\\d{8}T\\d{6}Z-[a-f0-9]{8}\\.png$"));
assert.ok(migration.includes("'^sponsor-logos/SPR[0-9]{6}/logo-[0-9]{8}T[0-9]{6}Z-[a-f0-9]{8}\\.png$'"));

// Route: admin before any upload; never writes flip cards or sponsors.
const route = read('src/app/api/contribute/sponsor-logo/route.ts');
assert.ok(route.indexOf("if (!isSponsorDemoAdmin(who) || !who)") < route.indexOf('await req.formData()'), 'Authorization must precede upload');
assert.doesNotMatch(route, /(INSERT INTO|UPDATE|DELETE FROM)\s+public\.(sponsor_gallery_cards|sponsor_gallery_demos)/);
assert.doesNotMatch(route, /DELETE FROM\s+public\.(school_splash_sponsorships|sponsor_brands)/, 'Removing a school cancels it; nothing is deleted');
// Splash schools (Pete, Dec 8 2026): only this sponsor's own rows; added = takes turns.
const writes = route.match(/(INSERT INTO|UPDATE)\s+public\.school_splash_sponsorships[^`'"]*/g) || [];
assert.equal(writes.length, 2, 'One add and one remove');
assert.match(route, /UPDATE public\.school_splash_sponsorships a SET status='cancelled'[\s\S]+?b\.external_partner_id=\$1 AND a\.hsid=\$2 AND a\.status='active'/);
assert.match(route, /const PRIORITY = 100;/, 'Equal priority with the existing assignments: rotation, not replacement');
assert.match(route, /INSERT INTO public\.school_splash_sponsorships \(hsid,sponsor_id,status,priority,source\) VALUES \(\$1,\$2::bigint,'active',\$3,'sponsor-logo-form'\)/);
assert.match(route, /if \(!brandId\) return 'no-logo'/, 'A school needs a logo first');
assert.match(route, /UPDATE public\.sponsor_brands SET logo_url=\$2, updated_at=now\(\) WHERE external_partner_id=\$1 AND is_active/);
assert.match(route, /const brand = splash/, 'Splash logo changes only when the box is ticked');
assert.match(route, /withoutEnlargement: true/);
assert.match(route, /fit: 'inside'/);
assert.match(route, /\.png\(/);
assert.match(route, /revalidateTag\(SPONSOR_LOGO_TAG/);
assert.doesNotMatch(migration, /school_splash_sponsorships/);

// The splash lookup is refreshed by that tag; its selection logic is unchanged.
const splash = read('src/app/api/splash-sponsor/[hsid]/route.ts');
assert.match(splash, /tags: \[SPONSOR_LOGO_TAG\]/);
assert.match(splash, /revalidate: 120/);

// Photo Contribution shows the option to sponsor admins only.
const flow = read('src/components/yatstats/ContributePhotoFlow.tsx');
assert.match(flow, /t\.id === 'other_photo' && sponsorAllowed && <label[^\n]+SPONSOR LOGO/);
assert.match(flow, /sponsorLogoMode && sponsorAllowed/);
const form = read('src/components/yatstats/SponsorLogoForm.tsx');
assert.match(form, /Use on Splash Screen/);
assert.match(form, /<ContributeSearch mode="school" onSchool=/);
assert.match(form, /schoolChange\('remove-school'/);
assert.match(flow, /<SponsorLogoForm initialFile=\{file\} hubSchool=\{hubSchool\}\/>/);
assert.match(form, /Preview on the splash background/);
console.log('sponsor logo: ok');
