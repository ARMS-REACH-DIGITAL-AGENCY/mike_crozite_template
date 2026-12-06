import { SETUP_BANG } from './dailyGameStory';
import { fitEmailText } from './emailFit';
import { digestScoreboardFont } from './fonts/bebasNeue';
import { linkTags, playerUrl, untag, type LinkBook } from './newsletterLinks';
import { titleCase } from './newsletterTitle';
import { brandBar, sharedFooter, favoriteTransactions, transactionDate, TOTAL_RUNS_HEADING, TOTAL_RUNS_INTRO, TOTAL_RUNS_COPY, totalRunsIntroHtml, type ChromeAssets } from './newsletterChrome';
import { dailyRunsThrough, type DailyRunsBoard } from './dailyRunsLeaderboard';

/**
 * Presentation only: every statistic, score, story and asset is supplied by the
 * finished-publication reader. This module must not query, score, or send.
 *
 * Layout reference: Pete's Daily-Oct07-pcdaction-phone-8(1).pdf. Masthead and
 * board palette/geometry were recovered from the Tribune release renderer
 * (0483e1a) and newsletter preview (7d1f0c3). The Nov 19 handoff removes public
 * rehearsal banners; its mobile scoreboard remains a single column.
 *
 * Masthead, Next Game line and ASB medallion: Pete's Nov 22 2026 phone mockups,
 * measured (eyebrow, rule, date | MY FAVORITES | weekday, school logo + city +
 * name left, public/img/newsletter/daily-digest-logo.png right, rule). Sizes are
 * the mockup's proportions at a 390 px phone; desktop is the same scaled up.
 */

type DailyDoubleArtSlices = { top: string; cells: { url: string; width: number; href?: string; alt: string }[] };
export type DailyDigestFavoriteRow = {
  player_name?: string;
  /** Who he is, for the link to his profile (Pete, Dec 1 2026). */
  yatid?: string; hsid?: number | string;
  /** e.g. "Wednesday, 10/14 vs PEO" — his team's next scheduled game, as saved with the edition. */
  next_game?: string;
  team_name?: string;
  level?: string;
  /** "Mount Lebanon (Pittsburgh, PA)": only for a player from another school. */
  school?: string;
  line: string;
};

export type DailyDigestSlot = {
  home: boolean;
  homeLabel: string;
  awayLabel: string;
  homeSeed?: string;
  awaySeed?: string;
  homeCity?: string;
  awayCity?: string;
  homeInnings: unknown[];
  awayInnings: unknown[];
  homeRuns: unknown;
  awayRuns: unknown;
};

export type DailyDigestEditorial = {
  kicker?: string;
  title: string;
  body: string;
  url: string;
  cta?: string;
  /** The story's picture (Pete, Nov 30 2026: the Gazette's Connect, Contribute and Remember). */
  imageUrl?: string;
  imageAlt?: string;
  /** A tall phone screenshot: shown narrower, so it doesn't fill the whole screen. */
  imageNarrow?: boolean;
};

export type DailyDigestPresentation = {
  schoolLogo?: string;
  /** Unused since Nov 30 2026 (Pete: "The Daily Digest logo sucks. Lose it."). */
  mastheadLogo?: string;
  /** The READ MORE page after the story's setup line: the tournament, the scoring, the sweepstakes rules. */
  tournamentUrl?: string;
  /** The masthead: the school's Row 2 (crest, city, school, THE DAILY DIGEST REPORT), drawn per school. */
  mastheadImage?: string;
  sponsor?: {
    name: string;
    logoUrl?: string;
    imageUrl?: string;
    url?: string;
    intro?: string;
  };
  dailyDouble?: { imageUrl: string; url?: string; alt?: string };
  /** The Daily Double as Pete's arch design, in slices: the top band, then one slice per card. */
  dailyDoubleArt?: { wide?: DailyDoubleArtSlices; stack: DailyDoubleArtSlices };
  /** THE DAILY DOUBLE / DID YOU KNOW...? starburst (Pete's dd-phone design). */
  dailyDoubleLogo?: string;
  connect?: DailyDigestEditorial;
  contribute?: DailyDigestEditorial;
  remember?: DailyDigestEditorial;
  links?: { home?: string; favorites?: string; scoreboard?: string; pickTeams?: string };
  /** The YAT?STATS logo on the green bars and the footer's pictures (Pete, Dec 1 2026). */
  chrome?: ChromeAssets;
  /** Where names in the stories link to (newsletterLinks.ts). */
  linkBook?: LinkBook;
  /** The fan's opt-out link (unsubscribe.ts). */
  unsubscribeUrl?: string;
};

export type DailyDigestLayoutInput = {
  subject: string;
  schoolName: string;
  schoolLocation: string;
  issueDateISO: string;
  statsDateISO: string;
  firstName: string;
  isSuperfan: boolean;
  favoriteCount: number;
  favoriteRows: DailyDigestFavoriteRow[];
  /** The fan's favorites' transactions that day, in MLB's own words (Pete, Nov 24 2026). */
  transactions?: { date: string; type: string; text: string }[];
  regionLabel?: string;
  story?: { title: string; story: string; seriesNote: string; shoutouts: string[] };
  /** The home school's game first, then its region's top scores (Pete, Nov 24 2026). */
  slots: DailyDigestSlot[];
  /** The drawn region board for this school and day; when present it replaces the HTML board. */
  scoreboardImage?: string;
  runsLeaderboard?: DailyRunsBoard;
  runsLeaderboardImage?: string;
  presentation?: DailyDigestPresentation;
};

const escapeHtml = (value: unknown): string => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]!));

const plain = (value: unknown): string => value === null || value === undefined ? '' : String(value);

/** Never accept script URLs; embedded raster assets allow offline previews. */
function safeUrl(value: string | undefined, image = false): string | undefined {
  if (!value || /[\u0000-\u001f\u007f]/.test(value)) return undefined;
  const candidate = value.trim();
  if (image && /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(candidate)) return candidate;
  try {
    const parsed = new URL(candidate);
    return /^(?:https?:)$/.test(parsed.protocol) && !parsed.username && !parsed.password ? candidate : undefined;
  } catch {
    return undefined;
  }
}

function link(label: string, url?: string, className = ''): string {
  const href = safeUrl(url);
  return href ? `<a${className ? ` class="${className}"` : ''} href="${escapeHtml(href)}">${label}</a>` : label;
}

