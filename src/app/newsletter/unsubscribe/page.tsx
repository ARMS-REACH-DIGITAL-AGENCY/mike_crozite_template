// The opt-out page the newsletters link to (Pete, Dec 1 2026). It asks once (mail scanners open
// links, so the opt-out itself is a button), then shows what was saved, with a way back.
import type { Metadata } from 'next';
import { checkUnsubscribeToken } from '@/lib/newsletter/unsubscribe';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Email preferences | YAT?STATS', robots: { index: false, follow: false } };

type Search = { u?: string; t?: string; state?: string };
const GREEN = '#173b21', GOLD = '#f5d76e';
const box: React.CSSProperties = { maxWidth: 520, margin: '48px auto', padding: '28px 24px', background: '#fff', border: '1px solid #d7dacd', borderRadius: 8, font: '16px/1.5 Arial, Helvetica, sans-serif', color: '#202820', textAlign: 'center' };
const button: React.CSSProperties = { display: 'inline-block', padding: '12px 22px', border: 0, borderRadius: 4, background: GREEN, color: '#fff', font: 'bold 14px Arial, Helvetica, sans-serif', letterSpacing: '.05em', textTransform: 'uppercase', cursor: 'pointer' };

export default async function UnsubscribePage({ searchParams }: { searchParams: Promise<Search> }) {
  const { u = '', t = '', state } = await searchParams;
  const valid = checkUnsubscribeToken(u, t);
  const form = (action: 'unsubscribe' | 'resubscribe', label: string) => (
    <form method="post" action="/api/newsletter/unsubscribe" style={{ margin: '18px 0 0' }}>
      <input type="hidden" name="u" value={u} /><input type="hidden" name="t" value={t} /><input type="hidden" name="action" value={action} />
      <button type="submit" style={button}>{label}</button>
    </form>
  );
  return (
    <main style={{ minHeight: '100vh', background: '#e3e5dc', padding: '1px 16px' }}>
      <div style={box}>
        <div style={{ background: GREEN, color: GOLD, font: 'bold 13px Arial, Helvetica, sans-serif', letterSpacing: '.15em', padding: '10px', borderRadius: 4, margin: '0 0 18px' }}>YAT?STATS EMAIL PREFERENCES</div>
        {!valid || state === 'invalid' ? <p>This link isn&apos;t valid anymore. To stop the emails, write to <a href="mailto:info@yatstats.com" style={{ color: GREEN }}>info@yatstats.com</a> and we&apos;ll take care of it.</p>
          : state === 'unsubscribed' ? <><p><strong>You&apos;re unsubscribed.</strong> You won&apos;t get the Daily Digest or the Weekly Gazette anymore. Your account and your favorites stay as they are.</p><p style={{ fontSize: 14, color: '#555' }}>Changed your mind?</p>{form('resubscribe', 'Resubscribe')}</>
          : state === 'subscribed' ? <p><strong>Welcome back.</strong> The Daily Digest and the Weekly Gazette will keep coming.</p>
          : <><p>Stop getting the <strong>YAT?STATS Daily Digest</strong> and the <strong>Weekly Gazette</strong>?</p>{form('unsubscribe', 'Unsubscribe me')}</>}
      </div>
    </main>
  );
}
