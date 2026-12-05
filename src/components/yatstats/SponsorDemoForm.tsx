'use client';
import {useEffect,useState,type FormEvent} from 'react';
import {auth} from '@/lib/firebase';
import type {SponsorFlipCard as Sponsor,SponsorSection} from '@/lib/sponsorFlipCards';
import SponsorFlipCard from './SponsorFlipCard';
type Team={id:number;name:string;level:'MLB';mascotName?:string|null};
type Detail=Pick<Sponsor,'mlbTeamId'|'teamName'|'levelLabel'|'nextGame'|'divisionPlace'|'standingsSeason'>;
export type SponsorFormSeed={teams:Team[];current:Sponsor[];detailsByTeam?:Record<number,Detail>};
const labels:Record<SponsorSection,string>={active:'Active Alumni — MLB team',alltime:'All-Time Next-Level Alumni — No Errors Sports',current:'2027 Current Team — Local sponsor'};
async function tokenHeaders(){await auth.authStateReady?.();const token=await auth.currentUser?.getIdToken().catch(()=>'');return token?{'x-firebase-token':token}:undefined;}
function useArtwork(file:File|null){const [url,setUrl]=useState('');useEffect(()=>{if(!file){setUrl('');return;}const next=URL.createObjectURL(file);setUrl(next);return()=>URL.revokeObjectURL(next);},[file]);return url;}
export default function SponsorDemoForm({hsid,schoolName,previewSeed}:{hsid:string;schoolName:string;previewSeed?:SponsorFormSeed}){
  const [busy,setBusy]=useState(false),[loading,setLoading]=useState(!previewSeed),[previewOnly,setPreviewOnly]=useState(Boolean(previewSeed));
  const [notice,setNotice]=useState<{text:string;error:boolean}|null>(null);
  const [teams,setTeams]=useState<Team[]>(previewSeed?.teams||[]),[cards,setCards]=useState<Sponsor[]>(previewSeed?.current||[]);
  const [gallery,setGallery]=useState<SponsorSection>('active');
  useEffect(()=>{if(previewSeed)return;let live=true;(async()=>{try{const res=await fetch('/api/contribute/sponsor-demo?hsid='+encodeURIComponent(hsid),{credentials:'include',cache:'no-store',headers:await tokenHeaders()});const body=await res.json();if(!res.ok||!body.allowed)throw new Error(body.error||'Admin permission required.');if(live){setTeams(body.teams||[]);setCards(body.current||[]);setPreviewOnly(body.previewOnly===true);}}catch(e){if(live)setNotice({error:true,text:e instanceof Error?e.message:'Could not load sponsors.'});}finally{if(live)setLoading(false);}})();return()=>{live=false;};},[hsid,previewSeed]);
  const current=cards.find(c=>c.sections.includes(gallery));
  return <div>
    <div className="ycd-field"><label className="ycd-label" htmlFor="sprGallery">Sponsor gallery</label><select id="sprGallery" value={gallery} onChange={e=>{setGallery(e.target.value as SponsorSection);setNotice(null);}}>{(Object.keys(labels) as SponsorSection[]).map(g=><option key={g} value={g}>{labels[g]}</option>)}</select></div>
    <p className="ycd-muted ycd-small">{gallery==='alltime'?'Platform-wide · one No Errors Sports card across all hubs.':gallery==='active'?'One MLB team card for this hub. Geographic bulk assignment comes later.':'One local sponsor for this school.'}</p>
    {loading?<p>Loading sponsor slots…</p>:<SponsorSlotForm key={gallery+':'+(current?.id||'new')} {...{hsid,schoolName,gallery,current,teams,previewOnly,previewSeed,busy,setBusy,setNotice}} onSaved={card=>{setCards(old=>[...old.filter(c=>!c.sections.includes(gallery)),...(card?[card]:[])]);}}/>}
    {notice&&<div role={notice.error?'alert':'status'} className={notice.error?'ycd-error':'ycd-muted'}>{notice.text}</div>}
  </div>;
}
function SponsorSlotForm({hsid,schoolName,gallery,current,teams,previewOnly,previewSeed,busy,setBusy,setNotice,onSaved}:{hsid:string;schoolName:string;gallery:SponsorSection;current?:Sponsor;teams:Team[];previewOnly:boolean;previewSeed?:SponsorFormSeed;busy:boolean;setBusy:(v:boolean)=>void;setNotice:(v:{text:string;error:boolean}|null)=>void;onSaved:(v:Sponsor|null)=>void}){
  const [name,setName]=useState(current?.sponsorName||(gallery==='alltime'?'No Errors Sports':''));
  const [format,setFormat]=useState<'artwork'|'player'>(gallery==='active'?'player':current?.cardFormat||'artwork');
  const [teamId,setTeamId]=useState(current?.mlbTeamId?String(current.mlbTeamId):'');
  const [message,setMessage]=useState(current?.demoMessage||''),[destination,setDestination]=useState(current?.destinationUrl||'');
  const [flipLabel,setFlipLabel]=useState(current?.flipLabel||(gallery==='active'?'FLIP FOR TICKETS':'FLIP FOR DETAILS'));
  const [established,setEstablished]=useState(current?.establishedYear?String(current.establishedYear):'');
  const [titles,setTitles]=useState((current?.worldSeriesYears||[]).join(', '));
  const [confirmPlatform,setConfirmPlatform]=useState(false);
  const [front,setFront]=useState<File|null>(null),[back,setBack]=useState<File|null>(null);
  const [mascot,setMascot]=useState<File|null>(null);
  const frontUrl=useArtwork(front),backUrl=useArtwork(back),mascotUrl=useArtwork(mascot);
  const [details,setDetails]=useState<Detail|null>(current?.mlbTeamId?current:null);
  useEffect(()=>{let live=true;setDetails(null);if(gallery!=='active'||!teamId)return;if(previewSeed){setDetails(previewSeed.detailsByTeam?.[Number(teamId)]||null);return;} (async()=>{try{const res=await fetch('/api/contribute/sponsor-demo?hsid='+encodeURIComponent(hsid)+'&mlbTeamId='+encodeURIComponent(teamId),{credentials:'include',cache:'no-store',headers:await tokenHeaders()});const data=await res.json();if(live&&res.ok)setDetails(data.details||null);}catch{}})();return()=>{live=false;};},[hsid,gallery,teamId,previewSeed]);
  const team=teams.find(t=>String(t.id)===teamId);
  const preview:Sponsor={id:current?.id||'SPRPENDING',sponsorName:name||'SPONSOR NAME',frontImage:frontUrl||current?.frontImage||'',backImage:backUrl||current?.backImage||'',frontAlt:name,backAlt:message||name,mascotCutoutUrl:mascotUrl||current?.mascotCutoutUrl,destinationUrl:destination||undefined,schoolIds:gallery==='alltime'?'*':[hsid],sections:[gallery],demo:true,demoMessage:message,cardFormat:format,flipLabel, ...(gallery==='active'&&team?{mlbTeamId:team.id,teamName:team.name,levelLabel:'MLB' as const,...details,establishedYear:/^\d{4}$/.test(established)?Number(established):undefined,worldSeriesYears:[...new Set(titles.split(/[\s,]+/).filter(x=>/^\d{4}$/.test(x)).map(Number))].sort((a,b)=>a-b)}:{} )};
  async function send(data:FormData,action:'publish'|'remove'){
    setBusy(true);setNotice(null);try{data.set('hsid',hsid);data.set('gallery',gallery);data.set('action',action);if(current)data.set('editId',current.id);if(confirmPlatform)data.set('confirmPlatform','yes');
      const res=await fetch('/api/contribute/sponsor-demo',{method:'POST',credentials:'include',headers:await tokenHeaders(),body:data});const body=await res.json();if(!res.ok)throw new Error(body.error||'Sponsor could not be saved.');
      // Reload canonical assets; don't store temporary blob URLs as saved artwork.
      const read=await fetch('/api/contribute/sponsor-demo?hsid='+encodeURIComponent(hsid),{credentials:'include',cache:'no-store',headers:await tokenHeaders()});
      const fresh=await read.json();if(!read.ok)throw new Error('Saved, but the form could not reload. Reopen the drawer.');
      onSaved((fresh.current as Sponsor[]|undefined)?.find(c=>c.sections.includes(gallery))||null);
      setNotice({error:false,text:body.sprid?body.sprid+' saved for '+labels[gallery]: 'Sponsor removed from selected gallery.'});
    }catch(e){setNotice({error:true,text:e instanceof Error?e.message:'Sponsor could not be saved.'});}finally{setBusy(false);}
  }
  const publish=(e:FormEvent<HTMLFormElement>)=>{e.preventDefault();void send(new FormData(e.currentTarget),'publish');};
  return <form onSubmit={publish}>
    <div className="ycd-label">{labels[gallery]}</div>
    {current&&<p className="ycd-muted ycd-small">Editing {current.id} · leave images empty to retain existing artwork.</p>}
    <div className="ycd-field"><label className="ycd-label" htmlFor="sprName">Sponsor / mascot name</label><input id="sprName" name="name" required maxLength={80} value={name} readOnly={gallery==='alltime'} onChange={e=>setName(e.target.value)}/></div>
    <div className="ycd-field"><label className="ycd-label" htmlFor="sprFormat">Card format</label><select id="sprFormat" name="cardFormat" value={format} onChange={e=>setFormat(e.target.value as 'artwork'|'player')}><option value="player">Player-style card</option>{gallery!=='active'&&<option value="artwork">Full artwork</option>}</select></div>
    {gallery==='active'&&<><div className="ycd-field"><label className="ycd-label" htmlFor="sprTeam">MLB team</label><select id="sprTeam" name="mlbTeamId" required value={teamId} onChange={e=>{const selected=teams.find(t=>String(t.id)===e.target.value);setTeamId(e.target.value);if(selected)setName(selected.mascotName||selected.name);setEstablished('');setTitles('');}}><option value="">Choose MLB team</option>{teams.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></div><div className="ycd-field"><label className="ycd-label">Division standings · automatic</label><div>{details?.divisionPlace?details.divisionPlace+' ('+details.standingsSeason+')':'Standings unavailable'}</div></div><div className="ycd-field"><label className="ycd-label">Level</label><div>MLB</div></div><div className="ycd-field"><label className="ycd-label" htmlFor="sprEst">Year established</label><input id="sprEst" name="establishedYear" type="number" min={1800} max={new Date().getFullYear()} value={established} onChange={e=>setEstablished(e.target.value)}/></div><div className="ycd-field"><label className="ycd-label" htmlFor="sprTitles">World Series championship years</label><input id="sprTitles" name="worldSeriesYears" value={titles} onChange={e=>setTitles(e.target.value)} placeholder="2001"/></div><div className="ycd-field"><label className="ycd-label">Next game · automatic</label><div>{details?.nextGame?[details.nextGame.dateLine,details.nextGame.opponentLine,details.nextGame.timeLine].join(' · '):'No game selected or loaded.'}</div></div></>}
    {format==='player'&&<div className="ycd-field"><label className="ycd-label" htmlFor="sprFlip">Flip button label</label><input id="sprFlip" name="flipLabel" maxLength={24} value={flipLabel} onChange={e=>setFlipLabel(e.target.value)}/></div>}
    <div className="ycd-field"><label className="ycd-label" htmlFor="sprMessage">Back message (optional)</label><textarea id="sprMessage" name="message" maxLength={140} rows={3} value={message} onChange={e=>setMessage(e.target.value)}/></div>
    <div className="ycd-field"><label className="ycd-label" htmlFor="sprLink">{gallery==='active'?'Official ticket purchase URL':'Website / call to action'}</label><input id="sprLink" name="destination" type="url" value={destination} placeholder="https://" onChange={e=>setDestination(e.target.value)}/></div>
    <div className="ycd-field"><label className="ycd-label" htmlFor="sprFront">Front artwork (optional)</label><input id="sprFront" name="front" type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setFront(e.target.files?.[0]||null)}/></div>
    {gallery==='active'&&<div className="ycd-field"><label className="ycd-label" htmlFor="sprMascot">Mascot cutout for Fun Fact (transparent PNG/WebP)</label><input id="sprMascot" name="mascot" type="file" accept="image/png,image/webp" onChange={e=>setMascot(e.target.files?.[0]||null)}/></div>}
    <div className="ycd-field"><label className="ycd-label" htmlFor="sprBack">{gallery==='active'?'Ticket banner artwork (optional; 20:7 landscape; blank uses next homestand)':'Back artwork (optional)'}</label><input id="sprBack" name="back" type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setBack(e.target.files?.[0]||null)}/></div>
    <p className="ycd-muted ycd-small">{gallery==='active'?'Front: 5x7 portrait. Ticket banner: 20:7 landscape (existing portrait art is retained until replaced).':'5x7 portrait on both sides.'} JPG, PNG or WebP · 1.5 MB maximum per side.</p>
    <div className="ycd-field"><label className="ycd-label">Card preview · tap to flip</label><div style={{width:'min(100%,280px)',margin:'8px auto'}}><SponsorFlipCard sponsor={preview} section={gallery} eager/></div></div>
    {gallery==='alltime'&&<label><input type="checkbox" checked={confirmPlatform} onChange={e=>setConfirmPlatform(e.target.checked)}/> Apply to every school hub.</label>}
    {previewOnly&&<p className="ycd-muted ycd-small">Format review only. Publishing is disabled in preview.</p>}
    <div className="ycd-actions"><button type="submit" className="ycd-btn ycd-btn-primary" disabled={previewOnly||busy||(gallery==='alltime'&&!confirmPlatform)}>{busy?'Saving…':current?'Update demo':'Publish demo'}</button><button type="button" className="ycd-btn" disabled={previewOnly||busy||!current||(gallery==='alltime'&&!confirmPlatform)} onClick={()=>void send(new FormData(),'remove')}>Remove demo</button></div>
  </form>;
}
