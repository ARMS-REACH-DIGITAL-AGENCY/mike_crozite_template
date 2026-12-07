// Sponsor Logo upload (Pete, Dec 8 2026): Photo Contribution > SPONSOR LOGO.
// Pick a sponsor by its canonical ID (SPR000034), upload or replace its logo,
// optionally send it to the splash of every school assigned to that sponsor.
// The file goes to S3 (sponsor-logos/<SPR>/logo-<time>-<nonce>.png) and every
// upload is kept in sponsor_logo_library. School assignments are never touched.
import { NextRequest, NextResponse } from 'next/server';
import { revalidateTag } from 'next/cache';
import { randomBytes } from 'crypto';
import sharp from 'sharp';
import { identifyContributor, storeSponsorLogo } from '@/lib/contributeServer';
import { writerQuery, writerIndyGameTransaction } from '@/lib/dbWriter';
import { query } from '@/lib/db';
import { isSponsorDemoAdmin, sponsorDemoId } from '@/lib/sponsorDemoServer';
import { storyAssetUrl } from '@/lib/storyAssets';
import { SPONSOR_LOGO_TAG, logoSize, sponsorLogoKey, sprId } from '@/lib/sponsorLogos';

export const runtime = 'nodejs';
const MAX_FILE = 4 * 1024 * 1024;
const reply = (data: object, status = 200) => NextResponse.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
const fail = (error: string, status = 400) => reply({ error }, status);
const dbId = (spr: string) => spr.slice(3).replace(/^0+(?=\d)/, '');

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
      await tx('INSERT INTO public.sponsor_logo_library (sponsor_id,logo_key,width,height,use_on_splash,created_by) VALUES ($1::bigint,$2,$3,$4,$5,$6)', [dbId(spr), key, logo.width, logo.height, brand.rows.length > 0, who.uid]);
      return { onSplash: brand.rows.length > 0 };
    });
    if (result.onSplash) revalidateTag(SPONSOR_LOGO_TAG, { expire: 0 });
    const detail = await sponsorDetail(spr);
    return reply({ ok: true, url, onSplash: result.onSplash, splashRequested: splash, schools: result.onSplash ? detail?.splash.schools.length || 0 : 0, sponsor: detail });
  } catch (error) {
    console.error('[sponsor-logo] request failed', error);
    return fail('The logo could not be saved. Nothing on the splash screens changed.', 409);
  }
}
