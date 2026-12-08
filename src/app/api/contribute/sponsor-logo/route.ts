// Sponsor Logo upload (Pete, Dec 8 2026): Photo Contribution > SPONSOR LOGO.
// Pick a sponsor by its canonical ID (SPR000034), upload or replace its logo,
// optionally send it to the splash of every school assigned to that sponsor.
// The file goes to S3 (sponsor-logos/<SPR>/logo-<time>-<nonce>.png) and every
// upload is kept in sponsor_logo_library.
// Splash schools (Pete, Dec 8 2026): the form also adds or removes a school
// for this sponsor. An added sponsor takes turns (equal priority) with any
// sponsor already on that school; it never replaces one. Only this sponsor's
// own assignments change; flip cards are never touched.
import { NextRequest, NextResponse } from 'next/server';
import { revalidateTag } from 'next/cache';
import { randomBytes } from 'crypto';
import sharp from 'sharp';
import { identifyContributor, storeSponsorLogo } from '@/lib/contributeServer';
import { writerQuery, writerIndyGameTransaction } from '@/lib/dbWriter';
import { query } from '@/lib/db';
import type { IndyQuery } from '@/lib/indyIscoreGameIngest';
import { isSponsorDemoAdmin, sponsorDemoId } from '@/lib/sponsorDemoServer';
import { storyAssetUrl } from '@/lib/storyAssets';
import { SPONSOR_LOGO_TAG, logoSize, sponsorLogoKey, sprId } from '@/lib/sponsorLogos';

export const runtime = 'nodejs';
const MAX_FILE = 4 * 1024 * 1024;
const reply = (data: object, status = 200) => NextResponse.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
const fail = (error: string, status = 400) => reply({ error }, status);
const dbId = (spr: string) => spr.slice(3).replace(/^0+(?=\d)/, '');

const PRIORITY = 100;
const slugify = (name: string) => name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'sponsor';
type Tx = IndyQuery;

/** The sponsor's splash brand; created (name, website from the sponsor) when it has none yet. */
async function ensureBrand(tx: Tx, spr: string, logoUrl: string | null) {
  const found = await tx('SELECT id::text FROM public.sponsor_brands WHERE external_partner_id=$1 AND is_active ORDER BY id LIMIT 1', [spr]);
  if (found.rows[0]) return String(found.rows[0].id);
  if (!logoUrl) return '';
  const sp = await tx('SELECT sponsor_name, destination_url FROM public.sponsor_gallery_demos WHERE id=$1::bigint', [dbId(spr)]);
  const name = String(sp.rows[0]?.sponsor_name || spr);
  const base = slugify(name);
  const taken = await tx('SELECT 1 FROM public.sponsor_brands WHERE slug=$1', [base]);
  const slug = taken.rows.length ? `${base}-${spr.toLowerCase()}` : base;
  const made = await tx('INSERT INTO public.sponsor_brands (slug,name,logo_url,website_url,external_partner_id) VALUES ($1,$2,$3,$4,$5) RETURNING id::text', [slug, name, logoUrl, sp.rows[0]?.destination_url || null, spr]);
  return String(made.rows[0].id);
}

const canWrite = async () => {
  if (process.env.VERCEL_ENV === 'preview') return false;
  const r = await writerQuery("SELECT to_regclass('public.sponsor_logo_library') IS NOT NULL AS ready");
  return r.rows[0]?.ready === true;
};

