/**
 * The newsletters' pictures (Pete, Nov 25 2026: "Make sure it knows where those
 * pictures are"): the Digest's board, and the Gazette's banner, team logos,
 * Bracket Madness boards and Total Runs Leaderboards. One place builds every
 * picture's page; the live 4 a.m. job (src/app/api/cron/fan-daily-pilot) draws
 * them with the server's Chromium and stores them in the site's asset bucket,
 * and the scripts/newsletter-draw-*.ts tools draw the same pages locally.
 *
 * Every picture is drawn once and shared: per school (board, banner, the fan's
 * own pair of regions), per team (logo) or per week (the shared boards).
 * Read-only on the database.
 */
import { normalizeTeamLogoId, teamLogoAssetUrls, TEAM_LOGO_S3_BASE } from '../teamLogo';
import { formatSchoolName } from '../playerUtils';
import {
  bracketAliveAt, bracketMadnessGames, seasonStands, doubleRegionBoardHtml, nearbyGames, regionBoardHeight, regionBoardHtml, regionLeaders, regionTopGames, runsLeaderboardHtml,
  LEADERBOARD_NOTE, type BoardGame, type BoardSide, type RunStand,
} from './regionBoard';
import { dailyRunsBoard, dailyRunsFile, readDailyRunsSnapshot, type DailyRunsSnapshot } from './dailyRunsLeaderboard';
import { gazetteEditionBannerFile, gazetteEditionBannerHtml, GAZETTE_EDITION_WIDTH, GAZETTE_EDITION_HEIGHT, GAZETTE_HUB_WORDMARK, gazettePlace, type GazetteSchool } from './gazetteEditionMasthead';

type Row = Record<string, any>;
export type ImageDatabase = { query(sql: string, values?: unknown[]): Promise<{ rows: Row[] }> };

/** Where the live pictures live: the site's own asset bucket (the same one as team and school logos). */
export const NEWSLETTER_ASSETS_BASE = `${TEAM_LOGO_S3_BASE}/newsletter`;
export const NEWSLETTER_IMAGE_DIRS = {
  board: 'digest', masthead: 'digest/masthead', banner: 'gazette/banner', logo: 'gazette/logo', bracket: 'gazette/bracket', leaders: 'gazette/leaders',
} as const;
export type ImageKind = keyof typeof NEWSLETTER_IMAGE_DIRS;
const ENV: Record<ImageKind, string> = {
  board: 'NEWSLETTER_BOARD_IMAGE_BASE', masthead: 'NEWSLETTER_DIGEST_MASTHEAD_BASE', banner: 'NEWSLETTER_GAZETTE_BANNER_BASE', logo: 'NEWSLETTER_TEAM_LOGO_BASE',
  bracket: 'NEWSLETTER_BRACKET_MADNESS_BASE', leaders: 'NEWSLETTER_RUNS_LEADERBOARD_BASE',
};
/**
 * The address a newsletter reads a kind of picture from: the live asset bucket,
 * unless the environment names another (a test replay's copies); an empty value
 * turns that picture off.
 */
export function newsletterImageBase(kind: ImageKind, env: Record<string, string | undefined> = process.env): string {
  const set = env[ENV[kind]];
  return (set === undefined ? `${NEWSLETTER_ASSETS_BASE}/${NEWSLETTER_IMAGE_DIRS[kind]}` : set).replace(/\/$/, '');
}

/** One picture to draw: its file (relative to the kind's folder), its page and the element to capture. */
export type Picture = { kind: ImageKind; file: string; html: string; selector: string; width: number; height: number; transparent: boolean };
/** Draws a page to a PNG once the page says it is ready (window.__ready). */
export type Shooter = (picture: Picture) => Promise<Buffer>;
/** The shared art: Oswald (the board's face), the ASB medallion and the Gazette's banner art. */
export type Assets = { fontCss: string; medallion: string; bannerArt: string; bracketIcon?: string };

// Bump when an existing banner needs to be regenerated rather than accepted
// just because an object exists in S3.
export const GAZETTE_BANNER_ART_VERSION = 'masthead-v2';
export function currentGazetteBanner(metadata: Record<string, string> | undefined): boolean {
  return metadata?.['gazette-render-version'] === GAZETTE_BANNER_ART_VERSION;
}

// The Digest's masthead (Row 2, Pete Nov 30 2026): bump to redraw every school's.
// row2-dd1 (Dec 1 2026): each school's default Daily Double card is drawn with its masthead.
// row2-dd2 (Dec 1 2026): the default card reads "See Active Alumni News", so every school's is redrawn.
export const DIGEST_MASTHEAD_VERSION = 'row2-dd2';
export function currentDigestMasthead(metadata: Record<string, string> | undefined): boolean {
  return metadata?.['digest-masthead-version'] === DIGEST_MASTHEAD_VERSION;
}

