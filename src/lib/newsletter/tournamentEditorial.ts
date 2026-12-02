import { FEATURED_STARS } from './featuredStars';
import { tagPlayer, tagSchool, tagTeam } from './newsletterLinks';
import { seasonStands, standingOf, type RunStand } from './regionBoard';
// Publication only. Freeze the editorial material alongside the weekly box
// score. Future scheduled pairings are shown only when both teams had clinched
// by this edition's cutoff; never read a later game's runs or winner.
export type EditorialItem={title:string;text:string;region?:number};
// regions: the write-ups under each region's Bracket Madness board (Pete, Nov 29 2026):
// Game 1 week = upsets, Game 2 week = 2-0 sweeps, Game 3 week = next round's bracket matchups.
// heading: the write-ups' header; pairs: next round's matchups, home over visitor (Pete, Nov 29 2026).
export type RegionWriteUps={region:number;kind:'upsets'|'sweeps'|'next';heading?:string;pairs?:{home:string;away:string}[];items:EditorialItem[]};
// leaders: under each region's Total Runs leaderboard, the run race and teammates facing each other.
// next: the Most Runs games the write-ups look ahead to (Pete, Dec 1 2026: say which round and game, and when).
export type LeaderWriteUps={region:number;heading:string;items:EditorialItem[];next?:{round:number;gameNo:number;week:number}};
// homeRegion: the school's bracket region (1-8), even after it is knocked out; Total Runs games are all stored in region 0.
export type TournamentEditorial={advancing:EditorialItem[];nextRound:EditorialItem[];deciding:EditorialItem[];teammates:EditorialItem[];regions?:RegionWriteUps[];leaders?:LeaderWriteUps[];homeRegion?:number};
type Game={stage:string;region:number;round:number;series_no:number;game_no:number;week:number;status:string;locked_at?:string|null;home_hsid:number|null;away_hsid:number|null;home_seed:number|null;away_seed:number|null;home_school_name:string|null;away_school_name:string|null;home_runs?:number|null;away_runs?:number|null;winner_hsid:number|null};
type Line=readonly [string,string,string,string,'b'|'p',number[],string,string,string,string,string,number[],boolean,string?];
export type Team={id:number;seed:number;name:string;place:string};
type Series={region:number;round:number;home:Team;away:Team;hw:number;aw:number;scores:string[];winner?:Team;loser?:Team};
type Pairing={region:number;round:number;home:Team;away:Team};
export type Spotlight={region:number;home:Team;away:Team;item:EditorialItem;a?:{name:string;role:string;id?:string};b?:{name:string;role:string;id?:string};club?:string;teamid?:string;level?:string;gameNo?:number;round?:number};
type FirstGame={region:number;round:number;winner:Team;loser:Team;score:string};
// School names are stored as "Campo Verde (Gilbert,AZ)": every school in a write-up is named
// with its city, state and seed (Pete, Nov 29 2026: there are five Mount Carmels).
const team=(g:Game,s:'home'|'away'):Team=>{const raw=String(g[`${s}_school_name`]||'');const m=raw.match(/\(([^)]*)\)\s*$/);
  return {id:Number(g[`${s}_hsid`]),seed:Number(g[`${s}_seed`]),name:raw.replace(/\s*\([^)]*\)\s*$/,''),place:m?m[1].replace(/\s*,\s*/,', '):''};};
const valid=(t:Team)=>Number.isInteger(t.id)&&t.id>0&&!!t.name;
const shortPlain=(t:Team)=>t.seed>0?'No. '+t.seed+' '+t.name:t.name;
// Every school named links to its hub, every player to his profile (Pete, Dec 1 2026; newsletterLinks.ts).
const label=(t:Team)=>tagSchool(t.id,shortPlain(t)+(t.place?' ('+t.place+')':''));
// The sports page way (Pete, Dec 1 2026): a school is its alumni team, "Delbarton Alumni (#58)";
// on first mention, where it's from too (Pete, Nov 29 2026: seed, city and state).
const alumniPlain=(t:Team)=>t.name.replace(/\s+(High School|School|HS)$/i,'')+' Alumni';
const alumni=(t:Team)=>tagSchool(t.id,alumniPlain(t));
const teamHead=(t:Team)=>tagSchool(t.id,alumniPlain(t)+(t.seed>0?' (#'+t.seed+')':''));
const teamFirst=(t:Team)=>teamHead(t)+(t.place?' of '+t.place:'');
// "Monday, June 1st" (Pete, Dec 1 2026).
const MD=(iso:string)=>new Date(iso.slice(0,10)+'T12:00:00Z').toLocaleDateString('en-US',{month:'long',day:'numeric',timeZone:'UTC'});
const DAY=(iso:string)=>{const d=new Date(iso.slice(0,10)+'T12:00:00Z');const n=d.getUTCDate();
  return d.toLocaleDateString('en-US',{weekday:'long',month:'long',timeZone:'UTC'}).replace(/^(\w+) (\w+)$/,'$2, $1')+' '+n+(n%100>=11&&n%100<=13?'th':['th','st','nd','rd'][n%10]||'th');};
