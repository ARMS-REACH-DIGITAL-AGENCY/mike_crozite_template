// The MLB transaction alerts never repeat (Pete, Dec 1 2026: a fan got the same July transaction
// every 15 minutes; "we need to make sure this never happens to a fan ever again").
// Runs the real job with the database and the email sender faked.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';

type Row = Record<string, any>;
const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString();
const sends: { to: string; subject: string }[] = [];
const ledger = new Set<string>();
let health: Row | null = null;
let tx: Row[] = [];
let failOn: string | null = null;

const query = async (sql: string, v: any[] = []) => {
  if (sql.includes('FROM public.ingest_job_health')) return { rows: health ? [{ last_result: health }] : [], rowCount: health ? 1 : 0 };
  if (sql.includes('UPDATE public.ingest_job_health')) { health = { ...(health || {}), ...JSON.parse(v[1]) }; return { rows: [], rowCount: 1 }; }
  if (sql.includes('INSERT INTO public.ingest_job_health')) { health = JSON.parse(v[1]); return { rows: [], rowCount: 1 }; }
  if (sql.includes("to_regclass('public.mlb_transaction_alert_sends')")) return { rows: [{ ok: true }], rowCount: 1 };
  if (sql.includes('FROM public.player_transactions')) {
    const [after, afterId] = [Date.parse(v[0]), Number(v[1])];
    const rows = tx.filter(t => Date.parse(t.created_at) > after || (Date.parse(t.created_at) === after && Number(t.id) > afterId));
    return { rows, rowCount: rows.length };
  }
  if (sql.includes('INSERT INTO public.news_articles')) {
    if (failOn && v[1] === failOn) throw new Error('boom');
    return { rows: [], rowCount: 1 };
  }
  if (sql.includes('FROM public.user_favorites')) return { rows: v[0] === 'NOFAN' ? [] : [{ firebase_uid: 'u1', email: 'fan@example.invalid', first_name: 'Jason', last_name: '', arms_contact_id: 'c1' }], rowCount: 1 };
  if (sql.includes('INSERT INTO public.mlb_transaction_alert_sends')) {
    const k = v[0] + '/' + v[1]; if (ledger.has(k)) return { rows: [], rowCount: 0 }; ledger.add(k); return { rows: [], rowCount: 1 };
  }
  throw new Error('Unexpected query: ' + sql.slice(0, 80));
};
mock.module(path.resolve('src/lib/db.ts'), { namedExports: { query } });
mock.module(path.resolve('src/lib/gohighlevel.ts'), { namedExports: {
  findOrCreateGhlContact: async () => 'c1',
  sendGHLEmail: async (_c: string, subject: string) => { sends.push({ to: 'fan@example.invalid', subject }); return true; },
} });
process.env.CRON_SECRET = 's';
const run = async () => {
  const { GET } = await import('./route');
  const res = await GET(new Request('https://x/api/cron/mlb-transaction-alerts', { headers: { authorization: 'Bearer s' } }) as any);
  return res.json();
};
const t = (id: number, playerid: string, effective: string, hsid: string | null, created: string) => ({ id: String(id), playerid, transaction_type: 'Status Change', from_team_name: null, to_team_name: null,
  effective_date: effective, created_at: created, payload: { description: 'placed on the 60-day injured list' }, player_name: 'Aaron Judge', first_name: 'Aaron', last_name: 'Judge',
  hsid, yatid: 'YAT083773', level_label: 'MLB', current_team_name: 'New York Yankees', current_org_or_conference_name: null, microsite_url: hsid ? 'https://linden.ca.yatstats.com' : null, to_team_level: null });

test('a catch-up load of old transactions emails nobody, and the job moves past it', async () => {
  const created = day(-0.01);
  health = { lastCreatedAt: day(-1), lastTransactionId: '0' };
  tx = [t(1, '156575', day(-136), '2096', created), t(2, '385464', day(-134), null, created)];
  const r1 = await run();
  assert.equal(sends.length, 0);
  assert.equal(r1.ok, true);
  assert.equal(health!.lastTransactionId, '2');
  await run();
  assert.equal(sends.length, 0);
});

test('a new transaction is emailed once, ever, even if a later transaction fails and the job runs again', async () => {
  sends.length = 0; ledger.clear();
  const created = day(-0.005);
  health = { lastCreatedAt: day(-1), lastTransactionId: '0' };
  failOn = '999';
  tx = [t(10, '156575', day(0), '2096', created), t(11, '999', day(0), '2096', created)];
  await run();
  assert.equal(sends.length, 1);
  // Run again from the same place (as if the saved place were lost): still only one email.
  health = { lastCreatedAt: day(-1), lastTransactionId: '0' };
  await run(); await run();
  assert.equal(sends.length, 1);
  assert.ok(ledger.has('10/fan@example.invalid'));
  assert.ok(ledger.has('10/arms-webhook'));
  failOn = null;
});

test('no more than three alerts to one fan in one run', async () => {
  sends.length = 0; ledger.clear();
  const created = day(-0.001);
  health = { lastCreatedAt: day(-1), lastTransactionId: '0' };
  tx = [20, 21, 22, 23, 24].map(i => t(i, '156575', day(0), '2096', created));
  await run();
  assert.equal(sends.length, 3);
});
