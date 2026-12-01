// Saves a fan's opt-out (or opt back in) from the Daily Digest and Weekly Gazette (Pete, Dec 1 2026).
// Signed link only (src/lib/newsletter/unsubscribe.ts). A row with subscribed = false stops both
// newsletters for every account on that email (scheduledPublication.deliverNewsletterEdition).
import { NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { checkUnsubscribeToken } from '@/lib/newsletter/unsubscribe';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const uid = String(form?.get('u') || ''), token = String(form?.get('t') || '');
  const subscribe = String(form?.get('action') || '') === 'resubscribe';
  const back = new URL('/newsletter/unsubscribe', request.url);
  back.searchParams.set('u', uid); back.searchParams.set('t', token);
  if (!checkUnsubscribeToken(uid, token)) { back.searchParams.set('state', 'invalid'); return NextResponse.redirect(back, 303); }
  // One row per account; a new row keeps the defaults (HTML), the cadence column is the table's
  // own ('daily' or 'weekly') and doesn't limit the opt-out: subscribed = false stops both.
  await query(
    `INSERT INTO public.alumni_newsletter_preferences (firebase_uid, cadence, format, subscribed, updated_at)
     SELECT $1, 'daily', 'html', $2, now() WHERE EXISTS (SELECT 1 FROM public.user_profiles WHERE firebase_uid = $1)
     ON CONFLICT (firebase_uid) DO UPDATE SET subscribed = EXCLUDED.subscribed, updated_at = now()`, [uid, subscribe]);
  back.searchParams.set('state', subscribe ? 'subscribed' : 'unsubscribed');
  return NextResponse.redirect(back, 303);
}
