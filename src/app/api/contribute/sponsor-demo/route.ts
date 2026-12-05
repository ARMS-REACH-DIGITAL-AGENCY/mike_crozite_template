import { NextRequest, NextResponse } from 'next/server';
import { revalidateTag } from 'next/cache';
import { randomUUID } from 'crypto';
import sharp from 'sharp';
import { identifyContributor, storeSponsorDemoArt } from '@/lib/contributeServer';
import { writerIndyGameTransaction } from '@/lib/dbWriter';
import { query } from '@/lib/db';
import { getSponsorDemosForSchool, isSponsorDemoAdmin, sponsorDemoId, sponsorDemoTag, sponsorPlatformTag, validSponsorHsid, validSponsorGallery } from '@/lib/sponsorDemoServer';
import {getMlbSponsorTeams,getMlbSponsorDetails} from '@/lib/mlbSponsorTeams';

export const runtime = 'nodejs';
const reply = (data: object, status = 200) => NextResponse.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
const fail = (error: string, status = 400) => reply({ error }, status);
const MAX_FILE = 1500 * 1024;

export async function GET(req: NextRequest) {
  const who = await identifyContributor(req).catch(() => null);
  const allowed=isSponsorDemoAdmin(who);
  const hsid=req.nextUrl.searchParams.get('hsid')||'';
  if(!allowed||!validSponsorHsid(hsid))return reply({allowed});
  try{
    const teamId=Number(req.nextUrl.searchParams.get('mlbTeamId')||0);
    if(teamId)return reply({allowed,details:await getMlbSponsorDetails(teamId,hsid)});
    const [teams,current]=await Promise.all([getMlbSponsorTeams(),getSponsorDemosForSchool(hsid)]);
    return reply({allowed,teams,current,previewOnly:process.env.VERCEL_ENV==='preview'});
  }catch(error){console.error('[sponsor-demo] load fields failed',error);return fail('Could not load sponsor fields.',500);}
}

async function artwork(value: FormDataEntryValue | null, ticketBanner=false): Promise<Buffer | null> {
  if (!value || typeof value === 'string' || value.size === 0) return null;
  if (value.size > MAX_FILE || !['image/jpeg', 'image/png', 'image/webp'].includes(value.type)) {
    throw new Error('Use JPG, PNG or WebP artwork up to 1.5 MB per side.');
  }
  const image = sharp(Buffer.from(await value.arrayBuffer()), { limitInputPixels: 16000000, failOn: 'error' });
  const meta = await image.metadata();
  if (!meta.width || !meta.height || !['jpeg','png','webp'].includes(meta.format || '') || (meta.pages || 1) > 1) throw new Error('Invalid artwork.');
  const rotated = [5,6,7,8].includes(meta.orientation || 1);
  const w = rotated ? meta.height : meta.width, h = rotated ? meta.width : meta.height;
  const ratio=w/h;
  if(ticketBanner && Math.abs(ratio-20/7)<=.12)return image.rotate().resize(1400,490,{fit:'contain',background:'#111111'}).webp({quality:88}).toBuffer();
  if(Math.abs(ratio-5/7)>.035)throw new Error(ticketBanner?'Ticket artwork must be 20:7 landscape, or 5x7 portrait for legacy art.':'Artwork must be 5x7 portrait so no sponsor content is cropped.');
  return image.rotate().resize(1000,1400,{fit:'contain',background:'#111111'}).webp({quality:88}).toBuffer();
}

