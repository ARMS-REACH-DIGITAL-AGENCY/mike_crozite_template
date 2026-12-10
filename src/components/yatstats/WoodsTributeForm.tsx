'use client';
import {useEffect,useRef,useState} from 'react';
import {authHeaders} from '@/components/yatstats/StoryViewer';
import type {WoodsPlayer,WoodsOtherStatus} from '@/lib/woodsTribute';
const API='/api/woods-tribute';
const TYPES:Record<string,string>={mp4:'video/mp4',mov:'video/quicktime',webm:'video/webm',m4v:'video/x-m4v'};
type Signed={key:string;url:string;fields:Record<string,string>};
type Review={id:string;playerId:string|null;playerName:string;submittedAt:string;downloadUrl:string};
const FRAME='woods-tribute-upload-frame';
function openJoin(pid:string){
  const u=new URL(window.location.hostname==='hamilton.az.yatstats.com'?'/':'/5004',window.location.origin);
  u.searchParams.set('tribute','woods');
  // Preserve this tribute route and selected player through the existing JOIN drawer.
  const offer=new URL('https://hamilton.az.yatstats.com/?join=1&promo=SF5004&utm_source=flowcode&utm_medium=qr&utm_campaign=superfan6_2027_bracket&utm_content=hsid_5004');
  offer.searchParams.forEach((value,key)=>u.searchParams.set(key,value));
  if(pid)u.searchParams.set('playerId',pid);
  if(u.href!==window.location.href){window.location.assign(u.href);return;}
  document.body.classList.add('drawer-account-open','drawer-open');
  window.dispatchEvent(new CustomEvent('yat:acct-tab',{detail:'register'}));
}
export default function WoodsTributeForm({roster,initialPlayerId}:{roster:WoodsPlayer[];initialPlayerId:string}){
  const [pid,setPid]=useState(initialPlayerId),player=roster.find(p=>p.playerId===pid);
  const [otherName,setOtherName]=useState(''),[otherStatus,setOtherStatus]=useState<WoodsOtherStatus|''>('');
  const other=pid==='other',status=other?otherStatus:player?.status;
  const selection=()=>other?{playerId:'other',otherName:otherName.trim(),otherStatus}:{playerId:pid};
  const captureSelection=useRef<Record<string,unknown>>({});
  useEffect(()=>{try{const saved=sessionStorage.getItem('woods-other-draft');if(saved){const d=JSON.parse(saved);if(d.pid==='other'&&!initialPlayerId){setPid('other');setOtherName(d.name||'');setOtherStatus(d.status||'');}sessionStorage.removeItem('woods-other-draft');}}catch{}},[initialPlayerId]);
  const join=()=>{try{if(other)sessionStorage.setItem('woods-other-draft',JSON.stringify({pid,name:otherName,status:otherStatus}));}catch{}openJoin(other?'':pid);};
  const [consent,setConsent]=useState(false),[busy,setBusy]=useState(false);
  const [signed,setSigned]=useState<Signed|null>(null),[message,setMessage]=useState('');
  const [registered,setRegistered]=useState<boolean|null>(null),[canReview,setCanReview]=useState(false);
  const [reviews,setReviews]=useState<Review[]>([]),[reviewLoaded,setReviewLoaded]=useState(false);
  const form=useRef<HTMLFormElement>(null),file=useRef<HTMLInputElement>(null),started=useRef(false);
  const get=async(review=false)=>fetch(API+(review?'?review=1':''),{credentials:'include',headers:await authHeaders(),cache:'no-store'});
  useEffect(()=>{
    let active=true;
    const refresh=async()=>{try{const r=await get(),d=await r.json();if(active){setRegistered(r.ok?Boolean(d.registered):r.status===401?false:null);setCanReview(r.ok&&Boolean(d.canReview));if(!r.ok)setReviews([]);}}catch{if(active){setRegistered(null);setCanReview(false);setReviews([]);}}};
    void refresh();const events=['yat-auth-success','yat-sign-out','focus'];events.forEach(e=>window.addEventListener(e,refresh));
    return()=>{active=false;events.forEach(e=>window.removeEventListener(e,refresh));};
  },[]);
  const post=async(body:Record<string,unknown>)=>{
    const r=await fetch(API,{method:'POST',credentials:'include',headers:{'Content-Type':'application/json',...(await authHeaders())},body:JSON.stringify(body)});
    const d=await r.json().catch(()=>({}));if(r.status===401){setRegistered(false);join();throw Error('Create an account or sign in first.');}
    if(!r.ok)throw Error(d.error||'Please try again.');return d;
  };
  const choose=(record:boolean)=>{
    setMessage('');if(registered===false){join();return;}
    if(registered!==true){setMessage('Checking your account. Please try again.');return;}
    if(!player&&!other){setMessage('Select your Hamilton player profile first.');return;}
    if(other&&(otherName.trim().length<2||!otherStatus)){setMessage('Enter your name and select your status.');return;}
    if(!consent){setMessage('Please confirm permission to share your video with YAT?STATS.');return;}
    if(file.current){if(record)file.current.setAttribute('capture','user');else file.current.removeAttribute('capture');file.current.click();}
  };
  const pick=async()=>{
    const video=file.current?.files?.[0];if(!video||(!player&&!other))return;setBusy(true);setMessage('');
    try{const type=(video.type||TYPES[video.name.split('.').pop()?.toLowerCase()||'']||'').toLowerCase();
      if(!Object.values(TYPES).includes(type))throw Error('Choose an MP4, MOV, WebM or M4V video.');
      if(video.size<=0||video.size>500*1024*1024)throw Error('Choose a video under 500 MB.');
      captureSelection.current=selection();
      setSigned(await post({action:'sign',...captureSelection.current,consent,size:video.size,contentType:type}));
    }catch(e){setMessage((e as Error).message);setBusy(false);if(file.current)file.current.value='';}
  };
  useEffect(()=>{if(!signed||!form.current)return;started.current=true;form.current.submit();},[signed]);
  const uploaded=async()=>{
    if(!started.current||!signed)return;started.current=false;
    try{await post({action:'submit',...captureSelection.current,key:signed.key,consent:true});setMessage('Your video was received. Thank you for helping honor Coach Woods!');}
    catch(e){setMessage((e as Error).message);}
    finally{setBusy(false);setSigned(null);if(file.current)file.current.value='';}
  };
  const review=async()=>{try{const r=await get(true),d=await r.json();if(!r.ok)throw Error(d.error||'Unable to load submissions.');setReviews(d.submissions||[]);setReviewLoaded(true);}catch(e){setMessage((e as Error).message);}};
  return <div className="woods-tribute">
    <div className="woods-kicker">HAMILTON BASEBALL · ALUMNI TRIBUTE</div>
    <h1>Honoring Coach Woods</h1>
    <p>Record one selfie video answering all three interview questions.</p>
    <label htmlFor="woods-player">Find your player profile</label>
    <select id="woods-player" value={pid} disabled={busy} onChange={e=>{setPid(e.target.value);setMessage('');}}><option value="">Select your name</option>{roster.map(p=><option value={p.playerId} key={p.playerId}>{p.name}</option>)}<option value="other">Other — Enter Your Name</option></select>
    {other&&<><label htmlFor="woods-other-name">Your full name</label><input id="woods-other-name" className="woods-other-input" value={otherName} maxLength={120} disabled={busy} autoComplete="name" onChange={e=>setOtherName(e.target.value)} placeholder="First and last name"/><label htmlFor="woods-other-status">Your status</label><select id="woods-other-status" value={otherStatus} disabled={busy} onChange={e=>setOtherStatus(e.target.value as WoodsOtherStatus|'')}><option value="">Select your status</option><option value="ACTIVE">Active Alumni</option><option value="RETIRED">Retired Alumni</option><option value="COACH_OR_OTHER">Coach / Other</option></select></>}
    <div className="woods-question"><strong>Interview Question #1:</strong><p>In one word... define Coach Woods.</p></div>
    <div className="woods-question"><strong>Interview Question #2:</strong><p>Tell us how he may have played a part in you playing at the next-level after high school?</p></div>
    {status==='ACTIVE'&&<div className="woods-question"><strong>Interview Question #3 (Active Alumni)</strong><p>{"For the Hamilton fan base who may not know...  What's in store for the 2027 season coming up.... at the start of the season... Where ya'gonna be YAT?"}</p></div>}
    {status==='RETIRED'&&<div className="woods-question"><strong>Interview Question #3 (Retired Alumni)</strong><p>{"Here's your chance to tell the Hamilton Baseball Community what you've been up to all these years..."}<br/>Where YAT Now?<br/>(Business and/or Personal)</p></div>}
    {status==='COACH_OR_OTHER'&&<div className="woods-question"><strong>Interview Question #3</strong><p>Share a favorite memory of Coach Woods, or tell us what you are doing now.</p></div>}
    {!status&&<div className="woods-question"><strong>Interview Question #3</strong><p>Select your name or status above to display your third interview question.</p></div>}
    <label className="woods-consent"><input type="checkbox" checked={consent} disabled={busy} onChange={e=>setConsent(e.target.checked)}/> I confirm this is my video, or I have permission to submit it, and YAT?STATS may review and use it for the Coach Woods tribute.</label>
    <div className="woods-actions"><button type="button" disabled={busy} onClick={()=>choose(true)}>RECORD VIDEO</button><button type="button" disabled={busy} onClick={()=>choose(false)}>UPLOAD VIDEO</button></div>
    <form ref={form} action={signed?.url||'#'} method="post" encType="multipart/form-data" target={FRAME}>{signed&&Object.entries(signed.fields).map(([name,value])=><input key={name} type="hidden" name={name} value={value}/>)}<input type="file" name="file" hidden ref={file} accept="video/mp4,video/quicktime,video/webm,video/x-m4v,.mp4,.mov,.webm,.m4v" onChange={()=>void pick()}/></form>
    <iframe hidden title="Tribute video upload" name={FRAME} onLoad={()=>void uploaded()}/>
    <small>Record Video opens your device’s camera when supported. After recording, confirm the video on your device to submit it. Upload Video lets you select a video you already recorded. Free registration required. MP4, MOV, WebM or M4V; up to 500 MB. Videos are held privately for review.</small>
    {busy&&<p role="status">Uploading… Keep this page open.</p>}{message&&<p role="status">{message}</p>}
    {canReview&&<div className="woods-review"><button type="button" onClick={()=>void review()}>REVIEW TRIBUTE VIDEOS</button>{reviews.map(r=><p key={r.id}>{r.playerName}{!r.playerId?' (Other — needs review)':''} · {new Date(r.submittedAt).toLocaleString()} — <a href={r.downloadUrl} rel="noreferrer" target="_blank">Download video</a></p>)}{reviewLoaded&&!reviews.length&&<p>No submissions yet.</p>}</div>}
    <style jsx>{`.woods-tribute{max-width:680px;margin:0 auto;padding:16px 16px 90px;color:var(--fg);display:flex;flex-direction:column;gap:10px;font:400 13px/1.5 var(--yat-font-ui,Archivo,Arial,sans-serif)}.woods-kicker{color:#cfa344;font:800 11px/1.2 var(--yat-font-compact,'Barlow Condensed',sans-serif);letter-spacing:.06em}h1{font:900 24px/1.1 var(--yat-font-compact,'Barlow Condensed',sans-serif);margin:0;text-transform:uppercase}p{line-height:1.55;margin:0}select,.woods-other-input{font:inherit;width:100%;padding:12px;border-radius:8px;border:1px solid var(--line);background:var(--bg);color:inherit}.woods-question{border:1px solid var(--line);border-radius:8px;padding:12px;background:var(--card-bg,transparent)}.woods-question strong{display:block;margin-bottom:6px;font:800 15px/1.2 var(--yat-font-compact,'Barlow Condensed',sans-serif);text-transform:uppercase}.woods-question p{white-space:pre-wrap}.woods-consent{display:flex;gap:10px;align-items:flex-start;font-size:12px;line-height:1.5}.woods-consent input{width:18px;height:18px;flex-shrink:0}.woods-actions{display:flex;gap:10px;flex-wrap:wrap}button{border:0;border-radius:8px;padding:13px 18px;background:var(--fg);color:var(--bg);font:800 15px/1.1 var(--yat-font-compact,'Barlow Condensed',sans-serif);cursor:pointer}button:disabled{opacity:.55;cursor:not-allowed}small{color:var(--muted);line-height:1.4}.woods-review{border-top:1px solid var(--line);padding-top:16px;display:flex;flex-direction:column;gap:10px}@media(max-width:480px){.woods-actions button{flex:1 1 100%}}`}</style>
  </div>;
}
