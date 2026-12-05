/**
 * The pieces every newsletter shares (Pete, Dec 1 2026): YAT?STATS branding on the green
 * section bars, and one footer at the bottom of every Daily Digest and Weekly Gazette.
 * Presentation only, email-safe (tables, inline styles), with a plain-text version of each.
 */
const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
function safeUrl(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try { const u = new URL(value); return /^https?:$/.test(u.protocol) && !u.username && !u.password ? value : undefined; } catch { return undefined; }
}

/** The pictures the bars and the footer use, served by the site (public/img/newsletter). */
export const CHROME_ASSETS = {
  logo: 'img/newsletter/yatstats-bar-logo.png',
  /** The footer's share icons (Pete's Dec 1 2026 footer). */
  icons: { facebook: 'img/newsletter/icons/facebook.png', instagram: 'img/newsletter/icons/instagram.png', x: 'img/newsletter/icons/x.png', messages: 'img/newsletter/icons/messages.png', email: 'img/newsletter/icons/email.png' },
  tours: [
    { path: 'img/newsletter/tours/fan.jpg', label: 'Fans & Friends', url: 'https://yatstats.com/fans/' },
    { path: 'img/newsletter/tours/coach.jpg', label: 'High School Baseball Coach', url: 'https://yatstats.com/programs/' },
    { path: 'img/newsletter/tours/player.jpg', label: 'College/Pro Baseball Player', url: 'https://yatstats.com/players/' },
    { path: 'img/newsletter/tours/partner.jpg', label: 'Contributing Partner', url: 'https://yatstats.com/partners/' },
  ],
} as const;
export type ChromeAssets = { logo?: string; icons?: Partial<Record<'facebook' | 'instagram' | 'x' | 'messages' | 'email', string>>; tours?: { image: string; label: string; url: string }[] };
/** The bars' and footer's pictures as absolute addresses on a site. */
export function chromeAssets(abs: (path: string) => string): ChromeAssets {
  return { logo: abs(CHROME_ASSETS.logo), icons: Object.fromEntries(Object.entries(CHROME_ASSETS.icons).map(([k, v]) => [k, abs(v)])), tours: CHROME_ASSETS.tours.map((t) => ({ image: abs(t.path), label: t.label, url: t.url })) };
}

export const GREEN = '#173b21', GOLD = '#f5d76e';
/**
 * A green section bar with the YAT?STATS logo on the left and the title in gold on the right
 * (Pete's Dec 1 2026 mock-up: "ALUMNI FANTASY BASEBALL / BRACKET TOURNAMENT", set on two lines
 * on purpose). lines: the title's lines, top to bottom.
 */
export function brandBar(lines: string[], logo?: string, id?: string): string {
  const img = safeUrl(logo);
  return `<table role="presentation"${id ? ` id="${esc(id)}"` : ''} width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${GREEN}" style="width:100%;border-collapse:collapse;background:${GREEN}"><tr>`
    // A bigger logo, and a title set in lines keeps each line whole (Pete, Dec 1 2026 markup);
    // a one-line title may still wrap on a narrow phone.
    + (img ? `<td width="118" valign="middle" bgcolor="${GREEN}" style="width:118px;padding:10px 4px 10px 10px;background:${GREEN}"><img src="${esc(img)}" alt="YAT?STATS" width="108" style="display:block;width:108px;height:auto;border:0"></td>` : '')
    + `<td class="fav-head" align="right" valign="middle" bgcolor="${GREEN}" style="padding:10px 10px 10px 6px;background:${GREEN};text-align:right;font:bold 15px/1.25 Arial,sans-serif;letter-spacing:.3px;color:${GOLD};text-transform:uppercase${lines.length > 1 ? ';white-space:nowrap' : ''}">`
    + lines.map(esc).join('<br>') + `</td></tr></table>`;
}

export type FooterInput = { schoolName: string; hub?: string; assets?: ChromeAssets; unsubscribeUrl?: string };
const PHONE = '(928) 928-2228', PHONE_TEL = '+19289282228', EMAIL = 'info@yatstats.com';
const TAGLINE = "Tracking yesterday's high school stars competing as college and professionals today!";
const LEGAL = [
  { label: 'Privacy Policy', url: 'https://yatstats.com/privacy-policy/' },
  { label: 'Terms & Conditions', url: 'https://yatstats.com/terms-and-conditions/' },
  { label: 'Contact YAT?STATS', url: `mailto:${EMAIL}` },
];
// The four roles, as the yatstats.com footer names them (Pete's Dec 1 2026 mock-up).
const ROLES = [
  { label: 'Fans', url: 'https://yatstats.com/fans/' },
  { label: 'Players', url: 'https://yatstats.com/players/' },
  { label: 'Programs', url: 'https://yatstats.com/programs/' },
  { label: 'Partners', url: 'https://yatstats.com/partners/' },
];
/**
 * The footer on every Digest and Gazette, in the yatstats.com footer's style (Pete, Dec 1 2026:
 * "Something more like this"): black, who we are and why the fan gets this email, the opt-out,
 * the company's mailing address and contact (928-928-2228, info@yatstats.com; never pete@), the
 * legal links, then the role bar with YaTi: FANS, PLAYERS, PROGRAMS, PARTNERS.
 */
