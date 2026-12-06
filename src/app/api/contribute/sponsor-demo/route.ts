import { NextRequest, NextResponse } from 'next/server';
import { revalidateTag } from 'next/cache';
import { randomUUID } from 'crypto';
import sharp from 'sharp';
import { identifyContributor, storeSponsorDemoArt } from '@/lib/contributeServer';
import { writerQuery, writerIndyGameTransaction } from '@/lib/dbWriter';
import { query } from '@/lib/db';
import { isSponsorDemoAdmin, sponsorDemoId, sponsorDemoTag, validSponsorHsid } from '@/lib/sponsorDemoServer';

export const runtime = 'nodejs';
const reply = (data: object, status = 200) => NextResponse.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
const fail = (error: string, status = 400) => reply({ error }, status);
const MAX_FILE = 1500 * 1024;

export async function GET(req: NextRequest) {
  const who = await identifyContributor(req).catch(() => null);
  return reply({ allowed: isSponsorDemoAdmin(who) });
}

async function artwork(value: FormDataEntryValue | null): Promise<Buffer | null> {
  if (!value || typeof value === 'string' || value.size === 0) return null;
  if (value.size > MAX_FILE || !['image/jpeg', 'image/png', 'image/webp'].includes(value.type)) {
    throw new Error('Use JPG, PNG or WebP artwork up to 1.5 MB per side.');
  }
  const image = sharp(Buffer.from(await value.arrayBuffer()), { limitInputPixels: 16000000, failOn: 'error' });
  const meta = await image.metadata();
  if (!meta.width || !meta.height || !['jpeg','png','webp'].includes(meta.format || '') || (meta.pages || 1) > 1) throw new Error('Invalid artwork.');
  const rotated = [5,6,7,8].includes(meta.orientation || 1);
  const w = rotated ? meta.height : meta.width, h = rotated ? meta.width : meta.height;
  if (Math.abs(w / h - 5 / 7) > .035) throw new Error('Artwork must be 5x7 portrait so no sponsor content is cropped.');
  return image.rotate().resize(1000, 1400, { fit:'contain', background:'#111111' }).webp({ quality:88 }).toBuffer();
}

export async function POST(req: NextRequest) {
  // Never trust a role, email or school permission sent by the browser.
  const who = await identifyContributor(req).catch(() => null);
  if (!isSponsorDemoAdmin(who) || !who) return fail('Administrator permission required.', 403);
  try {
    const form = await req.formData();
    const hsid = String(form.get('hsid') || '');
    if (!validSponsorHsid(hsid)) return fail('Choose a valid school.');
    const school = await query('SELECT 1 FROM public.school_success WHERE hsid::text=$1 LIMIT 1', [hsid]);
    if (!school.rows.length) return fail('School not found.', 404);
    if (form.get('action') === 'remove') {
      await writerQuery('UPDATE public.sponsor_gallery_demos SET active=false, retired_at=now() WHERE hsid=$1 AND active', [hsid]);
      revalidateTag(sponsorDemoTag(hsid), { expire: 0 });
      return reply({ ok:true });
    }
    if (form.get('action') !== 'publish') return fail('Invalid action.');
    const name = String(form.get('name') || '').trim();
    const message = String(form.get('message') || '').trim();
    let destination = String(form.get('destination') || '').trim();
    if (!name || name.length > 80 || message.length > 140) return fail('Enter a sponsor name (80 characters max) and an optional message (140 characters max).');
    if (destination) {
      try {
        const url = new URL(destination);
        if (url.protocol !== 'https:' || url.username || url.password || destination.length > 2048) throw new Error();
        destination = url.href;
      } catch { return fail('Enter a valid HTTPS destination link.'); }
    }
    let front: Buffer | null, back: Buffer | null;
    try { [front, back] = await Promise.all([artwork(form.get('front')), artwork(form.get('back'))]); }
    catch (error) { return fail(error instanceof Error ? error.message : 'Invalid artwork.'); }
    const key = 'sponsor-demos/' + randomUUID();
    const frontKey = front ? key + '/front.webp' : null, backKey = back ? key + '/back.webp' : null;
    if (front && frontKey) await storeSponsorDemoArt(frontKey, front);
    if (back && backKey) await storeSponsorDemoArt(backKey, back);
    // One active demo per school; retain retired IDs instead of overwriting them.
    const id = await writerIndyGameTransaction(async (tx) => {
      await tx('SELECT pg_advisory_xact_lock(hashtext($1))', ['sponsor-demo:' + hsid]);
      await tx('UPDATE public.sponsor_gallery_demos SET active=false, retired_at=now() WHERE hsid=$1 AND active', [hsid]);
      const result = await tx(`INSERT INTO public.sponsor_gallery_demos
        (hsid,sponsor_name,message,destination_url,front_key,back_key,created_by)
        VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id::text`,
        [hsid,name,message,destination || null,frontKey,backKey,who.uid]);
      return String(result.rows[0].id);
    });
    revalidateTag(sponsorDemoTag(hsid), { expire: 0 });
    return reply({ ok:true, sprid:sponsorDemoId(id) });
  } catch (error) {
    console.error('[sponsor-demo] admin request failed', error);
    return fail('The demo could not be saved. No player records were changed.', 500);
  }
}