// The round as fans name it, by how many schools are in it in the region.
const ROUND_NAME=(n:number)=>n===16?'Sweet 16':n===8?'Elite Eight':n===4?'Final Four':n===2?'Region Final':'Round of '+n;
const WORDS=['no','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve','thirteen','fourteen','fifteen','sixteen'];
const word=(n:number)=>WORDS[n]||String(n);
const Word=(n:number)=>{const w=word(n);return w[0].toUpperCase()+w.slice(1);};
const STATES:Record<string,string>={AL:'Alabama',AK:'Alaska',AZ:'Arizona',AR:'Arkansas',CA:'California',CO:'Colorado',CT:'Connecticut',DE:'Delaware',DC:'D.C.',FL:'Florida',GA:'Georgia',HI:'Hawaii',ID:'Idaho',IL:'Illinois',IN:'Indiana',IA:'Iowa',KS:'Kansas',KY:'Kentucky',LA:'Louisiana',ME:'Maine',MD:'Maryland',MA:'Massachusetts',MI:'Michigan',MN:'Minnesota',MS:'Mississippi',MO:'Missouri',MT:'Montana',NE:'Nebraska',NV:'Nevada',NH:'New Hampshire',NJ:'New Jersey',NM:'New Mexico',NY:'New York',NC:'North Carolina',ND:'North Dakota',OH:'Ohio',OK:'Oklahoma',OR:'Oregon',PA:'Pennsylvania',RI:'Rhode Island',SC:'South Carolina',SD:'South Dakota',TN:'Tennessee',TX:'Texas',UT:'Utah',VT:'Vermont',VA:'Virginia',WA:'Washington',WV:'West Virginia',WI:'Wisconsin',WY:'Wyoming'};
const stateOf=(t:Team)=>STATES[(t.place||'').trim().slice(-2)];
const plainName=(t:Team)=>t.name.replace(/\s+(High School|School|HS)$/i,'');
const hash=(t:string)=>[...t].reduce((h,c)=>(h*31+c.charCodeAt(0))>>>0,7);
const key=(g:Game)=>[g.region,g.round,g.series_no].join('/');
const contains=(p:Pairing,h:number)=>p.home.id===h||p.away.id===h;
export function buildTournamentEditorial(games:Game[],lines:Line[],week:number,cutoff:string){
  const asOf=Date.parse(cutoff);
  // Each school's bracket region (Total Runs games are stored in region 0).
  const bracketRegion=new Map<number,number>();
  for(const g of games)if(g.stage==='bracket'&&g.region>=1&&g.region<=8)for(const h of [g.home_hsid,g.away_hsid])if(h!=null&&!bracketRegion.has(Number(h)))bracketRegion.set(Number(h),g.region);
  // Bracket seeds (Total Runs rows may not carry them) and season runs through this edition.
  const seedById=new Map<number,number>();
  for(const g of games)if(g.stage==='bracket')for(const [h,sd] of [[g.home_hsid,g.home_seed],[g.away_hsid,g.away_seed]] as const)if(h!=null&&sd!=null&&!seedById.has(Number(h)))seedById.set(Number(h),Number(sd));
  const seasonRuns=new Map<number,number>();
  for(const g of games)if(g.status==='final'&&g.locked_at&&Date.parse(g.locked_at)<=asOf)for(const [h,r] of [[g.home_hsid,g.home_runs],[g.away_hsid,g.away_runs]] as const)if(h!=null&&r!=null)seasonRuns.set(Number(h),(seasonRuns.get(Number(h))||0)+Number(r));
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
  const clubs=new Map<string,Map<string,{hsid:number;name:string;club:string;level:string;id:string;role:string}>>();
  for(const l of lines){
    if(!l[12]||!l[13]||!l[6]||!l[7]||!l[1]||Date.parse(l[3]+'T23:59:59Z')>=asOf)continue;
    const hsid=Number(l[0]); if(!hsid||!l[5].some(x=>x>0))continue;
    const k=[l[3],l[6],l[13]].join('/');const group=clubs.get(k)||clubs.set(k,new Map()).get(k)!;
    group.set(l[1],{hsid,name:l[2],club:l[7],level:l[9],id:l[1],role:l[4]});
  }
  // Each school's big-league alumni who played this week (Pete, Nov 29 2026: name the players
  // who draw attention). MLB first, then TRIPLE-A; the busiest first.
  const LEVELS=['MLB','TRIPLE-A'];
  const starsBy=new Map<number,{name:string;club:string;level:string;rank:number;work:number;id?:string;hsid?:number;teamid?:string}[]>();
  // Pete's featured stars come first at their schools, in his order, whether or not they played this week.
  FEATURED_STARS.forEach((f,i)=>{const list=starsBy.get(f.hsid)||starsBy.set(f.hsid,[]).get(f.hsid)!;list.push({name:f.name,club:'',level:'',rank:-100+i,work:0,id:f.yatid,hsid:f.hsid});});
  const featured=new Map(FEATURED_STARS.map(f=>[f.yatid,f]));
  for(const l of lines){
    const fx=featured.get(l[1]);
    // A featured star is named by name alone: the club he played for that week can be a rehab stop.
    if(fx)continue;
    if(!l[1]||!l[2]||!l[7]||Date.parse(l[3]+'T23:59:59Z')>=asOf)continue;
    const rank=LEVELS.indexOf(String(l[9]||''));if(rank<0)continue;
    const h=Number(l[0]);if(!h)continue;
    const list=starsBy.get(h)||starsBy.set(h,[]).get(h)!;
    let x=list.find(p=>p.name===l[2]);
    if(!x){x={name:l[2],club:String(l[7]),level:String(l[9]),rank,work:0,id:l[1],hsid:h,teamid:l[13]||undefined};list.push(x);}
    x.work+=(l[5]||[]).reduce((t,v)=>t+(Number(v)||0),0);
  }
  for(const list of starsBy.values())list.sort((a,b)=>a.rank-b.rank||b.work-a.work);
  const withSeed=(t:Team):Team=>t.seed>0?t:{...t,seed:seedById.get(t.id)||0};
  const upcoming=games.filter(g=>g.stage==='total_runs'&&g.week===week+1).map(g=>({region:g.region,round:g.round,gameNo:g.game_no,home:withSeed(team(g,'home')),away:withSeed(team(g,'away'))})).filter(x=>valid(x.home)&&valid(x.away));
  const pairBySchool=new Map<number,Pairing&{gameNo:number;round:number}>();for(const p of upcoming){pairBySchool.set(p.home.id,p);pairBySchool.set(p.away.id,p);}
  const candidates=new Map<string,{p:Pairing&{gameNo:number;round:number};home:string;away:string;homeId:string;awayId:string;teamid:string;club:string;level:string;days:Set<string>;roles:[string,string]}>();
  for(const [k,group] of clubs)for(const a of group.values()){
    const p=pairBySchool.get(a.hsid);if(!p||p.home.id!==a.hsid)continue;
    for(const b of group.values())if(b.hsid===p.away.id&&a.id!==b.id&&a.club===b.club){
      const id=[p.home.id,p.away.id,a.id,b.id,a.club].join('/');const prev=candidates.get(id)||{p,home:a.name,away:b.name,homeId:a.id,awayId:b.id,teamid:k.split('/')[2]||'',club:a.club,level:a.level,days:new Set<string>(),roles:[a.role,b.role] as [string,string]};prev.days.add(k.split('/')[0]);candidates.set(id,prev);
    }
  }
  const spotlights:Spotlight[]=[];const seen=new Set<string>();
  for(const x of [...candidates.values()].sort((a,b)=>Number(b.level==='MLB')-Number(a.level==='MLB')||b.days.size-a.days.size||a.p.home.id-b.p.home.id||a.home.localeCompare(b.home))){
    const k=x.p.home.id+'/'+x.p.away.id;if(seen.has(k))continue;seen.add(k);
    // Game 1 and Game 2 weeks: the same Most Runs series continues next week; Game 3 week: next round's opponent.
    // Pete, Dec 1 2026: a Most Runs game is a non-bracket matchup; name its round and game.
    const meet='Their schools meet next week in a non-bracket matchup (Round '+x.p.round+', Game '+x.p.gameNo+'), where every run matters.';
    const region=bracketRegion.get(x.p.home.id)??x.p.region;
    spotlights.push({region,home:x.p.home,away:x.p.away,a:{name:x.home,role:x.roles[0],id:x.homeId},b:{name:x.away,role:x.roles[1],id:x.awayId},club:x.club,teamid:x.teamid,level:x.level,gameNo:x.p.gameNo,round:x.p.round,item:{region,title:x.club+' teammates, hometown rivals',text:x.home+' ('+x.p.home.name+') and '+x.away+' ('+x.p.away.name+') played together for '+x.club+' in Week '+week+'. '+meet}});
  }
  // The regional runs race (Pete, Dec 1 2026): the leaderboard's own count, through this edition.
  const stands:RunStand[]=seasonStands(games as unknown as Record<string,unknown>[],week,g=>g.status==='final'&&!!g.locked_at&&Date.parse(String(g.locked_at))<=asOf);
  // Who is still alive in each region's bracket: the field, less every school that has lost a series.
  const field=new Map<number,number>(),out=new Set<number>(),bySeries=new Map<string,Game[]>();
  for(const g of games)if(g.stage==='bracket'&&g.round===1)for(const h of [g.home_hsid,g.away_hsid])if(h!=null&&bracketRegion.get(Number(h))===g.region)field.set(Number(h),g.region);
  for(const g of games.filter(g=>g.stage==='bracket'&&g.status==='final'&&g.locked_at&&Date.parse(g.locked_at)<=asOf&&g.winner_hsid!=null)){const k=key(g);(bySeries.get(k)||bySeries.set(k,[]).get(k)!).push(g);}
  for(const arr of bySeries.values())for(const h of [arr[0].home_hsid,arr[0].away_hsid])if(h!=null&&arr.filter(x=>x.winner_hsid!=null&&Number(x.winner_hsid)!==Number(h)).length>=2)out.add(Number(h));
  const alive=new Map<number,{alive:number;field:number}>();
  for(const [h,r] of field){const x=alive.get(r)||alive.set(r,{alive:0,field:0}).get(r)!;x.field++;if(!out.has(h))x.alive++;}
  // Every school by hsid, with its seed and hometown, for the runs-race write-ups.
  const teams=new Map<number,Team>();
  for(const g of games)for(const sd of ['home','away'] as const){const t=withSeed(team(g,sd));if(valid(t)&&!teams.has(t.id))teams.set(t.id,t);}
  return {week,gameNo,clinched,nextRound,spotlights,firstGames,bracketRegion,seasonRuns,upcoming,cutoff,starsBy,stands,alive,teams,undecided:series.filter(s=>!s.winner&&s.hw===1&&s.aw===1)};
}
const ORD=(n:number)=>n+(n%100>=11&&n%100<=13?'th':['th','st','nd','rd'][n%10]||'th');
const MONTH_DAY=(iso:string)=>{const d=new Date(iso+'T12:00:00Z');return d.toLocaleDateString('en-US',{month:'long',timeZone:'UTC'})+' '+ORD(d.getUTCDate());};
const plusDays=(iso:string,n:number)=>new Date(Date.parse(iso+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
const lastName=(n:string)=>n.trim().split(/\s+/).filter(w=>!/^(Jr\.?|Sr\.?|II|III|IV)$/i.test(w)).slice(-1)[0]||n;
// "Yankee teammates", as baseball people say it, for a big-league club; other clubs keep their name.
// Plural names baseball people keep ("Phillies teammates", "Mets teammates", "Red Sox teammates").
const KEEP_PLURAL=/(Phillies|Mets|Reds|Cubs|Rays|Twins|Rockies|Athletics|Sox)$/;
const clubAsAdjective=(club:string,level?:string)=>level==='MLB'&&/[^s]s$/.test(club)&&!KEEP_PLURAL.test(club)?club.slice(0,-1):club;
/**
 * Two teammates whose schools meet next week in a non-bracket (Most Runs) game, in Pete's words
 * (Dec 1 2026). cutoff: the edition's cutoff, the Monday the coming week starts; a round is three
 * weeks, so it started (game - 1) weeks before that Monday.
 */
export function teammatesText(x:Spotlight,cutoff?:string):string{
  const club=x.club||'',game=x.gameNo||1,a=x.a?.name||'',b=x.b?.name||'';
  const monday=cutoff?cutoff.slice(0,10):'',start=monday?plusDays(monday,-7*(game-1)):'',end=start?plusDays(start,20):'';
  // "Delbarton Alumni": the school's name without "School" / "High School".
  const side=(name:string,t:Team)=>lastName(name)+(/s$/.test(lastName(name))?"' ":"'s ")+tagSchool(t.id,t.name.replace(/\s+(High School|School|HS)$/i,'')+' Alumni')+(t.seed>0?' (#'+t.seed+')':'');
  // The whole round, as Pete wrote it, whichever of its three games comes next.
  const when=end?' starting '+MONTH_DAY(start)+' and running through '+MONTH_DAY(end):'';
  return tagTeam(x.teamid,clubAsAdjective(club,x.level))+' teammates, '+tagPlayer(x.a?.id,x.home.id,a)+' and '+tagPlayer(x.b?.id,x.away.id,b)
    +' will be fantasy opponents next week in their non-bracket '+(x.round?ORD(x.round)+' round ':'')+'matchup. '
    +side(a,x.home)+' will take on '+side(b,x.away)+when+'. I wonder if they know this. '
    +'Share the news about the YAT?STATS Alumni Fantasy Tournament on social media. Maybe it finds one of them and triggers some smack talk between the '
    +(x.level==='MLB'?'big league duo':'two teammates')+'. Who do you think will come out on top?';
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
  // The write-ups under each region's Bracket Madness board (Pete, Nov 29 2026): a header, then
  // the facts with some color. Every school with its seed, city and state.
  const nextDay=snapshot.cutoff?DAY(snapshot.cutoff):'';
  // The coming round's dates (Pete, Dec 2 2026: "Round 5 | June 15 – July 5"): three weeks from that Monday.
  const monday=snapshot.cutoff?snapshot.cutoff.slice(0,10):'';
  // Pete, Dec 1 2026: "Use this sports page writing style" (his teammates write-up, teammatesText):
  // schools as their alumni teams, "the Delbarton Alumni (#58)", where they're from on first
  // mention (Pete, Nov 29 2026: seed, city and state), the stars, the dates, a question to the fan.
  const starsOf=(t:Team,n=2)=>(snapshot.starsBy?.get(t.id)||[]).slice(0,n).map(x=>{const nm=tagPlayer(x.id,x.hsid??t.id,x.name);return x.club?nm+' ('+tagTeam(x.teamid,x.club)+', '+x.level+')':nm;});
  const starLine=(t:Team)=>{const st=starsOf(t);return st.length?' The '+alumni(t)+' lineup features '+st.join(' and ')+'.':'';};
  const starPair=(a:Team,b:Team)=>{const x=starsOf(a,1),y=starsOf(b,1);
    return x.length&&y.length?' The '+alumni(a)+' lineup features '+x[0]+'; the '+alumni(b)+' counter with '+y[0]+'.':starLine(a)+starLine(b);};
  const isMine=(t:Team)=>t.id===hsid;
  // Pete, Dec 1 2026: bracket write-ups are about surviving and moving on; how many schools are
  // still alive in the region adds to it.
  const regions:RegionWriteUps[]=[1,2,3,4,5,6,7,8].map(r=>{
    if(gameNo===1){
      const games1=firstGames.filter(f=>f.region===r);
      const ups=games1.filter(f=>f.winner.seed>f.loser.seed)
        .sort((a,b)=>Number(isMine(b.winner)||isMine(b.loser))-Number(isMine(a.winner)||isMine(a.loser))||(b.winner.seed-b.loser.seed)-(a.winner.seed-a.loser.seed));
      const verb=(gapN:number)=>gapN>=60?'stun':gapN>=25?'upset':'steal Game 1 from';
      const items=ups.slice(0,4).map(f=>({region:r,title:'The '+teamHead(f.winner)+' '+verb(f.winner.seed-f.loser.seed)+' the '+teamHead(f.loser),
        text:'The '+teamFirst(f.winner)+' beat the '+teamFirst(f.loser)+(f.score?', '+f.score+',':'')+' in Game 1 of their best-of-three bracket series. One more win and they\'re into the '+ROUND_NAME(games1.length)+'.'+starPair(f.winner,f.loser)+' Can the '+alumni(f.loser)+' bounce back and force a Game 3?'}));
      // News style (Pete, Dec 1 2026): "Not many surprises in the first week of Sweet 16, Region 1
      // bracket play. Only one upset to speak of as the Great Oak Alumni shock the region's #4 seed,
      // Damien. Both California schools start Game 2 on Monday, June 1st."
      const stage=ROUND_NAME(games1.length*2),u=ups.length,big=ups[0];
      const both=big&&stateOf(big.winner)&&stateOf(big.winner)===stateOf(big.loser)?'Both '+stateOf(big.winner)+' schools':'The two schools';
      const g2=nextDay?' Game 2 starts '+nextDay+'.':'';
      const intro={region:r,title:u===0?'Chalk holds in Region '+r:u===1?'One upset in Region '+r:u<=3?'A few surprises in Region '+r:'Upset city in Region '+r,
        text:u===0?'Chalk ruled the first week of '+stage+', Region '+r+' bracket play: every higher seed took Game 1.'+g2+' Can anybody pull off an upset?'
          :u===1?'Not many surprises in the first week of '+stage+', Region '+r+' bracket play. Only one upset to speak of as the '+teamHead(big.winner)+' shock the region\'s #'+big.loser.seed+' seed, '+tagSchool(big.loser.id,plainName(big.loser))+'. '+both+(nextDay?' start Game 2 on '+nextDay+'.':' play Game 2 next week.')
          :u<=3?'A few surprises in the first week of '+stage+', Region '+r+' bracket play, as '+word(u)+' lower seeds took Game 1. The biggest: the '+teamHead(big.winner)+' over the region\'s #'+big.loser.seed+' seed, '+tagSchool(big.loser.id,plainName(big.loser))+'.'+g2
          :'Upset city in the first week of '+stage+', Region '+r+' bracket play: '+word(u)+' of the '+word(games1.length)+' Game 1s went to the lower seed, led by the '+teamHead(big.winner)+' over the region\'s #'+big.loser.seed+' seed, '+tagSchool(big.loser.id,plainName(big.loser))+'.'+g2};
      return {region:r,kind:'upsets' as const,heading:'Region '+r+' · Game 1 upsets',items:[intro,...items]};
    }
    if(gameNo===2){
      const swept=clinched.filter(c=>c.region===r&&c.hw+c.aw===2);
      const ordered=[...new Set([...swept.filter(c=>isMine(c.winner)||isMine(c.loser)),...[...swept].filter(c=>gap(c)>0).sort((a,b)=>gap(b)-gap(a)),...[...swept].sort((a,b)=>a.winner.seed-b.winner.seed)])];
      const total=(c:typeof clinched[number])=>{const sc=c.winner.id===c.home.id?c.scores:c.scores.map(x=>x.split('–').reverse().join('–'));
        const f=sc.reduce((t,x)=>t+Number(x.split('–')[0]),0),a2=sc.reduce((t,x)=>t+Number(x.split('–')[1]),0);return {sc,f,a2};};
      const items=ordered.slice(0,4).map(c=>{const {sc,f,a2}=total(c);
        return {region:r,title:'The '+teamHead(c.winner)+' sweep the '+teamHead(c.loser)+(gap(c)>0?', upset complete':''),
          text:'The '+teamFirst(c.winner)+' took both games from the '+teamFirst(c.loser)+' ('+sc.join(', ')+'), outscoring them '+f+'–'+a2+'. '+(c.round<10?'They\'re into the '+ROUND_NAME(Math.max(1,Math.round(((snapshot.alive?.get(r)?.alive||0)+swept.length)/2)))+'.':'They win the region.')+starLine(c.winner)+' Game 3 still counts toward season runs, so nobody gets the week off.'};});
      // News style (Pete, Dec 1 2026). The round's field: the schools still alive plus the ones swept out this week.
      const left=(snapshot.alive?.get(r)?.alive||0)+swept.length,series=Math.max(swept.length,Math.round(left/2)),stage2=ROUND_NAME(series*2),next2=ROUND_NAME(series);
      const lead=ordered[0];
      const intro={region:r,title:swept.length?'Brooms out in Region '+r:'No sweeps in Region '+r,
        text:!swept.length?'Every '+stage2+' series in Region '+r+' is going the distance. Winner-take-all Game 3s start '+nextDay+', with a spot in the '+next2+' on the line.'
          :swept.length>=series?'Every '+stage2+' series in Region '+r+' was over in two games, and the '+next2+' is set. Game 3 still counts toward season runs.'
          :Word(swept.length)+' of the '+word(series)+' '+stage2+' series in Region '+r+(swept.length===1?' is':' are')+' already over, '+(swept.length===1?'with':'led by')+' the '+teamHead(lead.winner)+' sweeping '+tagSchool(lead.loser.id,plainName(lead.loser))+'. '
            +(series-swept.length===1?'The other one goes':'The other '+word(series-swept.length)+' go')+' to a deciding Game 3 starting '+nextDay+', with a spot in the '+next2+' on the line.'};
      return {region:r,kind:'sweeps' as const,heading:'Region '+r+' · Swept and moving on',items:[intro,...items]};
    }
    const pairsR=nextRound.filter(p=>p.region===r).sort((a,b)=>Math.min(a.home.seed,a.away.seed)-Math.min(b.home.seed,b.away.seed));
    const winners=clinched.filter(c=>c.region===r);
    const items:EditorialItem[]=[];
    const cinderella=[...winners].sort((a,b)=>b.winner.seed-a.winner.seed)[0];
    if(cinderella&&cinderella.winner.seed>=33){const nxt=pairsR.find(p=>contains(p,cinderella.winner.id));const opp=nxt?(nxt.home.id===cinderella.winner.id?nxt.away:nxt.home):undefined;
      items.push({region:r,title:'Cinderella watch: the '+teamHead(cinderella.winner),text:'The '+teamFirst(cinderella.winner)+' knocked out the '+teamHead(cinderella.loser)+' and are still dancing.'+starLine(cinderella.winner)+(opp?' Next up: the '+teamFirst(opp)+'. Does the slipper still fit?':'')});}
    // The marquee: the closest matchup among top-32 seeds (the bigger names), else the closest one.
    const pool=pairsR.filter(p=>p!==pairsR.find(q=>cinderella&&contains(q,cinderella.winner.id)));
    const close=(a:Pairing,b:Pairing)=>Math.abs(a.home.seed-a.away.seed)-Math.abs(b.home.seed-b.away.seed)||(a.home.seed+a.away.seed)-(b.home.seed+b.away.seed);
    const power=(p:Pairing)=>(snapshot.starsBy?.get(p.home.id)?.length?1:0)+(snapshot.starsBy?.get(p.away.id)?.length?1:0);
    const marquee=[...pool.filter(p=>Math.max(p.home.seed,p.away.seed)<=32)].sort((a,b)=>power(b)-power(a)||close(a,b))[0]||[...pool].sort((a,b)=>power(b)-power(a)||close(a,b))[0];
    if(marquee)items.push({region:r,title:'Marquee matchup: '+teamHead(marquee.home)+' vs. '+teamHead(marquee.away),
      text:'The headliner in Region '+r+': the '+teamFirst(marquee.home)+' host the '+teamFirst(marquee.away)+' in a best-of-three bracket series'+(nextDay?' starting '+nextDay:'')+'. Only one moves on to Round '+(marquee.round+1)+'.'+starPair(marquee.home,marquee.away)+' Who\'s your pick?'});
    const top=winners.find(c=>c.winner.seed===1)||winners.find(c=>c.loser.seed===1);
    if(top)items.push(top.winner.seed===1?{region:r,title:'The No. 1 '+alumni(top.winner)+' roll on',text:'The '+teamFirst(top.winner)+' handled the '+teamHead(top.loser)+' and open Round '+(top.round+1)+' at home.'+starLine(top.winner)}
      :{region:r,title:'The top seed is gone',text:'The '+teamFirst(top.winner)+' sent the No. 1 '+alumni(top.loser)+' home. Region '+r+' is wide open.'});
    const al=snapshot.alive?.get(r);
    // News style (Pete, Dec 1 2026): "Region 1's Elite Eight is set."
    if(al&&al.alive>1)items.unshift({region:r,title:'Region '+r+'\'s '+ROUND_NAME(al.alive)+' is set',
      text:Word(al.alive)+' of the '+al.field+' Region '+r+' schools are still standing. '+ROUND_NAME(al.alive)+' play starts '+(nextDay||'next week')+', and only '+word(al.alive/2)+' will survive it. Who\'s your pick to make it out?'});
    return {region:r,kind:'next' as const,heading:'Region '+r+' · Upcoming Matchups'+(pairsR[0]?' — Round '+pairsR[0].round+(monday?' | '+MD(monday)+' – '+MD(plusDays(monday,20)):''):''),
      pairs:pairsR.map(p=>({home:label(p.home),away:label(p.away)})),items};
  });
  // Under each region's Total Runs leaderboard (Pete, Nov 29 2026): the run race, then teammates
  // whose schools face each other in a non-bracket game, told the sports page way.
  const runsOf=(id:number)=>snapshot.seasonRuns?.get(id)||0;
  const regionOf=(id:number)=>snapshot.bracketRegion?.get(id);
  const leaders:LeaderWriteUps[]=[1,2,3,4,5,6,7,8].map(r=>{
    const items:EditorialItem[]=[];
    const ups=(snapshot.upcoming||[]).filter(p=>regionOf(p.home.id)===r||regionOf(p.away.id)===r);
    // Pete, Dec 1 2026: non-bracket games are about the regional runs race, never who wins the
    // series. Play up the matchups that can move a top-10 team up the board: a high-scoring
    // school, close behind the team ahead of it, drawing a school with a season-low run total.
    const stands=snapshot.stands||[];
    const st=(id:number)=>standingOf(stands,id);
    const nameOf=(id:number)=>snapshot.teams?.get(id);
    const chances=ups.flatMap(p=>([[p.home,p.away],[p.away,p.home]] as const).map(([me,opp])=>{const a=st(me.id),o=st(opp.id);
      return a&&o&&a.region===r&&a.place<=10&&a.ahead&&o.runs<=a.low?{p,me,opp,a,o,gap:a.ahead.runs-a.runs}:undefined;})).filter((x):x is NonNullable<typeof x>=>!!x)
      .sort((x,y)=>x.gap-y.gap||x.a.place-y.a.place).slice(0,2);
    const used=new Set<number>();
    for(const c of chances){const ah=nameOf(c.a.ahead!.hsid);used.add(c.me.id);used.add(c.opp.id);
      items.push({region:r,title:'Great opportunity: the '+teamHead(c.me),
        text:'The '+teamFirst(c.me)+' sit '+ORD(c.a.place)+' on the Region '+r+' leaderboard with '+c.a.runs+' runs, just '+c.gap+(c.gap===1?' run':' runs')+' behind '+(ah?'the '+teamHead(ah):'the team')+' in '+ORD(c.a.ahead!.place)+'. '
          +'Next week they draw the '+teamFirst(c.opp)+', who have scored just '+c.o.runs+(c.o.runs===1?' run':' runs')+' all season. That\'s a great opportunity to move up the board.'+starLine(c.me)+' Can they make the jump?'});}
    // No such matchup: the week's biggest run totals meeting, as before.
    if(!chances.length){const big=[...ups].sort((a,b)=>runsOf(b.home.id)+runsOf(b.away.id)-runsOf(a.home.id)-runsOf(a.away.id))[0];
      if(big){used.add(big.home.id);used.add(big.away.id);const h=st(big.home.id),a=st(big.away.id);
        const where=(x?:ReturnType<typeof st>)=>x?(x.place<=10?ORD(x.place)+' in Region '+x.region+' with ':'')+x.runs+' season runs':runsOf(big.home.id)+' season runs';
        items.push({region:r,title:'Circle this one: '+teamHead(big.home)+' vs. '+teamHead(big.away),
          text:'Next week the '+teamFirst(big.home)+' ('+where(h)+') take on the '+teamFirst(big.away)+' ('+where(a)+') in their non-bracket '+ORD(big.round)+' round matchup. Every run counts in the Region '+r+' Total Runs race. Who puts up the bigger number?'+starPair(big.home,big.away)});}}
    // Pete's featured stars (the "popular player table"): drop the big-league names, wherever
    // their school sits on the board.
    const famous=FEATURED_STARS.map(f=>f.hsid).filter((h,i,all)=>all.indexOf(h)===i&&regionOf(h)===r&&!used.has(h));
    const fam=famous.map(h=>({h,s:st(h),t:nameOf(h)})).find(x=>x.s&&x.t);
    if(fam){const names=FEATURED_STARS.filter(f=>f.hsid===fam.h).map(f=>tagPlayer(f.yatid,f.hsid,f.name));
      const nx=ups.find(p=>p.home.id===fam.h||p.away.id===fam.h);const opp=nx?(nx.home.id===fam.h?nx.away:nx.home):undefined;
      const who=names.length>1?names.slice(0,-1).join(', ')+' and '+names[names.length-1]:names[0];
      items.push({region:r,title:'Big league names: the '+teamHead(fam.t!),
        text:who+(names.length>1?' all came':' came')+' out of '+tagSchool(fam.t!.id,fam.t!.name.replace(/\s+(High School|School|HS)$/i,''))+(fam.t!.place?' ('+fam.t!.place+')':'')+', and the '+alumni(fam.t!)+(fam.t!.seed>0?' (#'+fam.t!.seed+')':'')+' sit '+ORD(fam.s!.place)+' of '+fam.s!.teams+' in Region '+r+' with '+fam.s!.runs+' runs.'
          +(fam.s!.place<=10?' Big names, big numbers.':' The big names are there; the runs haven\'t followed yet.')+(opp?' Next week: the '+teamFirst(opp)+'.':'')+' Will they make a move?'});}
    const tm=spotlights.filter(x=>x.region===r&&!(used.has(x.home.id)&&used.has(x.away.id))).sort((a,b)=>Number(mine(b))-Number(mine(a))).slice(0,Math.max(1,4-items.length));
    for(const x of tm){const pick=hash(x.club||'')%3;
      const title=['Same dugout, rival hometowns','Teammates turned rivals','Clubhouse bragging rights'][pick]+': '+(x.club||'');
      // Pete, Dec 1 2026, his words: "New York Yankee teammates, Anthony Volpe and Ben Rice will be fantasy
      // opponents next week in their non-bracket 4th round matchup. Volpe's Delbarton Alumni (#58) will
      // take on Rice's Noble and Greenough Alumni (#124) starting May 25th and running through June 14th.
      // I wonder if they know this. Share the news ... Who do you think will come out on top?"
      items.push({region:r,title:title.replace(x.club||'\u0000',tagTeam(x.teamid,x.club||'')),text:teammatesText(x,snapshot.cutoff)});}
    const n=ups[0];
    return {region:r,heading:'Region '+r+' · Most Runs matchups to watch',items,...(n?{next:{round:n.round,gameNo:n.gameNo,week:(snapshot.week||0)+1}}:{})};
  });
  return {advancing,nextRound:next,deciding,teammates,regions,leaders,homeRegion};
}