export const ASSET_PATHS = { font: 'fonts/oswald-latin.woff2', bebas: 'fonts/bebas-neue-latin.woff2', medallion: 'img/splash-sponsors/brands/asb-medallion.png', bannerArt: 'img/newsletter/gazette-banner-blank.jpg',
  bracketIcon: 'img/newsletter/bracket-icon.png', lilita: 'fonts/lilita-one-latin.woff2' } as const;
export async function loadAssets(read: (publicPath: string) => Promise<Buffer>): Promise<Assets> {
  const [font, medallion, art, bracketIcon, bebas, lilita] = await Promise.all([read(ASSET_PATHS.font), read(ASSET_PATHS.medallion), read(ASSET_PATHS.bannerArt), read(ASSET_PATHS.bracketIcon), read(ASSET_PATHS.bebas), read(ASSET_PATHS.lilita)]);
  // Never embed a successful HTML response (or an empty/truncated file) as JPEG.
  if (art.length < 4 || art[0] !== 0xff || art[1] !== 0xd8 || art[2] !== 0xff) {
    throw new Error('Invalid Gazette masthead JPEG: ' + ASSET_PATHS.bannerArt);
  }
  return {
    fontCss: `@font-face{font-family:Oswald;font-weight:200 700;src:url(data:font/woff2;base64,${font.toString('base64')}) format('woff2')}`
      + `@font-face{font-family:'Bebas Neue';font-weight:400 700;src:url(data:font/woff2;base64,${bebas.toString('base64')}) format('woff2')}`
      + `@font-face{font-family:Lilita;font-weight:400;src:url(data:font/woff2;base64,${lilita.toString('base64')}) format('woff2')}`,
    medallion: 'data:image/png;base64,' + medallion.toString('base64'),
    bannerArt: 'data:image/jpeg;base64,' + art.toString('base64'),
    bracketIcon: 'data:image/png;base64,' + bracketIcon.toString('base64'),
  };
}

// Every page says when it is ready: fonts and images loaded, long school names
// shrunk to fit their space (class "nm" with a max-width).
// The board's face is loaded explicitly first: fonts.ready alone can resolve before Oswald is
// requested, and names would then be fitted in the fallback font (Nov 29 2026). The script runs
// in its own scope: the drawing page is reused, and a second top-level const would stop it.
const READY = `<script>(()=>{const failedRequiredArt=[];return Promise.all([(document.fonts.load?Promise.all([document.fonts.load('500 20px Oswald'),document.fonts.load('400 20px "Bebas Neue"'),document.fonts.load('400 20px Lilita')]).catch(()=>{}):Promise.resolve()).then(()=>document.fonts.ready),...Array.from(document.images).map(async i=>{try{await i.decode();if(!i.naturalWidth||!i.naturalHeight)throw new Error('empty image');}catch{if(i.hasAttribute('data-required-art'))failedRequiredArt.push(i.getAttribute('data-required-art'));}})]).then(()=>{`
  + `for(const e of document.querySelectorAll('.nm')){const m=parseFloat(e.style.maxWidth);let s=parseFloat(getComputedStyle(e).fontSize);while(m&&e.scrollWidth>m&&s>13){s-=1;e.style.fontSize=s+'px';}}`
  + `window.__newsletterImageError=failedRequiredArt.join(', ');window.__ready=true;});})()</script>`;
const ready = (html: string) => html.replace('</body>', READY + '</body>');

const PAIRS = [[1, 2], [3, 4], [5, 6], [7, 8]] as const;
const REGIONS = [1, 2, 3, 4, 5, 6, 7, 8] as const;
const pairOf = (region: number) => PAIRS.find(p => (p as readonly number[]).includes(region))!;
const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10);

async function bracketRows(db: ImageDatabase, season: string): Promise<Row[]> {
  return (await db.query('SELECT stage, region, round, series_no, game_no, game_id, week, game_end_date, status, home_hsid, away_hsid, home_seed, away_seed, home_runs, away_runs, winner_hsid, home_school_name, away_school_name FROM public.master_bracket WHERE season_key=$1', [season])).rows;
}
/**
 * Each team's series record as it stands on the board's day (Pete, Nov 25 2026: the
 * series score is always the current one): every game of its series that is over by
 * then, the game on the board included once it is final. A 1-1 series reads 1-1 on
 * the Sunday it was evened, never the 1-0 it was before that game.
 */
