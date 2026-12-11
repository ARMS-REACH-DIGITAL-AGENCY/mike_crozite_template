// Regression guard for the Golden Line memories identity/PII fix.
// Read-only checks against source text; no live database is touched.
//
// What broke before: /api/player-moments (GET/POST) and its /[id]/comments
// and /[id]/react routes trusted the plain-JSON "yat-platform-session"
// cookie for who's signed in - a value the browser can edit to claim any
// uid, name or email - and the GET handler returned every contributor's
// email/phone/uid to any visitor, not just the owner. This guards against
// either regressing back in.
const assert = require('node:assert/strict');
const fs = require('node:fs');

const read = (path) => fs.readFileSync(path, 'utf8');

const routeFiles = [
  'src/app/api/player-moments/route.ts',
  'src/app/api/player-moments/[id]/comments/route.ts',
  'src/app/api/player-moments/[id]/react/route.ts',
];

for (const path of routeFiles) {
  const code = read(path);
  assert.match(code, /identifyFan\(req\)/, `${path} must authenticate with the verified identifyFan() helper`);
  assert.doesNotMatch(code, /cookies\.get\(["']yat-platform-session["']\)/, `${path} must not read the forgeable plain-JSON session cookie for identity`);
  assert.doesNotMatch(code, /getSession\(|getMomentSession\(/, `${path} must not use a cookie-trusting session getter`);
}

const social = read('src/lib/playerMomentSocial.ts');
assert.doesNotMatch(social, /getMomentSession|YatMomentSession/, 'playerMomentSocial.ts must not export the forgeable cookie session reader anymore');

const route = read('src/app/api/player-moments/route.ts');
assert.match(route, /publicReturningSql/, 'GET must use a PII-masked column list');
assert.match(route, /case when m\.contributor_firebase_uid = \$2 then contributor_email else null end/, 'contributor_email must be masked for non-owners');
assert.match(route, /case when m\.contributor_firebase_uid = \$2 then contributor_phone else null end/, 'contributor_phone must be masked for non-owners');
assert.match(route, /case when m\.contributor_firebase_uid = \$2 then contributor_firebase_uid else null end/, 'contributor_firebase_uid must be masked for non-owners');
assert.match(route, /select \$\{publicReturningSql\}/, 'the GET query must select the masked column list, not the raw owner-only one');

// The Firebase ID token has to actually reach these routes from the
// browser, including the cross-site iframe demo where the Lax auth-pass
// cookie set by /api/auth/login is dropped - identifyFan() can't fall back
// to a cookie that never arrives. Every client call site must send it.
const clientCallSites = [
  { path: 'src/components/yatstats/GoldenLineUploadPanel.tsx', label: 'the Golden Line upload panel' },
  { path: 'src/components/yatstats/ProfilePageEnhancer.tsx', label: 'the legacy profile-page upload form' },
  { path: 'src/components/yatstats/ZoomableCareerTimeline.tsx', label: 'the career timeline react/comment buttons' },
];
for (const { path, label } of clientCallSites) {
  const code = read(path);
  assert.match(code, /getIdToken\(\)/, `${label} (${path}) must fetch a Firebase ID token for its player-moments request(s)`);
  assert.match(code, /x-firebase-token/, `${label} (${path}) must send the Firebase ID token as x-firebase-token`);
}

console.log('PASS player-moments identity is verified (not cookie-trusted) and contributor PII is owner-only');
