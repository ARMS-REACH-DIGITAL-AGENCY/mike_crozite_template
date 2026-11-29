// Publication only. Freeze the editorial material alongside the weekly box
// score. Future scheduled pairings are shown only when both teams had clinched
// by this edition's cutoff; never read a later game's runs or winner.
export type EditorialItem={title:string;text:string;region?:number};
// regions: the write-ups under each region's Bracket Madness board (Pete, Nov 29 2026):
// Game 1 week = upsets, Game 2 week = 2-0 sweeps, Game 3 week = next round's bracket matchups.
export type RegionWriteUps={region:number;kind:'upsets'|'sweeps'|'next';items:EditorialItem[]};
// homeRegion: the school's bracket region (1-8), even after it is knocked out; Total Runs games are all stored in region 0.
export type TournamentEditorial={advancing:EditorialItem[];nextRound:EditorialItem[];deciding:EditorialItem[];teammates:EditorialItem[];regions?:RegionWriteUps[];homeRegion?:number};
type Game={stage:string;region:number;round:number;series_no:number;game_no:number;week:number;status:string;locked_at?:string|null;home_hsid:number|null;away_hsid:number|null;home_seed:number|null;away_seed:number|null;home_school_name:string|null;away_school_name:string|null;home_runs?:number|null;away_runs?:number|null;winner_hsid:number|null};
type Line=readonly [string,string,string,string,'b'|'p',number[],string,string,string,string,string,number[],boolean,string?];
type Team={id:number;seed:number;name:string};
type Series={region:number;round:number;home:Team;away:Team;hw:number;aw:number;scores:string[];winner?:Team;loser?:Team};
type Pairing={region:number;round:number;home:Team;away:Team};
type Spotlight={region:number;home:Team;away:Team;item:EditorialItem};
type FirstGame={region:number;round:number;winner:Team;loser:Team;score:string};
const team=(g:Game,s:'home'|'away'):Team=>({id:Number(g[`${s}_hsid`]),seed:Number(g[`${s}_seed`]),name:String(g[`${s}_school_name`]||'').replace(/\s*\([^)]*\)\s*$/,'')});
const valid=(t:Team)=>Number.isInteger(t.id)&&t.id>0&&!!t.name;
const label=(t:Team)=>t.seed>0?'No. '+t.seed+' '+t.name:t.name;
const key=(g:Game)=>[g.region,g.round,g.series_no].join('/');
const contains=(p:Pairing,h:number)=>p.home.id===h||p.away.id===h;
export function buildTournamentEditorial(games:Game[],lines:Line[],week:number,cutoff:string){
  const asOf=Date.parse(cutoff);
  // Each school's bracket region (Total Runs games are stored in region 0).
  const bracketRegion=new Map<number,number>();
  for(const g of games)if(g.stage==='bracket'&&g.region>=1&&g.region<=8)for(const h of [g.home_hsid,g.away_hsid])if(h!=null&&!bracketRegion.has(Number(h)))bracketRegion.set(Number(h),g.region);
  const finals=games.filter(g=>g.stage==='bracket'&&g.week<=week&&g.status==='final'&&g.locked_at&&Date.parse(g.locked_at)<=asOf&&g.winner_hsid!=null);
  const current=finals.filter(g=>g.week===week),round=current[0]?.round,gameNo=current[0]?.game_no;
  const groups=new Map<string,Game[]>();
  for(const g of finals.filter(g=>g.round===round)){const k=key(g);(groups.get(k)||groups.set(k,[]).get(k)!).push(g);}
  const series:Series[]=[];
  if(gameNo===2||gameNo===3)for(const arr of groups.values()){
    arr.sort((a,b)=>a.game_no-b.game_no);const g=arr[0],home=team(g,'home'),away=team(g,'away');
    if(arr.length!==gameNo||!valid(home)||!valid(away)||arr.some(x=>!([x.home_hsid,x.away_hsid].includes(home.id)&&[x.home_hsid,x.away_hsid].includes(away.id))))continue;
    const hw=arr.filter(x=>x.winner_hsid===home.id).length,aw=arr.filter(x=>x.winner_hsid===away.id).length;
    if(hw+aw!==arr.length)continue;
    const winner=Math.max(hw,aw)>=2?(hw>aw?home:away):undefined,loser=winner?(winner.id===home.id?away:home):undefined;
    series.push({region:g.region,round:g.round,home,away,hw,aw,winner,loser,scores:arr.map(x=>x.home_hsid===home.id?String(x.home_runs)+'–'+String(x.away_runs):String(x.away_runs)+'–'+String(x.home_runs))});
  }
  const clinched=series.filter((s):s is Series&{winner:Team;loser:Team}=>!!s.winner&&!!s.loser);
  // Game 1 results this week, for the upsets write-ups.
  const firstGames:FirstGame[]=gameNo!==1?[]:current.flatMap(g=>{
    const home=team(g,'home'),away=team(g,'away');if(!valid(home)||!valid(away))return [];
    const hw=g.winner_hsid===home.id,winner=hw?home:away,loser=hw?away:home;
    const runs=[Number(hw?g.home_runs:g.away_runs),Number(hw?g.away_runs:g.home_runs)];
    return [{region:g.region,round:g.round,winner,loser,score:runs.every(Number.isFinite)?runs[0]+'–'+runs[1]:''}];
  });
  const ids=new Set(clinched.map(x=>x.winner.id));
  const nextRound:Pairing[]=games.filter(g=>g.stage==='bracket'&&g.round===Number(round)+1&&g.game_no===1&&g.week===week+(gameNo===2?2:1)).map(g=>({region:g.region,round:g.round,home:team(g,'home'),away:team(g,'away')})).filter(x=>valid(x.home)&&valid(x.away)&&ids.has(x.home.id)&&ids.has(x.away.id));
  // Same dated source game AND exact canonical real-life club ID, distinct players.
  const clubs=new Map<string,Map<string,{hsid:number;name:string;club:string;level:string;id:string}>>();
  for(const l of lines){
    if(!l[12]||!l[13]||!l[6]||!l[7]||!l[1]||Date.parse(l[3]+'T23:59:59Z')>=asOf)continue;
    const hsid=Number(l[0]); if(!hsid||!l[5].some(x=>x>0))continue;
    const k=[l[3],l[6],l[13]].join('/');const group=clubs.get(k)||clubs.set(k,new Map()).get(k)!;
    group.set(l[1],{hsid,name:l[2],club:l[7],level:l[9],id:l[1]});
  }
  const upcoming=games.filter(g=>g.stage==='total_runs'&&g.week===week+1).map(g=>({region:g.region,round:g.round,home:team(g,'home'),away:team(g,'away')})).filter(x=>valid(x.home)&&valid(x.away));
  const pairBySchool=new Map<number,Pairing>();for(const p of upcoming){pairBySchool.set(p.home.id,p);pairBySchool.set(p.away.id,p);}
  const candidates=new Map<string,{p:Pairing;home:string;away:string;club:string;level:string;days:Set<string>}>();
  for(const [k,group] of clubs)for(const a of group.values()){
    const p=pairBySchool.get(a.hsid);if(!p||p.home.id!==a.hsid)continue;
    for(const b of group.values())if(b.hsid===p.away.id&&a.id!==b.id&&a.club===b.club){
      const id=[p.home.id,p.away.id,a.id,b.id,a.club].join('/');const prev=candidates.get(id)||{p,home:a.name,away:b.name,club:a.club,level:a.level,days:new Set<string>()};prev.days.add(k.split('/')[0]);candidates.set(id,prev);
    }
  }
  const spotlights:Spotlight[]=[];const seen=new Set<string>();
  for(const x of [...candidates.values()].sort((a,b)=>Number(b.level==='MLB')-Number(a.level==='MLB')||b.days.size-a.days.size||a.p.home.id-b.p.home.id||a.home.localeCompare(b.home))){
    const k=x.p.home.id+'/'+x.p.away.id;if(seen.has(k))continue;seen.add(k);
    // Game 1 and Game 2 weeks: the same Most Runs series continues next week; Game 3 week: next round's opponent.
    const meet=gameNo===3?'Their schools meet next week in the Most Runs Season Contest, where every run matters.':'Their schools meet again next week in the Most Runs Season Contest, where every run matters.';
    const region=bracketRegion.get(x.p.home.id)??x.p.region;
    spotlights.push({region,home:x.p.home,away:x.p.away,item:{region,title:x.club+' teammates, hometown rivals',text:x.home+' ('+x.p.home.name+') and '+x.away+' ('+x.p.away.name+') played together for '+x.club+' in Week '+week+'. '+meet}});
  }
  return {week,gameNo,clinched,nextRound,spotlights,firstGames,bracketRegion,undecided:series.filter(s=>!s.winner&&s.hw===1&&s.aw===1)};
}
export function selectTournamentEditorial(snapshot:ReturnType<typeof buildTournamentEditorial>,hsid:number,region:number):TournamentEditorial{
  const {gameNo,clinched,nextRound,spotlights,undecided}=snapshot;
  const firstGames=snapshot.firstGames||[];
  const homeRegion=snapshot.bracketRegion?.get(hsid)??(region>=1&&region<=8?region:undefined);
  const home=clinched.filter(c=>c.winner.id===hsid||c.loser.id===hsid);
  const gap=(c:typeof clinched[number])=>c.winner.seed-c.loser.seed;
  const upsets=[...clinched].filter(c=>gap(c)>0).sort((a,b)=>gap(b)-gap(a)||a.region-b.region);
  const top=[...clinched].filter(c=>c.winner.seed<=4).sort((a,b)=>a.winner.seed-b.winner.seed||a.region-b.region);
  const selected=[...new Set([...home,...upsets.slice(0,3),...top.slice(0,3)])];
  const advancing=selected.map(c=>{
    const homeWins=c.winner.id===c.home.id;
    const scores=homeWins?c.scores:c.scores.map(s=>s.split('–').reverse().join('–'));
    return {title:label(c.winner)+(gap(c)>0?' upsets ':' defeats ')+label(c.loser),text:'Region '+c.region+': '+Math.max(c.hw,c.aw)+'–'+Math.min(c.hw,c.aw)+(gameNo===2?' series clinched ('+scores.join(', ')+'); Game 3 still counts toward season runs.':' final series ('+scores.join(', ')+').')+' '+c.winner.name+' advances'+(c.round<10?' to Round '+(c.round+1):'')+'.'};
  });
  const sorted=[...nextRound].sort((a,b)=>a.region-b.region||Math.min(a.home.seed,a.away.seed)-Math.min(b.home.seed,b.away.seed)||a.home.id-b.home.id);
  const featured=new Map<number,Pairing>();for(const p of sorted)if(!featured.has(p.region))featured.set(p.region,p);
  const pairs=[...new Set([...sorted.filter(p=>contains(p,hsid)),...sorted.filter(p=>p.region===region),...Array.from(featured.values())])];
  const next=pairs.map(p=>({title:label(p.home)+' vs. '+label(p.away),text:'Region '+p.region+' · Round '+p.round+' · '+(gameNo===2?'Both teams have clinched. Begins after Game 3.':'Begins this week.')}));
  const my=home.find(c=>c.winner.id===hsid);
  if(my&&my.round<10&&!pairs.some(p=>contains(p,hsid)))next.unshift({title:label(my.winner)+' advances',text:'Round '+(my.round+1)+' opponent not yet confirmed.'});
  const rubber=[...new Set([...undecided.filter(p=>contains(p,hsid)),...undecided.filter(p=>p.region===region).sort((a,b)=>Math.min(a.home.seed,a.away.seed)-Math.min(b.home.seed,b.away.seed)).slice(0,4)])];
  const deciding=rubber.map(p=>({title:label(p.home)+' vs. '+label(p.away),text:'Region '+p.region+': tied 1–1 after '+p.scores.join(' and ')+' ('+p.home.name+' score first). The winner of Game 3 advances.'}));
  // Teammates to Watch under each leaderboard (Pete, Nov 29 2026): up to 2 per pair of
  // regions, the fan's own school's first.
  const mine=(x:Spotlight)=>x.home.id===hsid||x.away.id===hsid;
  const teammates=[[1,2],[3,4],[5,6],[7,8]].flatMap(pair=>{const inPair=spotlights.filter(x=>pair.includes(x.region));
    return [...new Set([...inPair.filter(mine),...inPair])].slice(0,2).map(x=>x.item);});
  // The write-ups under each region's Bracket Madness board, 4 per region at most, the fan's own first.
  const MAX=4;
  const regions:RegionWriteUps[]=[1,2,3,4,5,6,7,8].map(r=>{
    if(gameNo===1){
      const ups=firstGames.filter(f=>f.region===r&&f.winner.seed>f.loser.seed)
        .sort((a,b)=>Number(b.winner.id===hsid||b.loser.id===hsid)-Number(a.winner.id===hsid||a.loser.id===hsid)||(b.winner.seed-b.loser.seed)-(a.winner.seed-a.loser.seed));
      const items=ups.slice(0,MAX).map(f=>({region:r,title:label(f.winner)+' upsets '+label(f.loser),
        text:(f.score?'Game 1 went to '+f.winner.name+', '+f.score+'. ':'')+f.winner.name+' leads the best-of-three series 1–0.'}));
      return {region:r,kind:'upsets' as const,items:items.length?items:[{region:r,title:'No upsets in Region '+r,text:'Every higher seed won Game 1.'}]};
    }
    if(gameNo===2){
      const swept=clinched.filter(c=>c.region===r&&c.hw+c.aw===2);
      const ordered=[...new Set([...swept.filter(c=>c.winner.id===hsid||c.loser.id===hsid),...swept.filter(c=>gap(c)>0).sort((a,b)=>gap(b)-gap(a)),...swept.sort((a,b)=>a.winner.seed-b.winner.seed)])];
      const items=ordered.slice(0,MAX).map(c=>{const scores=c.winner.id===c.home.id?c.scores:c.scores.map(x=>x.split('–').reverse().join('–'));
        return {region:r,title:label(c.winner)+' sweeps '+label(c.loser),text:'Swept 2–0 ('+scores.join(', ')+'). '+c.winner.name+(c.round<10?' advances to Round '+(c.round+1)+'.':' wins the region.')};});
      const count=swept.length?[{region:r,title:swept.length+(swept.length===1?' sweep':' sweeps')+' in Region '+r,text:'These series were decided in two games. Game 3 still counts toward season runs.'}]:[];
      return {region:r,kind:'sweeps' as const,items:[...count,...items].length?[...count,...items].slice(0,MAX+1):[{region:r,title:'No sweeps in Region '+r,text:'Every series went to a Game 3.'}]};
    }
    const pairs=nextRound.filter(p=>p.region===r).sort((a,b)=>Number(contains(b,hsid))-Number(contains(a,hsid))||Math.min(a.home.seed,a.away.seed)-Math.min(b.home.seed,b.away.seed));
    return {region:r,kind:'next' as const,items:pairs.slice(0,MAX).map(p=>({region:r,title:label(p.home)+' vs. '+label(p.away),text:'Round '+p.round+' · Game 1 begins this week.'}))};
  });
  return {advancing,nextRound:next,deciding,teammates,regions,homeRegion};
}
