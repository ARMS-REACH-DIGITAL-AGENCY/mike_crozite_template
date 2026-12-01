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
  tours: [
    { path: 'img/newsletter/tours/fan.jpg', label: 'Fans & Friends', url: 'https://yatstats.com/fans/' },
    { path: 'img/newsletter/tours/coach.jpg', label: 'High School Baseball Coach', url: 'https://yatstats.com/programs/' },
    { path: 'img/newsletter/tours/player.jpg', label: 'College/Pro Baseball Player', url: 'https://yatstats.com/players/' },
    { path: 'img/newsletter/tours/partner.jpg', label: 'Contributing Partner', url: 'https://yatstats.com/partners/' },
  ],
} as const;
export type ChromeAssets = { logo?: string; tours?: { image: string; label: string; url: string }[] };
/** The bars' and footer's pictures as absolute addresses on a site. */
export function chromeAssets(abs: (path: string) => string): ChromeAssets {
  return { logo: abs(CHROME_ASSETS.logo), tours: CHROME_ASSETS.tours.map((t) => ({ image: abs(t.path), label: t.label, url: t.url })) };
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
    // a one-line title (CLUBHOUSE BULLETIN BOARD) may still wrap on a narrow phone.
    + (img ? `<td width="118" valign="middle" bgcolor="${GREEN}" style="width:118px;padding:10px 4px 10px 10px;background:${GREEN}"><img src="${esc(img)}" alt="YAT?STATS" width="108" style="display:block;width:108px;height:auto;border:0"></td>` : '')
    + `<td class="fav-head" align="right" valign="middle" bgcolor="${GREEN}" style="padding:10px 10px 10px 6px;background:${GREEN};text-align:right;font:bold 15px/1.25 Arial,sans-serif;letter-spacing:.3px;color:${GOLD};text-transform:uppercase${lines.length > 1 ? ';white-space:nowrap' : ''}">`
    + lines.map(esc).join('<br>') + `</td></tr></table>`;
}

