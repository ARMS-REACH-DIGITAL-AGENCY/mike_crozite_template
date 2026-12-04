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

import { gazetteEditionBannerPicture } from './newsletterImages';
import { gazetteEditionBannerFile, gazetteIssueDate, gazetteWeekLabel, gazetteEditionBannerAvailable } from './gazetteEditionMasthead';

test('approved dated Gazette masthead has frozen Didot paths and an edition-specific key',()=>{
  const p=gazetteEditionBannerPicture(5004,null,'2026-06-29','2026-07-06');
  assert.equal(p.width,1800);assert.equal(p.height,508);
  assert.equal(p.file,'masthead-v3/2026-06-29/2026-07-06/5004.png');
  assert.equal(gazetteIssueDate('2026-06-29'),'2026-07-06');
  assert.equal(gazetteWeekLabel('2026-06-29','2026-07-06'),'WEEK OF JUNE 29 - JULY 6');
  assert.match(p.html,/WEEK OF JUNE 29 - JULY 6/);
  assert.match(p.html,/GFS Didot Regular/);
  assert.equal((p.html.match(/<path /g)||[]).length,7);
  assert.match(p.html,/YAT-A-BOY/);assert.match(p.html,/ALUMNI WEEKLY STATS &amp; MORE/);
  assert.doesNotMatch(p.html,/data:image\/jpeg/);
  assert.notEqual(p.file,gazetteEditionBannerFile(5004,'2026-07-06','2026-07-13'));
  assert.notEqual(p.file,gazetteEditionBannerFile(5005,'2026-06-29','2026-07-06'));
  assert.throws(()=>gazetteIssueDate('2027-02-30'));
  assert.throws(()=>gazetteEditionBannerFile(5004,'2026-07-06','2026-06-29'));
});
test('Chromium renders the approved masthead at 1800px; the longest dates fit without overlaps',{timeout:60000},async()=>{
  const {default:chromium}=await import('@sparticuz/chromium');
  const {default:puppeteer}=await import('puppeteer-core');
  const browser=await puppeteer.launch({args:chromium.args,executablePath:await chromium.executablePath(),headless:true});
  try {
    const page=await browser.newPage();
    for(const start of ['2026-06-29','2027-09-23','2027-12-27']){
      const p=gazetteEditionBannerPicture(5004,null,start,gazetteIssueDate(start));
      await page.setViewport({width:p.width,height:p.height,deviceScaleFactor:1});
      await page.setContent(p.html,{waitUntil:'load'});
      await page.waitForFunction('window.__ready === true');
      const metrics=await page.evaluate(()=>{
        const box=(s:string)=>document.querySelector(s)!.getBoundingClientRect();
        const date=document.querySelector('.date')!;
        return {width:box('#banner').width,height:box('#banner').height,dateFits:date.scrollWidth<=date.clientWidth+1,
          dateBeforeMotto:box('.date').right<box('.motto').left,svgPaths:document.querySelectorAll('.wordmark path').length};
      });
      assert.deepEqual(metrics,{width:1800,height:508,dateFits:true,dateBeforeMotto:true,svgPaths:7});
      const el=await page.$('#banner');assert.ok(el);
      const png=Buffer.from(await el.screenshot({type:'png'}));
      assert.equal(png.readUInt32BE(16),1800);assert.equal(png.readUInt32BE(20),508);
    }
  } finally {await browser.close();}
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
