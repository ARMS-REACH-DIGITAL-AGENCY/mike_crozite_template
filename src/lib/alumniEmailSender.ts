/** Personalized YAT?STATS reports from the authenticated subdomain.
 * Keep the existing boolean transport for callers that do not collect audit details.
 * Never retry a POST: an unknown outcome may already have been accepted. */
export type EmailSendReceipt = {
  outcome: 'accepted' | 'rejected' | 'unknown';
  httpStatus?: number;
  code?: string;
  emailMessageId?: string;
};
export function safeProviderCode(value: unknown): string | undefined {
  return typeof value==='string' && /^[A-Z][A-Z0-9_]{2,95}$/.test(value) ? value : undefined;
}
export function safeEmailMessageId(value: unknown): string | undefined {
  return typeof value==='string' && /^[A-Za-z0-9_-]{5,128}$/.test(value) ? value : undefined;
}
export async function sendDailyPilotEmailDetailed(contactId:string,subject:string,html:string,options?:{format:'html'|'text';text:string}):Promise<EmailSendReceipt>{
 const key=process.env.GHL_API_KEY;
 if(!key) return {outcome:'rejected',code:'MISSING_GHL_API_KEY'};
 try{
  const response=await fetch('https://services.leadconnectorhq.com/conversations/messages',{
   method:'POST',
   headers:{'Content-Type':'application/json',Accept:'application/json',Authorization:'Bearer '+key,Version:'2021-04-15'},
   body:JSON.stringify({type:'Email',contactId,subject,
    ...(options?.format==='text'?{message:options.text}:{html}),
    emailFrom:'YAT?STATS Daily <daily@yatstats.com>'}),
   signal:AbortSignal.timeout(20000),
  });
  // A successful response is acceptance even if its optional JSON receipt is absent.
  const body=await response.json().catch(()=>null);
  if(response.ok)return {outcome:'accepted',httpStatus:response.status,emailMessageId:safeEmailMessageId(body?.emailMessageId)};
  const code=safeProviderCode(body?.canonicalCode);
  console.error('[fan-daily-pilot] ARMS email rejected',response.status,code||'UNCLASSIFIED');
  // A timeout or server-side error is ambiguous, not a safe resend.
  return {outcome:response.status===408||response.status>=500?'unknown':'rejected',httpStatus:response.status,code};
 }catch{
  console.error('[fan-daily-pilot] ARMS email outcome unknown');
  return {outcome:'unknown',code:'TRANSPORT_OUTCOME_UNKNOWN'};
 }
}
export async function sendDailyPilotEmail(contactId:string,subject:string,html:string,options?:{format:'html'|'text';text:string}):Promise<boolean>{
 return (await sendDailyPilotEmailDetailed(contactId,subject,html,options)).outcome==='accepted';
}
