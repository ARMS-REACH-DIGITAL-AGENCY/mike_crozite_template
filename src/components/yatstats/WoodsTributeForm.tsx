'use client';
import {useEffect,useRef,useState} from 'react';
import ContributeSearch from '@/components/yatstats/ContributeSearch';
import {authHeaders} from '@/components/yatstats/StoryViewer';
import type {WoodsPlayer,WoodsOtherStatus} from '@/lib/woodsTribute';
const API='/api/woods-tribute';
const TYPES:Record<string,string>={mp4:'video/mp4',mov:'video/quicktime',webm:'video/webm',m4v:'video/x-m4v'};
type UploadSession={key:string;token:string;chunkBytes:number};
type Review={id:string;playerId:string|null;playerName:string;submittedAt:string;downloadUrl:string};
const pause=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms));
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
  const [pid,setPid]=useState(initialPlayerId),[player,setPlayer]=useState<WoodsPlayer|undefined>(roster.find(p=>p.playerId===initialPlayerId));
  const [finding,setFinding]=useState(false);
  const lookupSequence=useRef(0);
  const [otherName,setOtherName]=useState(''),[otherStatus,setOtherStatus]=useState<WoodsOtherStatus|''>('');
  const other=pid==='other',status=other?otherStatus:player?.status;
  const selection=()=>other?{playerId:'other',otherName:otherName.trim(),otherStatus}:{playerId:player?.lookupId||pid,schoolId:player?.schoolId};
  useEffect(()=>{try{const saved=sessionStorage.getItem('woods-other-draft');if(saved){const d=JSON.parse(saved);if(d.pid==='other'&&!initialPlayerId){setPid('other');setOtherName(d.name||'');setOtherStatus(d.status||'');}sessionStorage.removeItem('woods-other-draft');}}catch{}},[initialPlayerId]);
  const join=()=>{try{if(other)sessionStorage.setItem('woods-other-draft',JSON.stringify({pid,name:otherName,status:otherStatus}));}catch{}openJoin(other?'':pid);};
  const [consent,setConsent]=useState(false),[busy,setBusy]=useState(false);
  const [message,setMessage]=useState(''),[progress,setProgress]=useState(0),[phase,setPhase]=useState('');
  const [successful,setSuccessful]=useState(false);
  const [registered,setRegistered]=useState<boolean|null>(null),[canReview,setCanReview]=useState(false);
  const [reviews,setReviews]=useState<Review[]>([]),[reviewLoaded,setReviewLoaded]=useState(false);
  const file=useRef<HTMLInputElement>(null),pending=useRef<{video:File;selection:Record<string,unknown>;session?:UploadSession;next:number}|null>(null);
  const uploadLock=useRef(false);
  useEffect(()=>{if(!busy)return;const guard=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',guard);return()=>window.removeEventListener('beforeunload',guard);},[busy]);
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
  const selectPlayer=async(p:{playerId:string;schoolId?:string})=>{
    if(uploadLock.current)return;
    const request=++lookupSequence.current;setFinding(true);setPlayer(undefined);setPid('');setMessage('');
    try{const params=new URLSearchParams({playerId:p.playerId});if(p.schoolId)params.set('schoolId',p.schoolId);
      const r=await fetch(API+'?'+params,{cache:'no-store'});const d=await r.json();if(request!==lookupSequence.current)return;
      if(!r.ok||!d.player)throw Error(d.error||'Player profile not found.');setPlayer(d.player);setPid(d.player.playerId);
    }catch(e){if(request===lookupSequence.current)setMessage(e instanceof Error?e.message:'Player lookup failed. Please retry.');}
    finally{if(request===lookupSequence.current)setFinding(false);}
  };
  const choose=(record:boolean)=>{
    if(uploadLock.current||finding)return;
    setSuccessful(false);
    setMessage('');if(registered===false){join();return;}
    if(registered!==true){setMessage('Checking your account. Please try again.');return;}
    if(!player&&!other){setMessage('Select a player profile first.');return;}
    if(other&&(otherName.trim().length<2||!otherStatus)){setMessage('Enter your name and select your status.');return;}
    if(!consent){setMessage('Please confirm permission to share your video with YAT?STATS.');return;}
    if(file.current){if(record)file.current.setAttribute('capture','user');else file.current.removeAttribute('capture');file.current.click();}
  };
  const retryable=async<T,>(fn:()=>Promise<T>):Promise<T>=>{
    let error:unknown;
    for(let attempt=0;attempt<3;attempt++){
      try{return await fn();}catch(e){error=e;if(attempt<2)await pause(800*(attempt+1));}
    }
    throw error;
  };
  const runUpload=async()=>{
    const job=pending.current;if(!job||uploadLock.current)return;
    uploadLock.current=true;setBusy(true);setMessage('');setSuccessful(false);
    try{
      const video=job.video;
      const type=(video.type||TYPES[video.name.split('.').pop()?.toLowerCase()||'']||'').toLowerCase();
      if(!Object.values(TYPES).includes(type))throw Error('Choose an MP4, MOV, WebM or M4V video.');
      if(video.size<=0||video.size>500*1024*1024)throw Error('Choose a video under 500 MB.');
      if(!job.session){
        setPhase('Preparing secure upload');setProgress(0);
        job.session=await post({action:'begin',...job.selection,consent:true,size:video.size,contentType:type}) as UploadSession;
      }
      const session=job.session;
      if(!session.token||!session.key||!Number.isSafeInteger(session.chunkBytes)||session.chunkBytes<=0||session.chunkBytes>3*1024*1024)throw Error('Invalid upload session. Please select the video again.');
      const count=Math.ceil(video.size/session.chunkBytes);
      setPhase('Uploading your video');
      for(let index=job.next;index<count;index++){
        const end=Math.min(video.size,(index+1)*session.chunkBytes);
        const chunk=video.slice(index*session.chunkBytes,end);
        await retryable(async()=>{
          const r=await fetch(API,{method:'POST',credentials:'include',headers:{...(await authHeaders()),'Content-Type':'application/octet-stream','x-woods-upload':session.token,'x-woods-index':String(index)},body:chunk,signal:AbortSignal.timeout(90000)});
          const d=await r.json().catch(()=>({}));
          if(!r.ok||!d.ok)throw Error(d.error||'Video transfer interrupted.');
        });
        job.next=index+1;setProgress(Math.min(99,Math.floor(end/video.size*100)));
      }
      setPhase('Verifying and saving your video');
      const result=await retryable(()=>post({action:'finish',...job.selection,key:session.key,token:session.token,consent:true}));
      if(!result.submitted)throw Error('The server did not confirm your video.');
      setProgress(100);setSuccessful(true);setMessage('YOUR VIDEO WAS RECEIVED. Thank you for helping honor Coach Woods!');pending.current=null;
      if(file.current)file.current.value='';
    }catch(e){
      const reason=e instanceof Error?e.message:String(e);
      setMessage('Upload interrupted. Your video is still selected. Tap RETRY UPLOAD. '+reason);
    }finally{uploadLock.current=false;setBusy(false);}
  };
  const pick=async()=>{
    const video=file.current?.files?.[0];if(!video||(!player&&!other)||uploadLock.current)return;
    if(pending.current?.session){try{await post({action:'abort',token:pending.current.session.token});}catch{}}
    pending.current={video,selection:selection(),next:0};
    setProgress(0);await runUpload();
  };
  const review=async()=>{try{const r=await get(true),d=await r.json();if(!r.ok)throw Error(d.error||'Unable to load submissions.');setReviews(d.submissions||[]);setReviewLoaded(true);}catch(e){setMessage((e as Error).message);}};
  return <div className="woods-tribute">
    <div className="woods-kicker">HAMILTON BASEBALL · ALUMNI TRIBUTE</div>
    <h1>Honoring Coach Woods</h1>
    <p>Record one selfie video answering all three interview questions.</p>
    <strong className="woods-find">FIND YOUR PLAYER PROFILE</strong>
    {player?<div className="woods-selected"><i className="ri-user-line" aria-hidden="true"/><span><strong>{player.name}</strong><small>{player.schoolName||'YAT?STATS'} · {player.status}</small></span><button type="button" disabled={busy} onClick={()=>{++lookupSequence.current;setPlayer(undefined);setPid('');setMessage('');}}>CHANGE</button></div>:!other&&<div inert={busy}><ContributeSearch mode="player" playerOnly onPlayer={p=>void selectPlayer(p)}/></div>}
    {finding&&<p role="status">Finding player profile…</p>}
    {!player&&<button type="button" className="woods-other-link" disabled={busy} onClick={()=>{++lookupSequence.current;setFinding(false);setPlayer(undefined);setPid(other?'':'other');setMessage('');}}>{other?'BACK TO PLAYER SEARCH':'OTHER — ENTER YOUR NAME'}</button>}
    {other&&<><label htmlFor="woods-other-name">Your full name</label><input id="woods-other-name" className="woods-other-input" value={otherName} maxLength={120} disabled={busy} autoComplete="name" onChange={e=>setOtherName(e.target.value)} placeholder="First and last name"/><label htmlFor="woods-other-status">Your status</label><select id="woods-other-status" value={otherStatus} disabled={busy} onChange={e=>setOtherStatus(e.target.value as WoodsOtherStatus|'')}><option value="">Select your status</option><option value="ACTIVE">Active Alumni</option><option value="RETIRED">Retired Alumni</option><option value="COACH_OR_OTHER">Coach / Other</option></select></>}
    <div className="woods-question"><strong>Interview Question #1:</strong><p>In one word... define Coach Woods.</p></div>
    <div className="woods-question"><strong>Interview Question #2:</strong><p>Tell us how he may have played a part in you playing at the next-level after high school?</p></div>
    {status==='ACTIVE'&&<div className="woods-question"><strong>Interview Question #3 (Active Alumni)</strong><p>{"For the Hamilton fan base who may not know...  What's in store for the 2027 season coming up.... at the start of the season... Where ya'gonna be YAT?"}</p></div>}
    {status==='RETIRED'&&<div className="woods-question"><strong>Interview Question #3 (Retired Alumni)</strong><p>{"Here's your chance to tell the Hamilton Baseball Community what you've been up to all these years..."}<br/>Where YAT Now?<br/>(Business and/or Personal)</p></div>}
    {status==='COACH_OR_OTHER'&&<div className="woods-question"><strong>Interview Question #3</strong><p>Share a favorite memory of Coach Woods, or tell us what you are doing now.</p></div>}
    {!status&&<div className="woods-question"><strong>Interview Question #3</strong><p>Select your name or status above to display your third interview question.</p></div>}
    <label className="woods-consent"><input type="checkbox" checked={consent} disabled={busy} onChange={e=>setConsent(e.target.checked)}/> I confirm this is my video, or I have permission to submit it, and YAT?STATS may review and use it for the Coach Woods tribute.</label>
    <div className="woods-actions"><button type="button" disabled={busy||finding} onClick={()=>choose(true)}>RECORD VIDEO</button><button type="button" disabled={busy||finding} onClick={()=>choose(false)}>UPLOAD VIDEO</button></div>
    <input type="file" hidden ref={file} accept="video/mp4,video/quicktime,video/webm,video/x-m4v,.mp4,.mov,.webm,.m4v" onChange={()=>void pick()}/>
    {busy&&<div className="woods-progress" role="status" aria-live="polite"><span className="woods-spinner" aria-hidden="true"/><strong>DO NOT CLOSE THIS PAGE</strong><span>{phase} · {progress}%</span><progress max={100} value={progress} aria-label="Video upload progress"/><small>Keep this page open until you see the confirmation.</small></div>}
    {!busy&&pending.current&&<button type="button" onClick={()=>void runUpload()}>RETRY UPLOAD</button>}
    <small>Record Video opens your device’s camera when supported. After recording, confirm the video on your device to submit it. Upload Video lets you select a video you already recorded. Free registration required. MP4, MOV, WebM or M4V; up to 500 MB. Videos are held privately for review.</small>
    {message&&<p className={successful?"woods-success":"woods-message"} role="status">{message}</p>}
    {canReview&&<div className="woods-review"><button type="button" onClick={()=>void review()}>REVIEW TRIBUTE VIDEOS</button>{reviews.map(r=><p key={r.id}>{r.playerName}{!r.playerId?' (Other — needs review)':''} · {new Date(r.submittedAt).toLocaleString()} — <a href={r.downloadUrl} rel="noreferrer" target="_blank">Download video</a></p>)}{reviewLoaded&&!reviews.length&&<p>No submissions yet.</p>}</div>}
    <style jsx>{`.woods-tribute{max-width:680px;margin:0 auto;padding:16px 16px 90px;color:var(--fg);display:flex;flex-direction:column;gap:10px;font:400 13px/1.5 var(--yat-font-ui,Archivo,Arial,sans-serif)}.woods-kicker{color:#cfa344;font:800 11px/1.2 var(--yat-font-compact,'Barlow Condensed',sans-serif);letter-spacing:.06em}h1{font:900 24px/1.1 var(--yat-font-compact,'Barlow Condensed',sans-serif);margin:0;text-transform:uppercase}p{line-height:1.55;margin:0}select,.woods-other-input{font:inherit;width:100%;padding:12px;border-radius:8px;border:1px solid var(--line);background:var(--bg);color:inherit}.woods-question{border:1px solid var(--line);border-radius:8px;padding:12px;background:var(--card-bg,transparent)}.woods-question strong{display:block;margin-bottom:6px;font:800 15px/1.2 var(--yat-font-compact,'Barlow Condensed',sans-serif);text-transform:uppercase}.woods-question p{white-space:pre-wrap}.woods-consent{display:flex;gap:10px;align-items:flex-start;font-size:12px;line-height:1.5}.woods-consent input{width:18px;height:18px;flex-shrink:0}.woods-actions{display:flex;gap:10px;flex-wrap:wrap}button{border:0;border-radius:8px;padding:13px 18px;background:var(--fg);color:var(--bg);font:800 15px/1.1 var(--yat-font-compact,'Barlow Condensed',sans-serif);cursor:pointer}button:disabled{opacity:.55;cursor:not-allowed}small{color:var(--muted);line-height:1.4}.woods-find{font:800 15px var(--yat-font-compact)}.woods-selected{display:flex;align-items:center;gap:10px;border:1px solid var(--line);border-radius:8px;padding:10px}.woods-selected span{display:flex;flex:1;flex-direction:column}.woods-other-link{background:none;color:inherit;border:1px solid var(--line)}.woods-progress{display:flex;flex-direction:column;align-items:center;gap:10px;background:#ffcf56;color:#171717;padding:20px 12px;border-radius:10px;text-align:center;position:sticky;bottom:90px;z-index:4}.woods-progress strong{font:900 24px/1.1 var(--yat-font-compact,'Barlow Condensed',sans-serif)}.woods-progress small{color:#171717;font-weight:700}.woods-progress progress{width:100%;height:18px;accent-color:#242424}.woods-spinner{width:34px;height:34px;border:4px solid rgba(0,0,0,.22);border-top-color:#171717;border-radius:50%;animation:woods-spin .8s linear infinite}@keyframes woods-spin{to{transform:rotate(360deg)}}@media(prefers-reduced-motion:reduce){.woods-spinner{animation:none}}.woods-success{background:#1b703b;color:white;padding:14px;font-weight:800;border-radius:8px}.woods-message{border:1px solid var(--line);padding:12px;border-radius:8px;font-weight:700}.woods-review{border-top:1px solid var(--line);padding-top:16px;display:flex;flex-direction:column;gap:10px}@media(max-width:480px){.woods-actions button{flex:1 1 100%}}`}</style>
  </div>;
}
