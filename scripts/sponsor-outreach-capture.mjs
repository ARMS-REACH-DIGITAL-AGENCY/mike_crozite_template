// Sponsor outreach assets, adapted from coach-outreach-capture.mjs (coach-outreach-screenshots-20261204).
// Read-only school and sponsor lookup; writes only outreach assets and manifests. No emails or gallery mutations.
import { chromium } from 'playwright';
import { S3Client, HeadObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { Client } from 'pg';
import sharp from 'sharp';
import { mkdir, writeFile } from 'node:fs/promises';
const bucket=process.env.YATSTATS_S3_BUCKET||process.env.S3_BUCKET||'yatstats-assets';
const region=process.env.YATSTATS_AWS_REGION||'us-west-2';
// Match the application's shortName in src/components/bracket/gallery.tsx.
const shortName = name => name.split(' (')[0].replace(/\bPreparatory\b/gi,'Prep').replace(/\s+High School$/i,'').replace(/\s+Prep School$/i,' Prep').trim();
const prefix='sponsor-outreach/v1/';
const upload=process.env.UPLOAD==='true';
const kinds=['gallery','bracket'];
const version=()=> 'v1-sponsor';
const selection=(process.env.HSIDS||'13562,1594').trim();
const gallery=(process.env.SPONSOR_GALLERY||'alltime').trim();
if(!['alltime','current','active'].includes(gallery))throw Error('Invalid SPONSOR_GALLERY');
if(!/^\d+(,\d+)*$/.test(selection)||new Set(selection.split(',')).size!==selection.split(',').length)throw Error('HSIDS must be unique comma-separated IDs');
const expected=JSON.parse(process.env.EXPECTED_SPONSOR_IDS||'{"13562":"SPR000034","1594":"SPR000032"}');
for(const hsid of selection.split(','))if(!/^SPR\d{6,}$/.test(expected[hsid]||''))throw Error('Explicit expected sponsor SPR ID required: '+hsid);
const s3=new S3Client({region});
const db=new Client({connectionString:process.env.DATABASE_URL});
const out='sponsor-outreach-proof';
await mkdir(out,{recursive:true});
await db.connect();
let schools;
try {
 const {rows}=await db.query(`WITH games AS (SELECT * FROM master_bracket WHERE season_key='2027' AND stage='bracket' AND round=1 AND game_no=1), ids AS (SELECT home_hsid AS hsid FROM games UNION SELECT away_hsid FROM games) SELECT s.hsid,s.hsname,s.microsite_url FROM ids JOIN school_success s USING(hsid) ORDER BY s.hsid`);
 if(rows.length!==1024||new Set(rows.map(r=>r.hsid)).size!==1024) throw Error('Expected 1024 unique tournament schools');
 schools=rows.filter(r=>selection.split(',').includes(String(r.hsid)));
 if(schools.length!==selection.split(',').length)throw Error('Unknown/non-tournament HSID');
 for(const s of schools){
   const sponsorId=expected[String(s.hsid)];
   const demoId=Number(sponsorId.slice(3));
   const {rows: assignments}=await db.query(
     gallery==='active'
       ? `SELECT d.id::text AS legacy_demo_id,d.sponsor_name,d.front_key,d.mlb_team_id FROM sponsor_gallery_demos d JOIN school_success ss ON ss.preferred_mlb_team_id=d.mlb_team_id WHERE ss.hsid=$1 AND d.active AND d.id=$2
          UNION ALL SELECT c.legacy_demo_id::text,c.sponsor_name,c.front_key,NULL::integer FROM sponsor_gallery_cards c WHERE c.hsid=$1::text AND c.gallery=$3 AND c.active AND c.legacy_demo_id=$2`
       : `SELECT c.legacy_demo_id::text,c.sponsor_name,c.front_key,NULL::integer AS mlb_team_id FROM sponsor_gallery_cards c WHERE c.hsid=$1::text AND c.gallery=$3 AND c.active AND c.legacy_demo_id=$2`,
     [String(s.hsid),demoId,gallery]);
   if(assignments.length!==1||!assignments[0].front_key)throw Error('Expected one active sponsor artwork assignment for '+s.hsid+' '+sponsorId);
   s.sponsor={id:sponsorId,name:assignments[0].sponsor_name,frontKey:assignments[0].front_key,mlbTeamId:assignments[0].mlb_team_id};
 }
} finally {await db.end();}
const browser=await chromium.launch({headless:true});
const manifest=[];
const publicUrl=key=>'https://'+bucket+'.s3.'+region+'.amazonaws.com/'+key;
async function publicCheck(key){
 const r=await fetch(publicUrl(key),{method:'HEAD',signal:AbortSignal.timeout(15000)});
 if(!r.ok||r.headers.get('content-type')!=='image/jpeg'||Number(r.headers.get('content-length'))<15000) throw Error('Public asset unavailable or invalid: '+r.status);
 return r;
}
async function exists(key,kind){
 try{const r=await s3.send(new HeadObjectCommand({Bucket:bucket,Key:key}));if(r.Metadata?.captureversion!==version(kind)||r.Metadata?.splash!=='absent')return false;const publicHead=await publicCheck(key);return publicHead.headers.get('x-amz-meta-captureversion')===version(kind);}catch{return false;}
}
// A Playwright-visible element can still be covered by a fixed overlay.
 // Confirm the gallery is actually on screen and hit-test multiple real player cards.
async function assertUnobstructed(page,kind,s){
 const proof=await page.evaluate(({kind,gallery,sponsorId})=>{
   function visible(el){
     if(!el)return false;
     const css=getComputedStyle(el),r=el.getBoundingClientRect();
     return css.display!=='none'&&css.visibility!=='hidden'&&Number(css.opacity)>0.01&&r.width>0&&r.height>0;
   }
   function hit(el,full=false){
     if(!visible(el))return false;
     const r=el.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;
     if(r.width<20||r.height<20||x<0||x>=innerWidth||y<0||y>=innerHeight)return false;
     if(full&&(r.top<0||r.left<0||r.bottom>innerHeight||r.right>innerWidth))return false;
     const top=document.elementFromPoint(x,y);
     return !!top&&(top===el||el.contains(top));
   }
   const section=document.querySelector(kind==='gallery'?'#sec-'+gallery:'#sec-fantasy');
   const grid=kind==='gallery'?document.querySelector('#'+gallery+'-grid'):null;
   const cards=grid?[...grid.querySelectorAll('.yat-card[data-playerid]')]:[];
   const sponsor=grid?.querySelector('[data-sponsor-wrap="'+gallery+'"][data-sponsor-id="'+sponsorId+'"] .yat-card[data-sponsor-card="true"]');
   const art=sponsor?.querySelector('.yat-front img')||sponsor?.querySelector('img');
   const visibleCards=cards.filter(c=>hit(c));
   const drawers=kind==='bracket'?[...document.querySelectorAll('.yfp-stat-ledger[role="dialog"]')].filter(visible):[];
   return {splashVisible:visible(document.querySelector('#yatSplash')),sectionVisible:visible(section),
     visiblePlayerCards:visibleCards.length,playerIds:visibleCards.slice(0,8).map(c=>c.getAttribute('data-playerid')),
     sponsorVisible:hit(sponsor,true),sponsorLabel:sponsor?.getAttribute('aria-label')||null,
     sponsorFlipped:sponsor?.classList.contains('is-flipped')||false,artLoaded:!!(art&&art.complete&&art.naturalWidth>0),
     loading:!!grid?.querySelector('.yat-gallery-loading'),drawerNames:drawers.map(d=>d.getAttribute('aria-label'))};
 },{kind,gallery,sponsorId:s.sponsor.id});
 if(proof.splashVisible||!proof.sectionVisible||proof.loading||(kind==='gallery'&&(!proof.sponsorVisible||proof.sponsorFlipped||!proof.artLoaded||proof.visiblePlayerCards<3||!proof.sponsorLabel?.includes(s.sponsor.name)))||(kind==='bracket'&&proof.drawerNames.length!==2))throw Error('Unobstructed sponsor capture gate failed: '+JSON.stringify(proof));
 return proof;
}
async function capture(s,kind){
 const key=prefix+s.hsid+'/'+s.sponsor.id+'/'+gallery+'/'+kind+'.jpg';
 // Always recapture designated demos so a newly edited flipcard cannot reuse stale artwork.

 const context=await browser.newContext({viewport:{width:1920,height:1080},deviceScaleFactor:1,colorScheme:'light',locale:'en-US',reducedMotion:'reduce'});
 try{
 await context.addInitScript(()=>{try{localStorage.setItem('yat-theme','light');}catch{}});
 const page=await context.newPage();
 const u=new URL(s.microsite_url);
 if(u.protocol!=='https:'||!u.hostname.endsWith('.yatstats.com'))throw Error('Unexpected school URL');
 // Match the existing server and client splash-cookie contract before navigation.
 await context.addCookies([{name:'yat_splash_seen',value:'1',url:u.origin+'/'},{name:'yat_ga_internal',value:'1',url:u.origin+'/'}]);
 if(kind==='gallery'){u.searchParams.delete('team');if(gallery==='alltime')u.searchParams.set('view','alltime');else u.searchParams.delete('view');u.hash='sec-'+gallery;}else u.hash='sec-fantasy';
 const response=await page.goto(u.href,{waitUntil:'domcontentloaded',timeout:90000});
 if(!response?.ok()||new URL(page.url()).hostname!==u.hostname)throw Error('Wrong or failed school page');
 const section=page.locator(kind==='gallery'?'#sec-'+gallery:'#sec-fantasy');
 await section.waitFor({state:'visible',timeout:90000});
 await page.locator('#yatSplash').waitFor({state:'hidden',timeout:30000});
 await page.waitForFunction(()=>document.documentElement.classList.contains('light-theme')&&document.body.classList.contains('light-theme'),{},{timeout:15000});
 if(kind==='gallery'){
 const grid=section.locator('#'+gallery+'-grid');
 await grid.locator('.yat-card[data-playerid]:visible').first().waitFor({timeout:90000});
 const sponsor=grid.locator('[data-sponsor-wrap="'+gallery+'"][data-sponsor-id="'+s.sponsor.id+'"] .yat-card[data-sponsor-card="true"]');
 await sponsor.waitFor({state:'visible',timeout:90000});
 if(await sponsor.count()!==1)throw Error('Wrong sponsor card count');
 if(s.sponsor.mlbTeamId&&await sponsor.locator('..').getAttribute('data-sponsor-mlb-team-id')!==String(s.sponsor.mlbTeamId))throw Error('Wrong MLB club');
 await sponsor.scrollIntoViewIfNeeded();
 console.log('SPONSOR_GALLERY '+JSON.stringify({hsid:s.hsid,gallery,sponsorId:s.sponsor.id,sponsor:s.sponsor.name}));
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
 const proof=await assertUnobstructed(page,kind,s);
 console.log('CAPTURE_VISIBLE '+JSON.stringify({hsid:s.hsid,kind,...proof}));
 const raw=await page.screenshot({animations:'disabled',fullPage:false,timeout:30000});
 // Re-check after the screenshot, in case streamed navigation changed the viewport.
 await assertUnobstructed(page,kind,s);
 const jpg=await sharp(raw).resize({width:1920,withoutEnlargement:true}).jpeg({quality:88,mozjpeg:true}).toBuffer();
 if(jpg.length<15000)throw Error('Capture unexpectedly small');
 await writeFile(out+'/'+s.hsid+'-'+s.sponsor.id+'-'+gallery+'-'+kind+'.jpg',jpg);
 if(upload){await s3.send(new PutObjectCommand({Bucket:bucket,Key:key,Body:jpg,ContentType:'image/jpeg',CacheControl:'public,max-age=300',Metadata:{captureversion:version(kind),hsid:String(s.hsid),sponsorid:s.sponsor.id,gallery,splash:'absent',...(kind==='gallery'?{visiblecards:String(proof.visiblePlayerCards),sponsorvisible:'true'}:{drawers:'2'})}}));await publicCheck(key);}
 return {kind,url:upload?publicUrl(key):null,status:'captured',bytes:jpg.length,captureVersion:version(kind),proof};
 }finally{await context.close();}
}
try{
 for(const s of schools){
 const entry={hsid:s.hsid,school:s.hsname,hub:s.microsite_url,gallery,sponsor:s.sponsor,images:[]};
 for(const kind of kinds){
 let error;
 for(let n=0;n<2;n++){try{entry.images.push(await capture(s,kind));error=null;break;}catch(e){error=String(e);}}
 if(error)entry.images.push({kind,status:'failed',error});
 }
 const galleryImage=entry.images.find(i=>i.kind==='gallery'&&i.status==='captured');
 const bracketImage=entry.images.find(i=>i.kind==='bracket'&&i.status==='captured');
 if(galleryImage?.url&&bracketImage?.url){
   const hub=new URL(s.microsite_url);if(gallery==='alltime')hub.searchParams.set('view','alltime');hub.hash='sec-'+gallery;
   const bracketHub=new URL(s.microsite_url);bracketHub.hash='sec-fantasy';
   entry.armsFields={
     'contact.sponsor_outreach_flipcard_screenshot_url':galleryImage.url,
     'contact.sponsor_outreach_flipcard_hub_url':hub.href,
     'contact.yatstats_fantasy_bracket_screenshot_url':bracketImage.url,
     'contact.yatstats_school_microsite_url':s.microsite_url,
     'contact.sponsor_outreach_bracket_hub_url':bracketHub.href
   };
 }
 manifest.push(entry);console.log(JSON.stringify(entry));await writeFile(out+'/manifest.json',JSON.stringify(manifest,null,2));
 }
}finally{await browser.close();}
if(manifest.some(s=>s.images.some(i=>i.status==='failed')))process.exitCode=1;
