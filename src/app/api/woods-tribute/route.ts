import { NextRequest, NextResponse } from 'next/server';
import { identifyContributor, isReviewer, logContribution } from '@/lib/contributeServer';
import { woodsPlayer, woodsOtherSubmitter, beginWoodsMultipart, storeWoodsChunk, finishWoodsMultipart, abortWoodsMultipart, listWoodsUploads, WOODS_MAX_BYTES, WOODS_TYPES, WOODS_CHUNK_BYTES } from '@/lib/woodsTribute';
import { findOrCreateGhlContact, sendGHLEmail } from '@/lib/gohighlevel';

export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=60;
const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
const fail=(error:string,status=400)=>json({error},status);
async function viewer(req:NextRequest){return identifyContributor(req,req.headers.get('x-firebase-token')).catch(()=>null);}
export async function GET(req:NextRequest){
  // These are public profile fields already visible in Global Search.
  const playerId=req.nextUrl.searchParams.get('playerId');
  if(playerId){
    try{
      const player=await woodsPlayer(playerId,req.nextUrl.searchParams.get('schoolId'));
      return player?json({player}):fail('Player profile not found. Please use Other.',404);
    }catch(e){console.error('[woods-tribute] player lookup failed',e);return fail('Player lookup unavailable. Please retry.',503);}
  }
  const who=await viewer(req);
  if(!who?.profile)return fail('Create an account or sign in first.',401);
  if(req.nextUrl.searchParams.get('review')==='1'){
    if(!isReviewer(who))return fail('Reviewer access required.',403);
    try{return json({submissions:await listWoodsUploads()});}
    catch(e){console.error('[woods-tribute] review unavailable',e);return fail('Tribute storage is unavailable.',503);}
  }
  return json({registered:true,canReview:isReviewer(who)});
}
export async function POST(req:NextRequest){
  const who=await viewer(req);
  if(!who?.profile)return fail('Create an account or sign in first.',401);
  if(req.headers.get('content-type')?.split(';')[0]==='application/octet-stream'){
    try{
      const size=Number(req.headers.get('content-length'));
      if(size>WOODS_CHUNK_BYTES)return fail('Upload chunk too large.',413);
      const token=req.headers.get('x-woods-upload')||'';
      const indexText=req.headers.get('x-woods-index');
      if(!token||indexText===null||!/^\d+$/.test(indexText))return fail('Invalid upload chunk.');
      const bytes=Buffer.from(await req.arrayBuffer());
      if(bytes.length>WOODS_CHUNK_BYTES)return fail('Upload chunk too large.',413);
      await storeWoodsChunk(who.uid,token,Number(indexText),bytes);
      return json({ok:true});
    }catch(e){console.error('[woods-tribute] chunk failed',e);return fail('Video transfer interrupted. Retrying this part is safe.',503);}
  }
  const body=await req.json().catch(()=>null);
  if(!body || !['begin','finish','abort'].includes(body.action))return fail('Unknown action.');
  if(body.action==='abort'){
    try{await abortWoodsMultipart(who.uid,String(body.token||''));return json({ok:true});}
    catch(e){console.error('[woods-tribute] cancel failed',e);return fail('Upload cancellation could not be confirmed.',503);}
  }
  if(body.consent!==true)return fail('Please confirm permission to share your video with YAT?STATS.');
  try{
    const other=body.playerId==='other';
    const player=other?woodsOtherSubmitter(body.otherName,body.otherStatus):await woodsPlayer(body.playerId,body.schoolId);
    if(!player)return fail(other?'Enter your name and select your status.':'Select a player profile or use Other.',400);
    if(body.action==='begin'){
      const type=String(body.contentType||'').toLowerCase(), size=Number(body.size);
      if(!WOODS_TYPES[type])return fail('Choose an MP4, MOV, WebM or M4V video.');
      if(!Number.isFinite(size)||size<=0||size>WOODS_MAX_BYTES)return fail('Video must be under 500 MB.',413);
      return json(await beginWoodsMultipart(player,who.uid,type,size));
    }
    const result=await finishWoodsMultipart(player,who.uid,String(body.token||''),String(body.key||''));
    if(!result)return fail('Video was not received. Please try uploading again.',409);
    if(result.created){
      try{await logContribution(who,'contribute_woods_tribute_pending',{hsid:'5004',playerid:player.playerId,pageUrl:null,details:{submission:result.item.id,campaign:'woods_tribute',unmatched:other,participantName:player.name,status:player.status}});}catch(e){console.error('[woods-tribute] audit failed after durable upload',e);}
      if(process.env.VERCEL_ENV==='production'){
        try{
          const id=await findOrCreateGhlContact('pete@yatstats.com','Pete','DeLuca');
          if(id){
            const safe=player.name.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]!));
            const sent=await sendGHLEmail(id,'Coach Woods tribute video received','<p>New Hamilton tribute video from '+safe+' ('+(player.playerId||'Other — needs review')+').</p><p><a href="https://hamilton.az.yatstats.com/connect-contribute/woods-tribute">Open the tribute review page</a></p>');
            if(!sent)console.error('[woods-tribute] reviewer notification not sent',result.item.id);
          }
        }catch(e){console.error('[woods-tribute] reviewer notification failed',e);}
      }
    }
    return json({submitted:true,id:result.item.id});
  }catch(e){console.error('[woods-tribute] submission unavailable',e);return fail('Upload is unavailable right now. Please try again.',503);}
}
