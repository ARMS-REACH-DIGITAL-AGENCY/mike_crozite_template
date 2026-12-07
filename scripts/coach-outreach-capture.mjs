// Standalone outreach assets. No email sends, no application changes.
import { chromium } from 'playwright';
import { S3Client, HeadObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { Client } from 'pg';
import sharp from 'sharp';
import { mkdir, writeFile } from 'node:fs/promises';
const bucket=process.env.YATSTATS_S3_BUCKET||process.env.S3_BUCKET||'yatstats-assets';
const region=process.env.YATSTATS_AWS_REGION||'us-west-2';
// Match the application's shortName in src/components/bracket/gallery.tsx.
const shortName = name => name.split(' (')[0].replace(/\bPreparatory\b/gi,'Prep').replace(/\s+High School$/i,'').replace(/\s+Prep School$/i,' Prep').trim();
const prefix='coach-outreach/v3/';
const upload=process.env.UPLOAD==='true';
const kinds=(process.env.CAPTURE_KINDS||'active,bracket').split(',');
if(!kinds.length||kinds.some(k=>!['active','bracket'].includes(k))||new Set(kinds).size!==kinds.length)throw Error('Invalid capture kinds');
const version=kind=>kind==='active'?'v5-active':'v3';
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
async function exists(key,kind){
 try{const r=await s3.send(new HeadObjectCommand({Bucket:bucket,Key:key}));if(r.Metadata?.captureversion!==version(kind))return false;await publicCheck(key);return true;}catch{return false;}
}
// A Playwright-visible element can still be covered by a fixed overlay.
 // Confirm the gallery is actually on screen and hit-test multiple real player cards.
async function assertUnobstructed(page,kind){
 const proof=await page.evaluate(kind=>{
   const splash=document.querySelector('#yatSplash');
   const css=splash&&getComputedStyle(splash);
   const splashVisible=!!(splash&&css.display!=='none'&&css.visibility!=='hidden'&&Number(css.opacity)>0.01&&splash.getBoundingClientRect().width>0&&splash.getBoundingClientRect().height>0);
   const section=document.querySelector(kind==='active'?'#sec-active':'#sec-fantasy');
   const cards=kind==='active'?[...document.querySelectorAll('#active-grid .yat-card[data-playerid]')]:[];
   const visibleCards=cards.filter(card=>{
     const r=card.getBoundingClientRect();
     const x=r.x+r.width/2,y=r.y+r.height/2;
     if(r.width<20||r.height<20||x<0||x>=innerWidth||y<0||y>=innerHeight)return false;
     const top=document.elementFromPoint(x,y);
     return top&&(top===card||card.contains(top));
   });
   return {splashVisible,sectionVisible:!!(section&&getComputedStyle(section).display!=='none'&&section.getBoundingClientRect().height>0),visiblePlayerCards:visibleCards.length,playerIds:visibleCards.slice(0,8).map(c=>c.getAttribute('data-playerid')),loading:kind==='active'&&!!document.querySelector('#active-grid .yat-gallery-loading')};
 },kind);
 if(proof.splashVisible||!proof.sectionVisible||proof.loading||(kind==='active'&&proof.visiblePlayerCards<3))throw Error('Unobstructed capture gate failed: '+JSON.stringify(proof));
 return proof;
}
async function capture(s,kind){
 const key=prefix+s.hsid+'/'+kind+'.jpg';
 if(upload&&await exists(key,kind))return {kind,url:publicUrl(key),status:'skipped',captureVersion:version(kind)};
 const context=await browser.newContext({viewport:{width:1920,height:1080},deviceScaleFactor:1,colorScheme:'light',locale:'en-US',reducedMotion:'reduce'});
 try{
 await context.addInitScript(()=>{try{localStorage.setItem('yat-theme','light');}catch{}});
 const page=await context.newPage();
 const u=new URL(s.microsite_url);
 if(u.protocol!=='https:'||!u.hostname.endsWith('.yatstats.com'))throw Error('Unexpected school URL');
 // Match the existing server and client splash-cookie contract before navigation.
 await context.addCookies([{name:'yat_splash_seen',value:'1',url:u.origin+'/'},{name:'yat_ga_internal',value:'1',url:u.origin+'/'}]);
 if(kind==='active'){u.searchParams.delete('view');u.hash='sec-active';}else u.hash='sec-fantasy';
 const response=await page.goto(u.href,{waitUntil:'domcontentloaded',timeout:90000});
 if(!response?.ok()||new URL(page.url()).hostname!==u.hostname)throw Error('Wrong or failed school page');
 const section=page.locator(kind==='active'?'#sec-active':'#sec-fantasy');
 await section.waitFor({state:'visible',timeout:90000});
 await page.locator('#yatSplash').waitFor({state:'hidden',timeout:30000});
 await page.waitForFunction(()=>document.documentElement.classList.contains('light-theme')&&document.body.classList.contains('light-theme'),{},{timeout:15000});
 if(kind==='active'){
 await section.locator('#active-grid .yat-card[data-playerid]:visible').first().waitFor({timeout:90000});
 const sponsor=section.locator('#active-grid > [data-sponsor-wrap="active"][data-sponsor-mlb-team-id]');
 await sponsor.first().waitFor({state:'attached',timeout:45000});
 const mlbId=await sponsor.first().getAttribute('data-sponsor-mlb-team-id');
 if(!/^\d+$/.test(mlbId||''))throw Error('MLB sponsor is not live for '+s.hsid);
 console.log('ACTIVE_MLB_SPONSOR '+JSON.stringify({hsid:s.hsid,mlbId}));
 await section.locator('#active-grid .yat-card[data-playerid]:visible').first().scrollIntoViewIfNeeded();
 }else{
 const team=section.locator('.yfp-green-row.me:visible .yfp-green-team').first();
 await team.waitFor({timeout:90000});
 const left=page.locator('.yfp-stat-ledger.left[role="dialog"]:visible');
 const right=page.locator('.yfp-stat-ledger.right[role="dialog"]:visible');
 try{await Promise.all([left.waitFor({timeout:10000}),right.waitFor({timeout:10000})]);}
 catch{if(await left.count()===0&&await right.count()===0)await team.click();await Promise.all([left.waitFor({timeout:20000}),right.waitFor({timeout:20000})]);}
 await Promise.all([left.locator('.yfp-drawer-scroll').waitFor(),right.locator('.yfp-drawer-scroll').waitFor()]);
 const names=await Promise.all([left.getAttribute('aria-label'),right.getAttribute('aria-label')]);
 if(!names[0]||!names[1]||names[0]===names[1]||!names.some(n=>n.replace(/, week \d+$/i,'').trim().toLowerCase()===shortName(s.hsname).toLowerCase()))throw Error('Wrong or duplicate drawer identities: '+JSON.stringify(names));
 console.log(JSON.stringify({hsid:s.hsid,theme:'light',drawerNames:names,viewport:page.viewportSize()}));
 }
 await page.evaluate(async()=>{await document.fonts.ready;await Promise.race([Promise.all(Array.from(document.images).filter(i=>{const r=i.getBoundingClientRect();return r.width>0&&r.height>0&&r.top<innerHeight&&r.bottom>0}).map(i=>i.decode().catch(()=>{}))),new Promise(r=>setTimeout(r,12000))]);});
 await page.waitForTimeout(1800);
 if(!await page.evaluate(()=>document.documentElement.classList.contains('light-theme')&&document.body.classList.contains('light-theme')))throw Error('Light theme not active at capture');
 if(kind==='bracket'&&await page.locator('.yfp-stat-ledger[role="dialog"]:visible').count()!==2)throw Error('Expected two visible ledgers at capture');
 const proof=await assertUnobstructed(page,kind);
 console.log('CAPTURE_VISIBLE '+JSON.stringify({hsid:s.hsid,kind,...proof}));
 const raw=await page.screenshot({animations:'disabled',fullPage:false,timeout:30000});
 // Re-check after the screenshot, in case streamed navigation changed the viewport.
 await assertUnobstructed(page,kind);
 const jpg=await sharp(raw).resize({width:1920,withoutEnlargement:true}).jpeg({quality:88,mozjpeg:true}).toBuffer();
 if(jpg.length<15000)throw Error('Capture unexpectedly small');
 await writeFile(out+'/'+s.hsid+'-'+kind+'.jpg',jpg);
 if(upload){await s3.send(new PutObjectCommand({Bucket:bucket,Key:key,Body:jpg,ContentType:'image/jpeg',CacheControl:kind==='active'?'public,max-age=300':'public,max-age=86400',Metadata:{captureversion:version(kind),hsid:String(s.hsid),...(kind==='active'?{visiblecards:String(proof.visiblePlayerCards),splash:'absent'}:{})}}));await publicCheck(key);}
 return {kind,url:upload?publicUrl(key):null,status:'captured',bytes:jpg.length,captureVersion:version(kind),proof};
 }finally{await context.close();}
}
try{
 for(const s of schools){
 const entry={hsid:s.hsid,school:s.hsname,hub:s.microsite_url,images:[]};
 for(const kind of kinds){
 let error;
 for(let n=0;n<2;n++){try{entry.images.push(await capture(s,kind));error=null;break;}catch(e){error=String(e);}}
 if(error)entry.images.push({kind,status:'failed',error});
 }
 manifest.push(entry);console.log(JSON.stringify(entry));await writeFile(out+'/manifest.json',JSON.stringify(manifest,null,2));
 }
}finally{await browser.close();}
if(manifest.some(s=>s.images.some(i=>i.status==='failed')))process.exitCode=1;
