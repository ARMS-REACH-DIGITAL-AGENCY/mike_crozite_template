import type { Pool } from 'pg';
import { safeEmailMessageId, type EmailSendReceipt } from './alumniEmailSender';
import { newsletterPeriods } from './newsletter/scheduledPublication';
export const ADMIN_AUDIT_EMAIL='pete@yatstats.com';
const location='8eYj1Uj7Ugt0PDUGHblx';
const esc=(v:unknown)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const safeStatus=(v:unknown)=>typeof v==='string'&&/^[a-z_]{1,80}$/.test(v)?v:'unknown';
export type AuditObservation={email:string;cadence:'daily'|'weekly';status:string;receipt?:EmailSendReceipt};
export async function recordAuditObservation(qa:Pool,day:string,o:AuditObservation){
 await qa.query(`INSERT INTO public.newsletter_delivery_audit_events(report_date,cadence,recipient_email,status,provider_http,provider_code,provider_email_id)
 VALUES($1::date,$2,$3,$4,$5,$6,$7)
 ON CONFLICT(report_date,cadence,recipient_email) DO UPDATE SET
 status=CASE WHEN newsletter_delivery_audit_events.provider_email_id IS NOT NULL OR EXCLUDED.status='blocked_prior_attempt' THEN newsletter_delivery_audit_events.status ELSE EXCLUDED.status END,
 provider_http=COALESCE(EXCLUDED.provider_http,newsletter_delivery_audit_events.provider_http),
 provider_code=COALESCE(EXCLUDED.provider_code,newsletter_delivery_audit_events.provider_code),
 provider_email_id=COALESCE(newsletter_delivery_audit_events.provider_email_id,EXCLUDED.provider_email_id),observed_at=now()`,
 [day,o.cadence,o.email,safeStatus(o.status),o.receipt?.httpStatus??null,o.receipt?.code??null,o.receipt?.emailMessageId??null]);
}
/** Only exact, provider-confirmed outbound mail to this recipient counts as delivered. */
export async function readProviderStatus(id:string,email:string,key=process.env.GHL_API_KEY,request:typeof fetch=fetch):Promise<string>{
 if(!key||!safeEmailMessageId(id))return 'unverified';
 try{
  const r=await request('https://services.leadconnectorhq.com/conversations/messages/email/'+encodeURIComponent(id),
   {headers:{Authorization:'Bearer '+key,Accept:'application/json',Version:'2021-04-15'},cache:'no-store',signal:AbortSignal.timeout(3500)});
  if(!r.ok)return 'unverified';
  const b=await r.json(),m=b?.emailMessage ?? b; // legacy envelope and documented root response
  if(m?.id!==id||m.locationId!==location||m.direction!=='outbound'||!Array.isArray(m.to)||!m.to.some((x:unknown)=>typeof x==='string'&&x.trim().toLowerCase()===email))return 'unverified';
  const status=safeStatus(m.status);
  return ['delivered','opened','read','clicked','failed','undelivered','pending','scheduled','sent','opt_out'].includes(status)?status:'unverified';
 }catch{return 'unverified';}
}
const delivered=new Set(['delivered','opened','read','clicked']);
const providerFailures=new Set(['failed','undelivered','opt_out']);
export type AuditRow={email:string;membership:string;school:string;cadence:'daily'|'weekly';period:string;proof:string;claim:string|null;observation:string|null;provider_http?:number|null;provider_code?:string|null;provider_status?:string|null;unsubscribed?:boolean;registered?:boolean};
export type AuditCategory='delivered'|'accepted_pending'|'failed'|'not_built'|'missing'|'opted_out'|'not_registered';
export function classifyAudit(row:AuditRow):{category:AuditCategory;reason:string;action:string}{
 if(row.claim==='queued'||row.observation==='queued'||row.observation==='previously_queued'){
  if(delivered.has(row.provider_status||''))return {category:'delivered',reason:'HighLevel reports '+row.provider_status,action:'No action'};
  if(providerFailures.has(row.provider_status||''))return {category:'failed',reason:'HighLevel delivery status: '+row.provider_status,action:'Inspect provider failure/bounce in ARMS; verify the address and honor suppression.'};
  return {category:'accepted_pending',reason:'HighLevel accepted; '+(row.provider_status&&row.provider_status!=='unverified'?'provider status '+row.provider_status:'final delivery not verified'),action:'Recheck provider status at the next audit; do not resend an accepted message.'};
 }
 if(row.claim==='failed'||row.claim==='sending'||row.observation==='send_failed'||row.observation==='send_outcome_unknown'){
  const suffix=row.provider_http?' (HTTP '+row.provider_http+')':'';
  if(row.provider_code==='CONVERSATIONS_MSG_INVALID_EMAIL')return {category:'failed',reason:'HighLevel rejected invalid email'+suffix,action:'Check mailbox/alias and re-verify in ARMS. Never override invalid/suppressed status.'};
  if(row.claim==='sending'||row.observation==='send_outcome_unknown'||row.provider_code==='TRANSPORT_OUTCOME_UNKNOWN')return {category:'failed',reason:'Sending outcome unknown'+suffix,action:'Inspect provider history; never automatically resend an ambiguous attempt.'};
  return {category:'failed',reason:'Send failed'+suffix+(row.provider_code?' — '+row.provider_code:''),action:'Inspect ARMS transport/verification; retry only a proven non-accepted edition with separate approval.'};
 }
 if(row.unsubscribed||row.observation==='not_subscribed')return {category:'opted_out',reason:'Live newsletter opt-out',action:'Respect opt-out; no automatic resubscribe or send.'};
 if(row.registered===false||row.observation==='not_a_registered_fan')return {category:'not_registered',reason:'No current eligible fan registration',action:'Review registration; never add or send automatically.'};
 if(row.proof!=='built')return {category:'not_built',reason:row.proof==='failed'?'Saved proof failed':'No saved successful proof',action:'Inspect proof/image audit; rebuild only from frozen results, not scoring.'};
 if(row.observation==='missing_arms_contact')return {category:'missing',reason:'No matching ARMS contact',action:'Use the existing fan-contact repair job; verify the exact address before any send.'};
 if(row.observation==='blocked_newsletter_control'||row.observation==='blocked_unverified_sending_domain')return {category:'missing',reason:'Delivery approval or sending-domain gate blocked the edition',action:'Review the configured gate. Never bypass approval or domain verification.'};
 return {category:'missing',reason:row.observation?'Delivery status: '+row.observation:'Proof built but no delivery record',action:'Audit sender preflight, contact, and delivery records before any retry.'};
}
export type AuditOptOut={email:string;membership:string;school:string;at:string};
export function renderDeliveryAudit(day:string,rows:AuditRow[],optOuts:AuditOptOut[],previous:Array<{email:string;cadence:string;day:string;status:string}>,mode:'simulation'|'production'='simulation'){
 const classified=rows.map(row=>({...row,...classifyAudit(row)}));
 const counts={expected:rows.length,delivered:0,accepted_pending:0,failed:0,not_built:0,missing:0,opted_out:0,not_registered:0};
 for(const row of classified)counts[row.category]++;
 const problems=classified.filter(r=>!['delivered','opted_out'].includes(r.category));
 const prefix=mode==='simulation'?'[SIMULATION TEST] ':'';
 const subject=prefix+'YAT?STATS Newsletter Delivery Audit | '+day+' | '+(counts.failed+counts.not_built+counts.missing+counts.not_registered)+' issues / '+counts.accepted_pending+' unconfirmed';
 const table=(heads:string[],body:string[][])=>'<table border="1" cellpadding="5" cellspacing="0" style="border-collapse:collapse;width:100%;font-size:13px;border-color:#ddd"><thead><tr>'+heads.map(v=>'<th align="left">'+esc(v)+'</th>').join('')+'</tr></thead><tbody>'+body.map(r=>'<tr>'+r.map(v=>'<td valign="top">'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
 const summary=table(['Expected editions','Provider delivered','Accepted / unconfirmed','Failed','Not built','Missing / blocked','Opted out','Not registered'],[[...Object.values(counts)].map(String)]);
 const details=problems.length?table(['Recipient / membership','School','Edition','Proof','Status / reason','Suggested action'],problems.map(r=>[r.email+' — '+r.membership,r.school,(r.cadence==='daily'?'Digest':'Gazette')+' '+r.period,r.proof,r.reason,r.action])):'<p>No unresolved delivery issues in this reporting day.</p>';
 const roster=table(['Recipient','Membership','School','Edition','Result'],classified.map(r=>[r.email,r.membership,r.school,r.cadence==='daily'?'Digest':'Gazette',r.category.replaceAll('_',' ')]));
 const opts=optOuts.length?table(['Email','Membership','School','Preference updated (UTC)'],optOuts.map(o=>[o.email,o.membership,o.school,o.at])):'<p>None observed since the previous audit.</p>';
 const follow=previous.length?table(['Previous reporting day','Email','Edition','Latest provider status'],previous.map(r=>[r.day,r.email,r.cadence,r.status])):'<p>No earlier pending provider records checked.</p>';
 const html='<div style="font:15px Arial,sans-serif;max-width:920px;margin:auto;color:#222"><h1>'+esc(prefix+'Newsletter Delivery Audit')+'</h1><p>Reporting day: '+esc(day)+' · '+esc(new Date().toISOString())+'</p><p>Provider delivery is receiving-server acceptance, not proof of inbox placement. Accepted without a provider receipt is not delivered.</p>'+summary+'<h2>Exceptions and pending confirmations</h2>'+details+'<h2>New live opt-outs</h2><p>Actual preference update timestamps, not the historical simulation date.</p>'+opts+'<h2>Previous pending delivery rechecks</h2>'+follow+'<h2>All expected recipient editions</h2>'+roster+'<h2>Automated audit</h2><p>Checked saved proofs, delivery claims, current live registration/opt-outs and available provider email IDs. Rechecked unresolved provider receipts. No fan email was resent, no contact modified and no opt-out reversed.</p></div>';
 return {subject,html,counts};
}
type Fan={email:string;membership:string;school:string;unsubscribed:boolean;optout_at:string|null};
type Proof={email:string;cadence:string;date:string;status:string};
type Event={report_date:string;recipient_email:string;cadence:'daily'|'weekly';status:string;provider_http:number|null;provider_code:string|null;provider_email_id:string|null;provider_status:string|null};
export async function collectRehearsalAudit(qa:Pool,live:Pool,day:string,now=new Date()){
 const {rows:policy}=await qa.query<{email:string}>('SELECT email FROM public.rehearsal_email_recipient_policy WHERE approved ORDER BY email');
 const {rows:fans}=await live.query<Fan>(`SELECT lower(btrim(r.email)) AS email,CASE WHEN bool_or(r.is_superfan) THEN 'SuperFan' ELSE 'Fan' END AS membership,
 string_agg(DISTINCT r.home_school_name, '; ' ORDER BY r.home_school_name) AS school,
 COALESCE(bool_or(p.subscribed=false),false) AS unsubscribed,max(p.updated_at) FILTER (WHERE p.subscribed=false)::text AS optout_at
 FROM public.newsletter_recipients r LEFT JOIN public.alumni_newsletter_preferences p ON p.firebase_uid=r.firebase_uid
 WHERE COALESCE(btrim(r.email),'')<>'' GROUP BY lower(btrim(r.email))`);
 const {rows:[last]}=await qa.query<{created_at:string}>("SELECT max(created_at)::text AS created_at FROM public.newsletter_admin_audit_delivery WHERE report_date<$1::date AND status='queued'",[day]);
 const since=last?.created_at?Date.parse(last.created_at):now.getTime()-86400000;
 const optOuts=fans.filter(f=>f.unsubscribed&&f.optout_at&&Date.parse(f.optout_at)>since&&Date.parse(f.optout_at)<=now.getTime()).map(f=>({email:f.email,membership:f.membership,school:f.school||'',at:f.optout_at!}));
 const {rows:[proof]}=await qa.query<{summary:Proof[]}>('SELECT summary FROM public.rehearsal_fan_proof_runs WHERE report_date=$1::date ORDER BY created_at DESC LIMIT 1',[day]);
 const {rows:events}=await qa.query<Event>(`SELECT report_date::text,recipient_email,cadence,status,provider_http,provider_code,provider_email_id,provider_status
 FROM public.newsletter_delivery_audit_events WHERE report_date=$1::date OR (report_date BETWEEN $1::date-7 AND $1::date-1 AND provider_email_id IS NOT NULL
 AND COALESCE(provider_status,'unverified') NOT IN ('delivered','opened','read','clicked','failed','undelivered','opt_out'))
 ORDER BY report_date DESC,recipient_email,cadence`,[day]);
 const checks=events.filter(e=>e.provider_email_id).slice(0,96);
 const previous:Array<{email:string;cadence:string;day:string;status:string}>=[];
 // A bounded read-only check, not a second send. Current day is ordered first.
 for(let i=0;i<checks.length;i+=8){
  await Promise.all(checks.slice(i,i+8).map(async e=>{
   const status=await readProviderStatus(e.provider_email_id!,e.recipient_email);
   if(status!=='unverified'||!e.provider_status)e.provider_status=status;
   await qa.query('UPDATE public.newsletter_delivery_audit_events SET provider_status=$4,provider_checked_at=now() WHERE report_date=$1::date AND cadence=$2 AND recipient_email=$3',[e.report_date,e.cadence,e.recipient_email,e.provider_status]);
   if(e.report_date!==day)previous.push({email:e.recipient_email,cadence:e.cadence,day:e.report_date,status:e.provider_status||'unverified'});
  }));
 }
 const result:AuditRow[]=[];
 for(const period of newsletterPeriods(day)){
  const table=period.cadence==='daily'?'alumni_daily_email_delivery':'alumni_weekly_email_delivery';
  const {rows:claims}=await qa.query<{recipient_email:string;status:string}>(`SELECT recipient_email,status FROM public.${table} WHERE report_date=$1::date`,[period.date]);
  for(const {email} of policy){
   const fan=fans.find(f=>f.email===email);
   const p=Array.isArray(proof?.summary)?proof.summary.find(x=>x.email===email&&x.cadence===period.cadence&&x.date===period.date):undefined;
   const e=events.find(x=>x.report_date===day&&x.cadence===period.cadence&&x.recipient_email===email);
   const c=claims.find(x=>x.recipient_email===email);
   result.push({email,membership:fan?.membership||'Unknown',school:fan?.school||'',cadence:period.cadence,period:period.date,proof:p?.status||'missing',
    claim:c?.status||null,observation:e?.status||null,provider_http:e?.provider_http,provider_code:e?.provider_code,provider_status:e?.provider_status,registered:!!fan,unsubscribed:fan?.unsubscribed});
  }
 }
 return renderDeliveryAudit(day,result,optOuts,previous);
}
