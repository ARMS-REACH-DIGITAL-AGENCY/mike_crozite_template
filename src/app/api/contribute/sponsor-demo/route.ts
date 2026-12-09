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

import { SPONSOR_SECTIONS, readSponsorDesign } from '@/lib/sponsorCardDesign';
import { storyAssetUrl } from '@/lib/storyAssets';
import { CREATOR_PLATFORMS, creatorHandle, creatorAccountUrl, readCreatorAccounts, sponsorArtworkUrl } from '@/lib/sponsorCreator';
import { getSponsorDemoForSchool } from '@/lib/sponsorDemoServer';

type RegistryRow = {id:string;hsid:string;sponsor_name:string;message:string;destination_url:string|null;front_key:string|null;back_key:string|null;mlb_team_id:number|null};
type AssignmentRow = {hsid:string|null;gallery:string;graphics:Record<string,unknown>|null};
const registryFields = 'id::text, hsid, sponsor_name, message, destination_url, front_key, back_key, mlb_team_id';
const registryId = (value:string) => /^SPR\d{6,}$/.test(value) ? value.slice(3).replace(/^0+(?=\d)/,'') : '';
const canWrite = async () => {
  // Only the live deployment can publish; the authenticated publisher's submit is authorization.
  if(process.env.VERCEL_ENV==='preview') return false;
  const result=await writerQuery("SELECT to_regclass('public.sponsor_gallery_cards_one_active_assignment') IS NOT NULL AND to_regclass('public.sponsor_gallery_cards_one_active_replacement') IS NOT NULL AND to_regclass('public.sponsor_gallery_demos_one_active_mlb') IS NOT NULL AS ready");
  return result.rows[0]?.ready===true;
};

export async function GET(req: NextRequest) {
  const who = await identifyContributor(req, req.headers.get('x-firebase-token')).catch(() => null);
  if(!isSponsorDemoAdmin(who)) return reply({allowed:false});
  const params=req.nextUrl.searchParams;
  const id=registryId(params.get('id')||'');
  if(id) {
    const r=await query<RegistryRow>('SELECT '+registryFields+' FROM public.sponsor_gallery_demos WHERE id=$1::bigint AND active',[id]);
    const row=r.rows[0];
    if(!row)return fail('Sponsor not found.',404);
    const assignments=await query<AssignmentRow>('SELECT hsid,gallery,graphics FROM public.sponsor_gallery_cards WHERE legacy_demo_id=$1::bigint AND active ORDER BY hsid,gallery',[id]);
    const school=await query('SELECT hsid::text,hsname AS name,hslocation AS location FROM public.school_success WHERE hsid::text=$1 LIMIT 1',[row.hsid]);
    const mlb=row.mlb_team_id?await getSponsorDemoForSchool(row.hsid):null;
    return reply({allowed:true,canPublish:await canWrite(),sponsor:{id:sponsorDemoId(row.id),name:row.sponsor_name,message:row.message,destination:row.destination_url||'',frontImage:sponsorArtworkUrl(row.front_key,storyAssetUrl),backImage:sponsorArtworkUrl(row.back_key,storyAssetUrl),school:school.rows[0]||null,mlb:mlb?.id===sponsorDemoId(row.id)?mlb.mlb:null,mlbTeamId:row.mlb_team_id,assignments:assignments.rows.map(a=>({hsid:a.hsid,gallery:a.gallery,placement:a.graphics?.placement==='add'?'add':'replace'})),design:readSponsorDesign(assignments.rows.find(a=>readSponsorDesign(a.graphics?.design))?.graphics?.design),creator:readCreatorAccounts(assignments.rows.find(a=>readCreatorAccounts(a.graphics?.creator))?.graphics?.creator)}});
  }
  if(params.has('q')){
    const term=(params.get('q')||'').trim().slice(0,80);
    const r=await query<RegistryRow>('SELECT '+registryFields+" FROM public.sponsor_gallery_demos WHERE active AND (sponsor_name ILIKE $1 OR ('SPR'||lpad(id::text,6,'0')) ILIKE $1) ORDER BY sponsor_name,id LIMIT 50",['%'+term+'%']);
    return reply({allowed:true,canPublish:await canWrite(),sponsors:r.rows.map(row=>({id:sponsorDemoId(row.id),name:row.sponsor_name,mlb:row.mlb_team_id!==null}))});
  }
  return reply({allowed:true,canPublish:await canWrite()});
}