export function sharedFooter(f: FooterInput): { html: string; text: string } {
  // Pete's Dec 1 2026 footer, top to bottom, all centered on black: the logo; CONNECT.
  // CONTRIBUTE. REMEMBER.; the tagline; the role tours; the share icons; a rule; who we are,
  // why this email, the company and how to reach us; Unsubscribe. Lines fit one line on a
  // 360px phone and wrap between whole words on anything narrower, never off the screen.
  const hub = safeUrl(f.hub), logo = safeUrl(f.assets?.logo), icons = f.assets?.icons || {};
  const unsub = f.unsubscribeUrl && (/^mailto:/.test(f.unsubscribeUrl) || safeUrl(f.unsubscribeUrl)) ? f.unsubscribeUrl : `mailto:${EMAIL}?subject=Unsubscribe`;
  const subject = `${f.schoolName} baseball alumni on YAT?STATS`;
  const pitch = hub ? `Where are they now? Check out ${f.schoolName}'s baseball alumni on YAT?STATS: ${hub}` : '';
  const share = hub ? [
    { key: 'facebook', label: 'Share on Facebook', url: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(hub)}` },
    // Instagram has no share link: the icon opens the school's page (its Social tab) until Pete names the account.
    { key: 'instagram', label: 'Instagram', url: hub },
    { key: 'x', label: 'Share on X', url: `https://twitter.com/intent/tweet?url=${encodeURIComponent(hub)}&text=${encodeURIComponent(subject)}` },
    { key: 'messages', label: 'Share by text message', url: `sms:?&body=${encodeURIComponent(pitch)}` },
    { key: 'email', label: 'Share by email', url: `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(pitch)}` },
  ] as const : [];
  const BLACK = '#0b0b0b', WHITE = '#ffffff', GOLDEN = '#f5c842';
  const L = `color:${WHITE};text-decoration:none`;
  const P = `margin:0 0 16px;font:13px/1.5 Arial,Helvetica,sans-serif;color:${WHITE};text-align:center`;
  const linkOk = (u: string) => /^(mailto:|sms:)/.test(u) || !!safeUrl(u);
  const html = `<table role="presentation" class="footer" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${BLACK}" style="width:100%;border-collapse:collapse;background:${BLACK}">`
    + `<tr><td align="center" style="padding:30px 12px 6px;text-align:center">`
    + (logo ? `<img src="${esc(logo)}" alt="YAT?STATS" width="170" style="display:block;width:170px;height:auto;margin:0 auto 18px;border:0">` : '')
    + `<div style="font:bold 12px/1.3 Arial,Helvetica,sans-serif;white-space:nowrap;color:${GOLDEN}">CONNECT. CONTRIBUTE. REMEMBER.</div>`
    + `<div style="margin:24px 0 0;font:bold 18px/1.35 Arial,Helvetica,sans-serif;color:${WHITE};text-transform:uppercase">${esc(TAGLINE)}</div>`
    + `<div style="margin:26px 0 2px;font:13px/1.4 Arial,Helvetica,sans-serif;color:${WHITE}">Take A Tour to Learn More about each of these Roles</div>`
    + `<div style="font:bold 12px/1.4 Arial,Helvetica,sans-serif;white-space:nowrap;text-transform:uppercase">${ROLES.map((r) => `<a href="${esc(r.url)}" style="color:${GOLDEN};text-decoration:none;white-space:nowrap">${esc(r.label)}</a>`).join(' &nbsp; ')}</div>`
    + (share.length ? `<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:26px auto 0;border-collapse:collapse"><tr>`
      + share.map((x) => { const icon = safeUrl(icons[x.key]); return icon && linkOk(x.url) ? `<td style="padding:0 8px"><a href="${esc(x.url)}" title="${esc(x.label)}"><img src="${esc(icon)}" alt="${esc(x.label)}" width="38" height="38" style="display:block;width:38px;height:38px;border:0"></a></td>` : ''; }).join('')
      + `</tr></table>` : '')
    + `</td></tr>`
    + `<tr><td style="padding:22px 20px 0"><div style="border-top:1px solid #3a3d40;padding-top:26px">`
    + `<p style="${P}">YAT?STATS connects high school baseball programs, alumni players, and hometown fans</p>`
    + `<p style="${P}">You're receiving the Daily Digest/Weekly Gazette because you registered as a Fan on the ${hub ? `<a href="${esc(hub)}" style="${L}">YAT?STATS ${esc(f.schoolName)} Hub</a>` : `YAT?STATS ${esc(f.schoolName)} Hub`}.</p>`
    + `<p style="${P}">YAT?STATS is operated by Primary Source LLC dba YATSTATS</p>`
    + `<p style="${P}">Mailing address:<br>PO Box 11861, Chandler, AZ 85248, United States<br>Phone: <a href="tel:${PHONE_TEL}" style="${L}">${PHONE.replace(') ', ')')}</a> | Email: <a href="mailto:${EMAIL}" style="${L}">${EMAIL}</a><br>`
    + LEGAL.map((x) => `<a href="${esc(x.url)}" style="${L};white-space:nowrap">${esc(x.label)}</a>`).join(' | ') + `</p>`
    + `<p style="${P};margin:8px 0 30px"><a href="${esc(unsub)}" style="${L}">Unsubscribe</a></p>`
    + `</div></td></tr></table>`;
  const text = ['CONNECT. CONTRIBUTE. REMEMBER.', TAGLINE,
    'Take A Tour to Learn More about each of these Roles', ...ROLES.map((r) => `${r.label}: ${r.url}`),
    hub ? `Share ${f.schoolName}'s alumni page: ${hub}` : '',
    'YAT?STATS connects high school baseball programs, alumni players, and hometown fans',
    `You're receiving the Daily Digest/Weekly Gazette because you registered as a Fan on the YAT?STATS ${f.schoolName} Hub.`,
    'YAT?STATS is operated by Primary Source LLC dba YATSTATS',
    'Mailing address: PO Box 11861, Chandler, AZ 85248, United States',
    `Phone: ${PHONE} | Email: ${EMAIL}`,
    ...LEGAL.filter((x) => !x.url.startsWith('mailto:')).map((x) => `${x.label}: ${x.url}`),
    `Unsubscribe: ${unsub}`].filter(Boolean).join('\n');
  return { html, text };
}