export function seriesRecord(bracket: Row[], g: Row, hsid: number, asOf: string): string {
  // Every game is part of a best-of-3 series (Pete, Nov 29 2026): bracket and Total
  // Runs alike. A Total Runs series doesn't advance anyone, but it is still a series.
  if (!g) return '';
  const over = bracket.filter(r => r.stage === g.stage && r.region === g.region && r.round === g.round && r.series_no === g.series_no
    && Number(r.week) <= Number(g.week) && r.winner_hsid != null && iso(r.game_end_date) <= asOf);
  const w = over.filter(r => Number(r.winner_hsid) === hsid).length;
  return `${w}-${over.length - w}`;
}

/**
 * The series in words for a whole game (Pete, Nov 29 2026): "SERIES TIED 1-1", "HAMILTON
 * LEADS 2-0", "HAMILTON WINS 2-1", as it stands on the board's day. A best-of-3 is decided
 * at 2 wins, but the record counts every game played: a Game 3 after 2-0 makes it 3-0 or
 * 2-1 (Pete, Dec 1 2026: once the third week is over the record always adds up to 3).
 */
export function seriesStatus(bracket: Row[], g: Row, asOf: string, homeName: string, awayName: string): { lines: [string, string]; final?: boolean } | undefined {
  if (!g) return undefined;
  const over = bracket.filter(r => r.stage === g.stage && r.region === g.region && r.round === g.round && r.series_no === g.series_no
    && Number(r.week) <= Number(g.week) && r.winner_hsid != null && iso(r.game_end_date) <= asOf).sort((a, b) => Number(a.game_no) - Number(b.game_no));
  const home = Number(g.home_hsid);
  let h = 0, a = 0;
  for (const r of over) { if (Number(r.winner_hsid) === home) h++; else a++; }
  if (!h && !a) return { lines: ['GAME ' + Math.max(1, Number(g.game_no) || 1), 'OF 3'] };
  if (h === a) return { lines: ['SERIES', `TIED ${h}-${a}`] };
  const lead = h > a ? homeName : awayName, final = Math.max(h, a) >= 2;
  return { lines: [lead, `${final ? 'WINS' : 'LEADS'} ${Math.max(h, a)}-${Math.min(h, a)}`], final };
}

/** The Digest's board for each school (Pete, Nov 24-25 2026): its game, then the 7 closest schools' games. */
export async function dailyBoardPictures(db: ImageDatabase, o: { date: string; season: string; hsids: number[]; assets: Assets; dailyRunsSnapshot?: DailyRunsSnapshot | null }): Promise<{ pictures: Picture[]; skipped: number[] }> {
  const scores = (await db.query('SELECT * FROM public.daily_game_scores WHERE stats_date=$1 AND season_key=$2 ORDER BY region, game_id', [o.date, o.season])).rows;
  if (!scores.length) return { pictures: [], skipped: o.hsids };
  const bracket = await bracketRows(db, o.season);
  const byGame = new Map(bracket.map(r => [[r.week, r.region, r.game_id].join('/'), r]));
  const seedOf = new Map<number, number>();
  for (const r of bracket) {
    if (r.home_seed != null) seedOf.set(Number(r.home_hsid), Number(r.home_seed));
    if (r.away_seed != null) seedOf.set(Number(r.away_hsid), Number(r.away_seed));
  }
  const side = (game: Row, which: 'home' | 'away'): BoardSide => {
    const hsid = Number(game[which + '_hsid']);
    return { seed: seedOf.get(hsid) ?? null, name: String(game[which + '_label'] ?? ''), series: seriesRecord(bracket, byGame.get([game.week, game.region, game.game_id].join('/'))!, hsid, o.date),
      innings: (game[which + '_innings'] || []).map(String), runs: game[which + '_runs'] ?? '' };
  };
  const nearbyOf = new Map<number, number[]>();
  for (const r of (await db.query('SELECT home_hsid, neighbor_hsid FROM public.school_nearest_schools WHERE season_key=$1 ORDER BY home_hsid, rank', [o.season])
    .catch((err: { code?: string }) => { if (err?.code === '42P01') return { rows: [] as Row[] }; throw err; })).rows) {
    (nearbyOf.get(Number(r.home_hsid)) || nearbyOf.set(Number(r.home_hsid), []).get(Number(r.home_hsid))!).push(Number(r.neighbor_hsid));
  }
  const pictures: Picture[] = [], skipped: number[] = [];
  const snapshot = o.dailyRunsSnapshot === undefined ? await readDailyRunsSnapshot(db, o.date, o.season, scores) : o.dailyRunsSnapshot;
  for (const hsid of o.hsids) {
    const home = scores.find(g => Number(g.home_hsid) === hsid || Number(g.away_hsid) === hsid);
    if (!home) { skipped.push(hsid); continue; }
    const near = nearbyOf.get(hsid) || [];
    const games: BoardGame[] = [home, ...(near.length ? nearbyGames(scores, home, near) : regionTopGames(scores, home, Number(home.region)))]
      .map(g => { const b = byGame.get([g.week, g.region, g.game_id].join('/'));
        return { away: side(g, 'away'), home: side(g, 'home'), framed: g === home, bracket: b?.stage === 'bracket',
          status: seriesStatus(bracket, b!, o.date, String(g.home_label ?? ''), String(g.away_label ?? '')) }; });
    // A Total Runs game is stored in region 0: the board shows the school's bracket region.
    const region = Number(home.region) >= 1 ? Number(home.region)
      : Number(bracket.find(r => r.stage === 'bracket' && (Number(r.home_hsid) === hsid || Number(r.away_hsid) === hsid))?.region ?? home.region);
    // Over the series column: the school's own round and game (Pete, Nov 30 2026: "ROUND - GAME").
    const own = byGame.get([home.week, home.region, home.game_id].join('/'));
    const heading = own && Number(own.round) > 0 && Number(own.game_no) > 0 ? `ROUND ${Number(own.round)} - GAME ${Number(own.game_no)}` : undefined;
    pictures.push({ kind: 'board', file: `${o.date}/${hsid}.png`, html: ready(regionBoardHtml({ label: 'Region ' + region, heading, games, medallion: o.assets.medallion, bracketIcon: o.assets.bracketIcon, fontCss: o.assets.fontCss })),
      selector: '#board', width: 1200, height: 2000, transparent: true });
    // Same ASB art, independent daily filename; never replaces the Gazette image.
    const leaders = dailyRunsBoard(snapshot, hsid, near);
    if (leaders) pictures.push({ kind: 'board', file: dailyRunsFile(o.date, hsid), selector: '#board', width: 1200, height: 1200, transparent: true,
      html: ready(runsLeaderboardHtml({ left: leaders.left, right: leaders.right, note: leaders.note, medallion: o.assets.medallion, fontCss: o.assets.fontCss })) });
  }
  return { pictures, skipped };
}