type LibraryRow = { logo_key: string; width: number; height: number; use_on_splash: boolean; created_at: string };
async function sponsorDetail(spr: string) {
  const sp = await query<{ id: string; sponsor_name: string }>('SELECT id::text, sponsor_name FROM public.sponsor_gallery_demos WHERE id=$1::bigint AND active', [dbId(spr)]);
  if (!sp.rows[0]) return null;
  const brand = await query<{ logo_url: string }>('SELECT logo_url FROM public.sponsor_brands WHERE external_partner_id=$1 AND is_active LIMIT 1', [spr]);
  const schools = await query<{ hsid: string; name: string | null }>(`
    SELECT a.hsid, ss.hsname AS name FROM public.school_splash_sponsorships a
      JOIN public.sponsor_brands b ON b.id=a.sponsor_id
      LEFT JOIN public.school_success ss ON ss.hsid::text=a.hsid
     WHERE b.external_partner_id=$1 AND a.status='active' AND (a.ends_at IS NULL OR a.ends_at>now())
     ORDER BY ss.hsname`, [spr]);
  let library: LibraryRow[] = [];
  try {
    library = (await query<LibraryRow>('SELECT logo_key,width,height,use_on_splash,created_at FROM public.sponsor_logo_library WHERE sponsor_id=$1::bigint ORDER BY created_at DESC LIMIT 20', [dbId(spr)])).rows;
  } catch { /* table not created yet */ }
  return {
    id: spr, name: sp.rows[0].sponsor_name,
    splash: { linked: Boolean(brand.rows[0]), logoUrl: brand.rows[0]?.logo_url || '', schools: schools.rows },
    library: library.map(l => ({ url: storyAssetUrl(l.logo_key), width: l.width, height: l.height, useOnSplash: l.use_on_splash, createdAt: l.created_at })),
  };
}

export async function GET(req: NextRequest) {
  const who = await identifyContributor(req, req.headers.get('x-firebase-token')).catch(() => null);
  if (!isSponsorDemoAdmin(who)) return reply({ allowed: false });
  const params = req.nextUrl.searchParams;
  const spr = sprId(params.get('id') || '');
  if (spr) {
    const sponsor = await sponsorDetail(spr);
    return sponsor ? reply({ allowed: true, canPublish: await canWrite(), sponsor }) : fail('Sponsor not found.', 404);
  }
  const term = (params.get('q') || '').trim().slice(0, 80);
  const r = await query<{ id: string; sponsor_name: string }>("SELECT id::text, sponsor_name FROM public.sponsor_gallery_demos WHERE active AND (sponsor_name ILIKE $1 OR ('SPR'||lpad(id::text,6,'0')) ILIKE $1) ORDER BY sponsor_name,id LIMIT 50", ['%' + term + '%']);
  return reply({ allowed: true, canPublish: await canWrite(), sponsors: r.rows.map(row => ({ id: sponsorDemoId(row.id), name: row.sponsor_name })) });
}

