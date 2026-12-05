// Standalone outreach assets. No email sends, no application changes.
import { chromium } from 'playwright';
import { S3Client, HeadObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { Client } from 'pg';
import sharp from 'sharp';
import { mkdir, writeFile } from 'node:fs/promises';
const bucket=process.env.YATSTATS_S3_BUCKET||process.env.S3_BUCKET||'yatstats-assets';
const region=process.env.YATSTATS_AWS_REGION||'us-west-2';
const prefix='coach-outreach/v1/';
const upload=process.env.UPLOAD==='true';
const selection=(process.env.HSIDS||'5004').trim();
if(selection!=='all'&&!/^\d+(,\d+)*$/.test(selection)) throw Error('HSIDS must be all or comma-separated numeric IDs');
const s3=new S3Client({region});
const db=new Client({connectionString:process.env.DATABASE_URL});
const out='outreach-proof';
await mkdir(out,{recursive:true});
await db.connect();
let schools;
try {
 const {rows}=await db.query(`WITH games AS (SELECT * FROM master_bracket WHERE season_key='2027' AND stage='bracket' AND round=1 AND game_no=1), ids AS (SELECT home_hsid AS hsid FROM games UNION SELECT away_hsid FROM games) SELECT s.hsid,s.hsname,s.microsite_url FROM ids JOIN school_success s USING(hsid) ORDER BY s.hsid`);
 if(rows.length!==1024||new Set(rows.map(r=>r.hsid)).size!==1024) throw Error('Expected 1024 unique tournament schools');
 schools=selection==='all'?rows:rows.filter(r=>selection.split(',').includes(String(r.hsid)));
 if(!schools.length||(selection!=='all'&&schools.length!==new Set(selection.split(',')).size)) throw Error('Unknown/non-tournament HSID');
} finally {await db.end();}
const browser=await chromium.launch({headless:true});
const manifest=[];
const publicUrl=key=>'https://'+bucket+'.s3.'+region+'.amazonaws.com/'+key;
async function publicCheck(key){
 const r=await fetch(publicUrl(key),{method:'HEAD',signal:AbortSignal.timeout(15000)});
 if(!r.ok||!r.headers.get('content-type')?.startsWith('image/')) throw Error('Public asset unavailable: '+r.status);
}
async function exists(key){
 try{const r=await s3.send(new HeadObjectCommand({Bucket:bucket,Key:key}));if(r.Metadata?.captureversion!=='v1')return false;await publicCheck(key);return true;}catch{return false;}
}
async function capture(s,kind){
 const key=prefix+s.hsid+'/'+kind+'.jpg';
 if(upload&&await exists(key))return {kind,url:publicUrl(key),status:'skipped'};
 const context=await browser.newContext({viewport:{width:1440,height:1080},deviceScaleFactor:1,locale:'en-US',reducedMotion:'reduce'});
 try{
 const page=await context.newPage();
 const u=new URL(s.microsite_url);
 if(u.protocol!=='https:'||!u.hostname.endsWith('.yatstats.com'))throw Error('Unexpected school URL');
 if(kind==='alltime'){u.searchParams.set('view','alltime');u.hash='sec-alltime';}else u.hash='sec-fantasy';
 const response=await page.goto(u.href,{waitUntil:'domcontentloaded',timeout:90000});
 if(!response?.ok()||new URL(page.url()).hostname!==u.hostname)throw Error('Wrong or failed school page');
 const section=page.locator(kind==='alltime'?'#sec-alltime':'#sec-fantasy');
 await section.waitFor({state:'visible',timeout:90000});
 if(kind==='alltime'){
 await section.locator('#alltime-grid .yat-card[data-playerid]:visible').first().waitFor({timeout:90000});
 }else{
 const team=section.locator('.yfp-green-row.me:visible .yfp-green-team').first();
 await team.waitFor({timeout:90000});await team.click();
 await page.locator('.yfp-stat-ledger[role="dialog"]:visible').waitFor({timeout:90000});
 await page.locator('.yfp-stat-ledger:visible .yfp-drawer-scroll').waitFor({timeout:90000});
 }
 await page.evaluate(async()=>{await document.fonts.ready;await Promise.race([Promise.all(Array.from(document.images).filter(i=>{const r=i.getBoundingClientRect();return r.width>0&&r.height>0&&r.top<innerHeight&&r.bottom>0}).map(i=>i.decode().catch(()=>{}))),new Promise(r=>setTimeout(r,12000))]);});
 await page.waitForTimeout(1800);
 const raw=await page.screenshot({animations:'disabled',fullPage:false,timeout:30000});
 const jpg=await sharp(raw).resize({width:1200,withoutEnlargement:true}).jpeg({quality:86,mozjpeg:true}).toBuffer();
 if(jpg.length<15000)throw Error('Capture unexpectedly small');
 await writeFile(out+'/'+s.hsid+'-'+kind+'.jpg',jpg);
 if(upload){await s3.send(new PutObjectCommand({Bucket:bucket,Key:key,Body:jpg,ContentType:'image/jpeg',CacheControl:'public,max-age=86400',Metadata:{captureversion:'v1',hsid:String(s.hsid)}}));await publicCheck(key);}
 return {kind,url:upload?publicUrl(key):null,status:'captured',bytes:jpg.length};
 }finally{await context.close();}
}
try{
 for(const s of schools){
 const entry={hsid:s.hsid,school:s.hsname,hub:s.microsite_url,images:[]};
 for(const kind of ['alltime','bracket']){
 let error;
 for(let n=0;n<2;n++){try{entry.images.push(await capture(s,kind));error=null;break;}catch(e){error=String(e);}}
 if(error)entry.images.push({kind,status:'failed',error});
 }
 manifest.push(entry);console.log(JSON.stringify(entry));await writeFile(out+'/manifest.json',JSON.stringify(manifest,null,2));
 }
}finally{await browser.close();}
if(manifest.some(s=>s.images.some(i=>i.status==='failed')))process.exitCode=1;