// Where the proof's H sat on the banner art: centred at (970, 120), at most 230 x 170.
const BANNER_BOX = { cx: 970, cy: 120, w: 230, h: 170 };
/** The Gazette's banner for a school: the proof's art with the school's own logo (schools/<hsid>.png). */
export function gazetteBannerPicture(hsid: number, logo: string | null, assets: Assets): Picture {
  const img = logo ? `<img src="${logo}" style="position:absolute;max-width:${BANNER_BOX.w}px;max-height:${BANNER_BOX.h}px;left:${BANNER_BOX.cx}px;top:${BANNER_BOX.cy}px;transform:translate(-50%,-50%)">` : '';
  return { kind: 'banner', file: `${hsid}.png`, selector: '#banner', width: 1200, height: 279, transparent: false,
    html: ready(`<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:#fff}</style></head><body><div id="banner" style="position:relative;width:1200px;height:279px;overflow:hidden">`
      + `<img data-required-art="Gazette masthead" src="${assets.bannerArt}" width="1200" height="279" style="display:block">${img}</div></body></html>`) };
}
/** The new dated Gazette masthead. The undated banner above stays as a compatibility fallback. */
export function gazetteEditionBannerPicture(hsid: number, logo: string | null, start: string, issue: string, school: GazetteSchool, brand: string | null): Picture {
  return {kind:'banner',file:gazetteEditionBannerFile(hsid,start,issue),selector:'#banner',
    width:GAZETTE_EDITION_WIDTH,height:GAZETTE_EDITION_HEIGHT,transparent:false,
    html:ready(gazetteEditionBannerHtml(logo,start,issue,school,brand))};
}
/**
 * The Digest's masthead (Pete, Nov 30 2026: "use the same Row 2 treatment that the subdomains
 * use"): the school's crest and the school page's three lines, as Row 2 draws them
 * (src/components/yatstats/YatStyles.tsx .yat-schooltext): the city in Oswald, the school's name
 * and the page's name in Bebas Neue. The page here is THE DAILY DIGEST REPORT. Drawn as a
 * picture because email apps (Gmail) don't load those fonts.
 */
