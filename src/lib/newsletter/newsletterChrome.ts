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
    + (img ? `<td width="96" valign="middle" bgcolor="${GREEN}" style="width:96px;padding:7px 4px 7px 10px;background:${GREEN}"><img src="${esc(img)}" alt="YAT?STATS" width="86" style="display:block;width:86px;height:auto;border:0"></td>` : '')
    + `<td class="fav-head" align="right" valign="middle" bgcolor="${GREEN}" style="padding:7px 10px 7px 6px;background:${GREEN};text-align:right;font:bold 15px/1.2 Arial,sans-serif;letter-spacing:.3px;color:${GOLD};text-transform:uppercase">`
    + lines.map(esc).join('<br>') + `</td></tr></table>`;
}

export type FooterInput = { schoolName: string; hub?: string; assets?: ChromeAssets };
const PHONE = '928-928-2228', PHONE_TEL = '+19289282228', EMAIL = 'info@yatstats.com';
const TAGLINE = "Tracking yesterday's high school stars competing as college and professionals today!";
/**
 * The footer on every Digest and Gazette (Pete, Dec 1 2026): what YAT?STATS is, a nudge to share,
 * the four tours from yatstats.com (Fans & Friends, High School Baseball Coach, College/Pro
 * Baseball Player, Contributing Partner), and how to reach us: 928-928-2228, info@yatstats.com.
 */
export function sharedFooter(f: FooterInput): { html: string; text: string } {
  const hub = safeUrl(f.hub), logo = safeUrl(f.assets?.logo);
  const share = hub ? [
    { label: 'Facebook', url: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(hub)}` },
    { label: 'X', url: `https://twitter.com/intent/tweet?url=${encodeURIComponent(hub)}&text=${encodeURIComponent(`${f.schoolName} baseball alumni on YAT?STATS`)}` },
    { label: 'Email a friend', url: `mailto:?subject=${encodeURIComponent(`${f.schoolName} baseball alumni on YAT?STATS`)}&body=${encodeURIComponent(`Where are they now? Check out ${f.schoolName}'s baseball alumni on YAT?STATS: ${hub}`)}` },
  ] : [];
  const tours = (f.assets?.tours || []).filter((t) => safeUrl(t.image) && safeUrl(t.url));
  const A = 'color:#fff';
  const html = `<table role="presentation" class="footer" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${GREEN}" style="width:100%;border-collapse:collapse;background:${GREEN}">`
    + `<tr><td align="center" style="padding:20px 14px 6px">`
    + (logo ? `<img src="${esc(logo)}" alt="YAT?STATS" width="110" style="display:block;width:110px;height:auto;margin:0 auto 10px;border:0">` : '')
    + `<div style="font:bold 15px/1.3 Arial,sans-serif;letter-spacing:2px;color:${GOLD}">CONNECT. CONTRIBUTE. REMEMBER.</div>`
    + `<div style="margin:8px 0 0;font:italic 14px/1.45 Georgia,'Times New Roman',serif;color:#ffffff">${esc(TAGLINE)}</div>`
    + `<div style="margin:4px 0 0;font:13px/1.45 Arial,sans-serif;color:#d6e2d8">Where They YAT? Stories and Stats!</div></td></tr>`
    // Share (Pete: "we want to encourage them to share").
    + `<tr><td align="center" style="padding:12px 14px 4px;font:13px/1.5 Arial,sans-serif;color:#fff">`
    + `Know a fan who'd love this? Forward this email${share.length ? `, or share ${esc(f.schoolName)}'s alumni page:` : '.'}`
    + (share.length ? `<div style="margin:6px 0 0;font:bold 13px/1.5 Arial,sans-serif">${share.map((s) => `<a href="${esc(s.url)}" style="${A}">${esc(s.label)}</a>`).join(' &nbsp;·&nbsp; ')}</div>` : '')
    + `</td></tr>`
    // The four tours, as on the yatstats.com home page.
    + (tours.length ? `<tr><td style="padding:14px 8px 4px"><div style="text-align:center;font:bold 11px/1.3 Arial,sans-serif;letter-spacing:1.5px;color:${GOLD};margin:0 0 8px">SEE WHAT YAT?STATS IS ALL ABOUT</div>`
      + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;table-layout:fixed"><tr>`
      + tours.map((t) => `<td width="25%" align="center" valign="top" style="width:25%;padding:0 3px;text-align:center"><a href="${esc(t.url)}" style="text-decoration:none"><img src="${esc(t.image)}" alt="${esc(t.label)}" width="56" style="display:block;width:56px;height:auto;margin:0 auto 5px;border:0;border-radius:6px"><span style="font:11px/1.25 Arial,sans-serif;color:#ffffff">${esc(t.label)}</span></a></td>`).join('')
      + `</tr></table></td></tr>` : '')
    + `<tr><td align="center" style="padding:14px 14px 20px;font:13px/1.6 Arial,sans-serif;color:#fff">`
    + `<a href="tel:${PHONE_TEL}" style="${A}">${PHONE}</a> &nbsp;·&nbsp; <a href="mailto:${EMAIL}" style="${A}">${EMAIL}</a>`
    + (hub ? `<div style="margin:6px 0 0"><a href="${esc(hub)}" style="${A}">${esc(f.schoolName)}’s hub →</a></div>` : '')
    + `</td></tr></table>`;
  const text = ['CONNECT. CONTRIBUTE. REMEMBER.', TAGLINE, 'Where They YAT? Stories and Stats!',
    `Know a fan who'd love this? Forward this email${hub ? `, or share ${f.schoolName}'s alumni page: ${hub}` : '.'}`,
    ...(tours.length ? ['See what YAT?STATS is all about:', ...tours.map((t) => `${t.label}: ${t.url}`)] : []),
    `${PHONE} · ${EMAIL}`].join('\n');
  return { html, text };
}
