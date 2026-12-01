/**
 * The opt-out link in every Daily Digest and Weekly Gazette (Pete, Dec 1 2026: "add a way for them
 * to opt out"). The link carries the fan's account and a signature, so nobody can opt out someone
 * else; the page asks once more, then saves alumni_newsletter_preferences.subscribed = false, which
 * the sender already honors for both newsletters (scheduledPublication.deliverNewsletterEdition).
 */
import { createHmac, timingSafeEqual } from 'node:crypto';

function secret(): string {
  return process.env.NEWSLETTER_LINK_SECRET || process.env.CONNECT_VIDEO_LINK_SECRET || process.env.STRIPE_WEBHOOK_SECRET || process.env.STRIPE_SECRET_KEY || '';
}
const uidOk = (uid: string) => /^[A-Za-z0-9_-]{6,128}$/.test(uid);
export function unsubscribeToken(uid: string): string | undefined {
  const s = secret();
  return s && uidOk(uid) ? createHmac('sha256', s).update(`newsletter-unsubscribe:${uid}`).digest('base64url').slice(0, 32) : undefined;
}
export function checkUnsubscribeToken(uid: string, token: string): boolean {
  const want = unsubscribeToken(uid);
  if (!want || typeof token !== 'string' || token.length !== want.length) return false;
  return timingSafeEqual(Buffer.from(want), Buffer.from(token));
}
/** The fan's opt-out page on his school's own address; without a signing secret, an email to us. */
export function unsubscribeUrl(site: string | undefined, uid: string | undefined): string {
  const t = uid ? unsubscribeToken(uid) : undefined;
  if (!site || !uid || !t) return 'mailto:info@yatstats.com?subject=' + encodeURIComponent('Unsubscribe me from the YAT?STATS newsletters');
  const u = new URL('/newsletter/unsubscribe', site);
  u.searchParams.set('u', uid); u.searchParams.set('t', t);
  return u.toString();
}