export function digestMastheadPicture(hsid: number, logo: string | null, school: { name: string; location: string }, assets: Assets): Picture {
  const esc = (v: string) => v.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
  const crest = logo ? `<img src="${logo}" style="display:block;height:132px;width:auto;max-width:190px;object-fit:contain">` : '';
  return { kind: 'masthead', file: `${hsid}.png`, selector: '#mast', width: 1200, height: 168, transparent: false,
    html: ready(`<!doctype html><html><head><meta charset="utf-8"><style>${assets.fontCss}html,body{margin:0;padding:0;background:#fff}`
      + `#mast{width:1200px;height:168px;box-sizing:border-box;display:flex;align-items:center;gap:22px;padding:0 24px;background:#fff;overflow:hidden}`
      + `.t{line-height:1;min-width:0}.small{font:300 30px/1 Oswald;letter-spacing:.12em;color:#6b6b6b;text-transform:uppercase}`
      + `.big{font:700 58px/1 'Bebas Neue',sans-serif;letter-spacing:.02em;text-transform:uppercase;white-space:nowrap;color:#111;margin-top:4px}</style></head>`
      + `<body><div id="mast">${crest}<div class="t"><div class="small">${esc(school.location)}</div>`
      + `<div class="big nm" style="max-width:${logo ? 940 : 1150}px">${esc(school.name)}</div><div class="big">The Daily Digest Report</div></div></div></body></html>`) };
}
/**
 * A school's default Daily Double card (Pete, Nov 30 2026: "We need a default program
 * announcement for EVERY SCHOOL"; Dec 1: it links to the school's Active Alumni News page). A school
 * without an announcement of its own gets this card where Hamilton has its flyer: the school's
 * crest, 2027 team news coming soon, and the red PROGRAM ANNOUNCEMENT badge.
 *
 * The Daily Double is one picture cut into slices (scripts/newsletter-daily-double-art.cjs); the
 * burst and the sponsor card are the same for everyone, so only this card's slice is drawn per
 * school, once, with its masthead. Two slices: the computer layout's left card (600 x 910) and the
 * phone layout's first card (700 x 1063). The sizes below are that script's, for the same burst
 * width of 1080 units: keep them in step with it.
 */
