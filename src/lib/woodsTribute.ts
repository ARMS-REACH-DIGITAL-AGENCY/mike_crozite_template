import 'server-only';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { S3Client, HeadObjectCommand, PutObjectCommand, ListObjectsV2Command, GetObjectCommand } from '@aws-sdk/client-s3';
import { query } from './db';
import { S3_BUCKET, S3_REGION } from './storyAssets';

export const WOODS_MAX_BYTES = 500 * 1024 * 1024;
export const WOODS_TYPES: Record<string,string> = {'video/mp4':'mp4','video/quicktime':'mov','video/webm':'webm','video/x-m4v':'m4v'};
export type WoodsPlayer = { playerId: string; name: string; status: 'ACTIVE' | 'RETIRED' };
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
