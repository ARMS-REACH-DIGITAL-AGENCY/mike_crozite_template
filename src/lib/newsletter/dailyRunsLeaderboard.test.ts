import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dailyRunsBoard, dailyRunsFile, dailyRunsThrough, readDailyRunsSnapshot, type DailyRunsSnapshot } from './dailyRunsLeaderboard';
import { renderDailyDigestLayout } from './dailyDigestLayout';
import { runsLeaderboardHtml, bracketAliveAt } from './regionBoard';

const date = '2026-07-01', season = '2027';
const standings = Array.from({length:1024}, (_,i)=>({hsid:i+1,region:Math.floor(i/128)+1,seed:i%128+1,name:'School '+(i+1),rf:200-i%128,ra:0,w:0}));
const snapshot: DailyRunsSnapshot = {date,season,week:15,throughInning:3,standings};
const allRows = (board: NonNullable<ReturnType<typeof dailyRunsBoard>>) => [...board.left.rows, ...board.right.rows];
test('every possible neighbor count fills to sixteen unique same-region teams in leaderboard order',()=>{
  for(let same=0;same<=7;same++) {
    const home=35;
    const near=[...Array.from({length:same},(_,i)=>50+i),...Array.from({length:7-same},(_,i)=>129+i)];
    const board=dailyRunsBoard(snapshot,home,near)!;
    assert.equal(board.left.label,'Region 1');
    assert.equal(board.right.label,'Region 1 (cont.)');
    assert.equal(board.left.rows.length,8); assert.equal(board.right.rows.length,8);
    const rows=allRows(board);
    const ids=rows.map(r=>Number(r.name.replace('School ','')));
    assert.deepEqual(ids,[...Array.from({length:15-same},(_,i)=>i+1),home,...near.slice(0,same)]);
    assert.equal(new Set(ids).size,16);
    assert.equal(rows.filter(r=>r.framed).length,1);
    assert.ok(ids.every(id=>id<=128));
  }
});
test('home and neighbors overlapping top ranks never produce duplicates or short columns',()=>{
  const near=[3,7,10,129,130,35,22];
  const board=dailyRunsBoard(snapshot,4,near)!;
  assert.deepEqual(allRows(board).map(r=>r.name),[...Array.from({length:14},(_,i)=>'School '+(i+1)),'School 22','School 35']);
  assert.equal(board.left.rows.filter(r=>r.framed).length,1);
  assert.equal(board.right.rows.filter(r=>r.framed).length,0);
  assert.equal(dailyRunsFile(date,4),'leaders/2026-07-01/4.png');
  const near2=[1,3,10,40,50,129,80];
  const second=dailyRunsBoard(snapshot,35,near2)!;
  assert.deepEqual(allRows(second).map(r=>r.name),[...Array.from({length:12},(_,i)=>'School '+(i+1)),'School 35','School 40','School 50','School 80']);
  assert.equal(second.right.rows.filter(r=>r.framed).length,1);
  assert.equal(dailyRunsBoard(snapshot,35,near2.slice(0,6)),null);
  assert.equal(dailyRunsBoard(snapshot,35,[1,1,2,3,4,5,6]),null);
  assert.equal(dailyRunsBoard(snapshot,99999,near2),null);
  const art=runsLeaderboardHtml({left:second.left,right:second.right,note:second.note,fontCss:''});
  assert.ok(art.includes('REGION 1 (CONT.)'), 'leaderboard picture must label the continuation of the same region'); assert.match(art,/SCHOOL 35/);
  assert.doesNotMatch(art,/SCHOOL 129/);
});
test('daily report captions advance with the saved inning and omit innings after the final',()=>{
  assert.equal(dailyRunsThrough(14,3),'ROUND 5 - GAME 2 - INNING 3');
  assert.equal(dailyRunsThrough(14,5),'ROUND 5 - GAME 2 - INNING 5');
  assert.equal(dailyRunsThrough(14,6),'ROUND 5 - GAME 2 - INNING 6');
  assert.equal(dailyRunsThrough(14,null),'ROUND 5 - GAME 2');
  assert.equal(dailyRunsThrough(15,null),'ROUND 5 - GAME 3');
  assert.equal(dailyRunsThrough(16,1),'ROUND 6 - GAME 1 - INNING 1');
});
test('daily snapshot uses only posted cumulative day and earlier frozen final games',async()=>{
  const week=2, date='2026-04-01';
  const fields=standings.map(s=>({hsid:s.hsid,region:s.region,seed:s.seed,school_name:s.name}));
  const games=(w:number,rf:number,ra:number,d:string,final:boolean)=>Array.from({length:512},(_,i)=>({
    week:w,region:Math.floor(i/64)+1,game_id:i+1,home_hsid:i*2+1,away_hsid:i*2+2,home_label:'School '+(i*2+1),away_label:'School '+(i*2+2),
    home_runs:rf,away_runs:ra,stats_date:d,season_key:season,through_inning:final?9:3,is_final:final,period_end:d,winner_hsid:final?i*2+1:null
  }));
  const previous=games(1,7,4,'2026-03-29',true);
  const current=games(week,3,1,date,false);
  const future=games(week,99,99,'2026-04-05',true);
  const queries:string[]=[];
  const db={query:async(sql:string,values:any[]=[])=>{
    queries.push(sql);
    if(sql.includes('FROM total_runs_standings')) {assert.deepEqual(values,[season]);return {rows:fields};}
    if(sql.includes('FROM weekly_box_scores')) {assert.deepEqual(values,[season,date,week]);return {rows:[...previous,...future]};}
    assert.fail('Unexpected read '+sql);
  }};
  const snap=await readDailyRunsSnapshot(db,date,season,current);
  assert.ok(snap); assert.equal(snap.throughInning,3);
  assert.equal(snap.standings[0].rf,10); assert.equal(snap.standings[0].ra,5); assert.equal(snap.standings[0].w,1);
  assert.equal(snap.standings[1].rf,5); assert.equal(queries.length,2);
  assert.equal(await readDailyRunsSnapshot(db,date,season,current.slice(1)),null);
  assert.equal(await readDailyRunsSnapshot(db,date,season,[...current.slice(1),current[1]]),null);
  const finalDate='2026-04-05';
  const closed=games(week,5,2,finalDate,true);
  const finalDb={query:async(sql:string)=>({rows:sql.includes('FROM total_runs_standings')?fields:[...previous,...closed]})};
  const snapFinal=await readDailyRunsSnapshot(finalDb,finalDate,season,closed);
  assert.ok(snapFinal); assert.equal(snapFinal.standings[0].rf,12); assert.equal(snapFinal.standings[0].w,2);
  assert.equal(snapFinal.throughInning,null);
});
test('Digest inserts leaderboard between Daily Double and bulletin board, same rows in fallback',()=>{
  const board=dailyRunsBoard(snapshot,35,[1,3,10,40,50,129,80])!;
  const input={subject:'Digest',schoolName:'School 35',schoolLocation:'City, AZ',issueDateISO:'2026-07-02',statsDateISO:date,firstName:'Fan',isSuperfan:true,favoriteCount:0,favoriteRows:[],slots:[],runsLeaderboard:board,
    presentation:{dailyDouble:{imageUrl:'https://example.invalid/flyer.png',alt:'Announcement'},connect:{title:'Connect story',body:'',url:'https://example.invalid/story'}}};
  const image=renderDailyDigestLayout({...input,runsLeaderboardImage:'https://example.invalid/digest/leaders/2026-07-01/35.png'});
  const pos=[image.html.indexOf('class="section daily-double"'),image.html.indexOf('class="total-runs-leaderboard"'),image.html.indexOf('class="more-reads"')];
  assert.ok(pos[0]>=0 && pos[0]<pos[1] && pos[1]<pos[2]);
  assert.match(image.html,/class="total-runs-copy" style="width:100%;margin:0;padding:0"/);
  assert.match(image.html,/IT AIN&#39;T OVER UNTIL IT&#39;S OVER!<\/h2><div class="total-runs-through"[^>]*white-space:nowrap[^>]*><span[^>]*>TOTAL RUNS THROUGH JULY 1<\/span><span[^>]*>\(ROUND 5 - GAME 3 - INNING 3\)<\/span><\/div><div class="total-runs-copy"/);
  assert.match(image.text,/TOTAL RUNS THROUGH JULY 1\n\(ROUND 5 - GAME 3 - INNING 3\)\nRegardless/);
  assert.doesNotMatch(image.html,/The leaderboard below reflects/);
  assert.match(image.html,/leaders\/2026-07-01\/35\.png/);
  const fallback=renderDailyDigestLayout(input);
  assert.match(fallback.html,/REGION 1 \(CONT\.\)/); assert.match(fallback.html,/SCHOOL 35/);
  assert.match(fallback.html,/border-top:2px solid #d0021b/);
  assert.doesNotMatch(fallback.html,/leaders\/2026-07-01\/35\.png/);
  assert.equal(image.text,fallback.text);
  const final=renderDailyDigestLayout({...input,runsLeaderboard:{...board,throughInning:null}});
  assert.match(final.text,/TOTAL RUNS THROUGH JULY 1\n\(ROUND 5 - GAME 3\)\n/);
  assert.doesNotMatch(final.text,/ROUND 5 - GAME 3 - INNING/);
  const exactExample=renderDailyDigestLayout({...input,statsDateISO:'2027-07-06',issueDateISO:'2027-07-07',runsLeaderboard:{...board,date:'2027-07-06',week:16,throughInning:1}});
  assert.match(exactExample.text,/TOTAL RUNS THROUGH JULY 6\n\(ROUND 6 - GAME 1 - INNING 1\)/);
  assert.match(fallback.text,/\[HOME\] \(#35\) School 35 \| 166/);
  assert.doesNotMatch(renderDailyDigestLayout({...input,runsLeaderboard:undefined}).html,/class="total-runs-leaderboard"/);
});

test('browser proof: leaderboard renders at phone and desktop widths using the approved scoreboard art', { timeout: 60000 }, async () => {
  const { readFile } = await import('node:fs/promises');
  const { loadAssets } = await import('./newsletterImages');
  const { default: chromium } = await import('@sparticuz/chromium');
  const { default: puppeteer } = await import('puppeteer-core');
  const assets = await loadAssets(p=>readFile('public/'+p));
  const board=dailyRunsBoard({...snapshot,standings:snapshot.standings.map(x=>({...x,bracketAlive:x.hsid===1}))},35,[1,3,10,40,50,129,80])!;
  const browser=await puppeteer.launch({args:chromium.args,executablePath:await chromium.executablePath(),headless:true});
  try {
    const page=await browser.newPage();
    await page.setViewport({width:1200,height:1200,deviceScaleFactor:1});
    await page.setContent(runsLeaderboardHtml({left:board.left,right:board.right,note:board.note,medallion:assets.medallion,fontCss:assets.fontCss}));
    await page.evaluate(()=>document.fonts.ready);
    const el=await page.$('#board'); assert.ok(el);
    // Exercise the actual shared PNG renderer, not only the HTML string.
    const mark=await page.$('[data-bracket-alive="true"]'); assert.ok(mark);
    assert.equal(await mark.evaluate(e=>getComputedStyle(e.querySelector('path')!).stroke),'rgb(243, 207, 85)');
    const {default:sharp}=await import('sharp');
    const {data,info}=await sharp(Buffer.from(await mark.screenshot({type:'png'}))).removeAlpha().raw().toBuffer({resolveWithObject:true});
    let gold=0;for(let i=0;i<data.length;i+=info.channels)if(data[i]>180&&data[i+1]>140&&data[i+2]<140&&data[i]>data[i+2]+60)gold++;
    assert.ok(gold>5,'Rendered bracket marker must contain visible gold pixels');
    const png=Buffer.from(await el.screenshot({type:'png',omitBackground:true}));
    const imageUrl='data:image/png;base64,'+png.toString('base64');
    const input={subject:'Digest',schoolName:'School 35',schoolLocation:'City, AZ',issueDateISO:'2026-07-02',statsDateISO:date,firstName:'Fan',isSuperfan:true,favoriteCount:0,favoriteRows:[],slots:[],runsLeaderboard:board,
      presentation:{dailyDouble:{imageUrl,alt:'Announcement'},connect:{title:'Connect story',body:'',url:'https://example.invalid/story'}}};
    // Longest month plus a two-digit round, and the requested July 6 example.
    const longest = {...input,statsDateISO:'2027-09-30',issueDateISO:'2027-10-01',runsLeaderboard:{...board,date:'2027-09-30',week:30,throughInning:6}};
    for (const width of [280,320,375,390,600,1280]) {
      await page.setViewport({width,height:900,deviceScaleFactor:1});
      for(const art of [imageUrl,undefined]) {
        await page.setContent(renderDailyDigestLayout({...longest,runsLeaderboardImage:art}).html,{waitUntil:'load'});
        const box=await page.evaluate(()=>{
          const section=document.querySelector('.total-runs-leaderboard')!;
          const table=section.querySelector('table');
          const img=section.querySelector('img');
          const caption=section.querySelector('.total-runs-through')!;
          const copy=section.querySelector('.total-runs-copy')!;
          const heading=section.querySelector('h2')!;
          const range=document.createRange(); range.selectNodeContents(caption);
          const captionRect=caption.getBoundingClientRect(), textRect=range.getBoundingClientRect();
          const copyRect=copy.getBoundingClientRect(), artRect=(table||img)!.getBoundingClientRect();
          const headerRect=heading.getBoundingClientRect();
          const headerCheck={lines:caption.querySelectorAll('span').length, fits:textRect.left>=captionRect.left-1&&textRect.right<=captionRect.right+1,
            nowrap:getComputedStyle(caption).whiteSpace==='nowrap', immediate:heading.nextElementSibling===caption&&caption.nextElementSibling===copy,
            gap:captionRect.top-headerRect.bottom, copyFullWidth:Math.abs(copyRect.width-artRect.width)<=1&&Math.abs(copyRect.left-artRect.left)<=1};
          return {width:document.documentElement.scrollWidth, section:section.getBoundingClientRect().width,
            content:(table||img)!.getBoundingClientRect().width, imageOk:!img||img.naturalWidth>0, headerCheck,
            correctOrder:!!section.previousElementSibling?.classList.contains('daily-double')&&!!section.nextElementSibling?.classList.contains('more-reads')};
        });
        assert.ok(box.width<=width,'Digest overflow at '+width+': '+JSON.stringify(box));
        assert.ok(box.content<=box.section+1 && box.imageOk && box.correctOrder,JSON.stringify(box));
        assert.ok(box.headerCheck.lines===2&&box.headerCheck.fits&&box.headerCheck.nowrap&&box.headerCheck.immediate&&box.headerCheck.gap<=3&&box.headerCheck.copyFullWidth,JSON.stringify(box.headerCheck));
        const section=await page.$('.total-runs-leaderboard'); assert.ok(section);
        const proof=Buffer.from(await section.screenshot({type:'png'}));
        assert.ok(proof.length>1000);
        console.log('Daily leaderboard browser proof',JSON.stringify({width,art:!!art,...box}));
      }
    }
  } finally { await browser.close(); }
});

test('four-team mark follows the saved two-loss bracket rule and ignores future and runs-only games',()=>{
  const g=(week:number, round_name:string, winner_hsid:number)=>({week,round_name,winner_hsid,home_hsid:1,away_hsid:2});
  const rows=[g(1,'Round 1',1),g(2,'Round 1',1),g(3,'Round 1',1),g(4,'Total Runs · Round 2',2),g(5,'Total Runs · Round 2',2)];
  assert.equal(bracketAliveAt(rows,1)(2),true);
  assert.equal(bracketAliveAt(rows,2)(2),false);
  assert.equal(bracketAliveAt(rows,5)(1),true);
  const board=dailyRunsBoard({...snapshot,standings:snapshot.standings.map(x=>({...x,bracketAlive:bracketAliveAt(rows,2)(x.hsid)}))},1,[2,3,4,5,6,7,8])!;
  assert.equal(board.left.rows.find(x=>x.name==='School 1')?.bracketAlive,true);
  assert.equal(board.left.rows.find(x=>x.name==='School 2')?.bracketAlive,false);
  const art=runsLeaderboardHtml({left:board.left,right:board.right,note:board.note,fontCss:''});
  assert.equal((art.match(/data-bracket-alive="true"/g)||[]).length,15);
  assert.doesNotMatch(art, /<img[^>]*data-bracket-alive|fantasy-bracket-4\.png/);
  const input={subject:'Digest',schoolName:'School 1',schoolLocation:'City, AZ',issueDateISO:'2026-07-02',statsDateISO:date,firstName:'Fan',isSuperfan:true,favoriteCount:0,favoriteRows:[],slots:[],runsLeaderboard:board};
  const fallback=renderDailyDigestLayout(input).html;
  assert.equal((fallback.match(/data-bracket-alive="true"/g)||[]).length,15);
  assert.doesNotMatch(fallback,/fantasy-bracket-4\.png|<img[^>]*alt="Still in bracket"/);
  assert.match(fallback,/aria-label="Still in bracket"/);
});

test('Region 8 real July 19 sweep results: both newsletter projections remove losers at Game 2, not Game 3',()=>{
  const rows=[
    {game_id:3019,week:16,round:6,stage:'bracket',status:'final',home_hsid:549,away_hsid:10872,winner_hsid:549},
    {game_id:3020,week:17,round:6,stage:'bracket',status:'final',home_hsid:549,away_hsid:10872,winner_hsid:549},
    {game_id:3022,week:16,round:6,stage:'bracket',status:'final',home_hsid:1198,away_hsid:2441,winner_hsid:2441},
    {game_id:3023,week:17,round:6,stage:'bracket',status:'final',home_hsid:1198,away_hsid:2441,winner_hsid:2441},
    {game_id:3021,week:18,round:6,stage:'bracket',status:'scheduled',home_hsid:549,away_hsid:10872,winner_hsid:null},
    {game_id:3024,week:18,round:6,stage:'bracket',status:'scheduled',home_hsid:1198,away_hsid:2441,winner_hsid:null}
  ];
  const weekly=rows.filter(g=>g.status==='final').map(({stage,status,round,...g})=>({...g,round_name:'Round '+round}));
  for (const source of [rows,weekly]) {
    for (const h of [10872,1198]) { assert.equal(bracketAliveAt(source,16)(h),true); assert.equal(bracketAliveAt(source,17)(h),false); assert.equal(bracketAliveAt(source,18)(h),false); }
    for (const h of [549,2441]) assert.equal(bracketAliveAt(source,17)(h),true);
  }
});