export function dailyDoubleDefaultGeometry(stack: boolean) {
  const W = stack ? 700 : 1200, u = W / 1080, r = (v: number) => Math.round(v * u);
  const CW = r(stack ? 1044 : 519), CH = Math.round(CW * 7 / 5), GAP = stack ? 0 : r(6);
  const BADGE_H = Math.round(CW * 0.12), BADGE_GAP = r(stack ? 4 : 15), STACK_GAP = r(48);
  const x0 = Math.round((W - (stack ? CW : 2 * CW + GAP)) / 2);
  const TOP = r(280) + 20, H = TOP + CH + BADGE_GAP + BADGE_H + r(14), ROW = CH + BADGE_GAP + BADGE_H + STACK_GAP;
  // The slice: the computer layout's left half below the burst, or the phone layout's first card.
  const slice = stack ? { width: W, height: ROW } : { width: W / 2, height: H - TOP };
  return { W, r, CW, CH, BADGE_H, BADGE_GAP, x0, slice, badgeFont: Math.round(CW * 0.85 / 12.6), line: Math.max(2, Math.round(r(58) * 0.08)) };
}
export const dailyDoubleDefaultFile = (hsid: number, stack: boolean) => `${hsid}-dd-${stack ? 'stack' : 'left'}.png`;
export function dailyDoubleDefaultPictures(hsid: number, logo: string | null, school: { name: string }, assets: Assets): Picture[] {
  const esc = (v: string) => v.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
  return [false, true].map((stack) => {
    const g = dailyDoubleDefaultGeometry(stack), f = g.CW / 10, b = g.badgeFont;
    const crest = logo ? `<img src="${logo}" style="display:block;max-width:${Math.round(g.CW * 0.62)}px;max-height:${Math.round(g.CW * 0.5)}px;width:auto;height:auto;margin:0 auto;filter:drop-shadow(0 ${Math.round(f * 0.08)}px ${Math.round(f * 0.2)}px rgba(0,0,0,.45))">` : '';
    const face = `<div style="position:absolute;inset:0;background:radial-gradient(circle at 50% 30%,#245a33 0%,#173b21 55%,#0e2a16 100%)"></div>`
      + `<div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:0 ${Math.round(f * 0.6)}px">`
      + `<div style="height:${Math.round(g.CW * 0.52)}px;display:flex;align-items:center;justify-content:center">${crest}</div>`
      + `<div style="margin-top:${Math.round(f * 0.45)}px;font:400 ${Math.round(f * 1.9)}px/1 'Bebas Neue',sans-serif;letter-spacing:.04em;color:#f5d76e">2027</div>`
      + `<div class="nm" style="max-width:${Math.round(g.CW * 0.9)}px;white-space:nowrap;font:400 ${Math.round(f * 1.15)}px/1.05 'Bebas Neue',sans-serif;letter-spacing:.03em;color:#fff;text-transform:uppercase">${esc(school.name)} Baseball</div>`
      + `<div style="width:${Math.round(g.CW * 0.5)}px;height:${Math.max(2, Math.round(f * 0.06))}px;background:#f5d76e;margin:${Math.round(f * 0.45)}px auto"></div>`
      + `<div style="font:400 ${Math.round(f * 0.95)}px/1.1 Lilita,sans-serif;color:#f5d76e;letter-spacing:.02em">TEAM NEWS</div>`
      + `<div style="font:400 ${Math.round(f * 0.95)}px/1.1 Lilita,sans-serif;color:#fff;letter-spacing:.02em">COMING SOON</div>`
      + `<div style="margin-top:${Math.round(f * 0.4)}px;font:300 ${Math.round(f * 0.42)}px/1.2 Oswald,sans-serif;letter-spacing:.08em;color:#d6e2d8;text-transform:uppercase">See Active Alumni News &rarr;</div></div>`;
    const card = `<div style="position:absolute;left:${g.x0}px;top:0;width:${g.CW}px;height:${g.CH}px;overflow:hidden;background:#111;border-radius:${g.r(8)}px;box-shadow:0 1px 2px rgba(0,0,0,.12),0 6px 14px rgba(0,0,0,.18)">${face}</div>`;
    const badge = `<div style="position:absolute;left:${g.x0}px;top:${g.CH + g.BADGE_GAP}px;box-sizing:border-box;width:${g.CW}px;height:${g.BADGE_H}px;display:flex;align-items:center;justify-content:center;white-space:nowrap;border:${g.line}px solid #173b21;border-radius:${g.r(12)}px;background:#d0021b;font-family:Lilita,sans-serif;font-size:${b}px;letter-spacing:1px">`
      + `<span style="position:relative;display:inline-block;line-height:1;margin-top:-${Math.round(b * 0.1)}px">`
      + `<span style="position:absolute;left:${(b * 0.03).toFixed(1)}px;top:${(b * 0.12).toFixed(1)}px;display:block;color:#132a16;-webkit-text-stroke:${(b * 0.16).toFixed(1)}px #132a16;paint-order:stroke fill">PROGRAM ANNOUNCEMENT</span>`
      + `<span style="position:relative;display:block;color:#f6d76d;-webkit-text-stroke:${(b * 0.16).toFixed(1)}px #132a16;paint-order:stroke fill">PROGRAM ANNOUNCEMENT</span></span></div>`;
    return { kind: 'masthead' as const, file: dailyDoubleDefaultFile(hsid, stack), selector: '#dd', width: g.slice.width, height: g.slice.height, transparent: false,
      html: ready(`<!doctype html><html><head><meta charset="utf-8"><style>${assets.fontCss}html,body{margin:0;padding:0;background:#fff}</style></head>`
        + `<body><div id="dd" style="position:relative;width:${g.slice.width}px;height:${g.slice.height}px;overflow:hidden;background:#fff">${card}${badge}</div></body></html>`) };
  });
}
/** The school's name and city as Row 2 shows them (src/app/[hsid]/layout.tsx: school_success, else tbc_schools_raw). */
export async function schoolRow2(db: ImageDatabase, hsid: number): Promise<{ name: string; location: string }> {
  const pick = async (sql: string) => (await db.query(sql, [hsid])).rows[0];
  const row = await pick('SELECT hsname, hslocation FROM public.school_success WHERE hsid=$1 LIMIT 1')
    || await pick('SELECT hsname, hslocation FROM public.tbc_schools_raw WHERE hsid=$1 LIMIT 1') || {};
  return { name: formatSchoolName(String(row.hsname || '')), location: String(row.hslocation || '').trim().toUpperCase() };
}
/** Read the same public school registry as the hubs, retaining city capitalization. */
export async function gazetteSchoolIdentity(db:ImageDatabase,hsid:number):Promise<GazetteSchool>{
  const row=(await db.query('SELECT hsname, cityname, regionid, hslocation FROM public.school_success WHERE hsid=$1 ORDER BY hsname LIMIT 1',[hsid])).rows[0];
  if(row?.hsname)return {name:formatSchoolName(String(row.hsname)),location:gazettePlace([row.cityname,row.regionid].filter(Boolean).join(', ')||String(row.hslocation||''))};
  const fallback=await schoolRow2(db,hsid);
  return {name:fallback.name,location:gazettePlace(fallback.location)};
}
/** The exact top-right hub logo, fetched once per weekly picture run and embedded.
 * An unavailable asset is reported and the sender uses its new text fallback.
 */
