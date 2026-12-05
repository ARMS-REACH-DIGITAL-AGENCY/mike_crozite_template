import test from 'node:test';import assert from 'node:assert/strict';
import { buildTournamentEditorial,selectTournamentEditorial as selectTagged,teammatesText } from './tournamentEditorial';
import { untag } from './newsletterLinks';
// The write-ups carry link tags (newsletterLinks.ts); these tests read the words.
const selectTournamentEditorial=(...a:Parameters<typeof selectTagged>)=>JSON.parse(untag(JSON.stringify(selectTagged(...a)))) as ReturnType<typeof selectTagged>;
import { seriesClinched } from './regionBoard';
import { fitEmailText } from './emailFit';
const game=(week:number,series:number,h:number,a:number,hs:number,as:number,w:number|null,more:Record<string,unknown>={})=>({stage:'bracket',region:3,round:1,series_no:series,game_no:week,week,status:w?'final':'scheduled',locked_at:w?'2026-04-06T10:59:00Z':null,home_hsid:h,away_hsid:a,home_seed:hs,away_seed:as,home_school_name:'School '+h,away_school_name:'School '+a,home_runs:w===a?2:5,away_runs:w===a?5:2,winner_hsid:w,...more});
test('week two clinches and known next round pairings, never future results',()=>{
 const games=[game(1,1,1,2,1,128,1),game(2,1,1,2,1,128,1),game(1,2,3,4,64,65,3),game(2,2,3,4,64,65,3),game(3,1,1,2,1,128,2,{locked_at:'2026-04-13T11:00:00Z'}),game(4,1,1,3,1,64,null,{round:2,game_no:1})];
 const data=buildTournamentEditorial(games,[],2,'2026-04-06T11:00:00Z');
 assert.equal(data.clinched.length,2);assert.equal(data.clinched[0].hw,2);assert.equal(data.clinched[0].aw,0);
 const result=selectTournamentEditorial(data,1,3);assert.match(result.nextRound[0].title,/School 1 vs. School 3/);assert.match(result.advancing[0].text,/Game 3 still counts/);
 assert.equal(buildTournamentEditorial(games,[],1,'2026-04-06T11:00:00Z').clinched.length,0);
});
test('tied series does not expose a later opponent and third game supplies final scores',()=>{
 const gs=[game(1,1,1,2,1,128,1),game(2,1,1,2,1,128,2),game(3,1,1,2,1,128,2,{locked_at:'2026-04-13T11:00:00Z'}),game(4,1,2,3,128,64,null,{round:2,game_no:1})];
 const earlier=selectTournamentEditorial(buildTournamentEditorial(gs,[],2,'2026-04-06T11:00:00Z'),1,3);assert.equal(earlier.nextRound.length,0);assert.equal(earlier.deciding.length,1);assert.equal(earlier.advancing.length,0);
 const final=selectTournamentEditorial(buildTournamentEditorial(gs,[],3,'2026-04-13T11:00:00Z'),1,3);assert.match(final.advancing[0].title,/School 2 upsets School 1/);assert.match(final.advancing[0].text,/2–1 final series \(2–5, 5–2, 5–2\)/);
});
test('teammates need distinct YAT IDs, same dated source game and canonical club',()=>{
 const g=game(4,1,2,4,128,65,null,{stage:'total_runs',round:2,game_no:1,region:0});
 const line=(h:string,id:string,name:string,club:string):Parameters<typeof buildTournamentEditorial>[1][number]=>[h,id,name,'2026-04-11','b',[4,4,1],'123','Club','MLB','MLB','Opp',[0,0,0,0],true,club];
 const base=[line('2','YAT1','A','9'),line('4','YAT2','B','9')];
 const s=buildTournamentEditorial([g],base,3,'2026-04-13T11:00:00Z');assert.equal(s.spotlights.length,1);
 assert.match(s.spotlights[0].item.text,/A \(School 2\) and B \(School 4\)/);
 assert.equal(buildTournamentEditorial([g],[base[0],line('4','YAT2','B','8')],3,'2026-04-13T11:00:00Z').spotlights.length,0);
});
test('series clinch marker never marks a single game winner or a tied series',()=>{for(const r of ['2-0','2-1','3-0'])assert.equal(seriesClinched(r),true);for(const r of ['1-0','1-1','0-2',''])assert.equal(seriesClinched(r),false);});
test('fit calculation reduces unusually long values rather than clipping or truncating',()=>{assert.equal(fitEmailText('Ball',56,10),10);assert.ok(fitEmailText('Crow-Armstrong',56,10,true)<10);});
test('region write-ups by week of the round: upsets, sweeps, next round (Pete, Nov 29 2026)',()=>{
 // Game 1 week: No. 65 beats No. 64 (an upset), No. 1 beats No. 128 (not one).
 const week1=[game(1,1,1,2,1,128,1),game(1,2,3,4,64,65,4)];
 const up=selectTournamentEditorial(buildTournamentEditorial(week1,[],1,'2026-04-06T11:00:00Z'),1,3).regions!.find(r=>r.region===3)!;
 assert.equal(up.kind,'upsets');assert.equal(up.heading,'Region 3 · Game 1 upsets');
 assert.equal(up.items[0].title,'One upset in Region 3');assert.equal(up.items[0].text,"Not many surprises in the first week of Final Four, Region 3 bracket play. Only one upset to speak of as (#65) School 4 shocks the region's #64 seed, School 3. The two schools start Game 2 on Monday, April 6th.");
 assert.equal(up.items[1].title,'School 4 steals the opener from School 3');assert.match(up.items[1].text,/in Game 1 of their best-of-three bracket series\. One more win and they're into the Region Final\. Can School 3 bounce back and force a Game 3\?$/);
 // Game 2 week: series 1 swept 2-0; series 2 tied 1-1 (no sweep).
 const week2=[...week1,game(2,1,1,2,1,128,1),game(2,2,3,4,64,65,3)];
 const sw=selectTournamentEditorial(buildTournamentEditorial(week2,[],2,'2026-04-06T11:00:00Z'),1,3).regions!.find(r=>r.region===3)!;
 assert.equal(sw.kind,'sweeps');assert.equal(sw.heading,'Region 3 · Swept and moving on');assert.equal(sw.items[0].title,'Brooms out in Region 3');assert.equal(sw.items[0].text,'One of the two Final Four series in Region 3 is already over, with (#1) School 1 sweeping (#128) School 2. The other one goes to a deciding Game 3 starting Monday, April 6th, with a spot in the Region Final on the line.');
 assert.equal(sw.items[1].title,'School 1 sweeps School 2');assert.match(sw.items[1].text,/took both games from \(#128\) School 2/);
 // Game 3 week: next round's confirmed bracket matchup in the region, home over visitor, under a header.
 const week3=[...week2,game(3,1,1,2,1,128,2),game(3,2,3,4,64,65,3),game(4,1,1,3,1,64,null,{round:2,game_no:1})];
 const nx=selectTournamentEditorial(buildTournamentEditorial(week3,[],3,'2026-04-13T11:00:00Z'),1,3).regions!.find(r=>r.region===3)!;
 assert.equal(nx.kind,'next');assert.equal(nx.heading,'Region 3 · Upcoming Matchups — Round 2 | April 13 – May 3');
 assert.deepEqual(nx.pairs,[{home:'No. 1 School 1',away:'No. 64 School 3'}]);
});
test('every school in a write-up carries its seed, city and state (Pete, Nov 29 2026)',()=>{
 const named=(n:number)=>({home_school_name:'School '+n+' (Town '+n+',AZ)'});
 const w1=[game(1,2,3,4,64,65,4,{...named(3),away_school_name:'School 4 (Town 4,TX)'})];
 const up=selectTournamentEditorial(buildTournamentEditorial(w1,[],1,'2026-04-06T11:00:00Z'),1,3).regions!.find(r=>r.region===3)!;
 assert.match(up.items[1].text,/^\(#65\) School 4 of Town 4, TX beat \(#64\) School 3 of Town 3, AZ/);
});
test('write-ups name the big-league alumni: MLB first, never lower levels (Pete, Nov 29 2026)',()=>{
 const line=(h:string,id:string,name:string,club:string,level:string):Parameters<typeof buildTournamentEditorial>[1][number]=>[h,id,name,'2026-04-03','b',[4,4,1],'123',club,level,level,'Opp',[0,0,0,0],true,'9'];
 const w1=[game(1,2,3,4,64,65,4)];
 const lines=[line('4','YAT1','Cody Bellinger','Chicago Cubs','MLB'),line('4','YAT2','Joe Minor','Lake Elsinore Storm','HIGH-A'),line('3','YAT3','Drew Swift','Reno Aces','TRIPLE-A')];
 const up=selectTournamentEditorial(buildTournamentEditorial(w1,lines,1,'2026-04-06T11:00:00Z'),1,3).regions!.find(r=>r.region===3)!;
 assert.match(up.items[1].text,/The School 4 lineup features Cody Bellinger \(Chicago Cubs, MLB\); School 3 counters with Drew Swift \(Reno Aces, TRIPLE-A\)\./);
 assert.doesNotMatch(up.items[1].text,/Joe Minor/);
});
test("Pete's featured stars are named first at their school, even in a week they didn't play (Nov 30 2026)",()=>{
 // Hamilton (5004): Cody Bellinger is featured. Its opponent has an MLB alum who did play.
 const g1=[game(1,1,5004,2,65,64,5004,{home_school_name:'Hamilton (Chandler,AZ)'})];
 const lines:Parameters<typeof buildTournamentEditorial>[1]=[['2','YAT9','Some Pitcher','2026-04-03','p',[3,0,0],'1','Reno Aces','TRIPLE-A','TRIPLE-A','Opp',[0,0,0,0],true,'9']];
 const up=selectTournamentEditorial(buildTournamentEditorial(g1,lines,1,'2026-04-06T11:00:00Z'),5004,3).regions!.find(r=>r.region===3)!;
 assert.match(up.items[1].text,/The Hamilton lineup features Cody Bellinger; School 2 counters with Some Pitcher \(Reno Aces, TRIPLE-A\)\./);
});

test("teammates facing off in a non-bracket game, in Pete's words (Dec 1 2026)",()=>{
 const x={region:1,club:'New York Yankees',teamid:'147',level:'MLB',round:4,gameNo:3,a:{name:'Anthony Volpe',role:'b',id:'YAT000001'},b:{name:'Ben Rice',role:'b',id:'YAT000002'},
  home:{id:101,seed:58,name:'Delbarton School',place:'Morristown, NJ'},away:{id:102,seed:124,name:'Noble and Greenough',place:'Dedham, MA'},item:{title:'',text:''}};
 // The week of June 8 is Game 3 of Round 4: the round ran May 25 through June 14.
 assert.equal(untag(teammatesText(x,'2026-06-08T11:00:00.000Z')),"New York Yankee teammates, Anthony Volpe and Ben Rice will be fantasy opponents next week in their non-bracket 4th round matchup. Volpe's (#58) Delbarton Alumni will take on Rice's (#124) Noble and Greenough Alumni starting May 25th and running through June 14th. I wonder if they know this. Share the news about the YAT?STATS Alumni Fantasy Tournament on social media. Maybe it finds one of them and triggers some smack talk between the big league duo. Who do you think will come out on top?");
 // A minor-league club keeps its name; no "big league" for them.
 const minors=untag(teammatesText({...x,club:'Louisville Bats',level:'TRIPLE-A',gameNo:1},'2026-05-25T11:00:00.000Z'));
 assert.match(untag(teammatesText({...x,club:'Philadelphia Phillies'},'2026-06-08T11:00:00.000Z')),/^Philadelphia Phillies teammates, /);
 assert.match(untag(teammatesText({...x,club:'Los Angeles Dodgers'},'2026-06-08T11:00:00.000Z')),/^Los Angeles Dodger teammates, /);
 assert.match(minors,/^Louisville Bats teammates, .* starting May 25th and running through June 14th\. .*smack talk between the two teammates\./);
});

test('Butler sweep: headlines omit seeds; article puts them before schools',()=>{
  const names={home_school_name:'Butler (Vandalia,OH)',away_school_name:'Walsh Jesuit (Cuyahoga Falls,OH)'};
  const games=[game(1,1,52,16,52,16,52,names),game(2,1,52,16,52,16,52,names)];
  const region=selectTournamentEditorial(buildTournamentEditorial(games,[],2,'2026-04-06T11:00:00Z'),52,3).regions!.find(x=>x.region===3)!;
  assert.equal(region.items[1].title,'Butler sweeps Walsh Jesuit, upset complete');
  assert.match(region.items[1].text,/\(#52\) Butler of Vandalia, OH took both games from \(#16\) Walsh Jesuit/);
  assert.match(region.items[1].text,/Game 3 still counts toward season runs/);
  assert.doesNotMatch(region.items[1].title,/#\d+|Alumni/);
});