function dateParts(iso: string): { weekday: string; date: string; stats: string; masthead: string } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) throw new Error('Daily Digest needs an ISO publication date.');
  const date = new Date(`${iso}T12:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== iso) throw new Error('Daily Digest date is invalid.');
  return {
    weekday: new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: 'UTC' }).format(date),
    date: new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(date),
    stats: new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(date),
    // Masthead dateline, year first (Pete's Nov 22 2026 mockup): 2027 March 25.
    masthead: `${date.getUTCFullYear()} ${new Intl.DateTimeFormat('en-US', { month: 'long', timeZone: 'UTC' }).format(date)} ${date.getUTCDate()}`,
  };
}

// The Digest is a light design: say so to email apps, and keep it readable in
// apps that force dark mode anyway (Outlook's [data-ogsc]/[data-ogsb] rewrite,
// Pete, Nov 24 2026: Outlook showed dark gray text on dark).
const DARK_SAFE = `:root{color-scheme:light only;supported-color-schemes:light only}[data-ogsc] .fav-text,[data-ogsc] .fav-text strong,[data-ogsc] .intro,[data-ogsc] .mast-city,[data-ogsc] .mast-name,[data-ogsc] .mast-dateline td{color:#f2f2ea!important}[data-ogsc] .favorite-link a,[data-ogsc] .eyebrow{color:#9fd9b4!important}[data-ogsc] .fav-head{color:#f5d76e!important}[data-ogsc] .lt-text,[data-ogsc] .story-small,[data-ogsc] .story-small a{color:#eef0e8!important}[data-ogsc] .lt-title,[data-ogsc] .lt-title a,[data-ogsc] .story-title{color:#ffffff!important}[data-ogsc] .lt-link,[data-ogsc] .lt-link a,[data-ogsc] .scoreboard-link a,[data-ogsc] .favorite-empty{color:#9fd9b4!important}[data-ogsc] .lt-kicker{color:#ff6b6b!important}[data-ogsc] .lt-head{color:#f5d76e!important}@media (prefers-color-scheme:dark){.fav-text,.fav-text strong{color:#202820!important}.fav{background:#ffffff!important}}@media(max-width:600px){.favorite-next,.favorite-next-game,.fav-tx,.mast-name,.mast-city{font-size:12px!important}.mast-brand img{width:110px!important}.story-small-title{font-size:15px!important}}`;
const STYLE = DARK_SAFE + `
@font-face{font-family:"Digest Scoreboard";font-style:normal;font-weight:400 700;src:url("${digestScoreboardFont}") format("woff2");font-display:swap;}
*{box-sizing:border-box}html,body{margin:0;padding:0}body{background:#ffffff;color:#202820;font-family:Georgia,'Times New Roman',serif;-webkit-text-size-adjust:100%}a{color:#19583f}img{max-width:100%;height:auto;border:0}p{margin:0 0 15px}h1,h2,h3{margin:0;font-weight:700}table{border-spacing:0} .paper{width:100%;max-width:600px;margin:0 auto;background:#ffffff} .pad{padding:30px 36px}.masthead{text-align:center;padding-bottom:0}.eyebrow{font:700 11px/1.5 Arial,Helvetica,sans-serif;letter-spacing:2.3px;color:#19583f;text-transform:uppercase}.masthead h1{font-size:58px;line-height:1.04;letter-spacing:-2.8px;margin:7px 0 0}.powered{font-size:20px;font-weight:bold;line-height:1.1}.tagline{font-style:italic;color:#646b60;font-size:17px;line-height:1.3;margin:15px auto 17px;max-width:620px}.tagline strong{color:#202820;font-style:normal}.dateline{display:flex;justify-content:space-between;gap:12px;border-top:3px solid #202820;border-bottom:1px solid #202820;padding:10px 0;font:12px/1.25 Arial,Helvetica,sans-serif;text-align:left}.dateline strong{text-transform:uppercase}.dateline .location{color:#646b60}.issue-date{text-align:right}.favorites-head{display:flex;align-items:center;gap:18px;margin:0 0 18px;font-family:Arial,Helvetica,sans-serif}.school-logo{width:76px;height:76px;object-fit:contain}.stats-date{font-size:18px;margin-bottom:2px}.favorites-head h2{font-size:28px;line-height:1.1;letter-spacing:-.5px}.intro{font:18px/1.55 Arial,Helvetica,sans-serif;white-space:pre-line;margin:0 0 18px}.favorite-card{border:1px solid #c9cbbd;margin-top:18px}.favorite-card-head{background:#173b21;color:#f5d76e;display:flex;justify-content:space-between;gap:12px;padding:6px 10px;font:700 13px/1.2 Arial,Helvetica,sans-serif;letter-spacing:.6px}.favorite-row{padding:11px 10px;font:15px/1.4 Arial,Helvetica,sans-serif;border-bottom:1px solid #d7dacd}.favorite-row:last-child{border-bottom:0}.favorite-row-main{display:flex;justify-content:space-between;gap:14px}.favorite-name{font-size:15px;text-transform:uppercase;font-weight:700}.favorite-team{font-size:14px;color:#444;margin-top:2px}.favorite-level{font-size:11px;color:#646b60;margin-left:5px}.favorite-line{white-space:pre-line;text-align:right}.favorite-empty{font:15px/1.5 Arial,Helvetica,sans-serif;padding:16px 12px}.favorite-link{margin-top:11px;font:700 15px/1.4 Arial,Helvetica,sans-serif}.section{border-top:3px solid #202820;text-align:center;padding:25px 36px 28px}.section h2{font-size:49px;line-height:1.1;margin:0 0 7px;letter-spacing:-.6px}.fantasy .story-title{font-size:34px;line-height:1.12;margin:6px 0 17px}.story-body,.editorial-body{font-size:19px;line-height:1.65;white-space:pre-line}.series-note{font:13px/1.45 Arial,Helvetica,sans-serif;color:#646b60;margin-top:10px}.shoutouts{font-size:16px;line-height:1.5;margin-top:12px}.shoutouts p{margin:0 0 6px}.board{margin-top:25px;font-family:Arial,Helvetica,sans-serif;text-align:left}.board-crown{position:relative;padding-top:39px}.board-crown.no-medallion{padding-top:0}.board-marquee{background:url("data:image/svg+xml,%3Csvg%20xmlns='http://www.w3.org/2000/svg'%20viewBox='0%200%20500%2036'%20preserveAspectRatio='none'%3E%3Cpath%20fill='%23173b21'%20d='M0%2036V18H25L45%200H455L475%2018H500V36Z'/%3E%3C/svg%3E") center bottom/100% 100% no-repeat;display:flex;justify-content:space-between;align-items:flex-end;gap:95px;min-height:36px;padding:7px 10% 2px;font:400 16px/1.1 'Digest Scoreboard','Arial Narrow',Impact,Arial,sans-serif;letter-spacing:.7px;color:#fff;text-transform:uppercase}.board-marquee>span{min-width:0;max-width:calc(50% - 40px)}.sponsor-medallion{position:absolute;z-index:1;top:0;left:50%;transform:translateX(-50%);width:79px;height:79px;border-radius:50%;background:#fff;border:2px solid #173b21;box-shadow:0 0 0 2px #f5f1e6;display:flex;align-items:center;justify-content:center;padding:3.3px}.sponsor-medallion>a{display:flex;align-items:center;justify-content:center;width:100%;height:100%}.sponsor-medallion img{width:100%;height:100%;object-fit:contain;border-radius:50%}.board-body{background:#173b21;border-radius:0 0 3px 3px;border-bottom:5px solid #0e2a16;padding:5px 7px 9px}.board-columns{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px}.score-slot{border-top:2px solid #3d6547;border-bottom:0;margin-top:5px;padding-top:4px}.score-slot.home-game{border-top:2px solid #d0021b;border-bottom:2px solid #d0021b;padding-bottom:4px}.score-table{border-collapse:collapse;width:100%;table-layout:fixed}.score-table th{font:400 11px/1.2 'Digest Scoreboard','Arial Narrow',Impact,Arial,sans-serif;color:#f5d76e;padding:3px 0;text-align:center}.score-table th.team-heading{text-align:left;padding-left:3px}.score-table td{height:19px;padding:0;border:1px solid #254a30;background:#0e2a16;text-align:center;vertical-align:middle;font:700 13px/1.25 'Courier New',Courier,monospace;color:#fff}.score-table .team-cell{background:#173b21;border:0;text-align:right;padding:1px 6px 1px 2px;font:400 18px/1.16 'Digest Scoreboard','Arial Narrow',Impact,Arial,sans-serif;overflow-wrap:anywhere}.team-row-label{display:flex;align-items:baseline;justify-content:flex-end;gap:4px}.seed{color:#f5d76e;font-size:14px;margin-right:auto;flex-shrink:0}.team-name{text-transform:uppercase}.team-city{display:block;font:9px/1.1 Arial,Helvetica,sans-serif;color:#d1dacf;margin-top:2px}.score-table .runs{color:#f5d76e;font-weight:700}.score-table .empty-team{font:700 9px/1.2 Arial,Helvetica,sans-serif;text-align:left;padding:4px 3px}.empty-team a,.empty-team span{color:#fff;text-decoration:none}.empty-team small{display:block;font:8px/1.25 Arial,Helvetica,sans-serif;color:#c8d8cc}.board-footer{text-align:center;color:#f5d76e;font:400 12px/1.3 'Digest Scoreboard','Arial Narrow',Impact,Arial,sans-serif;text-transform:uppercase;letter-spacing:1px;margin:10px 0 0}.pick-invite{font:16px/1.25 Arial,Helvetica,sans-serif;text-align:center;margin:13px 0 0}.pick-invite a{font-weight:700}.scoreboard-link{font:13px/1.4 Arial,Helvetica,sans-serif;text-align:center;margin:9px 0 0}.daily-double{background:#ffffff}.daily-double h2{margin-bottom:18px}.double-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:14px;max-width:680px;margin:auto}.double-card{background:#173b21;border-radius:12px 12px 0 0;overflow:hidden;padding:0 9px 10px;align-self:start}.double-kicker{color:#f5d76e;letter-spacing:2px;font:700 12px/1.2 Arial,Helvetica,sans-serif;padding:8px 3px}.double-media{background:#0a120c;line-height:0;padding:10px}.double-media img{display:block;width:100%;height:auto}.double-fallback{font:15px/1.6 Georgia,'Times New Roman',serif;color:#f5f1e6;padding:28px 15px;line-height:1.5}.double-fallback .partner-logo{max-width:210px;max-height:95px;object-fit:contain;display:block;margin:0 auto 16px;background:white;padding:8px}.editorial .eyebrow{margin:0 0 8px}.editorial h3{font-size:27px;line-height:1.25;margin:0 0 15px}.editorial-body{margin-bottom:18px}.button{display:inline-block;padding:13px 24px;background:#19583f;color:#fff;font:700 14px/1.35 Arial,Helvetica,sans-serif;letter-spacing:.6px;text-decoration:none;text-transform:uppercase}.neutral{font-size:18px;line-height:1.6;color:#646b60;margin:14px auto 0;max-width:540px}.footer{border-top:3px solid #202820;text-align:center;padding:25px 22px 27px}.footer strong{font-size:19px}.footer p{font:13px/1.5 Arial,Helvetica,sans-serif;color:#646b60;margin:7px 0 0}.mast-toprule{border-top:4px solid #646b60;margin-top:8px}.mast-dateline{width:100%;border-collapse:collapse;table-layout:fixed}.mast-dateline td{padding:8.4px 0 0;font:400 27.8px/1 Arial,Helvetica,sans-serif;color:#202820;white-space:nowrap}.mast-dateline .left{width:35%;text-align:left;padding-left:12px}.mast-dateline .mid{width:30%;text-align:center;font-weight:700;text-transform:uppercase}.mast-dateline .right{width:35%;text-align:right;padding-right:26.5px}.mast-row{width:100%;border-collapse:collapse;table-layout:fixed;margin-top:42.5px}.mast-row td{padding:0;vertical-align:bottom}.mast-school{width:30.6%;text-align:left}.mast-school .school-logo{display:block;width:57.8%;height:auto;margin:0 0 13.3px 5.9%}.mast-school-rule{width:97%;border-top:6px solid #646b60;margin:0}.mast-city{font:400 24.8px/1 Arial,Helvetica,sans-serif;color:#202820;margin-top:15.4px;white-space:nowrap}.mast-name{font:700 32.6px/1 Arial,Helvetica,sans-serif;text-transform:uppercase;color:#202820;margin-top:-2.7px;white-space:nowrap}.mast-brand{width:69.4%;text-align:left}.mast-brand img{display:block;width:97.7%;height:auto}.mast-title{text-align:right}.mast-title h1{font-size:46px}.mast-bottomrule{border-top:4px solid #646b60;margin-top:6.1px}.favorite-next{text-align:left;font:14px/1.3 Arial,Helvetica,sans-serif;color:#444;margin-top:8px}.favorite-next strong{color:#202820}
@media(max-width:600px){.mast-toprule{border-top-width:2px;margin-top:4px}.mast-dateline td{font-size:13.2px;padding-top:4px}.mast-dateline .left{padding-left:5.7px}.mast-dateline .right{padding-right:12.6px}.mast-row{margin-top:20.2px}.mast-school .school-logo{margin-bottom:6.3px}.mast-school-rule{border-top-width:3px}.mast-city{font-size:11.8px;margin-top:7.3px}.mast-name{font-size:15.5px;margin-top:-1.3px}.mast-title h1{font-size:32px}.mast-bottomrule{border-top-width:2px;margin-top:2.9px}.favorites.pad{padding-top:36px}.intro{font-size:14.7px!important;line-height:1.52!important}.favorite-next{font-size:12.5px}body{background:#ffffff}.pad{padding:24px 22px}.masthead{padding-bottom:0}.masthead h1{font-size:37px;letter-spacing:-1.8px}.powered{font-size:17px}.eyebrow{font-size:10px;letter-spacing:1.8px}.tagline{font-size:15px;margin-top:12px}.dateline{font-size:11px}.favorites-head{gap:15px;margin-bottom:17px}.school-logo{width:74px;height:68px}.stats-date{font-size:17px}.favorites-head h2{font-size:25px}.intro{font-size:16px;line-height:1.55}.favorite-card-head{font-size:12px;padding:5px 9px}.favorite-row{padding:10px 9px;font-size:14px}.favorite-name{font-size:13px}.favorite-team{font-size:13px}.favorite-row-main{gap:8px}.favorite-line{font-size:13px}.favorite-link{font-size:14px}.section{padding:23px 22px 25px}.section h2{font-size:43px}.fantasy .story-title{font-size:29px;line-height:1.1;margin-bottom:17px}.story-body,.editorial-body{font-size:18px;line-height:1.65}.board-columns{grid-template-columns:minmax(0,1fr);gap:5px}.board-marquee{font-size:16px}.score-table .team-cell{font-size:18px}.score-table td{font-size:14px;height:21px}.board-footer{font-size:12px}.pick-invite{font-size:15px}.double-grid{grid-template-columns:minmax(0,1fr);gap:12px;max-width:345px}.double-kicker{font-size:12px}.double-media{padding:10px 22px}.editorial h3{font-size:24px}.button{font-size:13px;padding:13px 22px}.footer strong{font-size:17px}}
@media(max-width:600px){.dd-wide{display:none!important}.dd-stack{display:block!important;max-height:none!important;overflow:visible!important}}
@media(min-width:480px){.fav-text{font-size:1.12em}.mast-name,.mast-city{font-size:15px!important}}
@media(max-width:360px){.mast-brand img{width:96px!important}}
@media print{body{background:#ffffff}.paper{max-width:600px}.favorite-card,.score-slot,.double-card{break-inside:avoid}a{color:inherit}.button{color:#fff}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;

function boardSlot(slot: DailyDigestSlot | null, index: number, pickTeams?: string): string {
  // No arithmetic: width follows the supplied innings, and every cell is copied.
  const innings = Math.max(9, slot?.homeInnings.length ?? 0, slot?.awayInnings.length ?? 0);
  const head = `<thead><tr><th class="team-heading">${slot?.homeSeed || slot?.awaySeed ? 'SEED' : 'TEAM'} <span style="float:right">INNING</span></th>${Array.from({ length: innings }, (_, i) => `<th scope="col">${i + 1}</th>`).join('')}<th scope="col">R</th></tr></thead>`;
  const cells = (values: unknown[], runs: unknown) => Array.from({ length: innings }, (_, i) => `<td>${escapeHtml(plain(values[i])) || '&nbsp;'}</td>`).join('') + `<td class="runs">${escapeHtml(plain(runs)) || '&nbsp;'}</td>`;
  const row = (label: string, seed: string | undefined, city: string | undefined, values: unknown[], runs: unknown) => `<tr><td class="team-cell"><span class="team-row-label">${seed ? `<span class="seed">${escapeHtml(seed)}</span>` : ''}<span class="team-name">${escapeHtml(label)}</span></span>${city ? `<span class="team-city">${escapeHtml(city)}</span>` : ''}</td>${cells(values, runs)}</tr>`;
  const rows = slot
    ? row(slot.awayLabel, slot.awaySeed, slot.awayCity, slot.awayInnings, slot.awayRuns) + row(slot.homeLabel, slot.homeSeed, slot.homeCity, slot.homeInnings, slot.homeRuns)
    : `<tr><td rowspan="2" class="team-cell empty-team">${link('ADD A TEAM<small>to your daily scoreboard</small>', pickTeams)}</td>${cells([], '')}</tr><tr>${cells([], '')}</tr>`;
  return `<div class="score-slot${slot?.home ? ' home-game' : ''}" data-slot="${index}"><table class="score-table" aria-label="${escapeHtml(slot ? `${slot.awayLabel} at ${slot.homeLabel}` : 'Add a team')}"><colgroup><col style="width:43%">${Array.from({ length: innings + 1 }, () => '<col>').join('')}</colgroup>${head}<tbody>${rows}</tbody></table></div>`;
}

// Connect, Contribute, Remember (Pete, Nov 30 2026): the stories live on the blog; the Digest
// shows each as a compact card - thumbnail, section, headline, link - like a modern digest.
// A school without one of them shows no card (no placeholder).
function editorial(heading: string, item: DailyDigestEditorial | undefined): string {
  if (!item) return '';
  const image = safeUrl(item.imageUrl, true), url = safeUrl(item.url);
  const thumb = image ? `<td width="132" valign="top" style="width:132px;padding:10px 0 10px 10px">${link(`<img src="${escapeHtml(image)}" alt="${escapeHtml(item.imageAlt || item.title)}" width="122" style="display:block;width:122px;height:auto;border:0;border-radius:4px">`, item.url)}</td>` : '';
  // White with a thin border (Pete, Nov 30 2026: Outlook's phone app turned the light-tinted boxes
  // dark gray with dark text; it leaves white alone).
  return `<table role="presentation" class="read-card lt-box" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="width:100%;border-collapse:separate;background:#ffffff;border:1px solid #d7dacd;border-radius:8px;margin:0 0 10px">`
    + `<tr>${thumb}<td valign="middle" style="padding:10px 12px;text-align:left">`
    + `<div class="lt-kicker" style="font:bold 10px/1.2 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#d0021b;margin:0 0 4px">${escapeHtml(heading)}</div>`
    + `<div class="lt-title" style="font:bold 17px/1.25 Georgia,'Times New Roman',serif;color:#202820;margin:0 0 6px">${url ? `<a href="${escapeHtml(url)}" style="color:#202820;text-decoration:none">${escapeHtml(titleCase(item.title))}</a>` : escapeHtml(titleCase(item.title))}</div>`
    + (item.body ? `<div class="lt-text" style="font:13px/1.4 Arial,Helvetica,sans-serif;color:#444;margin:0 0 6px">${escapeHtml(item.body)}</div>` : '')
    + (url ? `<a class="lt-link" href="${escapeHtml(url)}" style="font:bold 12px/1.2 Arial,Helvetica,sans-serif;color:#19583f;text-decoration:none;letter-spacing:.5px;text-transform:uppercase">${escapeHtml(item.cta || 'Read the story')} →</a>` : '')
    + `</td></tr></table>`;
}
// READ MORE right after "culminates with a bang!" (Pete, Nov 30 2026), to the tournament page.
export function readMore(html: string, url?: string): string {
  const u = safeUrl(url), bang = 'culminates with a bang!';
  return u && html.includes(bang) ? html.replace(bang, `${bang} <a href="${escapeHtml(u)}" style="font-weight:bold;color:#19583f;white-space:nowrap">READ MORE&nbsp;→</a>`) : html;
}
// The turn from the fan's real stats to the fantasy game (Pete, Nov 30 2026): "give them what
// they expect first, but then transition them into the fantasy" - not "The Fantasy Desk".
// The bars' titles (Pete's Dec 1 2026 mock-up), on two lines on purpose.
// Three lines, none wrapping (Pete, Dec 1 2026 markup).
const FANTASY_BAR = ['Active Alumni', 'Fantasy Baseball', 'Bracket Tournament'];
// Two lines, "Bulletin Board" kept together (Pete, Dec 1 2026).
const CLUBHOUSE_BAR = ['Clubhouse', 'Bulletin Board'];
// A full-width section bar in the MY FAVORITES style (Pete, Nov 30 2026: "treat it like the My
// Favorites section"; the little red line didn't read as a divider).
// How a game is scored, in its own box under the scoreboard (Pete, Nov 30 2026: the story stays in
// the fantasy world; the scoring is explained separately). Words from the site's rules drawer
// (src/components/bracket/BracketRules.tsx); the full rules are on the Fantasy Bracket Tourney tab.
// Pete's own words (Nov 30 2026), the short part of "How alumni fantasy runs are determined";
// the whole explanation, with the formulas, is on the tournament page.
export const SCORING_HEADING = 'How alumni fantasy runs are determined';
export const SCORING_LINES = [
  "Each day (which equates to one fantasy inning) has an offensive and a defensive run up for grabs. Any team whose pitching and hitting stats are better than its opponent's is awarded 2 runs that inning. Teams can each earn 1 run, or there's even a possibility that neither team is eligible to receive a run.",
  "The 8th inning uses the same scoring rules, but based on the team's weekly average.",
  "Only one run is awarded in the 9th inning. It goes to the fantasy team whose active alumni's real-life teams have the better weekly W-L record, regardless of whether the alumnus played or not.",
];
function scoringBox(rulesUrl?: string): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:separate;margin:12px 0 0"><tr><td class="lt-box" bgcolor="#ffffff" style="background:#ffffff;border:1px solid #d7dacd;border-radius:8px;padding:10px 12px;text-align:left">`
    + `<div class="lt-head" style="font:bold 11px/1.3 Arial,Helvetica,sans-serif;letter-spacing:2px;text-transform:uppercase;color:#173b21;margin:0 0 5px">${escapeHtml(SCORING_HEADING)}</div>`
    + SCORING_LINES.map(t => `<div class="lt-text" style="font:12px/1.45 Arial,Helvetica,sans-serif;color:#444;margin:0 0 4px">${escapeHtml(t)}</div>`).join('')
    + (safeUrl(rulesUrl) ? `<div class="lt-link" style="font:bold 12px/1.3 Arial,Helvetica,sans-serif;margin:6px 0 0">${link('Read full scoring and tiebreaker rules →', rulesUrl)}</div>` : '')
    + `</td></tr></table>`;
}

function editorialText(heading: string, item: DailyDigestEditorial | undefined): string {
  return item ? [heading, item.kicker, titleCase(item.title), item.body, safeUrl(item.url)].filter(Boolean).join('\n') : '';
}

export function renderDailyDigestLayout(input: DailyDigestLayoutInput): { html: string; text: string } {
  dateParts(input.issueDateISO); // the send date must still be a valid day
  // MY FAVORITES carries the day the stat lines happened, not the send date (Pete, Dec 1).
  const played = dateParts(input.statsDateISO);
  const presentation = input.presentation ?? {};
  const links = presentation.links ?? {};
  const sponsor = presentation.sponsor;
  const logo = safeUrl(presentation.schoolLogo, true);
  const mastheadLogo = safeUrl(presentation.mastheadLogo, true);
  const sponsorLogo = safeUrl(sponsor?.logoUrl, true);
  const partnerImage = safeUrl(sponsor?.imageUrl, true);
  const dailyImage = safeUrl(presentation.dailyDouble?.imageUrl, true);
  // No greeting (Pete, Nov 24 2026): the Digest opens on the masthead, then the favorites.
  const emptyFavorites = input.favoriteCount > 0 ? 'None of your players were in action yesterday.' : "You haven't picked any favorites yet.";
  // Each favorite as a 3-row, 2-column table (Pete, Nov 24 2026), so every
  // email app, Outlook included, keeps the columns:
  //   Name                 | yesterday's stat line
  //   Team (Level)         | season slash line
  //   Next Game | Day | Date vs./@ Opponent
  const cell = (align: 'left' | 'right', css: string, body: string, extra = '') => `<td align="${align}" valign="top"${extra} style="${css}">${body}</td>`;
  // Favorites (Pete, Nov 24 2026): ONE table, two tight lines per player -
  //   NAME                 | yesterday's stat line
  //   Team (Level)         | season slash line
  // names left, stats right, full width, no Next Game. One table, because
  // Gmail nested separate per-player tables and indented them.
  const T = 'font:13px/1.28 Arial,Helvetica,sans-serif;color:#202820;';
  // Favorites (Pete, Dec 1 2026): one font size; only the name is bold.
  //   NAME (never wraps)                  Team
  //     that day's line, tight under it   (LEVEL) tiny
  //                                       SEASON tiny + season line
  //   Mount Lebanon (Pittsburgh, PA) tiny: other schools' players only
  const TINY = 'font-size:9px;letter-spacing:.3px;';
  const favoriteRowsHtml = input.favoriteRows.map((row, i) => {
    const [stat, ...rest] = String(row.line ?? '').split('\n');
    // One season line per level he played this season (Pete, Dec 1 2026): never a composite.
    // A line may name its level ("TRIPLE-A|.257/.355/.359"); a bare line is at his current level.
    const seasons = rest.filter(Boolean).map(x => { const [a, b] = x.split('|'); return b == null ? { level: row.level || '', line: a } : { level: a, line: b }; });
    // The current level comes first; retain all saved slash lines unchanged.
    const currentLevel = (row.level || '').trim().toUpperCase();
    seasons.sort((a,b) => Number(b.level.trim().toUpperCase() === currentLevel) - Number(a.level.trim().toUpperCase() === currentLevel));
    const team = row.team_name || '';
    const level = row.level || '';
    const rule = i ? 'border-top:1px solid #d7dacd;' : '';
    const nameSize = fitEmailText(String(row.player_name ?? '').toUpperCase(), 180, 13, true);
    const profile = row.yatid && row.hsid != null ? playerUrl(presentation.linkBook, String(row.yatid), row.hsid, String(row.player_name || '')) : undefined;
    const nameHtml = profile ? `<a href="${escapeHtml(profile)}" style="color:#202820;text-decoration:none">${escapeHtml(row.player_name)}</a>` : escapeHtml(row.player_name);
    // The school, light, right under the team (Pete, Dec 2 2026 markup).
    const school = row.school ? `<div class="fav-school" style="font-size:11px;color:#9aa39d;line-height:1.3;margin-top:1px">${escapeHtml(row.school)}</div>` : '';
    const pad = 7;
    // A long line wraps under its stats, not under the hits (Pete, Dec 2 2026 markup):
    // "2-4 | 2B, HR, 4 RBI, 2 R," then "BB" lined up under "2B".
    const cut = stat.indexOf(' | ');
    const statHtml = cut > 0
      ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse"><tr>`
        + `<td valign="top" style="${T}white-space:nowrap;padding:0 0 0 6px"><span class="fav-text fav-stat">${escapeHtml(stat.slice(0, cut))}&nbsp;|&nbsp;</span></td>`
        + `<td valign="top" style="${T}white-space:normal;padding:0"><span class="fav-text fav-stat">${escapeHtml(stat.slice(cut + 3))}</span></td></tr></table>`
      : `<span class="fav-text fav-stat" style="padding-left:6px">${escapeHtml(stat)}</span>`;
    const left = `<td align="left" valign="top" width="55%" class="fav-name" style="${T}width:55%;text-align:left;white-space:nowrap;${rule}padding:7px 4px ${pad}px 7px">`
      + `<span class="fav-text" style="font-weight:bold;text-transform:uppercase;font-size:${nameSize}px">${nameHtml}</span>${cut > 0 ? '' : '<br>'}`
      + `${statHtml}</td>`;
    const right = `<td align="right" valign="top" width="45%" class="fav-team" style="${T}width:45%;text-align:right;${rule}padding:7px 7px ${pad}px 4px">`
      + `<span class="fav-text">${escapeHtml(team)}</span>${school}`
      // "MLB SEASON" tiny and light, then that level's season line under it (Pete, Dec 1 2026).
      + (seasons.length ? seasons.map(x => `<div style="${TINY}color:#9aa39d;text-transform:uppercase;margin-top:6px;line-height:1.2"><span class="fav-text" style="color:#9aa39d">${escapeHtml([x.level, 'SEASON'].filter(Boolean).join(' '))}</span></div>`
        + `<span class="fav-text fav-slash" style="color:#5e6a62;white-space:nowrap">${escapeHtml(x.line)}</span>`).join('')
        : level ? `<br><span class="fav-text" style="${TINY}color:#9aa39d">${escapeHtml(level)}</span>` : '')
      + `</td>`;
    return `<tr>${left}${right}</tr>`;
  }).join('');
  const favHead = (left: string, right: string) => `<tr><td align="left" class="fav-head" width="52%" bgcolor="#173b21" style="width:52%;background:#173b21;padding:7px 7px;font:bold 12px/1.25 Arial,Helvetica,sans-serif;letter-spacing:0;color:#f5d76e;text-align:left;white-space:nowrap">${left}</td><td align="right" class="fav-head" width="48%" bgcolor="#173b21" style="width:48%;background:#173b21;padding:7px 7px;font:bold ${fitEmailText(right,136,12,true)}px/1.25 Arial,Helvetica,sans-serif;letter-spacing:0;color:#f5d76e;text-align:right;white-space:nowrap">${right}</td></tr>`;
  const favTable = (rows: string) => `<table role="presentation" class="fav" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="width:100%;table-layout:fixed;border-collapse:collapse;background:#ffffff">${rows}</table>`;
  // A small key under the list for the season lines (Pete, Nov 25 2026).
  const seasonKey = `<tr><td colspan="2" class="fav-key" style="font:11px/1.3 Arial,Helvetica,sans-serif;color:#19583f;border-top:1px solid #d7dacd;padding:7px 8px;text-align:center" align="center">SEASON - Batters: AVG/OBP/SLG;&nbsp; Pitchers: ERA/WHIP/FIP</td></tr>`;
  const favoriteHtml = favTable(favHead('MY FAVORITES', escapeHtml(`${played.weekday}, ${played.date}`))
    + (input.favoriteRows.length ? favoriteRowsHtml + seasonKey : `<tr><td colspan="2" class="favorite-empty" style="${T}padding:16px 8px 18px">${emptyFavorites}</td></tr>`));
  // Pete, Nov 24 2026: any favorite in a transaction, under My Favorites.
  const txHtml = favoriteTransactions(input.transactions || []);
  // The Fantasy Desk story in the small size of its series note, left-justified, tight lines (Pete, Nov 24 2026).
  const small = (css = '') => `margin:0 0 6px;font:13px/1.35 Arial,Helvetica,sans-serif;color:#202820;text-align:left;${css}`;
  // The setup line and READ MORE first, then room, then the headline and the school's own story
  // (Pete, Nov 30 2026).
  const bang = input.story ? input.story.story.indexOf(SETUP_BANG) : -1;
  const setupText = input.story && bang >= 0 ? input.story.story.slice(0, bang + SETUP_BANG.length) : '';
  const bodyText = input.story ? input.story.story.slice(setupText.length).trim() : '';
  // Names in the story link to their pages (Pete, Dec 1 2026); the headline stays plain.
  const book = presentation.linkBook;
  // Each name links where it first appears (Pete, Dec 1 2026: not every "Hamilton" underlined).
  const seenNames = new Set<string>();
  const linked = (text: string) => linkTags(escapeHtml(text), book, 'color:#19583f;font-weight:bold;text-decoration:underline', seenNames);
  const storyHtml = input.story ? (setupText ? `<p class="story-body story-small" style="${small('font-size:14px;line-height:1.45;margin:0 0 16px')}">${readMore(linked(setupText), presentation.tournamentUrl)}</p>` : '')
    + `<h3 class="story-title story-small-title" style="${small("font:bold 19px/1.15 'Arial Narrow','Helvetica Neue',Arial,sans-serif;letter-spacing:.3px;text-transform:uppercase;margin:4px 0 6px;color:#173b21")}">${escapeHtml(untag(input.story.title))}</h3>`
    + `<p class="story-body story-small" style="${small('white-space:pre-line;font-size:14px;line-height:1.45')}">${linked(bodyText)}</p>`
    + `${input.story.shoutouts.length ? `<div class="shoutouts">${input.story.shoutouts.map(item => `<p class="story-small" style="${small('margin:0 0 3px')}">${linked(item)}</p>`).join('')}</div>` : ''}` : `<p class="neutral story-small" style="${small()}">Follow your school’s alumni on the scoreboard below.</p>`;
  const slotHtml = input.slots.map((slot, index) => boardSlot(slot, index, links.pickTeams));
  const boardImage = safeUrl(input.scoreboardImage, true);
  const boardAlt = `${input.regionLabel || 'Region'} scoreboard: ` + input.slots.map(slot => `${slot.awayLabel} ${plain(slot.awayRuns)}, ${slot.homeLabel} ${plain(slot.homeRuns)}`).join('; ');  // Pete's board (the Nov 13 Gazette design) as one picture; without it, the same games as an HTML board.
  const boardHtml = (boardImage
    ? `<div class="board" style="margin:12px 0 0">${link(`<img src="${escapeHtml(boardImage)}" alt="${escapeHtml(boardAlt)}" width="600" style="display:block;width:100%;height:auto;margin:0;border:0">`, links.scoreboard)}</div>`
    : `<div class="board"><div class="board-crown${sponsorLogo ? '' : ' no-medallion'}">${sponsorLogo ? `<div class="sponsor-medallion">${link(`<img src="${escapeHtml(sponsorLogo)}" alt="${escapeHtml(sponsor?.name)}">`, sponsor?.url)}</div>` : ''}<div class="board-marquee"><span>${escapeHtml(input.regionLabel || 'Alumni Baseball')}</span><span>YAT?STATS</span></div></div><div class="board-body">${slotHtml.join('')}<div class="board-footer">YAT?STATS Alumni Baseball · Bracket Tournament</div></div></div>`)
    + (safeUrl(links.scoreboard) ? `<p class="scoreboard-link">${link('See the full scoreboard', links.scoreboard)}</p>` : '')
    + scoringBox(links.scoreboard);
  // The Daily Double (Pete's dd-phone design, Nov 30 2026): the THE DAILY DOUBLE / DID YOU KNOW...?
  // starburst, then two cards side by side on every screen, phone included: the school's news
  // (a flyer) on the left, the founding partner's card on the right. One table, for Outlook.
  const ddLogo = safeUrl(presentation.dailyDoubleLogo, true);
  const ddCard = (image: string | undefined, url: string | undefined, alt: string) =>
    link(`<img src="${escapeHtml(image!)}" alt="${escapeHtml(alt)}" width="296" style="display:block;width:100%;max-width:296px;height:auto;margin:0 auto;border:0">`, url);
  const ddCards = [
    dailyImage ? ddCard(dailyImage, presentation.dailyDouble?.url, presentation.dailyDouble?.alt || 'Community news') : '',
    partnerImage ? ddCard(partnerImage, sponsor?.url, sponsor?.name || 'Founding partner') : '',
  ].filter(Boolean);
  // Pete's arch design (Nov 30 2026): one picture cut into slices, each card's slice linked to it.
  const art = presentation.dailyDoubleArt;
  const sliceOk = (x?: DailyDoubleArtSlices) => !!x && !!safeUrl(x.top, true) && x.cells.every(c => safeUrl(c.url, true));
  const cellImg = (c: DailyDoubleArtSlices['cells'][number]) => { const img = `<img src="${escapeHtml(safeUrl(c.url, true)!)}" alt="${escapeHtml(c.alt)}" width="${c.width}" style="display:block;width:100%;height:auto;border:0">`;
    return c.href && safeUrl(c.href) ? `<a href="${escapeHtml(safeUrl(c.href)!)}" style="display:block">${img}</a>` : img; };
  const topImg = (x: DailyDoubleArtSlices, width: number) => `<img src="${escapeHtml(safeUrl(x.top, true)!)}" alt="The Daily Double: Did you know...?" width="${width}" style="display:block;width:100%;max-width:${width}px;height:auto;border:0">`;
  // Computers: the wide burst over the two cards side by side.
  const wideHtml = (x: DailyDoubleArtSlices) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;margin:0 auto;border-collapse:collapse;table-layout:fixed">`
    + `<tr><td colspan="${x.cells.length}" style="padding:0;line-height:0;font-size:0">${topImg(x, 600)}</td></tr><tr>`
    + x.cells.map(c => `<td width="${c.width}" style="width:${(c.width / 6).toFixed(4)}%;padding:0;line-height:0;font-size:0;vertical-align:top">${cellImg(c)}</td>`).join('')
    + `</tr></table>`;
  // One card wide (Pete, Nov 30 2026): the burst as wide as the card, then the cards one above the other.
  const stackHtml = (x: DailyDoubleArtSlices) => `<table role="presentation" width="350" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:350px;margin:0 auto;border-collapse:collapse">`
    + `<tr><td style="padding:0;line-height:0;font-size:0">${topImg(x, 350)}</td></tr>`
    + x.cells.map(c => `<tr><td style="padding:0;line-height:0;font-size:0">${cellImg(c)}</td></tr>`).join('')
    + `</table>`;
  // Phones get the stacked version, computers the wide one: both are in the email and the
  // phone's screen width picks one (Outlook on Windows, which reads no screen width, shows the wide one).
  const artHtml = art && sliceOk(art.stack)
    ? `<section class="section daily-double" style="background:#ffffff;border-top:0;padding:18px 0 18px">`
      + (sliceOk(art.wide)
        ? `<div class="dd-wide">${wideHtml(art.wide!)}</div><!--[if !mso]><!--><div class="dd-stack" style="display:none;max-height:0;overflow:hidden;mso-hide:all">${stackHtml(art.stack)}</div><!--<![endif]-->`
        : stackHtml(art.stack))
      + `</section>` : '';
  const dailyDoubleHtml = artHtml ? artHtml : ddCards.length ? `<section class="section daily-double" style="background:#ffffff;padding:18px 0 22px">`
    + (ddLogo ? `<img src="${escapeHtml(ddLogo)}" alt="The Daily Double: Did you know...?" width="380" style="display:block;width:380px;max-width:82%;height:auto;margin:0 auto 12px;border:0">` : '<h2>Daily Double</h2>')
    + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;table-layout:fixed"><tr>`
    + (ddCards.length === 2
      ? `<td width="50%" valign="top" style="width:50%;padding:0 0 0 2px;vertical-align:top">${ddCards[0]}</td><td width="50%" valign="top" style="width:50%;padding:0 2px 0 0;vertical-align:top">${ddCards[1]}</td>`
      : `<td width="25%"></td><td width="50%" valign="top" style="width:50%">${ddCards[0]}</td><td width="25%"></td>`)
    + `</tr></table></section>` : '';
  // Pete, Dec 3: the daily Total Runs race follows the Daily Double.
  // The standings are already prepared; both text and the fallback show identical rows.
  const leaders = input.runsLeaderboard;
  const raceHeading = TOTAL_RUNS_HEADING, raceIntro = TOTAL_RUNS_INTRO, raceCopy = TOTAL_RUNS_COPY;
  const raceDate = leaders ? 'TOTAL RUNS THROUGH ' + dateParts(leaders.date).date.replace(/, \d{4}$/, '').toUpperCase() : '';
  const raceBoundary = leaders ? dailyRunsThrough(leaders.week, leaders.throughInning) : '';
  const raceCaption = leaders ? raceDate + '\n(' + raceBoundary + ')' : '';
  const raceImage = safeUrl(input.runsLeaderboardImage, true);
  const raceAlt = leaders ? [leaders.left, leaders.right].map(side => side.label + ': ' + side.rows.map(r => r.name + ' ' + r.runs + (r.bracketAlive ? ' (still in bracket)' : '') + (r.framed ? ' (home)' : '')).join('; ')).join(' | ') : '';
  const raceTable = leaders ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="table-layout:fixed;width:100%;background:#173b21;color:#fff;border-collapse:collapse"><tr><td colspan="2" align="center" style="padding:8px;color:#f5d76e;font:bold 16px Arial,sans-serif">TOTAL RUNS LEADERBOARD</td></tr><tr>`
    + [leaders.left, leaders.right].map(side => `<td width="50%" valign="top" style="padding:4px;vertical-align:top"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;table-layout:fixed;font:11px/1.3 Arial,sans-serif;color:#fff"><tr><td style="color:#f5d76e;font-weight:bold;padding:4px 0">${escapeHtml(side.label.toUpperCase())}</td><td width="28" align="right" style="color:#f5d76e;font-weight:bold">RUNS</td></tr>`
      + side.rows.map(r => `<tr><td style="border-bottom:1px solid #3d6547;${r.framed ? 'border-top:2px solid #d0021b;border-bottom:2px solid #d0021b;' : ''}padding:6px 2px;overflow-wrap:anywhere"><span style="color:#f5d76e">(#${escapeHtml(r.seed)})</span> ${r.bracketAlive ? '<table role="presentation" aria-label="Still in bracket" data-bracket-alive="true" cellpadding="0" cellspacing="0" border="0" style="display:inline-table;vertical-align:middle;width:20px;height:14px;margin-right:3px;table-layout:fixed;border-collapse:collapse;font-size:0;line-height:0"><tr><td width="7" height="2" style="width:7px;height:2px;padding:0;border-top:1px solid #f5d76e;border-right:1px solid #f5d76e;font-size:0;line-height:0">&nbsp;</td><td width="7" height="2" style="width:7px;height:2px;padding:0;font-size:0;line-height:0">&nbsp;</td><td width="6" height="2" style="width:6px;height:2px;padding:0;font-size:0;line-height:0">&nbsp;</td></tr><tr><td width="7" height="2" style="width:7px;height:2px;padding:0;border-right:1px solid #f5d76e;font-size:0;line-height:0">&nbsp;</td><td width="7" height="2" style="width:7px;height:2px;padding:0;border-top:1px solid #f5d76e;border-right:1px solid #f5d76e;font-size:0;line-height:0">&nbsp;</td><td width="6" height="2" style="width:6px;height:2px;padding:0;font-size:0;line-height:0">&nbsp;</td></tr><tr><td width="7" height="2" style="width:7px;height:2px;padding:0;border-top:1px solid #f5d76e;font-size:0;line-height:0">&nbsp;</td><td width="7" height="2" style="width:7px;height:2px;padding:0;border-right:1px solid #f5d76e;font-size:0;line-height:0">&nbsp;</td><td width="6" height="2" style="width:6px;height:2px;padding:0;font-size:0;line-height:0">&nbsp;</td></tr><tr><td width="7" height="2" style="width:7px;height:2px;padding:0;font-size:0;line-height:0">&nbsp;</td><td width="7" height="2" style="width:7px;height:2px;padding:0;border-right:1px solid #f5d76e;font-size:0;line-height:0">&nbsp;</td><td width="6" height="2" style="width:6px;height:2px;padding:0;border-top:1px solid #f5d76e;font-size:0;line-height:0">&nbsp;</td></tr><tr><td width="7" height="2" style="width:7px;height:2px;padding:0;border-top:1px solid #f5d76e;border-right:1px solid #f5d76e;font-size:0;line-height:0">&nbsp;</td><td width="7" height="2" style="width:7px;height:2px;padding:0;border-right:1px solid #f5d76e;font-size:0;line-height:0">&nbsp;</td><td width="6" height="2" style="width:6px;height:2px;padding:0;font-size:0;line-height:0">&nbsp;</td></tr><tr><td width="7" height="2" style="width:7px;height:2px;padding:0;border-right:1px solid #f5d76e;font-size:0;line-height:0">&nbsp;</td><td width="7" height="2" style="width:7px;height:2px;padding:0;border-top:1px solid #f5d76e;font-size:0;line-height:0">&nbsp;</td><td width="6" height="2" style="width:6px;height:2px;padding:0;font-size:0;line-height:0">&nbsp;</td></tr><tr><td width="7" height="2" style="width:7px;height:2px;padding:0;border-top:1px solid #f5d76e;font-size:0;line-height:0">&nbsp;</td><td width="7" height="2" style="width:7px;height:2px;padding:0;font-size:0;line-height:0">&nbsp;</td><td width="6" height="2" style="width:6px;height:2px;padding:0;font-size:0;line-height:0">&nbsp;</td></tr></table>' : ''}${escapeHtml(r.name.toUpperCase())}</td><td width="28" align="right" style="color:#f5d76e;font-weight:bold;border-bottom:1px solid #3d6547;${r.framed ? 'border-top:2px solid #d0021b;border-bottom:2px solid #d0021b;' : ''}">${escapeHtml(r.runs)}</td></tr>`).join('')
      + `</table><p style="font:10px/1.3 Arial,sans-serif;color:#fff;margin:6px 0">${escapeHtml(side.summary)}</p></td>`).join('')
    + `</tr><tr><td colspan="2" align="center" style="padding:8px;color:#f5d76e;font:10px/1.3 Arial,sans-serif">${escapeHtml(leaders.note)}</td></tr></table>` : '';
  const raceHtml = leaders ? `<section class="total-runs-leaderboard" style="padding:28px 8px 8px;background:#fff;text-align:left">${totalRunsIntroHtml(raceDate, raceBoundary)}`
    + (raceImage ? link(`<img src="${escapeHtml(raceImage)}" alt="${escapeHtml('Total Runs Leaderboard: ' + raceAlt)}" width="600" style="display:block;width:100%;height:auto;margin:0;border:0">`, links.scoreboard) : raceTable) + '</section>' : '';
  const raceText = leaders ? [raceHeading, raceCaption, raceIntro, raceCopy, 'TOTAL RUNS LEADERBOARD', ...[leaders.left, leaders.right].flatMap(side => [side.label.toUpperCase(), ...side.rows.map(r => `${r.framed ? '[HOME] ' : ''}(#${r.seed}) ${r.name} | ${r.runs}`), side.summary]), leaders.note, safeUrl(links.scoreboard)].filter(Boolean).join('\n') : '';
  // The masthead, simplified (Pete, Nov 24 2026): white (Outlook darkens any
  // tinted background), one line of tagline, the school and its city in the
  // favorites' own size, and a small Daily Digest logo. Nothing wraps.
  const INK = '#202820', RULE = '#646b60';
  const M = `font:14px/1.25 Arial,Helvetica,sans-serif;color:${INK};`;
  const ruleRow = (px: number) => `<tr><td colspan="2" bgcolor="${RULE}" style="height:${px}px;line-height:${px}px;font-size:0;background:${RULE}">&nbsp;</td></tr>`;
  // The masthead (Pete, Nov 30 2026): "use the same Row 2 treatment that the subdomains use":
  // the school's crest and three lines (City,St / SCHOOL NAME / THE DAILY DIGEST REPORT). The
  // picture is drawn per school in the site's own fonts; without it, the same three lines in Arial.
  const mastImage = safeUrl(presentation.mastheadImage, true);
  const mastheadHtml = `<table role="presentation" class="masthead-table" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="width:100%;border-collapse:collapse;background:#ffffff">`
    + `<tr><td class="eyebrow" align="center" bgcolor="#ffffff" style="background:#ffffff;padding:10px 8px 6px;font:bold 10px/1.2 Arial,Helvetica,sans-serif;letter-spacing:1px;text-transform:uppercase;color:#19583f;text-align:center;white-space:nowrap">Your hometown. Their next chapter.</td></tr>`
    + `<tr><td bgcolor="${RULE}" style="height:2px;line-height:2px;font-size:0;background:${RULE}">&nbsp;</td></tr>`
    + `<tr><td align="left" bgcolor="#ffffff" style="background:#ffffff;padding:4px 0;text-align:left">`
    + (mastImage
      ? `<img src="${escapeHtml(mastImage)}" alt="${escapeHtml(`${input.schoolLocation} · ${input.schoolName} · The Daily Digest Report`)}" width="600" style="display:block;width:100%;max-width:600px;height:auto;border:0">`
      : `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>${logo ? `<td valign="middle" style="padding:2px 8px"><img src="${escapeHtml(logo)}" alt="" width="56" style="display:block;width:56px;height:auto;border:0"></td>` : ''}`
        + `<td valign="middle" style="padding:2px 8px;text-align:left"><div class="mast-city" style="${M}font-size:11px;letter-spacing:1px;color:#6b6b6b;text-transform:uppercase">${escapeHtml(input.schoolLocation)}</div>`
        + `<div class="mast-name" style="${M}font-size:18px;font-weight:bold;text-transform:uppercase;white-space:nowrap">${escapeHtml(input.schoolName)}</div>`
        + `<div style="${M}font-size:18px;font-weight:bold;text-transform:uppercase;white-space:nowrap">The Daily Digest Report</div></td></tr></table>`)
    + `</td></tr>`
    + `<tr><td bgcolor="${RULE}" style="height:2px;line-height:2px;font-size:0;background:${RULE}">&nbsp;</td></tr>`
    + `</table>`;
  // The footer every Digest and Gazette shares (Pete, Dec 1 2026).
  const footer = sharedFooter({ schoolName: input.schoolName, hub: safeUrl(links.home) ? new URL(safeUrl(links.home)!).origin + '/' : undefined, assets: presentation.chrome, unsubscribeUrl: presentation.unsubscribeUrl });
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light only"><title>${escapeHtml(input.subject)}</title><style>${STYLE}</style></head><body bgcolor="#ffffff" style="margin:0;padding:0;background:#ffffff"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="width:100%;border-collapse:collapse;background:#ffffff"><tr><td align="center" bgcolor="#ffffff" style="background:#ffffff"><main class="paper" style="display:block;width:100%;max-width:600px;margin:0 auto;background:#ffffff">${mastheadHtml}<section class="pad favorites" style="background:#ffffff;padding:14px 0 6px">${favoriteHtml}<div style="height:10px;line-height:10px;font-size:0">&nbsp;</div>${txHtml}${safeUrl(links.favorites) ? `<p class="favorite-link" style="margin:10px 0 4px;padding:0 8px;font:bold 12px/1.25 Arial,Helvetica,sans-serif;text-align:center">${link('Add or change your favorite players →', links.favorites)}</p>` : ''}</section><section class="section fantasy" style="text-align:left;background:#ffffff;border-top:0;padding:18px 0 12px">${brandBar(FANTASY_BAR, presentation.chrome?.logo)}<div style="padding:12px 8px 0">${storyHtml}</div>${boardHtml}</section>${dailyDoubleHtml}${raceHtml}${(() => { const cards = editorial('Connect', presentation.connect) + editorial('Contribute', presentation.contribute) + editorial('Remember', presentation.remember);
      return cards ? `<section class="more-reads" style="padding:16px 0 8px;background:#ffffff">${brandBar(CLUBHOUSE_BAR, presentation.chrome?.logo)}<div style="padding:12px 8px 0">${cards}</div></section>` : ''; })()}`
    + `${footer.html}</main></td></tr></table></body></html>`;
  const scoreboardText = input.slots.map((slot, index) => slot ? `${slot.home ? '[HOME] ' : ''}${slot.awaySeed ? `${slot.awaySeed} ` : ''}${slot.awayLabel}${slot.awayCity ? ` (${slot.awayCity})` : ''}: ${slot.awayInnings.map(plain).join(' | ')} — R ${plain(slot.awayRuns)}\n${slot.homeSeed ? `${slot.homeSeed} ` : ''}${slot.homeLabel}${slot.homeCity ? ` (${slot.homeCity})` : ''}: ${slot.homeInnings.map(plain).join(' | ')} — R ${plain(slot.homeRuns)}` : 'ADD A TEAM').join('\n\n');
  const text = [
    'YOUR HOMETOWN. THEIR NEXT CHAPTER.', 'The Daily Digest powered by YAT?STATS', `${input.schoolName} · ${input.schoolLocation}`, `MY FAVORITES · ${played.weekday}, ${played.date}`,
    input.favoriteRows.length ? input.favoriteRows.map(row => [row.player_name, [row.team_name, row.level].filter(Boolean).join(' · '), String(row.line ?? '').split('\n').map((x, i) => i && x.includes('|') ? x.replace('|', ' season: ') : x).join('\n'), row.school].filter(Boolean).join('\n')).join('\n\n') : emptyFavorites,
    input.transactions?.length ? ["YOUR FAVORITES' TRANSACTIONS", ...input.transactions.map(t => `${transactionDate(t.date)}: ${t.text}`)].join('\n') : '',
    safeUrl(links.favorites) ? `Add or change your favorite players: ${safeUrl(links.favorites)}` : '', FANTASY_BAR.join(' ').toUpperCase(), input.story ? [untag(setupText), setupText && safeUrl(presentation.tournamentUrl) ? `Read more: ${safeUrl(presentation.tournamentUrl)}` : '', untag(input.story.title), untag(bodyText), ...input.story.shoutouts.map(untag)].filter(Boolean).join('\n') : 'Follow your school’s alumni on the scoreboard below.', scoreboardText,
    safeUrl(links.scoreboard), [SCORING_HEADING.toUpperCase(), ...SCORING_LINES].join('\n'), ddCards.length ? 'THE DAILY DOUBLE: DID YOU KNOW...?' : '', dailyImage ? [presentation.dailyDouble?.alt || 'Community news', safeUrl(presentation.dailyDouble?.url)].filter(Boolean).join('\n') : '', partnerImage && sponsor ? [sponsor.name, safeUrl(sponsor.url)].filter(Boolean).join('\n') : '',
    raceText, 'CLUBHOUSE BULLETIN BOARD', editorialText('Connect', presentation.connect), editorialText('Contribute', presentation.contribute), editorialText('Remember', presentation.remember), footer.text,
  ].filter(Boolean).join('\n\n');
  return { html, text };
}