export async function gazetteHubWordmark(request:typeof fetch=fetch):Promise<string|null>{
  try{return await imageDataUrl(GAZETTE_HUB_WORDMARK,(url,init)=>request(url,{...init,signal:AbortSignal.timeout(5000)}));}catch{return null;}
}
export const schoolLogoUrl = (hsid: number) => `${TEAM_LOGO_S3_BASE}/schools/${hsid}.png`;

/** A team's logo as a 32px PNG (the site's own art, exact team ID first); a team with none gets a blank square. */
export function teamLogoPicture(teamid: string, art: string | null): Picture {
  return { kind: 'logo', file: `${teamid}.png`, selector: '#l', width: 32, height: 32, transparent: true,
    html: ready(`<!doctype html><html><body style="margin:0;background:transparent"><div id="l" style="width:32px;height:32px;display:flex;align-items:center;justify-content:center">`
      + (art ? `<img src="${art}" style="max-width:32px;max-height:32px">` : '') + `</div></body></html>`) };
}
export { teamLogoAssetUrls };
/** The teams in these schools' Gazette tables this week (their alumni) and in the favorites' rows. */
export async function gazetteTeamIds(db: ImageDatabase, o: { periodStart: string; season: string; hsids?: number[] }): Promise<string[]> {
  const rows = (await db.query(
    `SELECT DISTINCT stats->>'teamid' AS teamid FROM public.weekly_player_lines WHERE period_start=$1 AND season_key=$2 AND ($3::int[] IS NULL OR hsid = ANY($3::int[]))
     UNION SELECT DISTINCT teamid::text FROM public.weekly_player_totals WHERE period_start=$1 AND season_key=$2`, [o.periodStart, o.season, o.hsids?.length ? o.hsids : null])).rows;
  return [...new Set(rows.map(r => normalizeTeamLogoId(r.teamid)).filter((v): v is string => !!v))].sort((a, b) => Number(a) - Number(b));
}

/**
 * Bracket Madness for the week ending `date` (Pete, Nov 29 2026): one board per region,
 * 8 in all, in the Digest board's design (series scores, bracket icons), so the scores
 * read full width on a phone; each region's write-ups follow its board. Upsets first,
 * then the top seeds (bracketMadnessGames). The fan's own region is drawn per school,
 * its game first between the red rules.
 */
export async function bracketMadnessPictures(db: ImageDatabase, o: { date: string; season: string; hsids: number[]; assets: Assets }): Promise<Picture[]> {
  const bracket = await bracketRows(db, o.season);
  const week = bracket.filter(r => r.stage === 'bracket' && iso(r.game_end_date) === o.date);
  if (!week.length) return [];
  const scores = new Map((await db.query('SELECT * FROM public.daily_game_scores WHERE stats_date=$1 AND season_key=$2', [o.date, o.season])).rows.map(r => [`${r.region}/${r.game_id}`, r]));
  const games = week.filter(r => scores.has(`${r.region}/${r.game_id}`));
  const side = (g: Row, which: 'home' | 'away'): BoardSide => {
    const s = scores.get(`${g.region}/${g.game_id}`)!;
    return { seed: g[which + '_seed'] ?? null, name: String(s[which + '_label'] ?? ''), series: seriesRecord(bracket, g, Number(g[which + '_hsid']), o.date),
      innings: (s[which + '_innings'] || []).map(String), runs: s[which + '_runs'] ?? '' };
  };
  const picture = (file: string, n: number, home: number | null): Picture | null => {
    const list = bracketMadnessGames(games.filter(r => Number(r.region) === n), home).map((g): BoardGame => ({ away: side(g, 'away'), home: side(g, 'home'),
      framed: home != null && (Number(g.home_hsid) === home || Number(g.away_hsid) === home), bracket: true,
      status: seriesStatus(bracket, g, o.date, String(scores.get(`${g.region}/${g.game_id}`)!.home_label ?? ''), String(scores.get(`${g.region}/${g.game_id}`)!.away_label ?? '')) }));
    if (!list.length) return null;
    // Over the series column: the region's round and game this week (Pete, Dec 1 2026: "ROUND N - GAME N", never "BEST OF 3 SERIES").
    const g0 = games.find(r => Number(r.region) === n && Number(r.round) > 0 && Number(r.game_no) > 0);
    const heading = g0 ? `ROUND ${Number(g0.round)} - GAME ${Number(g0.game_no)}` : undefined;
    return { kind: 'bracket', file, selector: '#board', width: 1200, height: regionBoardHeight(list.length) + 20, transparent: true,
      html: ready(regionBoardHtml({ label: 'Region ' + n, heading, games: list, medallion: o.assets.medallion, bracketIcon: o.assets.bracketIcon, fontCss: o.assets.fontCss })) };
  };
  const out = REGIONS.map(n => picture(`${o.date}/region-${n}.png`, n, null));
  for (const hsid of o.hsids) {
    // A school knocked out of the bracket still gets its region's board (nothing framed).
    const own = week.find(r => Number(r.home_hsid) === hsid || Number(r.away_hsid) === hsid)
      || bracket.find(r => r.stage === 'bracket' && (Number(r.home_hsid) === hsid || Number(r.away_hsid) === hsid));
    if (own) out.push(picture(`${o.date}/${hsid}.png`, Number(own.region), hsid));
  }
  return out.filter((x): x is Picture => !!x);
}