export async function POST(req: NextRequest) {
  // Never trust a role, email or school permission sent by the browser.
  const who = await identifyContributor(req).catch(() => null);
  if (!isSponsorDemoAdmin(who) || !who) return fail('Administrator permission required.', 403);
  if(process.env.VERCEL_ENV==='preview')return fail('Preview only; publishing is disabled.',409);
  try {
    const form = await req.formData();
    const hsid = String(form.get('hsid') || '');
    if (!validSponsorHsid(hsid)) return fail('Choose a valid school.');
    const school = await query('SELECT 1 FROM public.school_success WHERE hsid::text=$1 LIMIT 1', [hsid]);
    if (!school.rows.length) return fail('School not found.', 404);
    const gallery=String(form.get('gallery')||'');
    if(!validSponsorGallery(gallery))return fail('Select a gallery.');
    const scope=gallery==='alltime'?'platform':'school';
    if(scope==='platform'&&form.get('confirmPlatform')!=='yes')return fail('Confirm that this affects every hub.');
    const lockKey=scope==='platform'?'sponsor-platform:'+gallery:'sponsor-school:'+hsid+':'+gallery;
    const match="gallery=$2 AND scope=$3 AND active AND (scope='platform' OR hsid=$1)";
    const params=[hsid,gallery,scope];
    const tag=scope==='platform'?sponsorPlatformTag:sponsorDemoTag(hsid);
    const editId=String(form.get('editId')||'');
    if(form.get('action')==='remove'){
      const removed=await writerIndyGameTransaction(async tx=>{
        await tx('SELECT pg_advisory_xact_lock(hashtext($1))',[lockKey]);
        const row=await tx('SELECT id::text FROM public.sponsor_gallery_demos WHERE '+match,params);
        if(!editId||!row.rows[0]||sponsorDemoId(String(row.rows[0].id))!==editId)return false;
        await tx('UPDATE public.sponsor_gallery_demos SET active=false,retired_at=now() WHERE '+match,params);
        return true;
      });
      if(!removed)return fail('The selected sponsor changed. Reload before removing.',409);
      revalidateTag(tag,{expire:0});return reply({ok:true});
    }
    if(form.get('action')!=='publish')return fail('Invalid action.');
    const cardFormat=String(form.get('cardFormat')||'artwork');
    if(cardFormat!=='player'&&cardFormat!=='artwork')return fail('Invalid card format.');
    const mlbTeamId=gallery==='active'?Number(form.get('mlbTeamId')||0):0;
    if(gallery==='active'&&(!(await getMlbSponsorTeams()).some(t=>t.id===mlbTeamId)||cardFormat!=='player'))return fail('Active Alumni requires a current MLB team and player-style card.');
    const flipLabel=gallery==='active'?'FLIP FOR TICKETS':String(form.get('flipLabel')||'').trim().toUpperCase();
    const establishedText=String(form.get('establishedYear')||'').trim();
    const establishedYear=gallery==='active'&&establishedText?Number(establishedText):null;
    const titles=String(form.get('worldSeriesYears')||'').trim();
    const worldSeriesYears=gallery==='active'&&titles?[...new Set(titles.split(/[\s,]+/).map(Number))].sort((a,b)=>a-b):[];
    const year=new Date().getUTCFullYear();
    if(establishedYear!==null&&(!Number.isInteger(establishedYear)||establishedYear<1800||establishedYear>year))return fail('Enter a valid established year.');
    if(worldSeriesYears.length>100||worldSeriesYears.some(y=>!Number.isInteger(y)||y<1903||y>year))return fail('Enter full four-digit championship years.');
    if(flipLabel.length>24)return fail('Flip label must be 24 characters or less.');
    const name=String(form.get('name')||'').trim();
    if(gallery==='alltime'&&name.toLowerCase()!=='no errors sports')return fail('All-Time is reserved for No Errors Sports.');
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
    let mascot:Buffer|null=null;
    const cutout=form.get('mascot');
    if(gallery==='active'&&cutout&&typeof cutout!=='string'&&cutout.size){
      try{if(cutout.size>MAX_FILE||!['image/png','image/webp'].includes(cutout.type))throw new Error('Use a transparent PNG or WebP mascot cutout, maximum 1.5 MB.');const image=sharp(Buffer.from(await cutout.arrayBuffer()),{limitInputPixels:16000000,failOn:'error'});const meta=await image.metadata();if(!meta.hasAlpha||(meta.pages||1)>1)throw new Error('Mascot cutout needs a transparent background.');mascot=await image.resize(500,500,{fit:'inside',withoutEnlargement:true}).webp({quality:90}).toBuffer();}catch(error){return fail(error instanceof Error?error.message:'Invalid mascot cutout.');}
    }
    let front: Buffer | null, back: Buffer | null;
    try { [front, back] = await Promise.all([artwork(form.get('front')), artwork(form.get('back'),gallery==='active')]); }
    catch (error) { return fail(error instanceof Error ? error.message : 'Invalid artwork.'); }
    const key = 'sponsor-demos/' + randomUUID();
    const frontKey = front ? key + '/front.webp' : null, backKey = back ? key + '/back.webp' : null;
    if (front && frontKey) await storeSponsorDemoArt(frontKey, front);
    if (back && backKey) await storeSponsorDemoArt(backKey, back);
    const mascotKey=mascot?key+'/mascot.webp':null;
    if(mascot&&mascotKey)await storeSponsorDemoArt(mascotKey,mascot);
    // Separate gallery slots, serialized by school or global slot. Editing preserves SPR IDs and unchanged images.
    const id=await writerIndyGameTransaction(async tx=>{
      await tx('SELECT pg_advisory_xact_lock(hashtext($1))',[lockKey]);
      const existing=await tx('SELECT id::text FROM public.sponsor_gallery_demos WHERE '+match+' FOR UPDATE',params);
      const old=existing.rows[0];
      if(old){
        if(!editId||sponsorDemoId(String(old.id))!==editId)return null;
        const result=await tx(`UPDATE public.sponsor_gallery_demos SET sponsor_name=$4,message=$5,destination_url=$6,front_key=COALESCE($7,front_key),back_key=COALESCE($8,back_key),card_format=$9,mlb_team_id=$10,flip_label=$11,mascot_cutout_key=COALESCE($12,mascot_cutout_key),established_year=$13,world_series_years=$14 WHERE ${match} RETURNING id::text`,[...params,name,message,destination||null,frontKey,backKey,cardFormat,mlbTeamId||null,flipLabel||null,mascotKey,establishedYear,worldSeriesYears]);
        return String(result.rows[0].id);
      }
      if(editId)return null;
      const result=await tx(`INSERT INTO public.sponsor_gallery_demos(hsid,gallery,scope,sponsor_name,message,destination_url,front_key,back_key,created_by,card_format,mlb_team_id,flip_label,mascot_cutout_key,established_year,world_series_years) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING id::text`,[...params,name,message,destination||null,frontKey,backKey,who.uid,cardFormat,mlbTeamId||null,flipLabel||null,mascotKey,establishedYear,worldSeriesYears]);
      return String(result.rows[0].id);
    });
    if(!id)return fail('The gallery sponsor changed. Reload before publishing.',409);
    revalidateTag(tag,{expire:0});
    return reply({ ok:true, sprid:sponsorDemoId(id) });
  } catch (error) {
    console.error('[sponsor-demo] admin request failed', error);
    return fail('The demo could not be saved. No player records were changed.', 500);
  }
}
