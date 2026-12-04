import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyAudit,renderDeliveryAudit,readProviderStatus,type AuditRow } from './newsletterDeliveryAudit';
const row:AuditRow={email:'fan@example.invalid',membership:'SuperFan',school:'Example',cadence:'daily',period:'2026-07-13',proof:'built',claim:'queued',observation:'queued'};
test('acceptance alone never counts as delivery; provider confirmation does',()=>{
 assert.equal(classifyAudit(row).category,'accepted_pending');
 assert.equal(classifyAudit({...row,provider_status:'delivered'}).category,'delivered');
 assert.equal(classifyAudit({...row,provider_status:'undelivered'}).category,'failed');
});
test('invalid email, missing proof, missing claim and opt-out are distinct and never trigger blind retry',()=>{
 const failed={...row,claim:'failed',observation:'send_failed',provider_http:400,provider_code:'CONVERSATIONS_MSG_INVALID_EMAIL'};
 assert.match(classifyAudit(failed).reason,/invalid email.*400/);
 assert.match(classifyAudit(failed).action,/re-verify/);
 assert.equal(classifyAudit({...row,claim:null,observation:null,proof:'missing'}).category,'not_built');
 assert.equal(classifyAudit({...row,claim:null,observation:null}).category,'missing');
 assert.equal(classifyAudit({...row,claim:null,observation:null,unsubscribed:true}).category,'opted_out');
 assert.equal(classifyAudit({...row,claim:'sending',observation:null}).category,'failed');
});
test('audit reports real supplied rows only, escapes user content and keeps simulation label',()=>{
 const report=renderDeliveryAudit('2026-07-13',[row,{...row,email:'another@example.invalid',school:'<script>',claim:'failed',observation:'send_failed'}],[],[]);
 assert.equal(report.counts.expected,2);assert.equal(report.counts.accepted_pending,1);assert.equal(report.counts.failed,1);
 assert.match(report.subject,/^\[SIMULATION TEST\]/);assert.match(report.html,/&lt;script&gt;/);assert.doesNotMatch(report.html,/<script>/);
});
test('exact email provider receipt must match outbound email, location and id',async()=>{
 const id='abc12345',email=row.email;
 const base={id,locationId:'8eYj1Uj7Ugt0PDUGHblx',direction:'outbound',to:[email],status:'delivered'};
 const stub=(value:unknown):typeof fetch=>async()=>new Response(JSON.stringify({emailMessage:value}),{status:200});
 assert.equal(await readProviderStatus(id,email,'test-key',stub(base)),'delivered');
 assert.equal(await readProviderStatus(id,email,'test-key',async()=>new Response(JSON.stringify(base),{status:200})),'delivered');
 for(const invalid of [{...base,to:['other@example.invalid']},{...base,direction:'inbound'},{...base,id:'anotherid'},{...base,locationId:'wrong'}]){
  assert.equal(await readProviderStatus(id,email,'test-key',stub(invalid)),'unverified');
 }
 assert.equal(await readProviderStatus(id,email,'test-key',async()=>new Response('',{status:429})),'unverified');
});
