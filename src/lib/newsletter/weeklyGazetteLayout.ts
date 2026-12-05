import { GAZETTE_TITLE, gazetteWeekLabel, gazettePlace } from './gazetteEditionMasthead';
import { dailyRunsThrough } from './dailyRunsLeaderboard';
import { readMore } from './dailyDigestLayout';
import { linkTags, untag, type LinkBook } from './newsletterLinks';
import { sharedFooter, favoriteTransactions, transactionDate, TOTAL_RUNS_HEADING, TOTAL_RUNS_INTRO, TOTAL_RUNS_COPY, totalRunsIntroHtml, type ChromeAssets } from './newsletterChrome';
import type { TournamentEditorial } from './tournamentEditorial';
import { fitEmailText } from './emailFit';
import { titleCase } from './newsletterTitle';
/**
 * The YAT?STATS Gazette (Pete, Nov 24 2026): the markup of the approved
 * TEST 3 proof, docs/newsletter-reference/gazette-round1-test3-2026-11-13.html,
 * with Pete's Nov 19 changes (nothing internal is printed: no test banner).
 *
 * Presentation only: every statistic, story and image address is supplied by
 * the finished-publication reader. Rates (OBP, SLG, OPS, WHIP, K/BB) are the
 * standard formulas over the supplied counts, as the proof printed them.
 * Shared graphics (masthead, scoreboard, team logos) are drawn once per edition
 * and passed in as addresses; nothing is drawn per fan.
 */

import { CLUB_WL_LABEL, clubWlKey } from '../bracket/statLedgerLabels';

export type GazetteBatRow = {
  name: string; logo?: string; bold: boolean;
  /** His profile (Pete, Dec 1 2026: every player's name links to it). */
  url?: string;
  opsPlus: number | null; wl: [number, number] | null;
  /** [PA, AB, H, 2B, 3B, HR, BB, HBP, SF] */
  b: number[];
};
export type GazettePitchRow = {
  name: string; logo?: string; bold: boolean;
  /** His profile (Pete, Dec 1 2026: every player's name links to it). */
  url?: string;
  fipMinus: number | null; wl: [number, number] | null;
  /** outs, H, R, ER, HR, BB, HBP, K */
  outs: number; h: number; r: number; er: number; hr: number; bb: number; hbp: number; k: number;
  fip: number | null;
};
export type GazetteTables = {
  batters: GazetteBatRow[]; pitchers: GazettePitchRow[];
  /** The school's weekly OPS+ / FIP- from its stored game (null: a dash). */
  teamOpsPlus: number | null; teamFipMinus: number | null;
  /** Stored-school club W-L total; null for a collection of favorites without an official team total. */
  totalWl: [number, number] | null;
};
export type WeeklyGazetteInput = {
  subject: string;
  schoolName: string;
  /** "Chandler, AZ" */
  schoolPlace: string;
  week: number;
  /** The Monday the Gazette arrives (the day after the week). */
  issueDateISO: string;
  periodStartISO: string;
  periodEndISO: string;
  firstName: string;
  mastheadUrl?: string;
  scoreboardUrl?: string;
  scoreboardAlt?: string;
  story: { title: string; paragraphs: string[] };
  alumniCount: number;
  tournamentEditorial?: TournamentEditorial;
  alumni: GazetteTables;
  favorites?: { count: number; tables: GazetteTables };
  /** The fan's favorites' transactions that week, in MLB's own words (Pete, Nov 24 2026). */
  transactions?: { date: string; type: string; text: string }[];
  /** statDrawer: the hub's stat drawer; boards: where every scoreboard picture links (the hub's leaderboard, Pete, Dec 1 2026); hub: the school's address (footer). */
  links: { statDrawer?: string; readMore?: string; boards?: string; hub?: string; unsubscribe?: string };
  /** Where names in the stories link to (newsletterLinks.ts). */
  linkBook?: LinkBook;
  /** Link every mention of a name, not only its first (heavier: Gmail clips past ~102 KB). */
  linkEveryMention?: boolean;
  /** The footer's pictures (newsletterChrome.ts). */
  chrome?: ChromeAssets;
  /** Bracket Madness (Pete, Nov 25 2026): the week's two-region boards, the fan's own pair first. */
  bracketMadness?: { subtitle: string; boards: { url: string; alt: string; heading?: string; pairs?: { home: string; away: string }[]; writeUps?: { title: string; text: string }[] }[] };
  /**
   * It Ain't Over Till It's Over (the Week 4 TEST 2 proof): the four Total Runs
   * Leaderboards, the fan's own pair first, each with the coming week's spotlight
   * runs-only matchups under it (Pete, Nov 25 2026).
   */
  /** The close (Pete, Nov 25 2026): a thank-you to the home team's main sponsor, in the sponsor's own words. */
  sponsor?: { name: string; text: string; link?: { label: string; url: string } };
  /** The three feature stories' paragraphs; a placeholder shows until each is supplied. */
  /** Connect, Contribute, Remember (Pete, Nov 30 2026): full stories, pictures as absolute URLs. */
  features?: Partial<Record<'connect' | 'contribute' | 'remember', GazetteFeature>>;
  /** The article's promotion of the edition's Connect, Contribute and Remember features. */
  promo?: string;
  /** jump: this board's button label, shown under the board before it ("Regions 3 & 4 Leaderboard"). */
  runsLeaders?: { subtitle: string; boards: { url: string; alt: string; heading?: string; jump?: string; spotlights?: { title: string; text: string }[] }[] };
};

