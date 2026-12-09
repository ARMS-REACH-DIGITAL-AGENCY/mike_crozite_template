'use client';
import { useEffect, useRef, useState } from 'react';
import { prepareSponsorImage } from '@/lib/prepareSponsorImage';
import { auth } from '@/lib/firebase';
import ContributeSearch from './ContributeSearch';
import SponsorArtworkFace from './SponsorArtworkFace';
import SponsorFlipCard from './SponsorFlipCard';
import type { ContributeSchool } from '@/lib/contribute';
import type { SponsorFlipCard as Sponsor, SponsorSection } from '@/lib/sponsorFlipCards';
import {CREATOR_PLATFORMS,CREATOR_LABELS,creatorAccountUrl,type CreatorAccounts} from '@/lib/sponsorCreator';
import { blankDesign, type FaceDesign, type Placement, type SponsorDesign, SPONSOR_SECTIONS } from '@/lib/sponsorCardDesign';

type Entry={id:string;name:string;mlb:boolean};
type Existing={id:string;name:string;message:string;destination:string;frontImage:string;backImage:string;school:ContributeSchool|null;mlb?:Sponsor['mlb'];mlbTeamId:number|null;assignments:{hsid:string|null;gallery:SponsorSection;placement:Placement}[];design?:SponsorDesign;creator?:CreatorAccounts};
const labels={active:'Active Alumni',alltime:'All-Time Alumni',current:'2027 Current Team'};
const defaults={active:'MLB mascot',alltime:'No Errors Sports',current:'PCMP / AW Sales'};
const textFields=[['name','First name / first line'],['lastName','Last name / second line'],['secondary','Team / business name'],['description','Organization / affiliation'],['chip1','Position / status'],['chip2','Level'],['chip3','Class year / other chip'],['heading','Next game / event heading'],['eventDate','Next game / event date'],['message','Opponent / event details'],['eventTime','Time / time zone'],['cta','Flip / CTA button text'],['designation','Partner designation']] as const;
const controls=[['imageX','Image horizontal',0,100],['imageY','Image vertical',0,100],['zoom','Image zoom',100,200],['leftX','Left text horizontal',-30,30],['leftY','Left text vertical',-30,30],['rightX','Right text horizontal',-30,30],['rightY','Right text vertical',-30,30]] as const;

