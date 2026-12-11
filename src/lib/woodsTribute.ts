import 'server-only';
import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { S3Client, HeadObjectCommand, PutObjectCommand, ListObjectsV2Command, GetObjectCommand, CreateMultipartUploadCommand, UploadPartCommand, ListPartsCommand, CompleteMultipartUploadCommand, DeleteObjectsCommand, AbortMultipartUploadCommand } from '@aws-sdk/client-s3';
import { query } from './db';
import { S3_BUCKET, S3_REGION } from './storyAssets';

export const WOODS_MAX_BYTES = 500 * 1024 * 1024;
export const WOODS_TYPES: Record<string,string> = {'video/mp4':'mp4','video/quicktime':'mov','video/webm':'webm','video/x-m4v':'m4v'};
export type WoodsPlayer = { playerId: string; name: string; status: WoodsOtherStatus; schoolName?: string };
export type WoodsOtherStatus = 'ACTIVE' | 'RETIRED' | 'COACH_OR_OTHER';
export type WoodsSubmitter = WoodsPlayer | { playerId: null; name: string; status: WoodsOtherStatus };
export function woodsOtherSubmitter(name:unknown,status:unknown):WoodsSubmitter|null {
  if(typeof name!=='string'||typeof status!=='string')return null;
  const clean=name.trim().replace(/\s+/g,' ');
  if(clean.length<2||clean.length>120||/[\u0000-\u001f\u007f]/.test(clean)||!/[\p{L}]/u.test(clean))return null;
  if(status!=='ACTIVE'&&status!=='RETIRED'&&status!=='COACH_OR_OTHER')return null;
  return {playerId:null,name:clean,status};
}
type Tribute = { id: string; playerId: string | null; playerName: string; status: string; key: string; submittedBy: string; submittedAt: string; contentType: string; bytes: number };
const PREFIX = 'hamilton-woods-tribute/';

export async function woodsRoster(): Promise<WoodsPlayer[]> {
  const { rows } = await query<{player_id:string;first_name:string;last_name:string;status_label:'ACTIVE'|'RETIRED'}>(
    `SELECT DISTINCT ON (player_id) player_id,first_name,last_name,status_label FROM (
      SELECT public.yat_id_for(playerid) AS player_id, first_name,last_name,status_label
      FROM flip_card_front_stage WHERE hsid='5004' AND status_label IN ('ACTIVE','RETIRED')
    ) r WHERE player_id ~ '^YAT[0-9]+$' ORDER BY player_id,(status_label='ACTIVE') DESC, last_name,first_name`,[]);
  return rows.map(r=>({playerId:r.player_id,name:[r.first_name,r.last_name].filter(Boolean).join(' '),status:r.status_label}))
    .sort((a,b)=>a.name.localeCompare(b.name));
}

/** Resolve the selected global-search card ID or canonical YAT ID anywhere
 * on the platform. Hamilton is the tribute destination, not eligibility. */