/** The logo as a PNG: transparency and proportions kept, never enlarged. */
async function logoPng(value: FormDataEntryValue | null) {
  if (!value || typeof value === 'string' || value.size === 0) throw new Error('Choose a logo image.');
  if (value.size > MAX_FILE) throw new Error('Use a PNG, WebP or JPG logo up to 4 MB.');
  const image = sharp(Buffer.from(await value.arrayBuffer()), { limitInputPixels: 40000000, failOn: 'error' });
  const meta = await image.metadata();
  if (!meta.width || !meta.height || !['jpeg', 'png', 'webp'].includes(meta.format || '') || (meta.pages || 1) > 1) throw new Error('Use a PNG, WebP or JPG logo.');
  const rotated = [5, 6, 7, 8].includes(meta.orientation || 1);
  const size = logoSize(rotated ? meta.height : meta.width, rotated ? meta.width : meta.height);
  const { data, info } = await image.rotate().resize(size.width, size.height, { fit: 'inside', withoutEnlargement: true })
    .png({ compressionLevel: 9 }).toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

/** Add or remove one splash school for this sponsor. */
async function schoolAction(action: 'add-school' | 'remove-school', spr: string, hsid: string) {
  if (!/^\d{1,9}$/.test(hsid)) return fail('Pick a school.');
  const school = await query<{ name: string }>('SELECT hsname AS name FROM public.school_success WHERE hsid::text=$1 LIMIT 1', [hsid]);
  if (!school.rows[0]) return fail('School not found.', 404);
  const name = school.rows[0].name || hsid;
  const result = await writerIndyGameTransaction(async (tx) => {
    await tx('SELECT pg_advisory_xact_lock(hashtext($1))', ['sponsor-logo-v1']);
    if (action === 'remove-school') {
      const r = await tx(`UPDATE public.school_splash_sponsorships a SET status='cancelled', updated_at=now()
        FROM public.sponsor_brands b WHERE b.id=a.sponsor_id AND b.external_partner_id=$1 AND a.hsid=$2 AND a.status='active' RETURNING a.id`, [spr, hsid]);
      return r.rows.length ? 'removed' : 'none';
    }
    const latest = await tx('SELECT logo_key FROM public.sponsor_logo_library WHERE sponsor_id=$1::bigint ORDER BY created_at DESC LIMIT 1', [dbId(spr)]);
    const brandId = await ensureBrand(tx, spr, latest.rows[0] ? storyAssetUrl(String(latest.rows[0].logo_key)) || null : null);
    if (!brandId) return 'no-logo';
    const has = await tx("SELECT 1 FROM public.school_splash_sponsorships WHERE hsid=$1 AND sponsor_id=$2::bigint AND status='active' AND starts_at<=now() AND (ends_at IS NULL OR ends_at>now())", [hsid, brandId]);
    if (has.rows.length) return 'already';
    await tx("INSERT INTO public.school_splash_sponsorships (hsid,sponsor_id,status,priority,source) VALUES ($1,$2::bigint,'active',$3,'sponsor-logo-form')", [hsid, brandId, PRIORITY]);
    return 'added';
  });
  if (result === 'no-logo') return fail('Upload a logo for this sponsor first.');
  if (result === 'added' || result === 'removed') revalidateTag(SPONSOR_LOGO_TAG, { expire: 0 });
  const text = result === 'added' ? `${name} added. ${spr} now takes turns on its splash with any sponsor already there.`
    : result === 'removed' ? `${name} removed from ${spr}'s splash schools.`
    : result === 'already' ? `${name} is already one of ${spr}'s splash schools.` : `${name} was not one of ${spr}'s splash schools.`;
  return reply({ ok: true, text, sponsor: await sponsorDetail(spr) });
}

export async function POST(req: NextRequest) {
  const who = await identifyContributor(req, req.headers.get('x-firebase-token')).catch(() => null);
  if (!isSponsorDemoAdmin(who) || !who) return fail('Administrator permission required.', 403);
  try {
    if (!(await canWrite())) return fail('Publishing is unavailable in this environment. Use the live website.', 409);
    const form = await req.formData();
    const spr = sprId(String(form.get('id') || ''));
    if (!spr) return fail('Select a sponsor.');
    const splash = String(form.get('splash') || '') === 'true';
    const sponsor = await query('SELECT 1 FROM public.sponsor_gallery_demos WHERE id=$1::bigint AND active', [dbId(spr)]);
    if (!sponsor.rows.length) return fail('Sponsor not found.', 404);
    const action = String(form.get('action') || '');
    if (action === 'add-school' || action === 'remove-school') return await schoolAction(action, spr, String(form.get('hsid') || ''));
    let logo;
    try { logo = await logoPng(form.get('logo')); } catch (error) { return fail(error instanceof Error ? error.message : 'Invalid logo.'); }
    const key = sponsorLogoKey(spr, new Date(), randomBytes(4).toString('hex'));
    await storeSponsorLogo(key, logo.data);
    const url = storyAssetUrl(key)!;
    const result = await writerIndyGameTransaction(async (tx) => {
      await tx('SELECT pg_advisory_xact_lock(hashtext($1))', ['sponsor-logo-v1']);
      // Only the logo address of the sponsor's own splash brand changes; its
      // school assignments stay exactly as they are.
      const brand = splash
        ? await tx('UPDATE public.sponsor_brands SET logo_url=$2, updated_at=now() WHERE external_partner_id=$1 AND is_active RETURNING id', [spr, url])
        : { rows: [] as unknown[] };
      if (splash && !brand.rows.length) await ensureBrand(tx, spr, url);
      await tx('INSERT INTO public.sponsor_logo_library (sponsor_id,logo_key,width,height,use_on_splash,created_by) VALUES ($1::bigint,$2,$3,$4,$5,$6)', [dbId(spr), key, logo.width, logo.height, brand.rows.length > 0, who.uid]);
      return { onSplash: brand.rows.length > 0, created: splash && !brand.rows.length };
    });
    if (result.onSplash || result.created) revalidateTag(SPONSOR_LOGO_TAG, { expire: 0 });
    const detail = await sponsorDetail(spr);
    return reply({ ok: true, url, onSplash: result.onSplash, splashRequested: splash, schools: result.onSplash ? detail?.splash.schools.length || 0 : 0, sponsor: detail });
  } catch (error) {
    console.error('[sponsor-logo] request failed', error);
    return fail('The logo could not be saved. Nothing on the splash screens changed.', 409);
  }
}