async function call(path:string,body?:FormData) {
  await auth.authStateReady?.();
  const token=await auth.currentUser?.getIdToken().catch(()=> '');
  const res=await fetch('/api/contribute/sponsor-demo'+path,{method:body?'POST':'GET',credentials:'include',cache:'no-store',headers:token?{'x-firebase-token':token}:{},body});
  const data=await res.json();
  if(!res.ok||data.allowed===false)throw Error(data.error||'Administrator permission required.');
  return data;
}
function useFileUrl(file:File|null,original:string) {
  const [url,setUrl]=useState('');
  useEffect(()=>{if(!file){setUrl('');return;}const next=URL.createObjectURL(file);setUrl(next);return()=>URL.revokeObjectURL(next);},[file]);
  return file?url:original;
}
export default function SponsorDemoForm({hsid,schoolName}:{hsid:string;schoolName:string}) {
  const [mode,setMode]=useState<'create'|'edit'>('create');
  const [school,setSchool]=useState<ContributeSchool|null>({hsid,name:schoolName});
  const [existing,setExisting]=useState<Existing|null>(null);
  const [query,setQuery]=useState('');
  const [results,setResults]=useState<Entry[]>([]);
  const [name,setName]=useState('');
  const [message,setMessage]=useState('');
  const [destination,setDestination]=useState('');
  const [isCreator,setIsCreator]=useState(false);
  const [creator,setCreator]=useState<CreatorAccounts>({});
  const [assignments,setAssignments]=useState<Partial<Record<SponsorSection,Placement>>>({});
  const [design,setDesign]=useState<SponsorDesign>(blankDesign);
  const [side,setSide]=useState<'front'|'back'>('front');
  const [front,setFront]=useState<File|null>(null);
  const [back,setBack]=useState<File|null>(null);
  const [originalFront,setOriginalFront]=useState('');
  const [originalBack,setOriginalBack]=useState('');
  const [canPublish,setCanPublish]=useState(false);
  const [busy,setBusy]=useState(false);
  const uploadVersion=useRef({front:0,back:0});
  const [uploadState,setUploadState]=useState<{front:string;back:string}>({front:'',back:''});
  const [uploadError,setUploadError]=useState<{front:string;back:string}>({front:'',back:''});
  const baseline=useRef('');
  const [notice,setNotice]=useState<{text:string;error:boolean}|null>(null);
  const frontUrl=useFileUrl(front,originalFront),backUrl=useFileUrl(back,originalBack);
  const isMlb=Boolean(existing?.mlbTeamId);
  const dirty=()=>setNotice(null);
  const clearUploads=()=>{uploadVersion.current.front++;uploadVersion.current.back++;setUploadState({front:'',back:''});setUploadError({front:'',back:''});};
  const metadata=()=>JSON.stringify({school:school?.hsid,name,message,destination,assignments,design,creator:isCreator?creator:null});
  const imageOnly=Boolean(existing&&(front||back)&&metadata()===baseline.current);
  const fail=(error:unknown)=>setNotice({error:true,text:error instanceof Error?error.message:String(error)});
  useEffect(()=>{let live=true;call('').then(data=>{if(live)setCanPublish(Boolean(data.canPublish));}).catch(()=>{});return()=>{live=false;};},[]);
  useEffect(()=>{
    if(mode!=='edit')return;
    let live=true;const timer=window.setTimeout(()=>{call('?q='+encodeURIComponent(query)).then(data=>{if(live){setResults(data.sponsors||[]);setCanPublish(Boolean(data.canPublish));}}).catch(error=>{if(live)fail(error);});},200);
    return()=>{live=false;window.clearTimeout(timer);};
  },[query,mode]);
  function reset(next:'create'|'edit'){
    clearUploads();baseline.current='';setMode(next);setExisting(null);setSchool({hsid,name:schoolName});setName('');setMessage('');setDestination('');setIsCreator(false);setCreator({});setAssignments({});setDesign(blankDesign());setOriginalFront('');setOriginalBack('');setFront(null);setBack(null);setSide('front');dirty();
  }
  function chooseSchool(s:ContributeSchool|null){
    setSchool(s);const next:Partial<Record<SponsorSection,Placement>>={};
    for(const a of existing?.assignments||[])if(a.hsid===s?.hsid)next[a.gallery]=a.placement;
    setAssignments(next);dirty();
  }
  async function load(id:string){
    clearUploads();setBusy(true);dirty();
    try{
      const data=await call('?id='+encodeURIComponent(id));const sp=data.sponsor as Existing;
      setExisting(sp);setSchool(sp.school||{hsid,name:schoolName});setName(sp.name);setMessage(sp.message);setDestination(sp.destination);setIsCreator(Boolean(sp.creator));setCreator(sp.creator||{});
      setOriginalFront(sp.frontImage);setOriginalBack(sp.backImage);setFront(null);setBack(null);setDesign(sp.design||blankDesign());
      const next:Partial<Record<SponsorSection,Placement>>={};for(const a of sp.assignments)if(a.hsid===(sp.school?.hsid||hsid))next[a.gallery]=a.placement;
      setAssignments(next);setSide('front');setCanPublish(Boolean(data.canPublish));
      baseline.current=JSON.stringify({school:sp.school?.hsid||hsid,name:sp.name,message:sp.message,destination:sp.destination,assignments:next,design:sp.design||blankDesign(),creator:sp.creator||null});
    }catch(error){fail(error);}finally{setBusy(false);}
  }
  async function chooseFile(which:'front'|'back',file:File|null){
    const version=++uploadVersion.current[which];
    dirty();setUploadError(old=>({...old,[which]:''}));
    if(which==='front')setFront(null);else setBack(null);
    if(!file){setUploadState(old=>({...old,[which]:''}));return;}
    setUploadState(old=>({...old,[which]:'Preparing '+file.name}));
    try{
      const prepared=await prepareSponsorImage(file);
      if(uploadVersion.current[which]!==version)return;
      if(which==='front')setFront(prepared);else setBack(prepared);
      setUploadState(old=>({...old,[which]:'New image selected: '+file.name}));
    }catch(error){
      if(uploadVersion.current[which]!==version)return;
      setUploadState(old=>({...old,[which]:''}));
      setUploadError(old=>({...old,[which]:error instanceof Error?error.message:'Image could not be prepared.'}));
    }
  }
  const preparing=Object.values(uploadState).some(s=>s.startsWith('Preparing '));
  const uploadBlocked=preparing||Boolean(uploadError.front||uploadError.back);
  function changeFace<K extends keyof FaceDesign>(key:K,value:FaceDesign[K]){
    dirty();setDesign(old=>({...old,[side]:{...old[side],[key]:value}}));
  }
  async function publish(){
    if(!valid||!canPublish||!school||busy)return;
    setBusy(true);
    try{
      const data=new FormData();data.set('action',isMlb?'edit-mlb-image':imageOnly?'edit-artwork':existing?'edit':'create');
      data.set('id',existing?.id||'');data.set('hsid',school.hsid);data.set('name',name);data.set('message',message);data.set('destination',destination);
      data.set('assignments',JSON.stringify(assignments));data.set('design',JSON.stringify(design));data.set('creator',JSON.stringify(isCreator?creator:null));
      if(front)data.set('front',front);if(back&&!isMlb)data.set('back',back);
      const result=await call('',data);
      if(!result.ok||!result.sprid)throw Error('Sponsor was not saved.');
      setMode('edit');await load(result.sprid);setNotice({error:false,text:result.sprid+' saved. Existing Sponsor ID and unchanged artwork preserved.'});
    }catch(error){fail(error);}finally{setBusy(false);}
  }
  const valid=Boolean(!uploadBlocked&&school&&name.trim()&&(isMlb?front&&existing?.mlb:imageOnly?(front||back):frontUrl&&(isCreator||backUrl)&&SPONSOR_SECTIONS.some(g=>assignments[g]))&&(!destination||/^https:\/\//i.test(destination))&&(!isCreator||CREATOR_PLATFORMS.every(p=>!creator[p]?.trim()||creatorAccountUrl(p,creator[p]))));
  const mlbProof=existing?.mlb&&existing?{id:existing.id,sponsorName:name,frontImage:frontUrl,backImage:backUrl,frontAlt:name,backAlt:name,schoolIds:[school?.hsid||hsid],sections:['active'] as SponsorSection[],mlb:existing.mlb}:null;
  return <div className="ycd-sponsor-manager">
    <div className="ycd-label">Sponsor Manager</div>
    <div className="ycd-switch" role="radiogroup" aria-label="Sponsor manager mode">
      <button type="button" role="radio" aria-checked={mode==='create'} className={mode==='create'?'is-on':''} onClick={()=>reset('create')}>Create New Sponsor</button>
      <button type="button" role="radio" aria-checked={mode==='edit'} className={mode==='edit'?'is-on':''} onClick={()=>reset('edit')}>Edit Existing Sponsor</button>
    </div>
    {mode==='edit'&&<div className="ycd-field">
      <label className="ycd-label" htmlFor="sprSearch">Find by name or Sponsor ID#</label>
      <input id="sprSearch" value={query} onChange={e=>setQuery(e.target.value)} placeholder="SPR000002 or Kevin McCabe"/>
      <div style={{maxHeight:180,overflowY:'auto'}}>{results.map(item=><button key={item.id} type="button" className="ycd-btn" disabled={busy} style={{display:'block',width:'100%',textAlign:'left',marginBottom:3}} onClick={()=>void load(item.id)}>{item.id} · {item.name}</button>)}</div>
    </div>}
    {(mode==='create'||existing)&&<>
      <div className="ycd-label">Sponsor ID#: {existing?.id||'Assigned when published'}</div>
      {isMlb?<p className="ycd-muted ycd-small">Shared MLB partner: replace the front photograph for every assigned hub. The dynamic ticket back, team data and gallery assignments remain intact.</p>:<>
        <div className="ycd-field"><label className="ycd-label" htmlFor="sprType">Sponsor card type</label><select id="sprType" value={isCreator?'creator':'standard'} onChange={e=>{dirty();setIsCreator(e.target.value==='creator');if(e.target.value==='creator'){setAssignments(old=>Object.fromEntries(Object.entries(old).filter(([,v])=>v).map(([k])=>[k,'add'])) as Partial<Record<SponsorSection,Placement>>);}}}><option value="standard">Standard sponsor</option><option value="creator">Content Creator Network</option></select></div>
        <div className="ycd-field"><div className="ycd-label">High school</div>
          {school?<><div>{school.name} ({school.hsid})</div><button type="button" className="ycd-btn" onClick={()=>chooseSchool(null)}>Choose another school</button></>:<ContributeSearch mode="school" onSchool={chooseSchool}/>}
        </div>
        <div className="ycd-field"><div className="ycd-label">Gallery selection</div>
          {SPONSOR_SECTIONS.map(g=><div key={g} style={{marginBottom:9}}>
            <label><input type="checkbox" checked={Boolean(assignments[g])} onChange={e=>{dirty();setAssignments(old=>({...old,[g]:e.target.checked?(isCreator?'add':'replace'):undefined}));}}/> {labels[g]}</label>
            <div className="ycd-muted ycd-small">Default: {defaults[g]}</div>
            {assignments[g]&&<div style={{paddingLeft:12}}>
              <label style={{display:'block'}}><input type="radio" name={'placement-'+g} checked={assignments[g]==='replace'} onChange={()=>{dirty();setAssignments(old=>({...old,[g]:'replace'}));}}/> Replace default sponsor</label>
              <label style={{display:'block'}}><input type="radio" name={'placement-'+g} checked={assignments[g]==='add'} onChange={()=>{dirty();setAssignments(old=>({...old,[g]:'add'}));}}/> Add as additional sponsor</label>
            </div>}
          </div>)}
          {existing&&<p className="ycd-muted ycd-small">Artwork changes apply to all uses of {existing.id}. Gallery changes apply only to the selected school. Other schools are retained.</p>}
        </div>
        <div className="ycd-field"><label className="ycd-label" htmlFor="sprName">Internal sponsor name</label><input id="sprName" value={name} maxLength={80} onChange={e=>{dirty();setName(e.target.value);}}/></div>
        <div className="ycd-field"><label className="ycd-label" htmlFor="sprLink">Website / call to action URL (optional)</label><input id="sprLink" value={destination} type="url" placeholder="https://" onChange={e=>{dirty();setDestination(e.target.value);}}/></div>
        {isCreator&&<div className="ycd-field"><div className="ycd-label">Content Creator Network · social profile URLs</div>{CREATOR_PLATFORMS.map(p=><div key={p} className="ycd-field"><label htmlFor={'creator-'+p}>{CREATOR_LABELS[p]}</label><input id={'creator-'+p} type="url" placeholder="https://" value={creator[p]||''} onChange={e=>{dirty();setCreator(old=>({...old,[p]:e.target.value}));}}/></div>)}</div>}
      </>}
      <div className="ycd-field"><label className="ycd-label" htmlFor="sprFront">Front image {existing?'(leave blank to retain)':''}</label><input key={'front-'+(existing?.id||mode)} id="sprFront" type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>void chooseFile('front',e.target.files?.[0]||null)}/>{uploadState.front&&<p role="status">{uploadState.front}</p>}{uploadError.front&&<p role="alert" className="ycd-error">{uploadError.front} <button type="button" className="ycd-btn" onClick={()=>void chooseFile('front',null)}>Keep existing front</button></p>}</div>
      {!isMlb&&<div className="ycd-field"><label className="ycd-label" htmlFor="sprBack">{isCreator?'Back header artwork (optional)':'Back image'} {existing?'(leave blank to retain)':''}</label><input key={'back-'+(existing?.id||mode)} id="sprBack" type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>void chooseFile('back',e.target.files?.[0]||null)}/>{uploadState.back&&<p role="status">{uploadState.back}</p>}{uploadError.back&&<p role="alert" className="ycd-error">{uploadError.back} <button type="button" className="ycd-btn" onClick={()=>void chooseFile('back',null)}>Keep existing back</button></p>}</div>}
      <p className="ycd-muted ycd-small">JPG, PNG or WebP. Automatically prepared at 5×7; leave either image blank to keep the existing side.</p>
      {!isMlb&&<>
        <div className="ycd-switch"><button type="button" className={side==='front'?'is-on':''} onClick={()=>setSide('front')}>Front</button><button type="button" className={side==='back'?'is-on':''} onClick={()=>setSide('back')}>Back</button></div>
        <div className="ycd-field"><div className="ycd-label">Baseball card text · {side} (all optional)</div>{textFields.map(([key,label])=><div className="ycd-field" key={key}><label className="ycd-label" htmlFor={'spr-'+key}>{label}</label><input id={'spr-'+key} value={design[side][key]||''} maxLength={key==='message'?140:80} onChange={e=>changeFace(key,e.target.value)}/></div>)}</div>
        <details><summary className="ycd-label">Adjust placement (optional)</summary>{controls.map(([key,label,min,max])=><div className="ycd-field" key={key}><label htmlFor={'spr-'+key}>{label}: {design[side][key]}</label><input id={'spr-'+key} type="range" min={min} max={max} value={design[side][key]} onChange={e=>changeFace(key,Number(e.target.value))}/></div>)}</details>
      </>}
      <div className="ycd-label">Live card proof</div>
      {isCreator&&!isMlb?<div style={{width:'min(100%,280px)',margin:'8px auto'}}><SponsorFlipCard sponsor={{id:existing?.id||'creator-preview',sponsorName:name||'Content creator',frontImage:frontUrl,backImage:backUrl,frontAlt:name,backAlt:name,destinationUrl:destination,schoolIds:[school?.hsid||hsid],sections:['active'],design,creator}} section="active" eager/></div>:isMlb?mlbProof&&<div style={{width:'min(100%,280px)',margin:'8px auto'}}><SponsorFlipCard sponsor={mlbProof} section="active" eager/></div>:
      <div style={{display:'grid',gridTemplateColumns:'minmax(0,1fr)',gap:12,margin:'8px auto',width:'min(100%,320px)'}}>
        {(['front','back'] as const).map(which=><div key={which}><div className="ycd-muted ycd-small">{which==='front'?'Front':'Back'} · {uploadError[which]?'upload failed':uploadState[which].startsWith('Preparing ')?'preparing':(which==='front'?front:back)?'NEW IMAGE':'Existing image'}</div><div style={{position:'relative',aspectRatio:'5/7',overflow:'hidden',background:'#111'}}>{uploadError[which]||uploadState[which].startsWith('Preparing ')?<div role="status" style={{color:'#fff',padding:8}}>{uploadError[which]?'Select a valid image to see its proof.':'Preparing new image…'}</div>:<SponsorArtworkFace image={which==='front'?frontUrl:backUrl} alt={name||'Sponsor proof'} design={design[which]} side={which} eager preview/>}</div></div>)}
      </div>}
      <div className="ycd-field">
        <div className="ycd-label">{existing?'Update '+existing.id:'Create new Sponsor ID'} · {name}</div>
        {imageOnly&&<p>{front?'Replace front':'Keep front'} · {back?'Replace back':'Keep back'} · All text and gallery assignments retained.</p>}
        {isMlb?<p>Update the shared MLB front image. All existing club assignments and ticket data remain unchanged.</p>:<p>{school?.name} · {SPONSOR_SECTIONS.filter(g=>assignments[g]).map(g=>labels[g]+' ('+assignments[g]+')').join(', ')}</p>}
        <button type="button" className="ycd-btn ycd-btn-primary" disabled={!valid||!canPublish||busy} onClick={()=>void publish()}>{busy?'Saving…':existing?'Update Sponsor':'Publish Sponsor'}</button>
        {!canPublish&&<p className="ycd-muted ycd-small">This environment cannot publish. Open the live <a href="https://hamilton.az.yatstats.com">YAT?STATS website</a> to save sponsor changes.</p>}
      </div>
    </>}
    {notice&&<div role={notice.error?'alert':'status'} className={notice.error?'ycd-error':'ycd-muted'}>{notice.text}</div>}
  </div>;
}
