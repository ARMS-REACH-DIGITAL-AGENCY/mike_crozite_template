// TEST ONLY mail bridge. No arbitrary address, subject, HTML or production write.
import { timingSafeEqual } from 'node:crypto';
import { Pool } from 'pg';
import { NextRequest,NextResponse } from 'next/server';
import { QA_ENDPOINT,LIVE_ENDPOINT,QA_BRANCH,SEASON,verifiedHost,validReportDay } from '@/lib/newsletter/rehearsalDeliveryGuard';
import { getGHLLocationId,lookupGHLContactByEmail } from '@/lib/gohighlevel';
import { sendDailyPilotEmailDetailed } from '@/lib/alumniEmailSender';
import { ADMIN_AUDIT_EMAIL,collectRehearsalAudit } from '@/lib/newsletterDeliveryAudit';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=120;
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
async function verifiedPool(connection:string,endpoint:string){
 const pool=new Pool({connectionString:verifiedHost(connection,endpoint),ssl:{rejectUnauthorized:false},max:2,connectionTimeoutMillis:5000});
 try{const {rows:[id]}=await pool.query("SELECT current_setting('neon.endpoint_id',true) AS endpoint");if(id?.endpoint!==endpoint)throw Error('wrong_database');return pool;}
 catch(e){await pool.end();throw e;}
}
export async function POST(request:NextRequest){
 const token=process.env.REHEARSAL_LIVE_FAN_TOKEN||'',expected='Bearer '+token,given=request.headers.get('authorization')||'';
 if(process.env.VERCEL_ENV!=='production'||token.length<32||Buffer.byteLength(given)!==Buffer.byteLength(expected)||!timingSafeEqual(Buffer.from(given),Buffer.from(expected)))return reply({ok:false,error:'unauthorized'},401);
 const body=await request.json().catch(()=>null);
 if(!body||Object.keys(body).sort().join(',')!=='day'||!validReportDay(body.day))return reply({ok:false,error:'invalid_request'},400);
 const day:string=body.day;
 if(!process.env.REHEARSAL_DATABASE_URL||!(process.env.PLAYERS_DATABASE_URL||process.env.DATABASE_URL)||!process.env.GHL_API_KEY||getGHLLocationId()!=='8eYj1Uj7Ugt0PDUGHblx'||process.env.YATSTATS_SENDING_DOMAIN_VERIFIED!=='true')return reply({ok:false,error:'audit_sender_not_configured'},503);
 let qa:Pool|undefined,live:Pool|undefined;
 try{
  qa=await verifiedPool(process.env.REHEARSAL_DATABASE_URL,QA_ENDPOINT);
  live=await verifiedPool((process.env.PLAYERS_DATABASE_URL||process.env.DATABASE_URL)!,LIVE_ENDPOINT);
  const {rows:[cp]}=await qa.query("SELECT report_date::text,phase,branch_id,evidence->'audit'->>'status' AS audit_status,effective_at::text FROM public.bracket_rehearsal_days WHERE season_key=$1 ORDER BY report_date DESC LIMIT 1",[SEASON]);
  if(cp?.report_date!==day||cp.phase!=='awaiting_review'||cp.branch_id!==QA_BRANCH||cp.audit_status!=='passed'||Date.parse(cp.effective_at)!==Date.parse(day+'T11:00:00Z')+86400000)return reply({ok:false,error:'not_latest_audited_qa_day'},409);
  const {rows:[counts]}=await qa.query<{approved:number;excluded:number}>("SELECT count(*) FILTER(WHERE approved)::int AS approved,count(*) FILTER(WHERE NOT approved)::int AS excluded FROM public.rehearsal_email_recipient_policy");
  if(counts?.approved!==16||counts.excluded!==23)return reply({ok:false,error:'recipient_approval_count_changed'},503);
  const {rows:[prior]}=await qa.query('SELECT status FROM public.newsletter_admin_audit_delivery WHERE report_date=$1::date',[day]);
  if(prior)return reply({ok:prior.status==='queued',status:prior.status==='queued'?'previously_queued':'blocked_prior_attempt'},prior.status==='queued'?200:409);
  // Read current production registration/preference data only. No writes to live.
  const report=await collectRehearsalAudit(qa,live,day);
  const contact=await lookupGHLContactByEmail(ADMIN_AUDIT_EMAIL);
  if(!contact)return reply({ok:false,error:'administrator_contact_missing'},503);
  const claim=await qa.query("INSERT INTO public.newsletter_admin_audit_delivery(report_date,status) VALUES($1::date,'sending') ON CONFLICT DO NOTHING RETURNING report_date",[day]);
  if(!claim.rowCount)return reply({ok:false,error:'audit_already_claimed'},409);
  const receipt=await sendDailyPilotEmailDetailed(contact,report.subject,report.html);
  const status=receipt.outcome==='accepted'?'queued':receipt.outcome==='unknown'?'unknown':'failed';
  await qa.query('UPDATE public.newsletter_admin_audit_delivery SET status=$2,provider_email_id=$3,detail=$4,updated_at=now() WHERE report_date=$1::date',[day,status,receipt.emailMessageId||null,receipt.code||null]);
  return reply({ok:status==='queued',status,counts:report.counts},status==='queued'?200:503);
 }catch{console.error('[rehearsal-newsletter-audit] audit unavailable');return reply({ok:false,error:'audit_unavailable'},503);}
 finally{await qa?.end();await live?.end();}
}
