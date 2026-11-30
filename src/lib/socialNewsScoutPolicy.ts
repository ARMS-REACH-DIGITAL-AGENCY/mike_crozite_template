// Source-grounded hometown baseball news: all statuses, schools and recruiting.
export const SCOUT_POLICY_VERSION = '8';
export const SCOUT_WINDOW_DAYS = 7;
export type ScoutPlayer = {
  hsid:string|null; yatid:string; legacy_playerid:string; first_name:string; last_name:string;
  current_team_name:string|null; status_label:string; school_name:string|null;
  school_hsids:string[]; handles:string[];
};
export type ScoutPost = {
  id:string; hsid:string|null; yatid:string|null; playerid:string|null; owner_type:string;
  authorization_type?:string; school_name:string|null; handle:string; permalink:string;
  caption:string|null; published_at:string|null; thumbnail_url:string|null;
};
export type ScoutDecision = {
  decision:'publish'|'review'|'ignore';
  subject_kind:'player'|'school'|'commitment'|'none';
  subject_yatid:string; subject_name:string; subject_school_hsid:string; college_name:string;
  category:'commitment'|'transfer'|'signing'|'draft'|'promotion'|'award'|'milestone'|
    'performance'|'injury'|'feature'|'league_status'|'community'|'personal_update'|'school_announcement'|'other';
  confidence:number; headline:string; summary:string; evidence:string; reason:string;
  family_safe:boolean; duplicate:boolean;
};
export function postIsFresh(date:string|null,now=Date.now()):boolean {
  if(!date)return false;
  const t=new Date(date).getTime();
  return Number.isFinite(t)&&t>=now-SCOUT_WINDOW_DAYS*86400000&&t<=now+5*60000;
}
export function sourceIsPlayerOwned(ownerType:string,authorizationType?:string):boolean {
  return ownerType==='player'&&!/(team|school|club|organization|league)_account/.test(String(authorizationType||'').toLowerCase());
}
export const normalizeName=(s:string)=>String(s||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
export const captionHandles=(caption:string|null)=>
  [...String(caption||'').matchAll(/(?:^|[^A-Za-z0-9_.])@([A-Za-z0-9._]{1,30})(?![A-Za-z0-9._])/g)].map(m=>m[1].toLowerCase());
export function captionNamePhrases(caption:string|null):string[]{
  const words=normalizeName(caption||'').split(' ').filter(Boolean), result=new Set<string>();
  for(let i=0;i<words.length;i++)for(let n=2;n<=6&&i+n<=words.length;n++)result.add(words.slice(i,i+n).join(' '));
  return [...result];
}
export function findAlumniCandidates(post:ScoutPost,roster:ScoutPlayer[]):ScoutPlayer[]{
  const mentions=new Set(captionHandles(post.caption)), words=' '+normalizeName(post.caption||'')+' ';
  const nameMatches=roster.filter(p=>p.first_name&&p.last_name&&words.includes(' '+normalizeName(p.first_name+' '+p.last_name)+' '));
  return roster.filter(p=>{
    const owner=sourceIsPlayerOwned(post.owner_type,post.authorization_type)&&!!post.yatid&&post.yatid===p.yatid;
    const tagged=p.handles.some(h=>mentions.has(h.toLowerCase()));
    const namesakes=nameMatches.filter(x=>normalizeName(x.first_name+' '+x.last_name)===normalizeName(p.first_name+' '+p.last_name));
    const inSchool=post.owner_type==='school'&&!!post.hsid&&(p.hsid===post.hsid||p.school_hsids.includes(post.hsid));
    const local=namesakes.filter(x=>!!post.hsid&&(x.hsid===post.hsid||x.school_hsids.includes(post.hsid)));
    return owner||tagged||(namesakes.some(x=>x.yatid===p.yatid)&&(namesakes.length===1||(inSchool&&local.length===1)));
  });
}
export function verifiedSchoolSubject(d:ScoutDecision,p?:ScoutPost):boolean{
  return !!p&&p.owner_type==='school'&&!!p.hsid&&!!p.school_name&&d.subject_school_hsid===p.hsid;
}
const excerpt=(s:string|null)=>String(s||'').normalize('NFKC').replace(/\s+/g,' ').trim().toLowerCase();
export function exactCaptionEvidence(d:ScoutDecision,p?:ScoutPost):boolean{
  return !!p&&excerpt(d.evidence).length>=12&&excerpt(p.caption).includes(excerpt(d.evidence));
}
const direct=new Set(['commitment','transfer','signing','draft','promotion','injury','league_status']);
export function verifiedDirectCareerStatement(d:ScoutDecision,p?:ScoutPost):boolean{
  if(!p||!sourceIsPlayerOwned(p.owner_type,p.authorization_type)||p.yatid!==d.subject_yatid||
     !direct.has(d.category)||!exactCaptionEvidence(d,p)||excerpt(d.evidence).length<20)return false;
  if(!/\b(?:i|my|me|i've|i'm|i'd)\b/i.test(excerpt(p.caption)))return false;
  return d.category!=='league_status'||/\b(?:says|states|reports|announces|according to)\b/i.test(d.headline);
}
function contentIssue(d:ScoutDecision):string|null{
  if(d.decision==='ignore')return 'ai_ignored';
  if(!d.family_safe)return 'family_safety';
  if(d.duplicate)return 'already_reported';
  if(d.headline.trim().length<12)return 'missing_headline';
  if(d.summary.trim().length<20)return 'insufficient_summary';
  if(d.evidence.trim().length<12)return 'insufficient_source_evidence';
  return null;
}
export function newsApprovalIssue(d:ScoutDecision,candidates:ScoutPlayer[],p?:ScoutPost):string|null{
  const issue=contentIssue(d);if(issue)return issue;
  if(d.decision==='review')return 'needs_review';
  const player=candidates.find(x=>x.yatid===d.subject_yatid);
  if(!(d.subject_kind==='school'&&verifiedSchoolSubject(d,p))&&
    (d.subject_kind!=='player'||!player||!player.hsid))return 'unverified_subject';
  const minimum=verifiedDirectCareerStatement(d,p)?0.7:exactCaptionEvidence(d,p)?0.8:0.9;
  if(!Number.isFinite(d.confidence)||d.confidence<minimum)return 'insufficient_confidence';
  if(!exactCaptionEvidence(d,p)&&!p?.thumbnail_url)return 'insufficient_source_evidence';
  return null;
}
export function approvedNews(d:ScoutDecision,candidates:ScoutPlayer[],p?:ScoutPost):boolean{
  return newsApprovalIssue(d,candidates,p)===null;
}
export function reviewableNews(d:ScoutDecision,candidates:ScoutPlayer[],p:ScoutPost):boolean{
  if(contentIssue(d)||!Number.isFinite(d.confidence)||(!exactCaptionEvidence(d,p)&&!p.thumbnail_url))return false;
  return (d.category==='commitment'&&!!d.subject_name.trim())||
    (d.subject_kind==='player'&&!!d.subject_name.trim())||
    candidates.some(x=>x.yatid===d.subject_yatid)||
    (d.subject_kind==='school'&&verifiedSchoolSubject(d,p));
}
// Explicit named commitments have a deterministic REVIEW lane, not a publish
// lane. This protects real leads even if AI says ignore or is unavailable.
export function namedCommitmentLead(caption:string|null):{name:string;evidence:string}|null{
  const text=String(caption||'').replace(/\s+/g,' ').trim();
  const patterns=[
    /\b(?:[Cc]ongrats|[Cc]ongratulations)\s+to\s+([A-Z][A-Za-z'’.-]+(?:\s+[A-Z][A-Za-z'’.-]+){1,3})\s+on\s+(?:his|her|their)\s+commitment\b/,
    /\b([A-Z][A-Za-z'’.-]+(?:\s+[A-Z][A-Za-z'’.-]+){1,3})\s+is\s+(?:an?\s+)?(?:[A-Z]{2,5}|pitcher|catcher|infielder|outfielder)\s+committed\s+to\b/
  ];
  for(const pattern of patterns){const m=text.match(pattern);if(m)return {name:m[1],evidence:m[0]};}
  return null;
}
export function scoutHeadline(p:ScoutPlayer,raw:string):string{
  const name=(p.first_name+' '+p.last_name).trim(),clean=raw.replace(/[\r\n<>]/g,' ').replace(/\s+/g,' ').trim().slice(0,150);
  return clean.toLowerCase().includes(name.toLowerCase())?clean:(name+': '+clean).slice(0,170);
}