async function artwork(value: FormDataEntryValue | null): Promise<Buffer | null> {
  if (!value || typeof value === 'string' || value.size === 0) return null;
  if (value.size > MAX_FILE) {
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
  const who=await identifyContributor(req, req.headers.get('x-firebase-token')).catch(()=>null);
  if (!isSponsorDemoAdmin(who) || !who) return fail('Administrator permission required.',403);
  try {
    const form=await req.formData();
    if(!(await canWrite()))return fail('Publishing is unavailable in this environment. Use the live website.',409);
    const action=String(form.get('action')||'');
    const existing=registryId(String(form.get('id')||''));
    if(!['create','edit','edit-mlb-image','edit-artwork'].includes(action) || (action!=='create'&&!existing) || (action==='create'&&existing))return fail('Invalid sponsor action or Sponsor ID.');
    const hsid=String(form.get('hsid')||'');
    const name=String(form.get('name')||'').trim();
    const message=String(form.get('message')||'').trim();
    let destination=String(form.get('destination')||'').trim();
    if(!validSponsorHsid(hsid)||!name||name.length>80||message.length>140)return fail('Select a school and enter a valid sponsor name and message.');
    if(destination){try{const u=new URL(destination);if(u.protocol!=='https:'||u.username||u.password||destination.length>2048)throw Error();destination=u.href;}catch{return fail('Enter a valid HTTPS destination.');}}
    const school=await query('SELECT 1 FROM public.school_success WHERE hsid::text=$1 LIMIT 1',[hsid]);
    if(!school.rows.length)return fail('School not found.',404);
    const previous=existing?(await query<RegistryRow>('SELECT '+registryFields+' FROM public.sponsor_gallery_demos WHERE id=$1::bigint AND active',[existing])).rows[0]:null;
    if(action!=='create'&&!previous)return fail('Sponsor not found.',404);
    if(previous?.mlb_team_id && action!=='edit-mlb-image')return fail('Use the MLB image editor to preserve the dynamic ticket card.');
    if(action==='edit-mlb-image'&&!previous?.mlb_team_id)return fail('Invalid MLB sponsor.');
    let raw:unknown, rawDesign:unknown, rawCreator:unknown;
    try{raw=JSON.parse(String(form.get('assignments')||'{}'));rawDesign=JSON.parse(String(form.get('design')||'null'));rawCreator=JSON.parse(String(form.get('creator')||'null'));}catch{return fail('Invalid gallery or design selection.');}
    const placements=raw&&typeof raw==='object'?raw as Record<string,unknown>:{};
    const chosen=SPONSOR_SECTIONS.filter(g=>placements[g]==='add'||placements[g]==='replace');
    const design=readSponsorDesign(rawDesign);
    const creator=readCreatorAccounts(rawCreator);
    if(rawCreator&&(!creator||CREATOR_PLATFORMS.some(p=>{const v=(rawCreator as Record<string,unknown>)[p];return Boolean(v)&&!creatorAccountUrl(p,v);})))return fail('Enter valid HTTPS social profile links.');
    if(action!=='edit-mlb-image'&&action!=='edit-artwork'&&(!chosen.length||!design))return fail('Select at least one gallery.');
    let front:Buffer|null,back:Buffer|null;
    try{[front,back]=await Promise.all([artwork(form.get('front')),artwork(form.get('back'))]);}catch(error){return fail(error instanceof Error?error.message:'Invalid artwork.');}
    if(action==='edit-mlb-image'&&(!front||back))return fail('Choose a new MLB front image only.');
    if(action==='edit-artwork'&&!front&&!back)return fail('Choose at least one new image.');
    const key='sponsor-demos/'+randomUUID();
    const frontKey=front?key+'/front.webp':previous?.front_key||null;
    const backKey=back?key+'/back.webp':previous?.back_key||null;
    if(action==='create'&&(!frontKey||(!creator&&!backKey)))return fail(creator?'A front image is required.':'A front and back image are required for a new card.');
    if(front&&frontKey)await storeSponsorDemoArt(frontKey,front);
    if(back&&backKey)await storeSponsorDemoArt(backKey,back);
    const result=await writerIndyGameTransaction(async(tx)=>{
      await tx('SELECT pg_advisory_xact_lock(hashtext($1))',['sponsor-manager-v1']);
      if(action==='edit-mlb-image'){
        const changed=await tx('UPDATE public.sponsor_gallery_demos SET front_key=$2 WHERE id=$1::bigint AND active AND mlb_team_id IS NOT NULL AND front_key IS NOT DISTINCT FROM $3 RETURNING id::text',[existing,frontKey,previous!.front_key]);
        if(!changed.rows.length)throw Error('Sponsor changed. Reload the proof and try again.');
        return {id:existing,affected:[previous!.hsid],mlb:true};
      }
      if(action==='edit-artwork'){
        // A one-sided artwork update must not recreate the sponsor, change text/design,
        // or modify any gallery assignments. Update only the selected asset keys.
        const changed=await tx('UPDATE public.sponsor_gallery_demos SET front_key=$2,back_key=$3 WHERE id=$1::bigint AND active AND mlb_team_id IS NULL AND front_key IS NOT DISTINCT FROM $4 AND back_key IS NOT DISTINCT FROM $5 RETURNING id::text',[existing,frontKey,backKey,previous!.front_key,previous!.back_key]);
        if(!changed.rows.length)throw Error('Sponsor changed. Reload the proof and try again.');
        const affected=await tx('UPDATE public.sponsor_gallery_cards SET front_key=CASE WHEN $4 THEN $2 ELSE front_key END,back_key=CASE WHEN $5 THEN $3 ELSE back_key END WHERE active AND legacy_demo_id=$1::bigint RETURNING hsid',[existing,frontKey,backKey||'',Boolean(front),Boolean(back)]);
        return {id:existing,affected:[previous!.hsid,...affected.rows.map(r=>r.hsid?String(r.hsid):'')],mlb:false};
      }
      let id=existing;
      if(action==='create'){
        const created=await tx('INSERT INTO public.sponsor_gallery_demos (hsid,sponsor_name,message,destination_url,front_key,back_key,created_by) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id::text',[hsid,name,message,destination||null,frontKey,backKey,who.uid]);
        id=String(created.rows[0].id);
      }else{
        const updated=await tx('UPDATE public.sponsor_gallery_demos SET sponsor_name=$2,message=$3,destination_url=$4,front_key=$5,back_key=$6 WHERE id=$1::bigint AND active AND mlb_team_id IS NULL AND front_key IS NOT DISTINCT FROM $7 AND back_key IS NOT DISTINCT FROM $8 RETURNING id::text',[id,name,message,destination||null,frontKey,backKey,previous!.front_key,previous!.back_key]);
        if(!updated.rows.length)throw Error('Sponsor changed. Reload before updating.');
      }
      // Never deactivate another sponsor or the shared defaults automatically.
      for(const gallery of chosen)if(placements[gallery]==='replace'){
        const conflicts=await tx("SELECT id FROM public.sponsor_gallery_cards WHERE active AND hsid=$1 AND gallery=$2 AND legacy_demo_id IS DISTINCT FROM $3::bigint AND COALESCE(graphics->>'placement','replace')<>'add'",[hsid,gallery,id]);
        if(conflicts.rows.length)throw Error('This gallery already has a replacement sponsor. Edit that sponsor or select Add.');
      }
      const instagram=creatorHandle('instagram',creator?.instagram);
      if(instagram)await tx("INSERT INTO public.social_sources (platform,handle,owner_type,authorization_type,status) VALUES ('instagram',$1,'creator','public','active') ON CONFLICT (platform,handle) DO NOTHING",[instagram]);
      const affected=await tx('SELECT DISTINCT hsid FROM public.sponsor_gallery_cards WHERE active AND legacy_demo_id=$1::bigint',[id]);
      await tx("UPDATE public.sponsor_gallery_cards SET sponsor_name=$2,message=$3,destination_url=$4,front_key=$5,back_key=$6,graphics=COALESCE(graphics,'{}'::jsonb)||jsonb_build_object('design',$7::jsonb,'creator',$8::jsonb) WHERE active AND legacy_demo_id=$1::bigint",[id,name,message,destination||null,frontKey,backKey||'',JSON.stringify(design),JSON.stringify(creator||null)]);
      // Only assignments of this sponsor at the selected school are changed.
      await tx('UPDATE public.sponsor_gallery_cards SET active=false,retired_at=now() WHERE active AND legacy_demo_id=$1::bigint AND hsid=$2 AND NOT(gallery=ANY($3::text[]))',[id,hsid,chosen]);
      for(const gallery of chosen){
        const graphics=JSON.stringify({placement:placements[gallery],design,creator:creator||null});
        const changed=await tx('UPDATE public.sponsor_gallery_cards SET graphics=$4::jsonb WHERE active AND legacy_demo_id=$1::bigint AND hsid=$2 AND gallery=$3 RETURNING id',[id,hsid,gallery,graphics]);
        if(!changed.rows.length)await tx('INSERT INTO public.sponsor_gallery_cards (legacy_demo_id,hsid,gallery,sponsor_name,message,destination_url,front_key,back_key,graphics,created_by) VALUES ($1::bigint,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10)',[id,hsid,gallery,name,message,destination||null,frontKey,backKey||'',graphics,who.uid]);
      }
      return {id,affected:[hsid,...affected.rows.map(r=>r.hsid?String(r.hsid):'')],mlb:false};
    });
    for(const schoolId of new Set(result.affected))if(schoolId)revalidateTag(sponsorDemoTag(schoolId),{expire:0});
    revalidateTag('sponsor-gallery-defaults',{expire:0});
    if(result.mlb)revalidateTag('sponsor-mlb-defaults',{expire:0});
    return reply({ok:true,sprid:sponsorDemoId(result.id)});
  }catch(error){
    console.error('[sponsor-manager] request failed',error);
    const message=error instanceof Error?error.message:'';
    return fail(/^(This gallery|Sponsor changed)/.test(message)?message:'Sponsor could not be saved. No player records were changed.',409);
  }
}
