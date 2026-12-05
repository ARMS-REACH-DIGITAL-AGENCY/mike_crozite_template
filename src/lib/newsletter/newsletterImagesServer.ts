/**
 * The live job's newsletter pictures (Pete, Nov 25 2026): drawn on the server with
 * its Chromium (the same @sparticuz/chromium the career timeline snapshots use)
 * and stored in the site's asset bucket under newsletter/, where every edition
 * reads them (newsletterImageBase). Only the recipients' schools are drawn; a
 * team logo already stored is not drawn again. A picture that fails is listed
 * and the editions still go out.
 */
import path from 'path';
import { readFile } from 'node:fs/promises';
import { HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { S3_BUCKET, S3_REGION } from '../storyAssets';
import { dailyDouble } from './dailyDouble';
import type { DailyRunsSnapshot } from './dailyRunsLeaderboard';
import { gazetteEditionBannerFile, gazetteIssueDate, type GazetteSchool } from './gazetteEditionMasthead';
import {
  ASSET_PATHS, NEWSLETTER_IMAGE_DIRS, bracketMadnessPictures, dailyBoardPictures, gazetteBannerPicture, gazetteEditionBannerPicture, gazetteSchoolIdentity, gazetteHubWordmark, digestMastheadPicture, dailyDoubleDefaultPictures, dailyDoubleDefaultFile, schoolRow2, currentDigestMasthead, DIGEST_MASTHEAD_VERSION, gazetteTeamIds, imageDataUrl,
  currentGazetteBanner, GAZETTE_BANNER_ART_VERSION, loadAssets, runsLeaderboardPictures, schoolLogoUrl, teamArt, teamLogoPicture, type ImageDatabase, type Picture,
} from './newsletterImages';

let s3: S3Client | null = null;
function client() {
  if (s3) return s3;
  const accessKeyId = process.env.YATSTATS_AWS_ACCESS_KEY_ID || process.env.AWS_ACCESS_KEY_ID;
  const secretAccessKey = process.env.YATSTATS_AWS_SECRET_ACCESS_KEY || process.env.AWS_SECRET_ACCESS_KEY;
  if (!accessKeyId || !secretAccessKey) throw new Error('S3 keys are not set');
  s3 = new S3Client({ region: S3_REGION, credentials: { accessKeyId, secretAccessKey } });
  return s3;
}
const keyOf = (p: Pick<Picture, 'kind' | 'file'>) => `newsletter/${NEWSLETTER_IMAGE_DIRS[p.kind]}/${p.file}`;
async function stored(key: string, banner: boolean | 'masthead' = false) {
  try {
    const result = await client().send(new HeadObjectCommand({ Bucket: S3_BUCKET, Key: key }));
    return banner === 'masthead' ? currentDigestMasthead(result.Metadata) : !banner || currentGazetteBanner(result.Metadata);
  } catch { return false; }
}
// A day's or week's pictures can be redrawn (a late stat correction), so they revalidate.
async function store(key: string, png: Buffer, banner: boolean | 'masthead' = false) {
  await client().send(new PutObjectCommand({ Bucket: S3_BUCKET, Key: key, Body: png, ContentType: 'image/png', CacheControl: 'public, max-age=300, must-revalidate',
    ...(banner === 'masthead' ? { Metadata: { 'digest-masthead-version': DIGEST_MASTHEAD_VERSION } } : banner ? { Metadata: { 'gazette-render-version': GAZETTE_BANNER_ART_VERSION } } : {}),
  }));
}
/** The Digest's Row 2 masthead for each school not drawn yet in the current design. */
async function mastheadPictures(db: ImageDatabase, hsids: number[], assets: Awaited<ReturnType<typeof siteAssets>>, redraw = false) {
  const out: Picture[] = [];
  for (const hsid of hsids) {
    if (!redraw && await stored(keyOf({ kind: 'masthead', file: `${hsid}.png` }), 'masthead')
      && (dailyDouble(hsid).news || await stored(keyOf({ kind: 'masthead', file: dailyDoubleDefaultFile(hsid, true) }), 'masthead'))) continue;
    const logo = await imageDataUrl(schoolLogoUrl(hsid)), row2 = await schoolRow2(db, hsid);
    out.push(digestMastheadPicture(hsid, logo, row2, assets));
    // The school's default Daily Double card, drawn with it (Pete, Nov 30 2026), unless it has news of its own.
    if (!dailyDouble(hsid).news) out.push(...dailyDoubleDefaultPictures(hsid, logo, row2, assets));
  }
  return out;
}

export type PictureRun = { drawn: string[]; failed: { key: string; error: string }[]; skipped: string[] };

/**
 * Draws and stores the pictures for the editions being published.
 *   daily  (date = the stats day):  each school's Digest board for that day
 *   weekly (date = the week's Monday): each school's banner, the week's team logos,
 *          Bracket Madness and the Total Runs Leaderboards for the Sunday
 */
export async function publishNewsletterPictures(db: ImageDatabase, o: {
  season: string; hsids: number[]; periods: { cadence: 'daily' | 'weekly'; date: string }[];
  dailyRunsSnapshot?: DailyRunsSnapshot | null;
  /** Caller context; approved artwork is bundled locally, never fetched from this URL. */
  base: string;
}): Promise<PictureRun> {
  const run: PictureRun = { drawn: [], failed: [], skipped: [] };
  const hsids = [...new Set(o.hsids.filter(h => Number.isInteger(h) && h > 0))];
  if (!hsids.length || !o.periods.length) return run;
  const assets = await siteAssets();
  const pictures: Picture[] = [];
  for (const period of o.periods) {
    if (period.cadence === 'daily') {
      const boards = await dailyBoardPictures(db, { date: period.date, season: o.season, hsids, assets, dailyRunsSnapshot: o.dailyRunsSnapshot });
      pictures.push(...boards.pictures);
      run.skipped.push(...boards.skipped.map(h => `board ${period.date}/${h}: no game that day`));
    } else {
      const sunday = new Date(Date.parse(period.date + 'T12:00:00Z') + 6 * 86400000).toISOString().slice(0, 10);
      const issue = gazetteIssueDate(period.date);
      const brand=await gazetteHubWordmark();
      for (const hsid of hsids) {
        const key = keyOf({ kind:'banner', file:gazetteEditionBannerFile(hsid,period.date,issue) });
        if (await stored(key)) continue;
        if (!brand) { run.skipped.push('Gazette masthead '+hsid+': hub wordmark unavailable; use HTML fallback'); continue; }
        try { const school=await gazetteSchoolIdentity(db,hsid); if(!school.name)throw Error('School identity missing'); pictures.push(gazetteEditionBannerPicture(hsid,await imageDataUrl(schoolLogoUrl(hsid)),period.date,issue,school,brand)); }
        catch(error){run.failed.push({key,error:error instanceof Error?error.message:String(error)});}
      }
      for (const teamid of await gazetteTeamIds(db, { periodStart: period.date, season: o.season, hsids })) {
        if (!(await stored(keyOf({ kind: 'logo', file: `${teamid}.png` })))) pictures.push(teamLogoPicture(teamid, await teamArt(teamid)));
      }
      pictures.push(...await bracketMadnessPictures(db, { date: sunday, season: o.season, hsids, assets }));
      pictures.push(...await runsLeaderboardPictures(db, { date: sunday, season: o.season, hsids, assets }));
    }
  }
  await drawAndStore(pictures, run);
  return run;
}

/** Use the deployed build's approved artwork, not an HTTP response from a
 * potentially protected deployment hostname. Both cron bundles trace these files. */
function siteAssets() {
  return loadAssets((p) => readFile(path.join(process.cwd(), 'public', p)));
}

/** Preview and publishing use exactly the same browser and capture checks. */
async function openNewsletterBrowser() {
  const [{ default: chromium }, { default: puppeteer }] = await Promise.all([import('@sparticuz/chromium'), import('puppeteer-core')]);
  return puppeteer.launch({ args: chromium.args, executablePath: await chromium.executablePath(path.join(process.cwd(), 'chromium-bin')), headless: true });
}
async function captureNewsletterPicture(page: import('puppeteer-core').Page, p: Picture): Promise<Buffer> {
  await page.setViewport({ width: p.width, height: p.height, deviceScaleFactor: 1 });
  // The page is reused: clear the previous picture's ready flag, or this one would be
  // captured before its fonts load and its long names are fitted (Nov 29 2026).
  await page.evaluate(() => { const w = window as unknown as { __ready?: boolean; __newsletterImageError?: string }; w.__ready = false; w.__newsletterImageError = undefined; });
  await page.setContent(p.html, { waitUntil: 'load' });
  await page.waitForFunction('window.__ready === true', { timeout: 15000 });
  const imageError = await page.evaluate(() => (window as unknown as { __newsletterImageError?: string }).__newsletterImageError);
  if (imageError) throw new Error('Required newsletter image did not decode: ' + imageError);
  const el = await page.$(p.selector);
  if (!el) throw new Error('nothing to capture');
  return Buffer.from(await el.screenshot({ type: 'png', omitBackground: p.transparent }));
}
/** Read-only visual proof. Does not use the recipient database, S3 writes or email. */
export async function previewSchoolBanner(hsid: number, start: string, issue: string, school:GazetteSchool): Promise<Buffer> {
  const logo = await imageDataUrl(schoolLogoUrl(hsid));
  const brand=await gazetteHubWordmark();
  if(!brand)throw Error('Hub wordmark unavailable for approval proof');
  const picture = gazetteEditionBannerPicture(hsid, logo, start, issue,school,brand);
  const browser = await openNewsletterBrowser();
  try { return await captureNewsletterPicture(await browser.newPage(), picture); }
  finally { await browser.close(); }
}

/** Draws each picture with the server's Chromium and stores it; a failure is listed, the rest go on. */
async function drawAndStore(pictures: Picture[], run: PictureRun) {
  if (!pictures.length) return;
  const browser = await openNewsletterBrowser();
  try {
    const page = await browser.newPage();
    for (const p of pictures) {
      const key = keyOf(p);
      try {
        await store(key, await captureNewsletterPicture(page, p), p.kind === 'masthead' ? 'masthead' : p.kind === 'banner');
        run.drawn.push(key);
      } catch (error) {
        run.failed.push({ key, error: error instanceof Error ? error.message : String(error) });
      }
    }
  } finally { await browser.close(); }
}

/**
 * Every fan's home school has its Gazette banner ready ahead of time (Pete, Nov 25
 * 2026: prove the pictures are stored before the season): draws the banners not
 * stored yet, or all of them with redraw (a school changed its logo).
 */
export async function publishSchoolBanners(o: { hsids: number[]; base: string; redraw?: boolean; db?: ImageDatabase }): Promise<PictureRun & { already: number }> {
  const run: PictureRun & { already: number } = { drawn: [], failed: [], skipped: [], already: 0 };
  const hsids = [...new Set(o.hsids.filter(h => Number.isInteger(h) && h > 0))];
  if (!hsids.length) return run;
  const assets = await siteAssets();
  const pictures: Picture[] = [];
  for (const hsid of hsids) {
    if (!o.redraw && await stored(keyOf({ kind: 'banner', file: `${hsid}.png` }), true)) { run.already++; continue; }
    const logo = await imageDataUrl(schoolLogoUrl(hsid));
    if (!logo) run.skipped.push(`banner ${hsid}: no school logo in the store (schools/${hsid}.png); drawn without one`);
    pictures.push(gazetteBannerPicture(hsid, logo, assets));
  }
  // The Digest's masthead is drawn ahead too, never at 4 a.m. (Pete, Nov 30 2026): it never changes.
  if (o.db) pictures.push(...await mastheadPictures(o.db, hsids, assets, o.redraw));
  await drawAndStore(pictures, run);
  return run;
}

export { ASSET_PATHS };