/** December 4 owner markups: one shared, phone-safe transactions table. */
export type FavoriteTransaction = { date: string; type: string; text: string };
export const transactionDate = (iso: string) => new Date(iso + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
export function favoriteTransactions(rows: FavoriteTransaction[]): string {
  if (!rows.length) return '';
  return '<div style="padding:12px 8px 4px"><p style="margin:0 0 8px;font:bold 13px Arial,Helvetica,sans-serif;color:#19583f;text-align:center">YOUR FAVORITES\' TRANSACTIONS</p></div>'
    + '<table class="transactions" role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;table-layout:fixed;font:12px/1.45 Arial,Helvetica,sans-serif;color:#202820">'
    + '<tr><td width="52" style="width:52px;padding:6px;background:#2e8b5f;color:#ffd34f;font-weight:bold">DATE</td><td style="padding:6px;background:#2e8b5f;color:#ffd34f;font-weight:bold">TRANSACTION</td></tr>'
    + rows.map(t => '<tr><td valign="top" style="padding:5px 6px;border-bottom:1px solid #e1e4e8;white-space:nowrap">' + esc(transactionDate(t.date)) + '</td><td style="padding:5px 6px;border-bottom:1px solid #e1e4e8;white-space:normal;overflow-wrap:anywhere">' + esc(t.text) + '</td></tr>').join('') + '</table>';
}
export const TOTAL_RUNS_HEADING = "IT AIN'T OVER UNTIL IT'S OVER!";
export const TOTAL_RUNS_INTRO = "Regardless of a program's performance in the season long bracket tournament, all teams still have an opportunity to be there in the end.";
export const TOTAL_RUNS_COPY = "Our TOTAL RUNS CONTEST allows the top run scoring program from each of the 8 regions to battle it out in a single week, single elimination bracket for a chance to be the TOTAL RUNS CHAMPION and play the BRACKET TOURNAMENT CHAMPION in the inaugural YAT?STATS ALUMNI FANTASY BASEBALL TOURNAMENT which takes place during the last week of the MLB regular season.";
export function totalRunsIntroHtml(dateLabel: string, boundary: string): string {
  return '<h2 style="font:bold 19px/1.1 Arial,Helvetica,sans-serif;color:#202820;text-align:center;margin:0 0 2px">' + esc(TOTAL_RUNS_HEADING) + '</h2>'
    + '<div class="total-runs-through" style="font:bold 13px/1.2 Arial,Helvetica,sans-serif;color:#202820;text-align:center;white-space:nowrap;letter-spacing:0;padding:0;margin:0 0 12px;-webkit-text-size-adjust:none;text-size-adjust:none;mso-line-height-rule:exactly">' + '<span style="display:block;white-space:nowrap">' + esc(dateLabel) + '</span><span style="display:block;white-space:nowrap">' + esc('(' + boundary + ')') + '</span>' + '</div>'
    + '<div class="total-runs-copy" style="width:100%;margin:0;padding:0"><p style="font:14px/1.45 Arial,Helvetica,sans-serif;color:#202820;text-align:left;margin:0 0 12px">' + esc(TOTAL_RUNS_INTRO) + '</p><p style="font:14px/1.45 Arial,Helvetica,sans-serif;color:#202820;text-align:left;margin:0 0 10px">' + esc(TOTAL_RUNS_COPY) + '</p></div>';
}
