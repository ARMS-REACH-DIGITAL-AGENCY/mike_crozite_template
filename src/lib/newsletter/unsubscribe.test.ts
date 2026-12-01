// The opt-out link (Pete, Dec 1 2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkUnsubscribeToken, unsubscribeToken, unsubscribeUrl } from './unsubscribe';

test('the opt-out link is signed for one account and opens the school\'s opt-out page', () => {
  const before = process.env.NEWSLETTER_LINK_SECRET;
  process.env.NEWSLETTER_LINK_SECRET = 'test-secret';
  try {
    const url = new URL(unsubscribeUrl('https://hamilton.az.yatstats.com/', 'uidAbc123456'));
    assert.equal(url.origin + url.pathname, 'https://hamilton.az.yatstats.com/newsletter/unsubscribe');
    assert.equal(url.searchParams.get('u'), 'uidAbc123456');
    assert.ok(checkUnsubscribeToken('uidAbc123456', url.searchParams.get('t')!));
    // Someone else's account, or a made-up signature, is refused.
    assert.equal(checkUnsubscribeToken('uidOther99999', url.searchParams.get('t')!), false);
    assert.equal(checkUnsubscribeToken('uidAbc123456', 'x'.repeat(32)), false);
    assert.equal(unsubscribeToken('bad uid!'), undefined);
  } finally { if (before === undefined) delete process.env.NEWSLETTER_LINK_SECRET; else process.env.NEWSLETTER_LINK_SECRET = before; }
});

test('without a signing secret the email still carries a way out: an email to us', () => {
  const keep = ['NEWSLETTER_LINK_SECRET', 'CONNECT_VIDEO_LINK_SECRET', 'STRIPE_WEBHOOK_SECRET', 'STRIPE_SECRET_KEY'].map(k => [k, process.env[k]] as const);
  for (const [k] of keep) delete process.env[k];
  try { assert.match(unsubscribeUrl('https://hamilton.az.yatstats.com/', 'uidAbc123456'), /^mailto:info@yatstats\.com\?subject=/); }
  finally { for (const [k, v] of keep) if (v !== undefined) process.env[k] = v; }
});
