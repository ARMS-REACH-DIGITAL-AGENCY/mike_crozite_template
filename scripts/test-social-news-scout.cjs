const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),ts=require('typescript'),vm=require('node:vm');
const read=p=>fs.readFileSync(path.resolve(__dirname,'..',p),'utf8');
const output={exports:{}};
vm.runInNewContext(ts.transpileModule(read('src/lib/socialNewsScoutPolicy.ts'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2021}}).outputText,{exports:output.exports,Date,RegExp,Set});
const p=output.exports,now=Date.parse('2026-11-30T17:00:00Z');
assert.equal(p.SCOUT_POLICY_VERSION,'8');
assert.equal(p.postIsFresh('2026-11-29T19:33:26Z',now),true);
assert.equal(p.postIsFresh('2026-11-21T20:00:00Z',now),false);
const person=(yatid,first_name,last_name,hsid,status_label,handles=[])=>({yatid,first_name,last_name,hsid,status_label,handles,school_hsids:[hsid],legacy_playerid:'legacy-'+yatid,school_name:'School '+hsid,current_team_name:null});
const people=[person('YAT000001','Justin','Wylie','5004','ACTIVE',['jdubsjuicebox']),person('YAT000002','Roch','Cholowsky','5004','ACTIVE',['rochcholowsky']),person('YAT000003','Old','Alumnus','5004','RETIRED',['oldalumnus']),person('YAT000004','Tarik','Skubal','5547','ACTIVE',['tarikskubal']),person('YAT000005','Greg','Bordes','5004','COACH')];
const base={id:'1',hsid:'5004',yatid:'YAT000001',playerid:'legacy',owner_type:'player',authorization_type:'business_discovery',handle:'jdubsjuicebox',school_name:null,caption:'Interview with Daniel Johnson',published_at:'2026-11-29T19:33:26Z',thumbnail_url:'https://example.test/thumbnail.webp',permalink:'https://www.instagram.com/p/Example123/'};
const school={...base,owner_type:'school',yatid:null,playerid:null,school_name:'Hamilton',caption:'Hamilton Baseball alumni game announced for December 12!'};
const verdict={decision:'publish',subject_kind:'player',subject_yatid:'YAT000001',subject_name:'Justin Wylie',subject_school_hsid:'',college_name:'',category:'signing',confidence:.92,headline:'Justin Wylie signs new contract',summary:'Justin Wylie signed a new professional contract.',evidence:'I signed a new professional contract',reason:'source confirms',family_safe:true,duplicate:false};
assert.ok(p.findAlumniCandidates({...base,caption:'Tarik Skubal wins an award! @tarikskubal'},people).some(x=>x.yatid==='YAT000004'));
assert.ok(p.findAlumniCandidates({...school,caption:'Old Alumnus and Greg Bordes'},people).some(x=>x.yatid==='YAT000003'));
assert.ok(p.findAlumniCandidates({...school,caption:'Old Alumnus and Greg Bordes'},people).some(x=>x.yatid==='YAT000005'));
assert.equal(p.findAlumniCandidates({...base,authorization_type:'user_requested_team_account',caption:'Generic team advertisement'},people).length,0);
assert.equal(p.findAlumniCandidates({...school,caption:'Skubal'},people).length,0);
assert.equal(p.findAlumniCandidates({...base,yatid:null,caption:'Tarik Skubal'},[...people,person('YAT000006','Tarik','Skubal','99','ACTIVE')]).length,0);
assert.ok(p.captionNamePhrases('Congratulations to Tarik Skubal!').includes('tarik skubal'));
assert.equal(p.approvedNews(verdict,[people[0]],{...base,caption:verdict.evidence}),true);
for(const change of [{subject_yatid:'YAT999999'},{family_safe:false},{duplicate:true},{confidence:.5},{evidence:'short'}])assert.equal(p.approvedNews({...verdict,...change},people,base),false);
const sd={...verdict,subject_kind:'school',subject_yatid:'',subject_name:'',subject_school_hsid:'5004',category:'school_announcement',confidence:.85,headline:'Hamilton Baseball announces alumni game',summary:'Hamilton Baseball announced its alumni game for December 12.',evidence:school.caption};
assert.equal(p.findAlumniCandidates(school,people).length,0);
assert.equal(p.approvedNews(sd,[],school),true);
assert.equal(p.approvedNews(sd,[],{...school,owner_type:'player'}),false);
assert.equal(p.approvedNews({...sd,subject_school_hsid:'9999'},[],school),false);
for(const [id,name,caption,college] of [
 ['162239','Cameron Foegal','Congrats to Cameron Foegal on his commitment to play college baseball. Go Cougars!',''],
 ['153550','Coby Neville','Congratulations to Coby Neville on his commitment to USC Upstate!!','USC Upstate'],
 ['146300','Peyton Burgess','Congratulations to Peyton Burgess on his commitment to Grand Canyon University!!','Grand Canyon University'],
 ['145590','Maddox Taylor','SSG is excited to welcome Maddox Taylor to the group! Maddox is a RHP committed to Arizona Western','Arizona Western']
]){
  const post={...base,id,hsid:'4748',yatid:'YAT000003',caption},v={...verdict,decision:'review',subject_kind:'commitment',subject_yatid:'',subject_name:name,subject_school_hsid:'',college_name:college,category:'commitment',confidence:.87,headline:name+' announces college commitment',summary:caption,evidence:caption};
  const lead=p.namedCommitmentLead(caption);
  // A model can resolve a first-name-only reference in an explicitly named caption, but deterministic fallback must not guess.
  if(id!=='145590')assert.equal(lead?.name,name);
  assert.equal(p.approvedNews(v,[],post),false);
  assert.equal(p.reviewableNews(v,[],post),true);
  assert.equal(p.verifiedSchoolSubject(v,post),false);
  assert.equal(p.reviewableNews({...v,family_safe:false},[],post),false);
  assert.equal(p.reviewableNews({...v,decision:'ignore'},[],post),false);
}
assert.equal(p.namedCommitmentLead('Still uncommitted. Looking for a college.'),null);
const direct={...base,caption:"I went to the commissioner's office and apologized face to face. I'm still not allowed to play."};
const d={...verdict,category:'league_status',confidence:.72,headline:'Justin Wylie says he met the commissioner',summary:'Wylie says he met the commissioner and remains unable to play.',evidence:"I went to the commissioner's office and apologized face to face."};
assert.equal(p.verifiedDirectCareerStatement(d,direct),true);
assert.equal(p.approvedNews(d,[people[0]],direct),true);
assert.equal(p.approvedNews({...d,confidence:.69},[people[0]],direct),false);
assert.equal(p.approvedNews({...d,headline:'Wylie reinstated by MLB'},[people[0]],direct),false);
assert.equal(p.approvedNews(d,[people[0]],{...direct,authorization_type:'user_requested_team_account'}),false);
const scout=read('src/lib/socialNewsScout.ts'),judge=read('src/lib/socialNewsScoutJudge.ts');
assert.match(scout,/p\.published_at>=now\(\)-interval '7 days'/);
assert.doesNotMatch(scout,/status_label=ANY|outside_active_alumni_scope|LIMIT 500/);
assert.match(scout,/NOT EXISTS \(SELECT 1 FROM fan_activity a[\s\S]+LIMIT \$3/);
assert.match(scout,/s\.yatid=f\.yatid/);
assert.match(scout,/matched_yatid/);
assert.match(scout,/reviewableNews\(d,candidates,p\)/);
assert.match(scout,/approvedNews\(d,candidates,p\)/);
assert.match(scout,/if\(dryRun\)/);
assert.match(scout,/social_news_scout_run/);
assert.match(judge,/ALL players on the platform/);
assert.match(judge,/subject_kind=commitment/);
assert.match(judge,/official school account/);
const vercel=JSON.parse(read('vercel.json'));
assert.ok(vercel.crons.some(x=>x.path==='/api/cron/social-news-scout'&&x.schedule==='12,27,42,57 * * * *'));
console.log('PASS: cross-school all-status Scout, school news, four missed commitment fixtures, identity and safety safeguards');
