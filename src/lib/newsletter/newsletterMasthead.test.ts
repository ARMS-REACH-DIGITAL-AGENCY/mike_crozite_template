import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { ASSET_PATHS, currentGazetteBanner, GAZETTE_BANNER_ART_VERSION, gazetteBannerPicture, loadAssets } from './newsletterImages';

test('the approved masthead is bundled and is a JPEG, not an HTTP error page', async () => {
  const assets = await loadAssets(p => readFile(path.join(process.cwd(), 'public', p)));
  assert.match(assets.bannerArt, /^data:image\/jpeg;base64,\/9j\//);
  await assert.rejects(loadAssets(async p => p === ASSET_PATHS.bannerArt
    ? Buffer.from('<html>Sign in to Vercel</html>') : Buffer.from('fixture')), /Invalid Gazette masthead JPEG/);
  await assert.rejects(loadAssets(async () => Buffer.alloc(0)), /Invalid Gazette masthead JPEG/);
  const picture = gazetteBannerPicture(5004, null, assets);
  assert.match(picture.html, /data-required-art="Gazette masthead"/);
  assert.equal(picture.width, 1200);
  assert.equal(picture.height, 279);
});

test('a broken required masthead blocks capture, while absent optional artwork is not required', async () => {
  const picture = gazetteBannerPicture(5004, null, { fontCss: '', medallion: '', bannerArt: 'broken' });
  const script = picture.html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
  assert.ok(script);
  const run = async (broken: boolean) => {
    const window: { __ready?: boolean; __newsletterImageError?: string } = {};
    const img = { decode: async () => { if (broken) throw new Error('decode failed'); },
      naturalWidth: broken ? 0 : 1200, naturalHeight: broken ? 0 : 279,
      hasAttribute: (n: string) => n === 'data-required-art',
      getAttribute: () => 'Gazette masthead' };
    const optional = { ...img, decode: async () => { throw new Error('missing optional logo'); }, hasAttribute: () => false };
    await vm.runInNewContext(script, { window, document: { fonts: { ready: Promise.resolve() }, images: [img, optional], querySelectorAll: () => [] } });
    assert.equal(window.__ready, true);
    return window.__newsletterImageError;
  };
  assert.equal(await run(true), 'Gazette masthead');
  assert.equal(await run(false), '');
});

test('unversioned banners from the defective renderer are not accepted as current', () => {
  assert.equal(currentGazetteBanner(undefined), false);
  assert.equal(currentGazetteBanner({ 'gazette-render-version': 'old' }), false);
  assert.equal(currentGazetteBanner({ 'gazette-render-version': GAZETTE_BANNER_ART_VERSION }), true);
});

import { gazetteEditionBannerPicture, gazetteHubWordmark } from './newsletterImages';
import { gazetteEditionBannerFile, gazetteIssueDate, gazetteWeekLabel, gazetteEditionBannerAvailable, gazettePlace, GAZETTE_HUB_WORDMARK } from './gazetteEditionMasthead';

const crest='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a1ZkAAAAASUVORK5CYII=';
const mira={name:'Mira Costa',location:'Manhattan Beach, California'};
test('v5 Gazette masthead has original Didot paths, logo and edition-specific key',async()=>{
  const p=gazetteEditionBannerPicture(1546,crest,'2026-07-13','2026-07-20',mira,crest);
  assert.equal(p.width,1800);assert.equal(p.height,493);
  assert.equal(p.file,'masthead-v5/2026-07-13/2026-07-20/1546.png');
  assert.equal(gazetteIssueDate('2026-07-13'),'2026-07-20');
  assert.equal(gazetteWeekLabel('2026-07-13','2026-07-20'),'WEEK OF JULY 13 - JULY 20');
  assert.match(p.html,/WEEK OF JULY 13 - JULY 20/);
  assert.match(p.html,/GFS Didot Regular/);
  assert.equal((p.html.match(/<path /g)||[]).length,7);
  assert.match(p.html,/data-required-art="YAT\?STATS hub wordmark"/);
  assert.match(p.html,/MIRA COSTA<\/span> <span class="school-place">\(Manhattan Beach, CA\)/);
  assert.match(p.html,/ALUMNI WEEKLY STATS &amp; MORE/);
  assert.doesNotMatch(p.html,/YAT-A-BOY|data:image\/jpeg|California/);
  assert.match(GAZETTE_HUB_WORDMARK,/^data:image\/png;base64,/);
  assert.equal(await gazetteHubWordmark(),GAZETTE_HUB_WORDMARK);
  assert.ok(p.html.includes(GAZETTE_HUB_WORDMARK),'The supplied high-contrast wordmark is embedded even when old art is supplied');
  assert.doesNotMatch(p.html,/https:\/\/yatstats-assets\.s3\.us-west-2\.amazonaws\.com\/yatstats\/yslogo\.png/);
  assert.equal(gazettePlace('Madison, Mississippi'),'Madison, MS');
  assert.equal(gazettePlace('Chandler,AZ'),'Chandler, AZ');
  assert.notEqual(p.file,gazetteEditionBannerFile(1546,'2026-07-20','2026-07-27'));
  assert.throws(()=>gazetteIssueDate('2027-02-30'));
});
test('Chromium measures masthead: matching black bars and no collisions or overflow',{timeout:60000},async()=>{
  const {default:chromium}=await import('@sparticuz/chromium');
  const {default:puppeteer}=await import('puppeteer-core');
  const browser=await puppeteer.launch({args:chromium.args,executablePath:await chromium.executablePath(),headless:true});
  try{
    const page=await browser.newPage();
    for(const [start,school] of [
      ['2026-07-13',mira],
      ['2027-09-23',{name:'The Academy of Mathematics Science and Technology High School',location:'Rancho Santa Margarita, California'}],
      ['2027-12-27',{name:'Hamilton',location:'Chandler, AZ'}]
    ] as const){
      const p=gazetteEditionBannerPicture(1546,crest,start,gazetteIssueDate(start),school,crest);
      await page.setViewport({width:p.width,height:p.height,deviceScaleFactor:1});
      await page.setContent(p.html,{waitUntil:'load'});await page.waitForFunction('window.__ready === true');
      const metrics=await page.evaluate(()=>{
        const el=(s:string)=>document.querySelector(s)! as HTMLElement;
        const box=(s:string)=>el(s).getBoundingClientRect();
        const overlaps=(a:DOMRect,b:DOMRect)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
        return {width:box('#banner').width,height:box('#banner').height,dateFits:el('.date').scrollWidth<=el('.date').clientWidth+1,
          identityFits:el('.school').scrollWidth<=el('.school').clientWidth+1,
          identityClear:!overlaps(box('.school'),box('.motto'))&&!overlaps(box('.school'),box('.crest'))&&!overlaps(box('.school'),box('.lower')),
          dateClear:box('.date').right<box('.motto').left,
          equalBars:Math.abs(box('.label').height-box('.tagline').height)<.5,
          gridGap:box('#banner').bottom-box('.tagline').bottom,
          paths:document.querySelectorAll('.wordmark path').length,
          brandLoaded:(el('.label img') as HTMLImageElement).naturalWidth===640&&(el('.label img') as HTMLImageElement).naturalHeight===107,
          schoolFont:parseFloat(getComputedStyle(el('.school')).fontSize),dateFont:parseFloat(getComputedStyle(el('.date')).fontSize),
          schoolBelowDate:box('.school').top>=box('.date').bottom,
          schoolAligned:Math.abs(box('.school').left-box('.date').left)<8};
      });
      assert.equal(metrics.width,1800);assert.equal(metrics.height,493);assert.equal(metrics.paths,7);
      assert.ok(metrics.dateFits&&metrics.identityFits&&metrics.identityClear&&metrics.dateClear&&metrics.equalBars,JSON.stringify(metrics));
      assert.ok(metrics.gridGap>=0&&metrics.gridGap<4);
      assert.ok(metrics.brandLoaded&&metrics.schoolFont<=15&&metrics.schoolFont<metrics.dateFont&&metrics.schoolBelowDate&&metrics.schoolAligned,JSON.stringify(metrics));
      const el=await page.$('#banner');assert.ok(el);
      const png=Buffer.from(await el.screenshot({type:'png'}));
      assert.equal(png.readUInt32BE(16),1800);assert.equal(png.readUInt32BE(20),493);
    }
  } finally{await browser.close();}
});
test('new masthead is selected only when its edition-specific image is available',async()=>{
  const base='https://images.example.invalid/banner';
  const file=gazetteEditionBannerFile(5004,'2026-06-29','2026-07-06');
  const stub=(status:number,type:string):typeof fetch=>async (url,init)=>{
    assert.equal(url,base+'/'+file);assert.equal(init?.method,'HEAD');
    return new Response(null,{status,headers:{'content-type':type}});
  };
  assert.equal(await gazetteEditionBannerAvailable(base,file,stub(200,'image/png')),true);
  assert.equal(await gazetteEditionBannerAvailable(base,file,stub(404,'image/png')),false);
  assert.equal(await gazetteEditionBannerAvailable(base,file,stub(200,'text/html')),false);
  assert.equal(await gazetteEditionBannerAvailable(base,file,async()=>{throw Error('network unavailable')}),false);
  assert.equal(await gazetteEditionBannerAvailable('',file,async()=>{assert.fail('disabled image base must not fetch')}),false);
});
