// Pete (Nov 30 2026): one email, one fan account, one home hub. A second account on an email that
// already has one (e.g. joining again on another school's hub) is refused, so a Fan can't collect
// several home hubs for free. An account keeps its own email; accounts that already share one are
// not locked out.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const vm = require('node:vm');

// user_profiles in memory, enough for the guard's three reads.
const rows = [
  { firebase_uid: 'hamilton-fan', email: 'Fan@Example.com ', home_hsid: '5004', home_school_name: 'Hamilton — Chandler, AZ', created_at: 1 },
];
const query = async (sql, params) => {
  if (/SELECT lower\(btrim\(email\)\) AS email FROM user_profiles WHERE firebase_uid = \$1/.test(sql)) {
    return { rows: rows.filter(r => r.firebase_uid === params[0]).map(r => ({ email: r.email.trim().toLowerCase() })) };
  }
  if (/WHERE lower\(btrim\(email\)\) = \$1 AND firebase_uid <> \$2/.test(sql)) {
    return { rows: rows.filter(r => r.email.trim().toLowerCase() === params[0] && r.firebase_uid !== params[1]) };
  }
  if (/SELECT 1 FROM user_profiles WHERE firebase_uid = \$1/.test(sql)) return { rows: rows.filter(r => r.firebase_uid === params[0]).map(() => ({ 1: 1 })) };
  if (/INSERT INTO user_profiles/.test(sql)) { writes.push(params); return { rows: [{ firebase_uid: params[0], email: params[1] }] }; }
  throw new Error('unexpected SQL: ' + sql.slice(0, 80));
};
let writes = [];
const file = path.resolve(__dirname, '../src/lib/userProfile.ts');
const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021 } }).outputText;
const mod = { exports: {} };
vm.runInNewContext(js, { exports: mod.exports, require: (id) => (id === '@/lib/db' ? { query } : {}), console: { ...console, error: () => {} } }, { filename: 'userProfile.js' });
const { upsertUserProfile, activateSuperfan, EmailInUseError } = mod.exports;

(async () => {
  // A new account on the same email (any case or spacing) from another hub: refused, nothing written.
  writes = [];
  await assert.rejects(upsertUserProfile('second-account', { email: ' fan@EXAMPLE.com', home_hsid: '1450', plan: 'fan' }),
    (e) => e instanceof EmailInUseError && e.status === 409 && e.homeHsid === '5004');
  assert.equal(writes.length, 0, 'the second account is never written');
  // The account that owns the email signs in as before.
  await upsertUserProfile('hamilton-fan', { email: 'fan@example.com' });
  assert.equal(writes.length, 1);
  // A new email nobody holds: allowed.
  await upsertUserProfile('new-fan', { email: 'someone.new@example.com', home_hsid: '1450', plan: 'fan' });
  assert.equal(writes.length, 2);
  // Stripe: a payment for the account that holds the email activates it.
  writes = [];
  await activateSuperfan('hamilton-fan', 'cus_1', 'sub_1', 'fan@example.com');
  assert.equal(writes.length, 1);
  // Stripe: a payment for a brand-new account on a taken email is not turned into an account.
  writes = [];
  await activateSuperfan('ghost', 'cus_2', 'sub_2', 'fan@example.com');
  assert.equal(writes.length, 0);

  const src = (p) => fs.readFileSync(path.resolve(__dirname, '..', p), 'utf8');
  assert.match(src('src/lib/promo.ts'), /assertEmailAvailable\(firebaseUid, email\)[\s\S]*reason: 'email_in_use'[\s\S]*status: 409/, 'a promo code never opens a second account');
  for (const p of ['src/app/api/auth/register/route.ts', 'src/app/api/auth/login/route.ts', 'src/app/api/stripe/create-superfan-checkout-session/route.ts']) {
    assert.match(src(p), /instanceof EmailInUseError[\s\S]{0,200}status: 409/, `${p} answers 409`);
  }
  const drawer = src('src/components/AccountDrawer.tsx');
  assert.equal((drawer.match(/loginRes\.status === 409/g) || []).length, 2, 'both sign-in paths handle the refusal');
  assert.match(drawer, /registerResponse\.status === 409\) \{[\s\S]{0,200}cred\.user\.delete\(\)/, 'a refused JOIN removes the sign-in it just made');
  console.log('one email, one account: ok');
})().catch((e) => { console.error(e); process.exit(1); });