export type FooterInput = { schoolName: string; hub?: string; assets?: ChromeAssets; unsubscribeUrl?: string };
const PHONE = '(928) 928-2228', PHONE_TEL = '+19289282228', EMAIL = 'info@yatstats.com';
const TAGLINE = "Tracking yesterday's high school stars competing as college and professionals today!";
const MASCOT = 'https://yatstats-assets.s3.us-west-2.amazonaws.com/yatstats/YaTi.png';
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
  const hub = safeUrl(f.hub), logo = safeUrl(f.assets?.logo);
  const unsub = f.unsubscribeUrl && (/^mailto:/.test(f.unsubscribeUrl) || safeUrl(f.unsubscribeUrl)) ? f.unsubscribeUrl : `mailto:${EMAIL}?subject=Unsubscribe`;
  const share = hub ? [
    { label: 'Facebook', url: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(hub)}` },
    { label: 'X', url: `https://twitter.com/intent/tweet?url=${encodeURIComponent(hub)}&text=${encodeURIComponent(`${f.schoolName} baseball alumni on YAT?STATS`)}` },
    { label: 'Email a friend', url: `mailto:?subject=${encodeURIComponent(`${f.schoolName} baseball alumni on YAT?STATS`)}&body=${encodeURIComponent(`Where are they now? Check out ${f.schoolName}'s baseball alumni on YAT?STATS: ${hub}`)}` },
  ] : [];
  const BLACK = '#0b0b0b', TEXT = '#b8bdc2', LINK = '#e0c793';
  const A = `color:${LINK};text-decoration:underline`;
  const P = `margin:0 0 10px;font:12px/1.6 Arial,sans-serif;color:${TEXT};text-align:left`;
  const html = `<table role="presentation" class="footer" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${BLACK}" style="width:100%;border-collapse:collapse;background:${BLACK}">`
    // The brand, the taglines and the share nudge (Pete, Nov 30 2026).
    + `<tr><td align="center" style="padding:22px 18px 4px;text-align:center">`
    + (logo ? `<img src="${esc(logo)}" alt="YAT?STATS" width="110" style="display:block;width:110px;height:auto;margin:0 auto 10px;border:0">` : '')
    + `<div style="font:bold 13px/1.3 Arial,sans-serif;letter-spacing:2px;color:#ffc46b">CONNECT. CONTRIBUTE. REMEMBER.</div>`
    + `<div style="margin:6px 0 0;font:bold 14px/1.4 Arial,sans-serif;color:#fff;text-transform:uppercase">${esc(TAGLINE)}</div>`
    + `<div style="margin:4px 0 0;font:12px/1.4 Arial,sans-serif;color:${TEXT}">Where They YAT? Stories and Stats!</div>`
    + (share.length ? `<div style="margin:10px 0 0;font:12px/1.5 Arial,sans-serif;color:${TEXT}">Know a fan who'd love this? Forward this email or share ${esc(f.schoolName)}'s alumni page: ${share.map((x) => `<a href="${esc(x.url)}" style="${A}">${esc(x.label)}</a>`).join(' &nbsp;·&nbsp; ')}</div>` : '')
    + `</td></tr>`
    // Who we are, why this email, and the opt-out.
    + `<tr><td style="padding:16px 18px 0"><div style="border-top:1px solid #292b2d;padding-top:14px">`
    + `<p style="${P}"><strong style="color:#fff">YAT?STATS</strong> connects high school baseball programs, alumni players, and hometown fans. You're receiving the Daily Digest and the Weekly Gazette because you're a registered ${esc(f.schoolName)} fan on YAT?STATS${hub ? ` (<a href="${esc(hub)}" style="${A}">${esc(f.schoolName)}'s hub</a>)` : ''}.</p>`
    + `<p style="${P}">Don't want these emails? <a href="${esc(unsub)}" style="${A}">Unsubscribe</a> from the Daily Digest and the Weekly Gazette. Your account and your favorites stay as they are.</p>`
    // The company, as on yatstats.com, with our newsletter contact.
    + `<p style="${P};border-top:1px solid #292b2d;padding-top:12px;margin-top:14px"><strong style="color:#fff">YAT?STATS</strong> is operated by Primary Source LLC dba YATSTATS.<br>Mailing address: PO Box 11861, Chandler, AZ 85248, United States<br>Phone: <a href="tel:${PHONE_TEL}" style="${A}">${PHONE}</a> &nbsp; Email: <a href="mailto:${EMAIL}" style="${A}">${EMAIL}</a></p>`
    + `<p style="${P};margin-bottom:18px">${[...LEGAL, { label: 'Unsubscribe', url: unsub }].map((x) => `<a href="${esc(x.url)}" style="${A}">${esc(x.label)}</a>`).join(' &nbsp; &nbsp; ')}</p>`
    + `</div></td></tr>`
    // The role bar, as on yatstats.com: YaTi, the question, and the four roles on white.
    + `<tr><td style="padding:0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse"><tr>`
    + `<td rowspan="2" width="64" valign="bottom" bgcolor="#0c0c0c" style="width:64px;padding:4px 0 0 6px;background:#0c0c0c"><img src="${MASCOT}" alt="YaTi" width="58" style="display:block;width:58px;height:auto;border:0"></td>`
    + `<td bgcolor="#0c0c0c" style="padding:10px 12px 8px 8px;background:#0c0c0c;font:bold 13px/1.3 Arial,sans-serif;color:#f2f2f2;text-transform:uppercase;text-align:left">See what YAT?STATS is all about. Click on your role in the world of baseball.</td></tr>`
    + `<tr><td bgcolor="#ffffff" style="padding:10px 8px;background:#ffffff;border-radius:10px 0 0 10px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;table-layout:fixed"><tr>`
    + ROLES.map((r) => `<td align="center" style="text-align:center"><a href="${esc(r.url)}" style="font:bold 17px/1.1 'Arial Narrow',Arial,sans-serif;color:#111;text-decoration:none;text-transform:uppercase;letter-spacing:.5px">${esc(r.label)}</a></td>`).join('')
    + `</tr></table></td></tr></table></td></tr></table>`;
  const text = ['CONNECT. CONTRIBUTE. REMEMBER.', TAGLINE, 'Where They YAT? Stories and Stats!',
    hub ? `Know a fan who'd love this? Forward this email or share ${f.schoolName}'s alumni page: ${hub}` : '',
    `YAT?STATS connects high school baseball programs, alumni players, and hometown fans. You're receiving the Daily Digest and the Weekly Gazette because you're a registered ${f.schoolName} fan on YAT?STATS.`,
    `Don't want these emails? Unsubscribe: ${unsub}`,
    'YAT?STATS is operated by Primary Source LLC dba YATSTATS. Mailing address: PO Box 11861, Chandler, AZ 85248, United States',
    `Phone: ${PHONE}  Email: ${EMAIL}`,
    ...LEGAL.filter((x) => !x.url.startsWith('mailto:')).map((x) => `${x.label}: ${x.url}`),
    'See what YAT?STATS is all about. Click on your role in the world of baseball:', ...ROLES.map((r) => `${r.label}: ${r.url}`)].filter(Boolean).join('\n');
  return { html, text };
}