export async function woodsPlayer(id:unknown,schoolId?:unknown):Promise<WoodsPlayer|null>{
  if(typeof id!=='string'||!/^[-A-Za-z0-9_]{1,100}$/.test(id))return null;
  const school=typeof schoolId==='string'&&/^\d{1,12}$/.test(schoolId)?schoolId:'';
  const {rows}=await query<{player_id:string;first_name:string;last_name:string;status_label:string|null;school_name:string|null}>(
    `WITH identity AS (SELECT public.yat_id_for($1::text) AS yatid),
      selected AS (
        SELECT f.yatid AS player_id,f.first_name,f.last_name,f.status_label,f.hsid,
          CASE WHEN f.playerid::text=$1 THEN 0 ELSE 1 END AS direct_match
        FROM public.flip_card_front_stage f
        WHERE f.playerid::text=$1 OR f.yatid=(SELECT yatid FROM identity) OR f.yatid=$1
        ORDER BY CASE WHEN f.hsid::text=$2 THEN 0 ELSE 1 END,
          CASE WHEN f.status_label='ACTIVE' THEN 0 WHEN f.status_label LIKE 'RETIRED%' THEN 1 ELSE 2 END,
          direct_match,f.hsid,f.playerid LIMIT 1
      )
      SELECT s.player_id,s.first_name,s.last_name,s.status_label,ss.hsname AS school_name
      FROM selected s LEFT JOIN public.school_success ss ON ss.hsid::text=s.hsid::text
      UNION ALL
      SELECT i.yatid,tp.firstname,tp.lastname,NULL::text,ss.hsname
      FROM public.tbc_players_raw tp CROSS JOIN identity i
      LEFT JOIN public.player_hsids ph ON ph.playerid::text=tp.playerid::text AND ph.hsid::text=$2
      LEFT JOIN public.school_success ss ON ss.hsid::text=ph.hsid::text
      WHERE NOT EXISTS(SELECT 1 FROM selected) AND tp.playerid::text=$1 AND i.yatid ~ '^YAT[0-9]+
  const bucket=S3_BUCKET;
  const region=S3_REGION;
  const accessKeyId=process.env.YATSTATS_AWS_ACCESS_KEY_ID || process.env.AWS_ACCESS_KEY_ID;
  const secretAccessKey=process.env.YATSTATS_AWS_SECRET_ACCESS_KEY || process.env.AWS_SECRET_ACCESS_KEY;
  if(!bucket || !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket) || !accessKeyId || !secretAccessKey)
    throw new Error('Private tribute storage is not configured.');
  return {bucket,region,accessKeyId,secretAccessKey,client:new S3Client({region,credentials:{accessKeyId,secretAccessKey}})};
}
type Config = ReturnType<typeof config>;
// Use the same S3 bucket and IAM credentials as the existing media uploader.
 // KMS encryption is set per tribute object, not bucket-wide: even when a
 // public asset policy exists, unsigned requests cannot retrieve KMS data.
const STORAGE_PROBE_KEY=PREFIX+'storage-health.json';
let checkedUntil=0;
let checkInFlight:Promise<void>|undefined;
async function verifyStorage(c:Config){
  if(Date.now()<checkedUntil)return;
  if(!checkInFlight){
    checkInFlight=(async()=>{
      const probe=JSON.stringify({purpose:'non-sensitive tribute storage check',version:1});
      await c.client.send(new PutObjectCommand({Bucket:c.bucket,Key:STORAGE_PROBE_KEY,Body:probe,ContentType:'application/json',CacheControl:'no-store',ServerSideEncryption:'aws:kms'}));
      const read=await c.client.send(new GetObjectCommand({Bucket:c.bucket,Key:STORAGE_PROBE_KEY}));
      if(read.ServerSideEncryption!=='aws:kms'||await read.Body!.transformToString()!==probe)
        throw new Error('Tribute storage did not verify encrypted write and read.');
      const anonymous=await fetch('https://'+c.bucket+'.s3.'+c.region+'.amazonaws.com/'+STORAGE_PROBE_KEY,{cache:'no-store',redirect:'manual',signal:AbortSignal.timeout(10000)});
      await anonymous.body?.cancel();
      if(anonymous.status!==403&&anonymous.status!==400&&anonymous.status!==401)
        throw new Error('Tribute storage anonymous-access protection did not verify.');
      checkedUntil=Date.now()+300000;
      console.info('[woods-tribute] S3 encrypted write/read verified; unsigned access rejected');
    })().finally(()=>{checkInFlight=undefined;});
  }
  await checkInFlight;
}
async function privateStorage(){
  const c=config();
  await verifyStorage(c);
  return c;
}
const hmac=(key:Buffer|string,value:string)=>createHmac('sha256',key).update(value).digest();
const sha=(value:string)=>createHash('sha256').update(value).digest('hex');
const uidKey=(uid:string)=>sha(uid);
function signing(c:Config){
  const date=new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'');
  const day=date.slice(0,8), scope=`${day}/${c.region}/s3/aws4_request`;
  const key=hmac(hmac(hmac(hmac('AWS4'+c.secretAccessKey,day),c.region),'s3'),'aws4_request');
  return {date,scope,key,credential:`${c.accessKeyId}/${scope}`};
}
const storageId=(p:{playerId:string|null;name:string;status:string})=>p.playerId || 'other-'+sha(p.name+'\n'+p.status);
const videoPrefix=(p:{playerId:string|null;name:string;status:string},uid:string)=>`${PREFIX}videos/${storageId(p)}/${uidKey(uid)}/`;
function validKey(p:{playerId:string|null;name:string;status:string},uid:string,key:string){
  const prefix=videoPrefix(p,uid);
  return key.startsWith(prefix) && /^[0-9a-f-]{36}\.(mp4|mov|webm|m4v)$/.test(key.slice(prefix.length));
}

export async function signWoodsUpload(player:WoodsSubmitter,uid:string,contentType:string){
  const ext=WOODS_TYPES[contentType]; if(!ext)throw new Error('Unsupported video.');
  const c=await privateStorage(), s=signing(c);
  const key=videoPrefix(player,uid)+randomUUID()+'.'+ext;
  const fields:Record<string,string>={key,'Content-Type':contentType,'Cache-Control':'private, no-store',
    'success_action_status':'201','x-amz-algorithm':'AWS4-HMAC-SHA256','x-amz-credential':s.credential,'x-amz-date':s.date,
    'x-amz-server-side-encryption':'aws:kms'};
  const policy=Buffer.from(JSON.stringify({expiration:new Date(Date.now()+15*60*1000).toISOString(),
    conditions:[{bucket:c.bucket},...Object.entries(fields).map(([k,v])=>({[k]:v})),['content-length-range',1,WOODS_MAX_BYTES]]})).toString('base64');
  return {key,url:`https://${c.bucket}.s3.${c.region}.amazonaws.com/`,fields:{...fields,policy,'x-amz-signature':createHmac('sha256',s.key).update(policy).digest('hex')}};
}

// Same-origin chunks stay below the Vercel function request limit.
// Two 3 MiB chunks form each 6 MiB S3 multipart part.
export const WOODS_CHUNK_BYTES=3*1024*1024;
const PART_BYTES=2*WOODS_CHUNK_BYTES;
type UploadTicket={key:string;uploadId:string;uid:string;size:number;contentType:string;expires:number};
function ticket(c:Config,t:UploadTicket){
  const payload=Buffer.from(JSON.stringify(t)).toString('base64url');
  return payload+'.'+createHmac('sha256',c.secretAccessKey).update('woods-multipart-v1:'+payload).digest('base64url');
}
function parseTicket(c:Config,value:string,uid:string):UploadTicket{
  if(value.length>4096)throw Error('Invalid upload session');
  const [payload,sig,extra]=value.split('.');
  if(!payload||!sig||extra)throw Error('Invalid upload session');
  const expected=createHmac('sha256',c.secretAccessKey).update('woods-multipart-v1:'+payload).digest();
  const actual=Buffer.from(sig,'base64url');
  if(actual.length!==expected.length||!timingSafeEqual(actual,expected))throw Error('Invalid upload session');
  const t=JSON.parse(Buffer.from(payload,'base64url').toString()) as UploadTicket;
  if(t.uid!==uidKey(uid)||t.expires<Date.now()||!t.uploadId||!t.key.startsWith(PREFIX+'videos/')||
    !Number.isSafeInteger(t.size)||t.size<=0||t.size>WOODS_MAX_BYTES||!WOODS_TYPES[t.contentType])
    throw Error('Upload session expired or invalid');
  return t;
}
const stageKey=(t:UploadTicket,p:number)=>PREFIX+'multipart/'+sha(t.key)+'/part-'+p+'.bin';
export async function beginWoodsMultipart(player:WoodsSubmitter,uid:string,contentType:string,size:number){
  if(!WOODS_TYPES[contentType]||!Number.isSafeInteger(size)||size<=0||size>WOODS_MAX_BYTES)throw Error('Invalid video');
  const c=await privateStorage(), key=videoPrefix(player,uid)+randomUUID()+'.'+WOODS_TYPES[contentType];
  const res=await c.client.send(new CreateMultipartUploadCommand({Bucket:c.bucket,Key:key,ContentType:contentType,CacheControl:'private, no-store',ServerSideEncryption:'aws:kms'}));
  if(!res.UploadId)throw Error('S3 did not create an upload session');
  const token=ticket(c,{key,uploadId:res.UploadId,uid:uidKey(uid),size,contentType,expires:Date.now()+2*60*60*1000});
  console.info('[woods-tribute] multipart session ready');
  return {key,token,chunkBytes:WOODS_CHUNK_BYTES};
}
export async function storeWoodsChunk(uid:string,token:string,index:number,bytes:Buffer){
  const c=config(), t=parseTicket(c,token,uid), count=Math.ceil(t.size/WOODS_CHUNK_BYTES);
  if(!Number.isSafeInteger(index)||index<0||index>=count||bytes.length!==Math.min(WOODS_CHUNK_BYTES,t.size-index*WOODS_CHUNK_BYTES))throw Error('Invalid upload chunk');
  const part=Math.floor(index/2)+1, first=index%2===0, last=index===count-1;
  if(first&&!last){
    await c.client.send(new PutObjectCommand({Bucket:c.bucket,Key:stageKey(t,part),Body:bytes,ContentType:'application/octet-stream',CacheControl:'no-store',ServerSideEncryption:'aws:kms'}));
    return;
  }
  let body=bytes;
  if(!first){
    const prior=await c.client.send(new GetObjectCommand({Bucket:c.bucket,Key:stageKey(t,part)}));
    const firstBytes=Buffer.from(await prior.Body!.transformToByteArray());
    if(firstBytes.length!==WOODS_CHUNK_BYTES||prior.ServerSideEncryption!=='aws:kms')throw Error('Previous chunk is incomplete');
    body=Buffer.concat([firstBytes,bytes]);
  }
  const out=await c.client.send(new UploadPartCommand({Bucket:c.bucket,Key:t.key,UploadId:t.uploadId,PartNumber:part,Body:body}));
  if(!out.ETag)throw Error('S3 did not confirm the video part');
}
export async function finishWoodsMultipart(player:WoodsSubmitter,uid:string,token:string,key:string){
  const c=config(),t=parseTicket(c,token,uid);
  if(t.key!==key||!validKey(player,uid,key))throw Error('Video does not belong to this submission');
  // A retry after S3 completed the object must not create another video.
  let complete=false;
  try{
    const head=await c.client.send(new HeadObjectCommand({Bucket:c.bucket,Key:key}));
    complete=head.ContentLength===t.size&&head.ServerSideEncryption==='aws:kms'&&head.ContentType===t.contentType;
  }catch(e){
    const code=(e as {$metadata?:{httpStatusCode?:number}}).$metadata?.httpStatusCode;
    if(code!==404&&code!==403)throw e;
  }
  if(!complete){
    const res=await c.client.send(new ListPartsCommand({Bucket:c.bucket,Key:key,UploadId:t.uploadId,MaxParts:1000}));
    const parts=(res.Parts||[]).sort((a,b)=>(a.PartNumber||0)-(b.PartNumber||0));
    const expected=Math.ceil(t.size/PART_BYTES);
    if(parts.length!==expected||parts.some((p,i)=>p.PartNumber!==i+1||!p.ETag||p.Size!==Math.min(PART_BYTES,t.size-i*PART_BYTES)))throw Error('Video transfer is incomplete. Retry the upload.');
    await c.client.send(new CompleteMultipartUploadCommand({Bucket:c.bucket,Key:key,UploadId:t.uploadId,MultipartUpload:{Parts:parts.map(p=>({PartNumber:p.PartNumber!,ETag:p.ETag!}))}}));
  }
  const staged=Math.floor(Math.ceil(t.size/WOODS_CHUNK_BYTES)/2);
  if(staged)await c.client.send(new DeleteObjectsCommand({Bucket:c.bucket,Delete:{Objects:Array.from({length:staged},(_,i)=>({Key:stageKey(t,i+1)})),Quiet:true}})).catch(e=>console.warn('[woods-tribute] temporary chunk cleanup failed',e));
  console.info('[woods-tribute] multipart object completed');
  return submitWoodsUpload(player,uid,key);
}
export async function abortWoodsMultipart(uid:string,token:string){
  const c=config(),t=parseTicket(c,token,uid);
  await c.client.send(new AbortMultipartUploadCommand({Bucket:c.bucket,Key:t.key,UploadId:t.uploadId})).catch(e=>{if((e as {name?:string}).name!=='NoSuchUpload')throw e;});
  const staged=Math.floor(Math.ceil(t.size/WOODS_CHUNK_BYTES)/2);
  if(staged)await c.client.send(new DeleteObjectsCommand({Bucket:c.bucket,Delete:{Objects:Array.from({length:staged},(_,i)=>({Key:stageKey(t,i+1)})),Quiet:true}}));
}

export async function submitWoodsUpload(player:WoodsSubmitter,uid:string,key:string){
  if(!validKey(player,uid,key))return null;
  const c=await privateStorage(), head=await c.client.send(new HeadObjectCommand({Bucket:c.bucket,Key:key}));
  if(!head.ContentLength || head.ContentLength>WOODS_MAX_BYTES || !WOODS_TYPES[head.ContentType||''] || head.ServerSideEncryption!=='aws:kms')return null;
  const id=sha(key), manifest=`${PREFIX}submissions/${id}.json`;
  const item:Tribute={id,playerId:player.playerId,playerName:player.name,status:player.status,key,submittedBy:uid,
    submittedAt:new Date().toISOString(),contentType:head.ContentType!,bytes:head.ContentLength};
  try{
    await c.client.send(new PutObjectCommand({Bucket:c.bucket,Key:manifest,Body:JSON.stringify(item),ContentType:'application/json',
      CacheControl:'private, no-store',ServerSideEncryption:'aws:kms',IfNoneMatch:'*'}));
    return {item,created:true};
  }catch(e){
    if((e as {$metadata?:{httpStatusCode?:number}}).$metadata?.httpStatusCode===412)return {item,created:false};
    throw e;
  }
}

const enc=(v:string)=>encodeURIComponent(v).replace(/[!'()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());
function privateDownload(c:Config,key:string){
  const s=signing(c), host=`${c.bucket}.s3.${c.region}.amazonaws.com`, path='/'+key.split('/').map(enc).join('/');
  const params:Record<string,string>={'X-Amz-Algorithm':'AWS4-HMAC-SHA256','X-Amz-Credential':s.credential,'X-Amz-Date':s.date,
    'X-Amz-Expires':'600','X-Amz-SignedHeaders':'host','response-content-disposition':'attachment'};
  const qs=Object.entries(params).map(([k,v])=>[enc(k),enc(v)]).sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0).map(([k,v])=>k+'='+v).join('&');
  const request=['GET',path,qs,'host:'+host+'\n','host','UNSIGNED-PAYLOAD'].join('\n');
  const value=['AWS4-HMAC-SHA256',s.date,s.scope,sha(request)].join('\n');
  const signature=createHmac('sha256',s.key).update(value).digest('hex');
  return `https://${host}${path}?${qs}&X-Amz-Signature=${signature}`;
}

export async function listWoodsUploads(){
  const c=await privateStorage(), rows:Tribute[]=[];
  let marker:string|undefined;
  do{
    const page=await c.client.send(new ListObjectsV2Command({Bucket:c.bucket,Prefix:PREFIX+'submissions/',MaxKeys:100,ContinuationToken:marker}));
    for(const entry of page.Contents||[]){
      if(!entry.Key?.endsWith('.json'))continue;
      const obj=await c.client.send(new GetObjectCommand({Bucket:c.bucket,Key:entry.Key}));
      if(obj.ServerSideEncryption!=='aws:kms'){await obj.Body?.transformToString();continue;}
      const row=JSON.parse(await obj.Body!.transformToString()) as Tribute;
      if(row.id && row.key.startsWith(PREFIX+'videos/') && validKey({playerId:row.playerId,name:row.playerName,status:row.status},row.submittedBy,row.key))rows.push(row);
    }
    marker=page.IsTruncated?page.NextContinuationToken:undefined;
  }while(marker&&rows.length<250);
  return rows.sort((a,b)=>b.submittedAt.localeCompare(a.submittedAt)).slice(0,250).map(({submittedBy:_,key,...r})=>({...r,downloadUrl:privateDownload(c,key)}));
}

      LIMIT 1`,[id,school]);
  const row=rows[0];if(!row||!/^YAT[0-9]+$/.test(row.player_id||''))return null;
  const status=row.status_label==='ACTIVE'?'ACTIVE':row.status_label?.startsWith('RETIRED')?'RETIRED':'COACH_OR_OTHER';
  return {playerId:row.player_id,name:[row.first_name,row.last_name].filter(Boolean).join(' '),status,schoolName:row.school_name||undefined};
}

function config(){
  const bucket=S3_BUCKET;
  const region=S3_REGION;
  const accessKeyId=process.env.YATSTATS_AWS_ACCESS_KEY_ID || process.env.AWS_ACCESS_KEY_ID;
  const secretAccessKey=process.env.YATSTATS_AWS_SECRET_ACCESS_KEY || process.env.AWS_SECRET_ACCESS_KEY;
  if(!bucket || !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket) || !accessKeyId || !secretAccessKey)
    throw new Error('Private tribute storage is not configured.');
  return {bucket,region,accessKeyId,secretAccessKey,client:new S3Client({region,credentials:{accessKeyId,secretAccessKey}})};
}
type Config = ReturnType<typeof config>;
// Use the same S3 bucket and IAM credentials as the existing media uploader.
 // KMS encryption is set per tribute object, not bucket-wide: even when a
 // public asset policy exists, unsigned requests cannot retrieve KMS data.
const STORAGE_PROBE_KEY=PREFIX+'storage-health.json';
let checkedUntil=0;
let checkInFlight:Promise<void>|undefined;
async function verifyStorage(c:Config){
  if(Date.now()<checkedUntil)return;
  if(!checkInFlight){
    checkInFlight=(async()=>{
      const probe=JSON.stringify({purpose:'non-sensitive tribute storage check',version:1});
      await c.client.send(new PutObjectCommand({Bucket:c.bucket,Key:STORAGE_PROBE_KEY,Body:probe,ContentType:'application/json',CacheControl:'no-store',ServerSideEncryption:'aws:kms'}));
      const read=await c.client.send(new GetObjectCommand({Bucket:c.bucket,Key:STORAGE_PROBE_KEY}));
      if(read.ServerSideEncryption!=='aws:kms'||await read.Body!.transformToString()!==probe)
        throw new Error('Tribute storage did not verify encrypted write and read.');
      const anonymous=await fetch('https://'+c.bucket+'.s3.'+c.region+'.amazonaws.com/'+STORAGE_PROBE_KEY,{cache:'no-store',redirect:'manual',signal:AbortSignal.timeout(10000)});
      await anonymous.body?.cancel();
      if(anonymous.status!==403&&anonymous.status!==400&&anonymous.status!==401)
        throw new Error('Tribute storage anonymous-access protection did not verify.');
      checkedUntil=Date.now()+300000;
      console.info('[woods-tribute] S3 encrypted write/read verified; unsigned access rejected');
    })().finally(()=>{checkInFlight=undefined;});
  }
  await checkInFlight;
}
async function privateStorage(){
  const c=config();
  await verifyStorage(c);
  return c;
}
const hmac=(key:Buffer|string,value:string)=>createHmac('sha256',key).update(value).digest();
const sha=(value:string)=>createHash('sha256').update(value).digest('hex');
const uidKey=(uid:string)=>sha(uid);
function signing(c:Config){
  const date=new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'');
  const day=date.slice(0,8), scope=`${day}/${c.region}/s3/aws4_request`;
  const key=hmac(hmac(hmac(hmac('AWS4'+c.secretAccessKey,day),c.region),'s3'),'aws4_request');
  return {date,scope,key,credential:`${c.accessKeyId}/${scope}`};
}
const storageId=(p:{playerId:string|null;name:string;status:string})=>p.playerId || 'other-'+sha(p.name+'\n'+p.status);
const videoPrefix=(p:{playerId:string|null;name:string;status:string},uid:string)=>`${PREFIX}videos/${storageId(p)}/${uidKey(uid)}/`;
function validKey(p:{playerId:string|null;name:string;status:string},uid:string,key:string){
  const prefix=videoPrefix(p,uid);
  return key.startsWith(prefix) && /^[0-9a-f-]{36}\.(mp4|mov|webm|m4v)$/.test(key.slice(prefix.length));
}

export async function signWoodsUpload(player:WoodsSubmitter,uid:string,contentType:string){
  const ext=WOODS_TYPES[contentType]; if(!ext)throw new Error('Unsupported video.');
  const c=await privateStorage(), s=signing(c);
  const key=videoPrefix(player,uid)+randomUUID()+'.'+ext;
  const fields:Record<string,string>={key,'Content-Type':contentType,'Cache-Control':'private, no-store',
    'success_action_status':'201','x-amz-algorithm':'AWS4-HMAC-SHA256','x-amz-credential':s.credential,'x-amz-date':s.date,
    'x-amz-server-side-encryption':'aws:kms'};
  const policy=Buffer.from(JSON.stringify({expiration:new Date(Date.now()+15*60*1000).toISOString(),
    conditions:[{bucket:c.bucket},...Object.entries(fields).map(([k,v])=>({[k]:v})),['content-length-range',1,WOODS_MAX_BYTES]]})).toString('base64');
  return {key,url:`https://${c.bucket}.s3.${c.region}.amazonaws.com/`,fields:{...fields,policy,'x-amz-signature':createHmac('sha256',s.key).update(policy).digest('hex')}};
}

// Same-origin chunks stay below the Vercel function request limit.
// Two 3 MiB chunks form each 6 MiB S3 multipart part.
export const WOODS_CHUNK_BYTES=3*1024*1024;
const PART_BYTES=2*WOODS_CHUNK_BYTES;
type UploadTicket={key:string;uploadId:string;uid:string;size:number;contentType:string;expires:number};
function ticket(c:Config,t:UploadTicket){
  const payload=Buffer.from(JSON.stringify(t)).toString('base64url');
  return payload+'.'+createHmac('sha256',c.secretAccessKey).update('woods-multipart-v1:'+payload).digest('base64url');
}
function parseTicket(c:Config,value:string,uid:string):UploadTicket{
  if(value.length>4096)throw Error('Invalid upload session');
  const [payload,sig,extra]=value.split('.');
  if(!payload||!sig||extra)throw Error('Invalid upload session');
  const expected=createHmac('sha256',c.secretAccessKey).update('woods-multipart-v1:'+payload).digest();
  const actual=Buffer.from(sig,'base64url');
  if(actual.length!==expected.length||!timingSafeEqual(actual,expected))throw Error('Invalid upload session');
  const t=JSON.parse(Buffer.from(payload,'base64url').toString()) as UploadTicket;
  if(t.uid!==uidKey(uid)||t.expires<Date.now()||!t.uploadId||!t.key.startsWith(PREFIX+'videos/')||
    !Number.isSafeInteger(t.size)||t.size<=0||t.size>WOODS_MAX_BYTES||!WOODS_TYPES[t.contentType])
    throw Error('Upload session expired or invalid');
  return t;
}
const stageKey=(t:UploadTicket,p:number)=>PREFIX+'multipart/'+sha(t.key)+'/part-'+p+'.bin';
export async function beginWoodsMultipart(player:WoodsSubmitter,uid:string,contentType:string,size:number){
  if(!WOODS_TYPES[contentType]||!Number.isSafeInteger(size)||size<=0||size>WOODS_MAX_BYTES)throw Error('Invalid video');
  const c=await privateStorage(), key=videoPrefix(player,uid)+randomUUID()+'.'+WOODS_TYPES[contentType];
  const res=await c.client.send(new CreateMultipartUploadCommand({Bucket:c.bucket,Key:key,ContentType:contentType,CacheControl:'private, no-store',ServerSideEncryption:'aws:kms'}));
  if(!res.UploadId)throw Error('S3 did not create an upload session');
  const token=ticket(c,{key,uploadId:res.UploadId,uid:uidKey(uid),size,contentType,expires:Date.now()+2*60*60*1000});
  console.info('[woods-tribute] multipart session ready');
  return {key,token,chunkBytes:WOODS_CHUNK_BYTES};
}
export async function storeWoodsChunk(uid:string,token:string,index:number,bytes:Buffer){
  const c=config(), t=parseTicket(c,token,uid), count=Math.ceil(t.size/WOODS_CHUNK_BYTES);
  if(!Number.isSafeInteger(index)||index<0||index>=count||bytes.length!==Math.min(WOODS_CHUNK_BYTES,t.size-index*WOODS_CHUNK_BYTES))throw Error('Invalid upload chunk');
  const part=Math.floor(index/2)+1, first=index%2===0, last=index===count-1;
  if(first&&!last){
    await c.client.send(new PutObjectCommand({Bucket:c.bucket,Key:stageKey(t,part),Body:bytes,ContentType:'application/octet-stream',CacheControl:'no-store',ServerSideEncryption:'aws:kms'}));
    return;
  }
  let body=bytes;
  if(!first){
    const prior=await c.client.send(new GetObjectCommand({Bucket:c.bucket,Key:stageKey(t,part)}));
    const firstBytes=Buffer.from(await prior.Body!.transformToByteArray());
    if(firstBytes.length!==WOODS_CHUNK_BYTES||prior.ServerSideEncryption!=='aws:kms')throw Error('Previous chunk is incomplete');
    body=Buffer.concat([firstBytes,bytes]);
  }
  const out=await c.client.send(new UploadPartCommand({Bucket:c.bucket,Key:t.key,UploadId:t.uploadId,PartNumber:part,Body:body}));
  if(!out.ETag)throw Error('S3 did not confirm the video part');
}
export async function finishWoodsMultipart(player:WoodsSubmitter,uid:string,token:string,key:string){
  const c=config(),t=parseTicket(c,token,uid);
  if(t.key!==key||!validKey(player,uid,key))throw Error('Video does not belong to this submission');
  // A retry after S3 completed the object must not create another video.
  let complete=false;
  try{
    const head=await c.client.send(new HeadObjectCommand({Bucket:c.bucket,Key:key}));
    complete=head.ContentLength===t.size&&head.ServerSideEncryption==='aws:kms'&&head.ContentType===t.contentType;
  }catch(e){
    const code=(e as {$metadata?:{httpStatusCode?:number}}).$metadata?.httpStatusCode;
    if(code!==404&&code!==403)throw e;
  }
  if(!complete){
    const res=await c.client.send(new ListPartsCommand({Bucket:c.bucket,Key:key,UploadId:t.uploadId,MaxParts:1000}));
    const parts=(res.Parts||[]).sort((a,b)=>(a.PartNumber||0)-(b.PartNumber||0));
    const expected=Math.ceil(t.size/PART_BYTES);
    if(parts.length!==expected||parts.some((p,i)=>p.PartNumber!==i+1||!p.ETag||p.Size!==Math.min(PART_BYTES,t.size-i*PART_BYTES)))throw Error('Video transfer is incomplete. Retry the upload.');
    await c.client.send(new CompleteMultipartUploadCommand({Bucket:c.bucket,Key:key,UploadId:t.uploadId,MultipartUpload:{Parts:parts.map(p=>({PartNumber:p.PartNumber!,ETag:p.ETag!}))}}));
  }
  const staged=Math.floor(Math.ceil(t.size/WOODS_CHUNK_BYTES)/2);
  if(staged)await c.client.send(new DeleteObjectsCommand({Bucket:c.bucket,Delete:{Objects:Array.from({length:staged},(_,i)=>({Key:stageKey(t,i+1)})),Quiet:true}})).catch(e=>console.warn('[woods-tribute] temporary chunk cleanup failed',e));
  console.info('[woods-tribute] multipart object completed');
  return submitWoodsUpload(player,uid,key);
}
export async function abortWoodsMultipart(uid:string,token:string){
  const c=config(),t=parseTicket(c,token,uid);
  await c.client.send(new AbortMultipartUploadCommand({Bucket:c.bucket,Key:t.key,UploadId:t.uploadId})).catch(e=>{if((e as {name?:string}).name!=='NoSuchUpload')throw e;});
  const staged=Math.floor(Math.ceil(t.size/WOODS_CHUNK_BYTES)/2);
  if(staged)await c.client.send(new DeleteObjectsCommand({Bucket:c.bucket,Delete:{Objects:Array.from({length:staged},(_,i)=>({Key:stageKey(t,i+1)})),Quiet:true}}));
}

export async function submitWoodsUpload(player:WoodsSubmitter,uid:string,key:string){
  if(!validKey(player,uid,key))return null;
  const c=await privateStorage(), head=await c.client.send(new HeadObjectCommand({Bucket:c.bucket,Key:key}));
  if(!head.ContentLength || head.ContentLength>WOODS_MAX_BYTES || !WOODS_TYPES[head.ContentType||''] || head.ServerSideEncryption!=='aws:kms')return null;
  const id=sha(key), manifest=`${PREFIX}submissions/${id}.json`;
  const item:Tribute={id,playerId:player.playerId,playerName:player.name,status:player.status,key,submittedBy:uid,
    submittedAt:new Date().toISOString(),contentType:head.ContentType!,bytes:head.ContentLength};
  try{
    await c.client.send(new PutObjectCommand({Bucket:c.bucket,Key:manifest,Body:JSON.stringify(item),ContentType:'application/json',
      CacheControl:'private, no-store',ServerSideEncryption:'aws:kms',IfNoneMatch:'*'}));
    return {item,created:true};
  }catch(e){
    if((e as {$metadata?:{httpStatusCode?:number}}).$metadata?.httpStatusCode===412)return {item,created:false};
    throw e;
  }
}

const enc=(v:string)=>encodeURIComponent(v).replace(/[!'()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());
function privateDownload(c:Config,key:string){
  const s=signing(c), host=`${c.bucket}.s3.${c.region}.amazonaws.com`, path='/'+key.split('/').map(enc).join('/');
  const params:Record<string,string>={'X-Amz-Algorithm':'AWS4-HMAC-SHA256','X-Amz-Credential':s.credential,'X-Amz-Date':s.date,
    'X-Amz-Expires':'600','X-Amz-SignedHeaders':'host','response-content-disposition':'attachment'};
  const qs=Object.entries(params).map(([k,v])=>[enc(k),enc(v)]).sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0).map(([k,v])=>k+'='+v).join('&');
  const request=['GET',path,qs,'host:'+host+'\n','host','UNSIGNED-PAYLOAD'].join('\n');
  const value=['AWS4-HMAC-SHA256',s.date,s.scope,sha(request)].join('\n');
  const signature=createHmac('sha256',s.key).update(value).digest('hex');
  return `https://${host}${path}?${qs}&X-Amz-Signature=${signature}`;
}

export async function listWoodsUploads(){
  const c=await privateStorage(), rows:Tribute[]=[];
  let marker:string|undefined;
  do{
    const page=await c.client.send(new ListObjectsV2Command({Bucket:c.bucket,Prefix:PREFIX+'submissions/',MaxKeys:100,ContinuationToken:marker}));
    for(const entry of page.Contents||[]){
      if(!entry.Key?.endsWith('.json'))continue;
      const obj=await c.client.send(new GetObjectCommand({Bucket:c.bucket,Key:entry.Key}));
      if(obj.ServerSideEncryption!=='aws:kms'){await obj.Body?.transformToString();continue;}
      const row=JSON.parse(await obj.Body!.transformToString()) as Tribute;
      if(row.id && row.key.startsWith(PREFIX+'videos/') && validKey({playerId:row.playerId,name:row.playerName,status:row.status},row.submittedBy,row.key))rows.push(row);
    }
    marker=page.IsTruncated?page.NextContinuationToken:undefined;
  }while(marker&&rows.length<250);
  return rows.sort((a,b)=>b.submittedAt.localeCompare(a.submittedAt)).slice(0,250).map(({submittedBy:_,key,...r})=>({...r,downloadUrl:privateDownload(c,key)}));
}