// The proof's note (Pete, Nov 2026).
export { LEADERBOARD_NOTE } from './regionBoard';
/**
 * The Total Runs Leaderboards through the week ending `date`: four two-region boards
 * (shared), and each school's own pair with its row between the red rules. Season runs
 * count every final game through the week, bracket and runs-only, in the site's order.
 */
export async function runsLeaderboardPictures(db: ImageDatabase, o: { date: string; season: string; hsids: number[]; assets: Assets }): Promise<Picture[]> {
  const games = await bracketRows(db, o.season);
  const ends = games.filter(g => g.stage === 'bracket' && iso(g.game_end_date) === o.date).map(g => Number(g.week));
  if (!ends.length) return [];
  const week = Math.max(...ends);
  const labels = new Map<number, string>();
  for (const r of (await db.query('SELECT home_hsid, away_hsid, home_label, away_label FROM public.daily_game_scores WHERE stats_date=$1 AND season_key=$2', [o.date, o.season])).rows) {
    labels.set(Number(r.home_hsid), String(r.home_label)); labels.set(Number(r.away_hsid), String(r.away_label));
  }
  // The same count the write-ups use (regionBoard.seasonStands).
  const nameOf = new Map<number, string>();
  for (const g of games.filter(g => g.stage === 'bracket' && Number(g.round) === 1)) for (const s of ['home', 'away'] as const)
    if (!nameOf.has(Number(g[s + '_hsid']))) nameOf.set(Number(g[s + '_hsid']), labels.get(Number(g[s + '_hsid'])) || String(g[s + '_school_name'] || '').replace(/\s*\(.*\)\s*$/, ''));
  const stands = new Map<number, RunStand & { name: string }>(seasonStands(games, week).map(x => [x.hsid, { ...x, name: nameOf.get(x.hsid) || '' }]));
  const all = [...stands.values()];
  const alive = bracketAliveAt(games, week);
  const side = (region: number, home: number | null) => {
    const r = regionLeaders(all, region, home);
    return { label: 'Region ' + region, summary: r.summary, rows: r.rows.map(s => ({ place: s.place, seed: s.seed, name: stands.get(s.hsid)!.name, runs: s.rf, framed: s.hsid === home, bracketAlive: alive(s.hsid) })) };
  };
  // Two regions per board, 1-2, 3-4, 5-6, 7-8 (Pete, Nov 30 2026: the enlarged two-column
  // board, no place column), and the home school's pair drawn for the school, its row between red rules.
  const picture = (file: string, pair: readonly [number, number], home: number | null): Picture => ({ kind: 'leaders', file, selector: '#board', width: 1200, height: 1200, transparent: true,
    html: ready(runsLeaderboardHtml({ left: side(pair[0], home), right: side(pair[1], home), note: LEADERBOARD_NOTE, medallion: o.assets.medallion, fontCss: o.assets.fontCss })) });
  const out = PAIRS.map(p => picture(`${o.date}/pair-${p[0]}-${p[1]}.png`, p, null));
  for (const hsid of o.hsids) { const me = stands.get(hsid); if (me) out.push(picture(`${o.date}/${hsid}.png`, pairOf(me.region), hsid)); }
  return out;
}

/** Fetches an image as a data: URL (null when it isn't there). */
export async function imageDataUrl(url: string, request: typeof fetch = fetch): Promise<string | null> {
  const res = await request(url).catch(() => null);
  const type = res?.headers.get('content-type') || '';
  return res?.ok && type.startsWith('image/') ? `data:${type};base64,` + Buffer.from(await res.arrayBuffer()).toString('base64') : null;
}
/** A team's art: the first published of its exact-ID candidates (the /api/team-logo lookup). */
export async function teamArt(teamid: string, request: typeof fetch = fetch): Promise<string | null> {
  for (const url of teamLogoAssetUrls(teamid)) { const art = await imageDataUrl(url, request); if (art) return art; }
  return null;
}
