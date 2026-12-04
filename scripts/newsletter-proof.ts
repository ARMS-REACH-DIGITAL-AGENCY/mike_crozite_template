/**
 * Newsletter visual proofs (Pete, Nov 28 2026). Renders one fan's Daily Digest or
 * Weekly Gazette with the real production renderer, then captures it in Chromium:
 * standalone HTML, full-page PNG and single-page PDF at 390px (mobile) and 1280px
 * (desktop). Never sends email and never writes to any database: preferences are
 * read from production and finished results from the isolated QA copy, each in a
 * READ ONLY transaction.
 *
 *   PROOF_LIVE_DATABASE_URL=<production, read-only use> \
 *   PROOF_QA_DATABASE_URL=<isolated QA branch> \
 *   npx tsx scripts/newsletter-proof.ts --email fan@example.com --hsid 5004 \
 *     --date 2026-04-19 --edition daily|weekly --layout daily-digest-phone9-v1 --out proofs/
 *
 * --date is the simulation reporting date. Daily: that day. Weekly: the week
 * (Monday-Sunday) containing it. --hsid must be the fan's home school (the
 * edition is the fan's own); a mismatch stops the run. --layout must equal the
 * renderer's layout version, so a proof can't be mistaken for another layout.
 * Optional: --base <the fan's site address for links and the masthead art, e.g.
 * https://hamilton.az.yatstats.com; default https://mike-crozite-template.vercel.app>,
 * --name <file prefix> (default Daily-Digest / Weekly-Gazette).
 * Picture bases follow NEWSLETTER_*_BASE (see newsletterImages.ts); every image
 * in the edition must load or the command fails.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { Pool } from 'pg';
import {
  FINISHED_LAYOUT_VERSION, WEEKLY_LAYOUT_VERSION, readFinishedEdition, readNewsletterPreferences, renderFinishedEdition,
} from '../src/lib/newsletter/finishedPublication';
import { prepareNewsletterPublication } from './newsletter-publish';
import { newsletterImageBase } from '../src/lib/newsletter/newsletterImages';
import { gazetteEditionBannerFile, gazetteIssueDate, gazetteEditionBannerAvailable } from '../src/lib/newsletter/gazetteEditionMasthead';

const argv = process.argv.slice(2);
const arg = (name: string) => { const i = argv.indexOf('--' + name); return i < 0 ? undefined : argv[i + 1]; };
const need = (name: string) => { const v = arg(name); if (!v) throw new Error(`--${name} is required`); return v; };
const addDays = (d: string, n: number) => new Date(Date.parse(d + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);

async function readOnly<T>(url: string, work: (db: { query: (sql: string, values?: unknown[]) => Promise<{ rows: Record<string, any>[] }> }) => Promise<T>) {
  const pool = new Pool({ connectionString: url, max: 1, ssl: { rejectUnauthorized: false } });
  const db = await pool.connect();
  try {
    await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const out = await work(db);
    await db.query('COMMIT');
    return out;
  } catch (e) { await db.query('ROLLBACK').catch(() => {}); throw e; }
  finally { db.release(); await pool.end(); }
}

async function main() {
  const email = need('email').trim().toLowerCase(), hsid = Number(need('hsid')), reportDate = need('date');
  const edition = need('edition') as 'daily' | 'weekly', layout = need('layout'), out = need('out');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(reportDate)) throw new Error('--date YYYY-MM-DD');
  if (!['daily', 'weekly'].includes(edition)) throw new Error('--edition daily|weekly');
  const expected = edition === 'daily' ? FINISHED_LAYOUT_VERSION : WEEKLY_LAYOUT_VERSION;
  if (layout !== expected) throw new Error(`--layout ${layout} is not this renderer's ${edition} layout (${expected})`);
  const live = process.env.PROOF_LIVE_DATABASE_URL, qa = process.env.PROOF_QA_DATABASE_URL;
  if (!live || !qa) throw new Error('PROOF_LIVE_DATABASE_URL and PROOF_QA_DATABASE_URL are required');
  const dow = new Date(reportDate + 'T12:00:00Z').getUTCDay();
  const date = edition === 'daily' ? reportDate : addDays(reportDate, -((dow + 6) % 7));

  // The fan's current saved preferences, from production, exactly as the 4 a.m. sender reads them.
  const prefs = await readOnly(live, db => readNewsletterPreferences(db, { email, cadence: edition }));
  if (Number(prefs.recipient.home_hsid) !== hsid) throw new Error(`Fan's home school is ${prefs.recipient.home_hsid}, not ${hsid}`);
  // The finished simulation results, from the isolated QA copy.
  const facts = await readOnly(qa, db => readFinishedEdition(db, { cadence: edition, date, email, seasonKey: '2027' }, async () => prefs));
  // The Gazette's story and tournament editorial are written by the publish step. A proof
  // shows what the code under review writes: run that step inside a transaction that is
  // always rolled back (nothing is written) and use its story for this proof only.
  let editorialNote = 'stored with the edition';
  if (edition === 'weekly') {
    const box = (facts.rows.weekly_box_scores as Record<string, any>[]).find(r => Number(r.home_hsid) === hsid || Number(r.away_hsid) === hsid);
    const side = box && Number(box.home_hsid) === hsid ? 'home_story' : 'away_story';
    if (box) {
      const pool = new Pool({ connectionString: qa, max: 1, ssl: { rejectUnauthorized: false } });
      const db = await pool.connect();
      try {
        await db.query('BEGIN');
        const host = new URL(qa).hostname;
        const prepared = await prepareNewsletterPublication(db, { season: '2027', cutoffAt: addDays(date, 7) + 'T11:00:00Z', expectedBranch: process.env.PROOF_QA_BRANCH || '',
          expectedEndpoint: host, publicationTarget: 'isolated', historicalReplay: true, periodStart: date });
        const fresh = (prepared.facts.boxes as Record<string, any>[]).find(r => Number(r.game_id) === Number(box.game_id) && Number(r.region) === Number(box.region));
        if (fresh?.[side]) { box[side] = fresh[side]; editorialNote = 'story and editorial computed at proof time by the publish step under review; nothing written'; }
        else editorialNote = 'publish step found no game for this school this week; stored story used';
      } finally { await db.query('ROLLBACK').catch(() => {}); db.release(); await pool.end(); }
    }
  }
  // The Digest's game story, likewise: written at proof time by the publish step under review.
  if (edition === 'daily' && facts.rows.daily_game_stories.length) {
    const stored = facts.rows.daily_game_stories[0] as Record<string, any>;
    const pool = new Pool({ connectionString: qa, max: 1, ssl: { rejectUnauthorized: false } });
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      const prepared = await prepareNewsletterPublication(db, { season: '2027', cutoffAt: addDays(date, 1) + 'T11:00:00Z', expectedBranch: process.env.PROOF_QA_BRANCH || '',
        expectedEndpoint: new URL(qa).hostname, publicationTarget: 'isolated', historicalReplay: true, date });
      const fresh = (prepared.facts.stories as Record<string, any>[]).find(r => Number(r.game_id) === Number(stored.game_id) && Number(r.region) === Number(stored.region) && Number(r.hsid) === hsid);
      if (fresh) { stored.title = fresh.title; stored.story = fresh.story; editorialNote = 'story computed at proof time by the publish step under review; nothing written'; }
      else editorialNote = 'publish step found no story for this school today; stored story used';
    } catch (err) {
      // The saved games have moved past this day (a later replay day): show the stored story.
      editorialNote = 'stored story used (publish step could not rerun this day: ' + String((err as Error).message || err) + ')';
    } finally { await db.query('ROLLBACK').catch(() => {}); db.release(); await pool.end(); }
  }
  const gazetteEditionBannerReady = edition === 'weekly' && await gazetteEditionBannerAvailable(
    newsletterImageBase('banner',process.env),gazetteEditionBannerFile(hsid,date,gazetteIssueDate(date)));
  const rendered = renderFinishedEdition(facts, { baseUrl: arg('base') || 'https://mike-crozite-template.vercel.app', imageEnv: process.env, gazetteEditionBannerReady });
  if (rendered.layoutVersion !== layout) throw new Error(`Rendered layout ${rendered.layoutVersion} differs from ${layout}`);

  const name = arg('name') || (edition === 'daily' ? 'Daily-Digest' : 'Weekly-Gazette');
  mkdirSync(out, { recursive: true });
  const htmlFile = path.join(out, `${name}.html`);
  writeFileSync(htmlFile, rendered.html);

  const images = [...new Set([...rendered.html.matchAll(/<img[^>]+src="([^"]+)"/g)].map(m => m[1].replace(/&amp;/g, '&')))];
  const { chromium } = createRequire(path.join(process.cwd(), 'package.json'))('playwright');
  const browser = await chromium.launch();
  const report: Record<string, unknown> = { editorial: editorialNote, subject: rendered.subject, layout: rendered.layoutVersion, date, images: images.length, notes: rendered.notes };
  try {
    for (const [label, width] of [['Mobile', 390], ['Desktop', 1280]] as const) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, deviceScaleFactor: 2 });
      await page.setContent(rendered.html, { waitUntil: 'networkidle' });
      await page.evaluate(() => document.fonts.ready);
      // Every image must actually display in the browser (the real test, through any proxy).
      const size = await page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight,
        broken: [...document.querySelectorAll('img')].filter(i => !i.complete || !i.naturalWidth).map(i => i.src) }));
      if (size.broken.length) throw new Error(`${label}: images that did not load:\n` + size.broken.join('\n'));
      report[label] = { scrollWidth: size.w, height: size.h, horizontalOverflow: size.w > width };
      await page.screenshot({ path: path.join(out, `${name}-${label}.png`), fullPage: true });
      await page.emulateMedia({ media: 'screen' });
      await page.pdf({ path: path.join(out, `${name}-${label}.pdf`), width: `${width}px`, height: `${size.h + 2}px`, printBackground: true, pageRanges: '1' });
      await page.close();
    }
  } finally { await browser.close(); }
  writeFileSync(path.join(out, `${name}-report.json`), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report));
}

main().catch(e => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