const esc = (value: unknown): string => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#x27;' }[c]!));
function safeUrl(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try { const u = new URL(value); return /^https?:$/.test(u.protocol) && !u.username && !u.password ? value : undefined; } catch { return undefined; }
}
const day = (iso: string, opts: Intl.DateTimeFormatOptions) => new Date(iso + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', ...opts });
const rate = (v: number) => v.toFixed(3).replace(/^0(?=\.)/, '').replace(/^-0(?=\.)/, '-');
const ipOf = (outs: number) => `${Math.floor(outs / 3)}.${outs % 3}`;
const dash = (v: number | null | undefined) => (v == null ? '—' : String(Math.round(v)));
const wlText = (wl: [number, number] | null, missing = '0-0') => (wl ? `${wl[0]}-${wl[1]}` : missing);

// The stat tables are the stat drawer's own grid on a phone (Pete, Nov 25 2026:
// "an identical copy of the stat drawer"), so Batters and Pitchers line up column
// for column: every counting stat 17px, every rate 28px, OPS+/FIP- and W-L 25px,
// the name the rest; labels centered over their numbers; the drawer's light-green
// header with yellow labels, its row lines, gold OPS+/FIP-, bold favorites and
// its number formats (gallery.tsx, .yfp-drawer .bl-box). Everything is inline, so
// a mail app that drops the style block still shows the same grid.
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const HEAD_FONT = "Oswald,'Arial Narrow','Roboto Condensed',Arial,sans-serif";
const LINE = '#e1e4e8', GOLD_C = '#b07d00', HEAD_BG = '#2e8b5f', HEAD_C = '#ffd34f';
type Col = { label: string; w: number };
const BAT_COLS: Col[] = [['OPS+', 25], ...['AB', 'H', '2B', '3B', 'HR', 'BB', 'HBP', 'SF'].map((l) => [l, 17]), ['OBP', 28], ['SLG', 28], ['OPS', 28], [CLUB_WL_LABEL, 25]].map(([label, w]) => ({ label: label as string, w: w as number }));
const PIT_COLS: Col[] = [['FIP-', 25], ...['IP', 'H', 'R', 'ER', 'HR', 'BB', 'HBP', 'K'].map((l) => [l, 17]), ['WHIP', 28], ['K/BB', 28], ['FIP', 28], [CLUB_WL_LABEL, 25]].map(([label, w]) => ({ label: label as string, w: w as number }));
// Row lines come from the table's own rules (no per-cell styling), which keeps the
// email under Gmail's 102 KB clipping limit.
const GRID = `<table class="dr" width="100%" cellpadding="0" cellspacing="0" border="1" frame="void" rules="rows" role="presentation" style="width:100%;table-layout:fixed;border-collapse:collapse;border-color:${LINE};margin:0 0 18px;font:10px/21px Arial,Helvetica,sans-serif;color:#121212;white-space:nowrap;-webkit-text-size-adjust:100%;text-size-adjust:100%;max-height:999999px">`;
const colPct=(c:Col)=> (c.w/360*100).toFixed(3)+'%';
const gridHead = (title: string, cols: Col[]) => `<tr><td width="25%" style="width:25%;padding:5px 2px;background:${HEAD_BG};color:${HEAD_C};font:bold 10px/1 Arial,sans-serif;text-align:left;white-space:nowrap">${title}</td>`
  + cols.map(c => `<td width="${colPct(c)}" style="width:${colPct(c)};padding:5px 0;background:${HEAD_BG};color:${HEAD_C};font:bold ${fitEmailText(c.label,c.w*0.84,9,true,6.5)}px/1 Arial,sans-serif;text-align:center;white-space:nowrap">${c.label}</td>`).join('') + '</tr>';
const cell = (v: string | number) => `<td>${v}</td>`;
const goldCell = (v: string) => `<td style="color:${GOLD_C};font-weight:700">${v}</td>`;
const nameCell = (row: { name: string; logo?: string; bold?: boolean; url?: string }) => {
  const logo = safeUrl(row.logo);
  const art = logo
    ? `<img src="${esc(logo)}" width="17" height="17" alt="" style="margin-right:3px;vertical-align:middle;border:0">`
    : '<span style="display:inline-block;width:17px;height:17px;margin-right:3px;vertical-align:middle"></span>';
  return `<td align="left" style="padding:0 2px;white-space:nowrap">${art}<span style="vertical-align:middle;font-size:${fitEmailText(row.name,56,10,!!row.bold,6.5)}px">${safeUrl(row.url) ? `<a href="${esc(row.url)}" style="color:${row.bold ? '#000' : '#121212'};text-decoration:none">${esc(row.name)}</a>` : esc(row.name)}</span></td>`;
};
const rowOpen = (bold?: boolean) => `<tr align="center"${bold ? ' style="font-weight:800;color:#000"' : ''}>`;
const totalRow = (label: string, cells: string[]) => `<tr align="center" style="font-weight:700"><td align="left" style="padding-left:2px;text-transform:uppercase">${label}</td>` + cells.join('') + '</tr>';
// Transactions keep the same header and row lines.
const TABLE = GRID.replace('table-layout:fixed','table-layout:auto').replace('class="dr"','class="transactions"');
const HEAD = (first: string, cols: string[]) => `<tr><td width="52" style="width:52px;padding:5px 0 5px 6px;background:${HEAD_BG};color:${HEAD_C};font:600 11px/1 ${HEAD_FONT};text-align:left;border-radius:5px 0 0 5px">${first}</td>`
  + cols.map((c) => `<td style="padding:5px 6px;background:${HEAD_BG};color:${HEAD_C};font:600 10px/1 ${HEAD_FONT};text-align:left;border-radius:0 5px 5px 0">${c}</td>`).join('') + '</tr>';

function batCells(b: number[]): string[] {
  const [, ab, h, d2, d3, hr, bb, hbp, sf] = b;
  const den = ab + bb + hbp + sf;
  const obp = den ? (h + bb + hbp) / den : 0;
  const slg = ab ? (h + d2 + 2 * d3 + 3 * hr) / ab : 0;
  return [...[ab, h, d2, d3, hr, bb, hbp, sf].map((v) => cell(v)), cell(rate(obp)), cell(rate(slg)), cell(rate(obp + slg))];
}
// The drawer's formats: WHIP as a rate (.000), K/BB as K when there is no walk, FIP to two
// places (0.00 for a player who didn't pitch); a pitcher whose FIP isn't on file gets a dash.
function pitchCells(p: { outs: number; h: number; r: number; er: number; hr: number; bb: number; hbp: number; k: number }, fip: number | null): string[] {
  const ip = p.outs / 3;
  const whip = ip ? (p.bb + p.h) / ip : 0;
  return [cell(ipOf(p.outs)), ...[p.h, p.r, p.er, p.hr, p.bb, p.hbp, p.k].map((v) => cell(v)),
    cell(rate(whip)), cell((p.bb ? p.k / p.bb : p.k).toFixed(2)), cell(fip != null ? fip.toFixed(2) : p.outs ? '—' : '0.00')];
}

// Each stat cell shrunk to its column when its number is too wide (e.g. 21-20, 1.006).
const fitCells = (cells: string[], cols: Col[], bold: boolean) => cells.map((html,i) => {
  const value=html.replace(/<[^>]+>/g,''); const size=fitEmailText(value,(cols[i]?.w||17)*0.84,10,bold,6.5);
  if(size===10)return html;
  return html.replace(/<td(?: style="([^"]*)")?>/,(_m,style)=>`<td style="${style?style+';':''}font-size:${size}px">`);
});
const fitRow = (cells: string[], cols: Col[], bold: boolean) => fitCells(cells, cols, bold).join('');

function tables(t: GazetteTables, favorites = false): { html: string; text: string[] } {
  const missingWl = favorites ? '—' : '0-0';
  const bat = [GRID, gridHead('BATTERS', BAT_COLS)];
  const text: string[] = [['BATTERS', ...BAT_COLS.map(c => c.label)].join(' | ')];
  // Plain-text editions use exactly the same ordered numeric cells as HTML.
  const textRow = (name: string, cells: string[]) => [name, ...cells.map(c => c.replace(/<[^>]+>/g, ''))].join(' | ');
  const sum = Array(9).fill(0);
  for (const row of t.batters) {
    row.b.forEach((v, i) => { sum[i] += v; });
    const values = [goldCell(dash(row.b[0] > 0 ? row.opsPlus : null)), ...batCells(row.b), cell(wlText(row.wl, missingWl))];
    bat.push(rowOpen(row.bold) + nameCell(row) + fitRow(values, BAT_COLS, !!row.bold) + '</tr>');
    text.push(textRow(row.name, values));
  }
  const batTotal = [goldCell(dash(t.teamOpsPlus)), ...batCells(sum), cell(wlText(t.totalWl, missingWl))];
  bat.push(totalRow('BATTERS', fitCells(batTotal, BAT_COLS, true)) + '</table>');
  text.push(textRow('BATTERS', batTotal));
  const pit = [GRID, gridHead('PITCHERS', PIT_COLS)];
  text.push(['PITCHERS', ...PIT_COLS.map(c => c.label)].join(' | '));
  const tot = { outs: 0, h: 0, r: 0, er: 0, hr: 0, bb: 0, hbp: 0, k: 0 };
  let fipSum = 0, fipOuts = 0;
  for (const row of t.pitchers) {
    (Object.keys(tot) as (keyof typeof tot)[]).forEach((key) => { tot[key] += row[key]; });
    if (row.fip != null && row.outs) { fipSum += row.fip * row.outs; fipOuts += row.outs; }
    const values = [goldCell(dash(row.outs > 0 ? row.fipMinus : null)), ...pitchCells(row, row.outs ? row.fip : null), cell(wlText(row.wl, missingWl))];
    pit.push(rowOpen(row.bold) + nameCell(row) + fitRow(values, PIT_COLS, !!row.bold) + '</tr>');
    text.push(textRow(row.name, values));
  }
  const pitTotal = [goldCell(dash(t.teamFipMinus)), ...pitchCells(tot, !favorites && fipOuts ? fipSum / fipOuts : null), cell(wlText(t.totalWl, missingWl))];
  pit.push(totalRow('PITCHERS', fitCells(pitTotal, PIT_COLS, true)) + '</table>');
  text.push(textRow('PITCHERS', pitTotal));
  const key = clubWlKey('week');
  text.push(key);
  return { html: bat.join('\n') + '\n' + pit.join('\n') + '<p style="margin:0 22px 14px;font:11px/1.4 Arial,Helvetica,sans-serif;color:#666;white-space:normal">' + esc(key) + '</p>', text };
}

// A scoreboard picture across the newsletter's full width (600px); with a link, the whole
// picture is one link (Pete, Dec 1 2026: never cut a board into slices).
const WIDE = (url: string, alt: string, href?: string) => (safeUrl(href) ? `<a href="${esc(href)}" style="display:block;text-decoration:none">` : '') + `<img src="${esc(url)}" width="600" alt="${esc(alt)}" style="display:block;width:100%;max-width:600px;height:auto;margin:0 auto;border:0">` + (safeUrl(href) ? '</a>' : '');
const STYLE = '.p{padding:22px 22px}.h{text-align:center;font:bold 19px/1.3 Arial,Helvetica,sans-serif;margin:0 0 12px}.k{text-align:center;font:bold 10px Arial;letter-spacing:.17em;color:#19583f;margin:0 0 6px}.sec{border-bottom:3px solid #202820}@media only screen and (max-width:600px){.lz td.lzc{display:block!important;width:100%!important;padding:0!important}.lz td.lzg{display:none!important}.dr td{padding-left:0!important;padding-right:0!important}.dr td:first-child{padding-left:2px!important}}';
const FEATURES = [{ key: 'connect', heading: 'Connect' }, { key: 'contribute', heading: 'Contribute' }, { key: 'remember', heading: 'Remember' }] as const;
export type GazetteFeature = { kicker?: string; title: string; image?: { url: string; alt: string }; inset?: number; paragraphs: string[];
  steps?: { title: string; text: string; images: { url: string; caption: string }[] }[]; closing?: string[]; link?: { label: string; url: string }; button?: { label: string; url: string };
  /** A list of players, each linked to his profile (Pete, Dec 1 2026). */
  roster?: { heading: string; players: { name: string; level: string; url: string }[] };
  /** The video the picture opens, with a play caption under it. */
  video?: { url: string; label: string } };
// One feature story, in the edition's text margins; its picture runs the full width.
function featureHtml(heading: string, f: GazetteFeature): string {
  const pic = (u: string, alt: string) => safeUrl(u) ? `<img src="${esc(safeUrl(u)!)}" alt="${esc(alt)}" width="600" style="display:block;width:100%;max-width:600px;height:auto;border:0">` : '';
  const stepPics = (imgs: { url: string; caption: string }[]) => imgs.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:4px 0 14px"><tr>`
    + imgs.map((m) => `<td valign="top" width="50%" style="width:50%;padding:0 6px 0 0;font:12px/1.35 Arial,Helvetica,sans-serif;color:#555">${safeUrl(m.url) ? `<img src="${esc(safeUrl(m.url)!)}" alt="${esc(m.caption)}" width="260" style="display:block;width:100%;max-width:260px;height:auto;border:1px solid #d7dacd;border-radius:8px">` : ''}<div style="padding-top:6px">${esc(m.caption)}</div></td>`).join('')
    + (imgs.length === 1 ? '<td width="50%"></td>' : '') + `</tr></table>` : '';
  return `<div style="padding:26px 0 24px;border-top:3px solid #202820;border-bottom:3px solid #202820;margin-bottom:18px"><div style="padding:0 22px">`
    + `<p style="margin:0 0 6px;font:bold 12px Arial,Helvetica,sans-serif;letter-spacing:.2em;color:#19583f;text-transform:uppercase">${esc(heading)}${f.kicker ? ` · ${esc(f.kicker)}` : ''}</p>`
    + `<h2 style="margin:0 0 14px;${H2}">${esc(f.title)}</h2></div>`
    + (f.image && f.inset == null ? `<div style="padding:0 0 16px">${f.video && safeUrl(f.video.url) ? `<a href="${esc(safeUrl(f.video.url)!)}" style="text-decoration:none">${pic(f.image.url, f.image.alt)}</a>`
        + `<p style="margin:8px 22px 0;font:bold 15px/1.35 Arial,Helvetica,sans-serif"><a href="${esc(safeUrl(f.video.url)!)}" style="color:#19583f;text-decoration:none">&#9654; ${esc(f.video.label)}</a></p>` : pic(f.image.url, f.image.alt)}</div>` : '')
    // Magazine style: the picture smaller, inside the story, the text wrapping beside it.
    + `<div style="padding:0 22px">` + f.paragraphs.map((t, i) => (f.image && f.inset === i && safeUrl(f.image.url)
      ? `<img src="${esc(safeUrl(f.image.url)!)}" alt="${esc(f.image.alt)}" width="250" align="right" style="float:right;width:46%;max-width:250px;height:auto;margin:4px 0 10px 16px;border:0">` : '') + P(t)).join('')
    + `<div style="clear:both"></div>`
    + (f.steps || []).map((st) => `<h3 style="margin:18px 0 6px;font:bold 18px/1.25 Arial,Helvetica,sans-serif;text-transform:uppercase">${esc(st.title)}</h3>${P(st.text)}${stepPics(st.images)}`).join('')
    + (f.closing || []).map((t) => `<p style="margin:14px 0 0;font:bold 17px/1.3 Arial,Helvetica,sans-serif;text-align:center">${esc(t)}</p>`).join('')
    + (f.roster?.players.length ? `<p style="margin:16px 0 6px;font:bold 13px Arial,Helvetica,sans-serif;letter-spacing:.12em;color:#19583f;text-transform:uppercase">${esc(f.roster.heading)}</p>`
      + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">` + f.roster.players.map((pl) => `<tr><td style="padding:4px 0;border-bottom:1px solid #e3e5dc;font:15px/1.35 Arial,Helvetica,sans-serif">`
        + (safeUrl(pl.url) ? `<a href="${esc(safeUrl(pl.url)!)}" style="color:#0645ad;text-decoration:underline;font-weight:normal;font-size:inherit">${esc(pl.name)}</a>` : `<b>${esc(pl.name)}</b>`)
        + `</td><td align="right" style="padding:4px 0;border-bottom:1px solid #e3e5dc;font:12px/1.35 Arial,Helvetica,sans-serif;color:#646b60;text-align:right">${esc(pl.level)}</td></tr>`).join('') + `</table>` : '')
    + (f.link && safeUrl(f.link.url) ? `<p style="margin:14px 0 0;font:bold 14px Arial,Helvetica,sans-serif"><a href="${esc(safeUrl(f.link.url)!)}" style="color:#19583f">${esc(f.link.label)}</a></p>` : '')
    + (f.button && safeUrl(f.button.url) ? `<p style="margin:18px 0 0;text-align:center"><a href="${esc(safeUrl(f.button.url)!)}" style="display:inline-block;padding:14px 26px;background:#111;color:#fff;font:bold 15px Arial,Helvetica,sans-serif;letter-spacing:.06em;text-decoration:none;text-transform:uppercase;border-radius:4px">${esc(f.button.label)}</a></p>` : '')
    + `</div></div>`;
}
const featureText = (heading: string, f: GazetteFeature) => [heading.toUpperCase(), f.kicker || '', f.title.toUpperCase(), ...f.paragraphs,
  ...(f.video ? [`${f.video.label}: ${f.video.url}`] : []),
  ...(f.roster ? [f.roster.heading.toUpperCase(), ...f.roster.players.map((pl) => `${pl.name} (${pl.level}) ${pl.url}`)] : []),
  ...(f.steps || []).flatMap((st) => [st.title.toUpperCase(), st.text]), ...(f.closing || []), f.link ? `${f.link.label} ${f.link.url}` : '', f.button ? `${f.button.label}: ${f.button.url}` : ''];
// Names in the text link to their pages (Pete, Dec 1 2026); without addresses, just the words.
export { titleCase } from './newsletterTitle';
const LINK = 'color:#0645ad;font-weight:normal;font-size:inherit;text-decoration:underline';
const SPOTLIGHT_FONT = 'font:bold 18px/1.3 Arial,Helvetica,sans-serif';
const HEADLINE_LINK = SPOTLIGHT_FONT + ';color:#0645ad;text-decoration:none';
/** Older frozen story labels may carry a trailing seed. Preserve IDs and scores. */
export function gazetteArticleWords(text: string): string {
  return text.replace(/\[\[s:(\d+)\|([^\]]+)\]\](?:\s+\(#(\d+)\))?/g,(_m,id:string,label:string,outside?:string)=>{
    const tail=/\s+\(#(\d+)\)$/.exec(label);
    const seed=outside||tail?.[1];
    const name=tail?label.slice(0,tail.index):label;
    return '[[s:'+id+'|'+(seed?'(#'+seed+') ':'')+name+']]';
  });
}
export function gazetteHeadlineWords(title: string): string {
  return gazetteArticleWords(title)
    .replace(/\[\[s:(\d+)\|([^\]]+)\]\]/g,(_m,id:string,label:string)=>
      '[[s:'+id+'|'+label.replace(/^(?:\(#\d+\)|No\.\s*\d+|#\d+)\s*/i,'').replace(/\s+Alumni$/i,'')+']]')
    .replace(/\s*\(#\d+\)/g,'')
    .replace(/\bNo\.\s*\d+\s+/gi,'')
    .trim();
}
export function gazetteArticleHtml(text: string, book?: LinkBook, seen?: Set<string>): string {
  return linkTags(esc(gazetteArticleWords(text)),book,LINK,seen)
    .replace(/(\(#\d+\)|\bNo\.\s*\d+\b)/g,'<span class="gazette-seed" style="font-size:10px;line-height:1;font-weight:normal;vertical-align:baseline">$1</span>');
}

/** Two centered phrases at a colon, not a break inside a team name.
 * Very long phrases may wrap naturally on narrow phones rather than overflow.
 * The link has the exact same font as the rest of the headline; body links are unchanged.
 */
export function gazetteSpotlightHeadline(title: string, book?: LinkBook): string {
  const t=titleCase(gazetteHeadlineWords(title));
  const split=/^([^:\[\]]+):\s+(.+)$/.exec(t);
  const phrases=split ? [split[1]+':',split[2]] : [t];
  return '<h3 class="gazette-spotlight-title" style="margin:0 0 8px;'+SPOTLIGHT_FONT+';color:#19583f;text-align:center">'
    +phrases.map(phrase=>'<span style="display:block;max-width:100%">'+linkTags(esc(phrase),book,HEADLINE_LINK)+'</span>').join('')+'</h3>';
}
// A section headline (Pete, Dec 2 2026): bold, centered, all capitals, in at most two lines.
const H2 = 'font:bold 19px/1.3 Arial,Helvetica,sans-serif;text-align:center;text-transform:uppercase;color:#111';
const P = (text: string, extra = '', book?: LinkBook, font = '14px/1.45', seen?: Set<string>) => `<p style="margin:0 0 12px;font:${font} Arial,Helvetica,sans-serif;text-align:left${extra}">${gazetteArticleHtml(text, book, seen)}</p>`;

export function renderWeeklyGazetteLayout(input: WeeklyGazetteInput): { html: string; text: string } {
  for (const iso of [input.issueDateISO, input.periodStartISO, input.periodEndISO]) if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) throw new Error('The Gazette needs ISO dates.');
  const school = input.schoolName;
  const masthead = safeUrl(input.mastheadUrl);
  const mastheadDate = gazetteWeekLabel(input.periodStartISO,input.issueDateISO);
  const place = gazettePlace(input.schoolPlace);
  const mastheadAlt = GAZETTE_TITLE+' | '+mastheadDate+' | '+school.toUpperCase()+(place?' ('+place+')':'');
  const board = safeUrl(input.scoreboardUrl);
  const weekOf = `Week of ${day(input.periodStartISO, { month: 'long', day: 'numeric' })}–${day(input.periodEndISO, { month: 'long', day: 'numeric', year: 'numeric' })}`;
  const issue = day(input.issueDateISO, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  const greeting = input.firstName ? `Hi ${input.firstName},` : 'Hi,';
  const alumni = tables(input.alumni);
  const favs = input.favorites ? tables(input.favorites.tables, true) : null;
  const drawer = safeUrl(input.links.statDrawer);
  const sponsorLink = input.sponsor?.link && safeUrl(input.sponsor.link.url) ? input.sponsor.link : undefined;
  // The sponsor's words, with its site's name made a link where it appears.
  const sponsorHtml = input.sponsor ? P(input.sponsor.text).replace(
    sponsorLink ? esc(sponsorLink.label) : '\u0000', sponsorLink ? `<a href="${esc(sponsorLink.url)}" style="color:#19583f">${esc(sponsorLink.label)}</a>` : '') : '';
  const leaders = (input.runsLeaders?.boards || []).flatMap((b) => { const url = safeUrl(b.url); return url ? [{ ...b, url }] : []; });
  const madness = (input.bracketMadness?.boards || []).flatMap((b) => { const url = safeUrl(b.url); return url ? [{ url, alt: b.alt, heading: b.heading, pairs: b.pairs || [], writeUps: b.writeUps || [] }] : []; });
  // A write-up or spotlight: a bold green title over its text, inside the text margins.
  // Each name links where it first appears in the email (later mentions are plain words).
  const book = input.linkBook, seen = input.linkEveryMention ? undefined : new Set<string>();
  const L = (t: string, _color = '#19583f') => linkTags(esc(t), book, LINK, seen);
  const boardsLink = safeUrl(input.links.boards);
  const items = (list: { title: string; text: string }[]) => list.length ? `<div style="padding:0 22px">` + list.map((m) => `${gazetteSpotlightHeadline(m.title, book)}${P(m.text, '', book, undefined, seen)}`).join('') + `</div>` : '';
  // The header over a board's write-ups (Pete, Dec 2 2026 markup): "UPCOMING MATCHUPS" bold and
  // centered, "Round 5 | June 15 – July 5" under it, then the region's name over its matchups.
  // Reads "Region 1 · Title — detail"; an older stored heading without those parts still shows.
  const heading = (h?: string) => { if (!h) return ''; const t = untag(h);
    const regional = /^(Regions \d+ & \d+) · (.+)$/.exec(t);
    if (regional) {
      const [round, ...detail] = regional[2].split(' · ');
      return '<div style="padding:12px 22px 8px;text-align:center"><div style="font:bold 17px/1.3 Arial,Helvetica,sans-serif;color:#19583f;text-transform:uppercase">' + esc(regional[1]) + '</div><div style="font:bold 14px/1.3 Arial,Helvetica,sans-serif;color:#202820">' + esc(round) + '</div>' + (detail.length ? '<div style="font:14px/1.3 Arial,Helvetica,sans-serif;color:#333">' + esc(detail.join(' · ')) + '</div>' : '') + '</div>';
    }
    const m = /^(Region \d+) · (.*?)(?: — (.*))?$/.exec(t);
    const [region, title, rest] = m ? [m[1], m[2], m[3]] : ['', ...t.split(' — ')];
    return `<div style="padding:12px 22px 2px;text-align:center"><div style="font:bold 17px/1.3 Arial,Helvetica,sans-serif;text-transform:uppercase;color:#111">${esc(title)}</div>`
      + (rest ? `<div style="margin-top:3px;font:14px/1.3 Arial,Helvetica,sans-serif;color:#333">${esc(rest.charAt(0).toUpperCase() + rest.slice(1))}</div>` : '')
      + (region ? `<div style="margin-top:16px;font:bold 16px/1.3 Arial,Helvetica,sans-serif;text-transform:uppercase;color:#111">${esc(region)}</div>` : '') + `</div>`; };
  // Next round's matchups, one column in a thin box (Pete, Dec 1-2 2026): the home school across the width,
  // "vs." centered, the visitor across the width under it.
  const matchups = (pairs: { home: string; away: string }[]) => pairs.length ? `<div style="margin:6px 22px 16px;border:1px solid #c9cdc4">`
    + pairs.map((m, i) => `<div style="padding:9px 10px;${i ? 'border-top:1px solid #e3e5dc;' : ''}text-align:center;font:bold 14px/1.35 Arial,Helvetica,sans-serif;color:#202820">`
      + `<div>${L(m.home, '#202820')}</div><div style="margin:2px 0;font:11px/1 Arial,Helvetica,sans-serif;color:#646b60;letter-spacing:.08em">VS.</div><div>${L(m.away, '#202820')}</div></div>`).join('')
    + `</div>` : '';
  // The footer every Digest and Gazette shares (Pete, Dec 1 2026).
  const footer = sharedFooter({ schoolName: school, hub: input.links.hub, assets: input.chrome, unsubscribeUrl: input.links.unsubscribe });
  const html = [
    `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="x-apple-disable-message-reformatting"><title>${esc(input.subject)}</title><style>${STYLE}</style></head><body style="margin:0;background:#ffffff;-webkit-text-size-adjust:100%;text-size-adjust:100%"><div style="width:100%;max-width:600px;margin:0 auto;background:#ffffff;color:#202820;font-family:Arial,Helvetica,sans-serif">`,
    masthead ? `<img class="gazette-masthead" src="${esc(masthead)}" width="600" alt="${esc(mastheadAlt)}" style="display:block;width:100%;max-width:600px;height:auto;margin:0;border:0">`
      // No extra remote asset in the fallback; missing artwork must not block fan emails.
      : `<table class="gazette-masthead" aria-label="${esc(GAZETTE_TITLE)}" role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;margin:0;border-collapse:collapse;color:#171a18;background:#fff"><tr><td colspan="2" style="border-bottom:2px solid #171a18"><span style="display:inline-block;background:#171a18;color:#fff;font:bold 12px/18px Arial,Helvetica,sans-serif;padding:0 5px">YAT?STATS</span></td></tr><tr><td style="padding:0 4px 0 8px;vertical-align:middle"><div style="font:normal 48px/1 Georgia,serif;letter-spacing:-2px">gazette</div><div style="font:12px/1.2 Arial,Helvetica,sans-serif">${esc(mastheadDate)}</div></td><td style="padding:2px 8px 0 0;text-align:right;font:bold 10px/1.3 Arial,Helvetica,sans-serif">CONNECT<br>CONTRIBUTE<br>REMEMBER</td></tr><tr><td colspan="2" style="padding:1px 8px 2px;font:bold 10px/1.2 Arial,Helvetica,sans-serif">${esc(school.toUpperCase())}${place?' <span style="font:normal 9px/1.2 Arial,Helvetica,sans-serif">('+esc(place)+')</span>':''}</td></tr><tr><td colspan="2" style="border-top:2px solid #171a18;text-align:right"><span style="display:inline-block;background:#171a18;color:#fff;font:normal 10px/18px Arial,Helvetica,sans-serif;padding:0 5px">ALUMNI WEEKLY STATS &amp; MORE</span></td></tr></table>`,
    // Pete, Nov 25 2026: 2. the home team's weekly stats, 3. the SuperFan's other
    // favorites, 4. the home team's Fantasy article (with its board, the feature
    // promotion and the sponsor's thank-you), then the tournament's boards.
    // The stat sections sit 8px from the edge like the drawer's tables; their text keeps the 22px margin.
    `<div style="padding:0 0 24px;border-bottom:3px solid #202820">`,
    alumni.html,
    `<div style="padding:0 22px"><p style="margin:0 0 14px;font:11px Arial,Helvetica,sans-serif;color:#666">OPS+ and FIP- come from each player's stored tournament Stat Ledger.</p>`,
    drawer ? `<p style="margin:0;text-align:left;font:bold 13px Arial,Helvetica,sans-serif"><a href="${esc(drawer)}" style="color:#19583f">See each day of the week in the stat drawer →</a></p>` : '',
    `</div></div>`,
    favs && input.favorites ? `<div style="padding:26px 0 24px;border-bottom:3px solid #202820"><div style="padding:0 22px"><h2 style="margin:0 0 4px;${H2}">SuperFan Weekly Stats</h2>`
      + `<p style="margin:0 0 16px;text-align:left;font:12px Arial,Helvetica,sans-serif;color:#666">Your ${input.favorites.count} favorites from outside ${esc(school)}. OPS+, FIP- and W-L are shown for players in the tournament.</p></div>\n${favs.html}`
      + favoriteTransactions(input.transactions || [])
      + `</div>` : '',
    // The scoreboards run the full width of the newsletter (Pete, Nov 25 2026): each
    // picture sits outside the 22px text margins, the text around it stays inside.
    `<div style="padding:26px 22px 0"><p style="margin:0 0 8px;text-align:left;font:bold 12px Arial,Helvetica,sans-serif;letter-spacing:.2em;color:#19583f">${esc(school.toUpperCase())}'S WEEK</p>`,
    `<h2 style="margin:0 0 14px;${H2}"><span style="display:inline-block">${esc(untag(gazetteHeadlineWords(input.story.title)).replace(/\.$/, ''))}</span></h2>${P(greeting, ';margin-bottom:6px')}`,
    // READ MORE after the setup line's "culminates with a bang!" (Pete, Nov 30 2026).
    ...input.story.paragraphs.map((p) => readMore(P(p, '', book, undefined, seen), input.links.readMore)),
    // The article's close belongs to the article, above the board (Pete, Nov 29 2026).
    input.promo ? P(input.promo) : '', sponsorHtml,
    `<p style="margin:0 0 6px;font:bold 17px/1.3 Arial,Helvetica,sans-serif">See you online!</p>`,
    `</div>`,
    board ? `<div style="padding:6px 0 18px">${WIDE(board, input.scoreboardAlt || 'Scoreboard', boardsLink)}</div>` : '',
    `<div style="border-bottom:3px solid #202820"></div>`,
    madness.length ? `<div style="padding:26px 0 24px;border-bottom:3px solid #202820"><div style="padding:0 22px"><h2 style="margin:0 0 4px;${H2}">Bracket Madness<br>Around the Country</h2>`
      + `<p style="margin:0 0 16px;text-align:center;font:14px Arial,Helvetica,sans-serif;color:#666">${esc(input.bracketMadness!.subtitle)}</p></div>`
      // One board per region, each followed by its write-ups (Pete, Nov 29 2026): Game 1 week the
      // upsets, Game 2 week the sweeps, Game 3 week next round's bracket matchups.
      + madness.map((b) => `<div style="padding:0 0 12px">${WIDE(b.url, b.alt, boardsLink)}</div>` + heading(b.heading) + matchups(b.pairs) + items(b.writeUps) + `<div style="height:18px"></div>`).join('') + `</div>` : '',
    // It Ain't Over Till It's Over (Pete, Nov 30 2026): four two-region leaderboards, each followed
    // by its Most Runs matchups; Connect, Contribute and Remember sit between them.
    leaders.length ? `<div class="total-runs-leaderboard" style="padding:26px 8px 8px">${totalRunsIntroHtml('TOTAL RUNS THROUGH ' + day(input.periodEndISO, { month: 'long', day: 'numeric' }).toUpperCase(), dailyRunsThrough(input.week, null))}</div>` : '',
    ...[0, 1, 2, 3].map((g) => {
      // Each leaderboard has an anchor; after its matchups, a button jumps to the next one inside
      // the email (Pete, Dec 1 2026). A mail app that ignores the jump just stays put.
      const next = leaders[g + 1];
      const jump = next ? `<div style="padding:2px 22px 4px;text-align:center"><a href="#leaders-${g + 2}" style="display:inline-block;padding:10px 18px;background:#19583f;color:#ffffff;font:bold 13px Arial,Helvetica,sans-serif;letter-spacing:.06em;text-decoration:none;text-transform:uppercase;border-radius:4px">${esc(next.jump || 'Next leaderboard')} &darr;</a></div>` : '';
      const group = leaders.slice(g, g + 1).map((b) => `<div id="leaders-${g + 1}" style="padding:0 0 12px">${WIDE(b.url, b.alt, boardsLink)}</div>` + heading(b.heading) + items(b.spotlights || []) + jump + `<div style="height:16px"></div>`).join('');
      const f = FEATURES[g];
      // A school without a story for this slot shows no block (never a placeholder to real fans).
      const story = f ? input.features?.[f.key] : undefined;
      const feature = f && story ? featureHtml(f.heading, story) : '';
      // Without leaderboards the three features still run, one after another.
      return leaders.length ? group + feature : feature;
    }),
    footer.html,
    `</div></body></html>`,
  ].filter(Boolean).join('\n');
  const text = [
    GAZETTE_TITLE.toUpperCase(), mastheadDate, school+(place?' ('+place+')':''), `WEEKLY EDITION · WEEK ${input.week} · ${issue}`,
    `${school.toUpperCase()} ALUMNI WEEKLY STATS`, weekOf, `${school}'s ${input.alumniCount} active alumni. Your favorites are in bold.`, ...alumni.text,
    drawer ? `See each day of the week in the stat drawer: ${drawer}` : '',
    ...(favs && input.favorites ? ['SUPERFAN WEEKLY STATS', `Your ${input.favorites.count} favorites from outside ${school}.`, ...favs.text] : []),
    ...(favs && input.transactions?.length ? ["YOUR FAVORITES' TRANSACTIONS", ...input.transactions.map((t) => `${transactionDate(t.date)}: ${t.text}`)] : []),
    `${school.toUpperCase()}'S WEEK`, untag(gazetteHeadlineWords(input.story.title)).toUpperCase(), greeting, ...input.story.paragraphs.map(p=>untag(gazetteArticleWords(p))), safeUrl(input.links.readMore) ? `Read more: ${safeUrl(input.links.readMore)}` : '', input.promo || '', input.sponsor?.text || '', 'See you online!',
    ...(madness.length ? ['BRACKET MADNESS AROUND THE COUNTRY', input.bracketMadness!.subtitle, ...madness.flatMap((b) => [b.alt, untag(b.heading || ''), ...b.pairs.map((m) => `${untag(m.home)} vs. ${untag(m.away)}`), ...b.writeUps.flatMap((m) => [untag(titleCase(gazetteHeadlineWords(m.title))), untag(gazetteArticleWords(m.text))])])] : []),
    ...(leaders.length ? [TOTAL_RUNS_HEADING, 'TOTAL RUNS THROUGH ' + day(input.periodEndISO, { month: 'long', day: 'numeric' }).toUpperCase(), '(' + dailyRunsThrough(input.week, null) + ')', TOTAL_RUNS_INTRO, TOTAL_RUNS_COPY] : []),
    ...[0, 1, 2, 3].flatMap((g) => [...leaders.slice(g, g + 1).flatMap((b) => [b.alt, untag(b.heading || ''), ...(b.spotlights || []).flatMap((m) => [untag(titleCase(gazetteHeadlineWords(m.title))), untag(gazetteArticleWords(m.text))])]),
      ...(FEATURES[g] && input.features?.[FEATURES[g].key] ? featureText(FEATURES[g].heading, input.features[FEATURES[g].key]!) : [])]),
    footer.text,
  ].filter(Boolean).join('\n\n');
  return { html, text };
}
