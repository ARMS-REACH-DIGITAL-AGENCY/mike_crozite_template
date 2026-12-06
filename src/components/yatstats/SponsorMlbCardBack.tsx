'use client';
import {useEffect,useState,useRef,useMemo} from 'react';
import {renderPlayerRows,hydrateFavoriteButtons,handleFavoriteButtonClick} from './SearchDrawerTabs';
import type {SponsorFlipCard as Sponsor} from '@/lib/sponsorFlipCards';
import {SPONSOR_ROSTER_LEVELS,type SponsorRosterPayload,type SponsorRosterLevel} from '@/lib/sponsorRosterTypes';
import {sponsorGameDisplay} from '@/lib/sponsorGameDisplay';
import SponsorBallparkBackdrop from './SponsorBallparkBackdrop';

export default function SponsorMlbCardBack({sponsor,visible,onFlipBack}:{sponsor:Sponsor;visible:boolean;onFlipBack:()=>void}){
  const teamId=sponsor.mlb?.teamId;
  const teamName=sponsor.mlb?.teamName||sponsor.sponsorName;
  const [level,setLevel]=useState<SponsorRosterLevel>('MLB');
  const [selectedAffiliate,setSelectedAffiliate]=useState<number|null>(null);
  const [payload,setPayload]=useState<SponsorRosterPayload|null>(null);
  const roster=payload?.roster||null;
  const resultRef=useRef<HTMLDivElement>(null);
  const resultHtml=useMemo(()=>roster?renderPlayerRows(roster[level],'No current players at this level on YAT?STATS.'):null,[roster,level]);
  useEffect(()=>{const el=resultRef.current;if(!el)return;if(el.parentElement)el.parentElement.scrollTop=0;const refresh=()=>{void hydrateFavoriteButtons(el);};refresh();for(const event of ['yat-favorites-changed','yat-auth-success','yat-sign-out'])window.addEventListener(event,refresh);return()=>{for(const event of ['yat-favorites-changed','yat-auth-success','yat-sign-out'])window.removeEventListener(event,refresh);};},[resultHtml,visible]);
  const [error,setError]=useState(false);
  const [retry,setRetry]=useState(0);
  useEffect(()=>{if(!visible||!teamId||roster)return;let alive=true;setError(false);
    (async()=>{try{const response=await fetch('/api/sponsors/mlb-roster?teamId='+teamId);if(!response.ok)throw new Error('Unavailable');const data=await response.json();if(alive)setPayload(data);}catch{if(alive)setError(true);}})();
    return()=>{alive=false;};
  },[visible,teamId,roster,retry]);
  const affiliates=payload?.affiliates?.[level]||[];
  const affiliate=affiliates.find(team=>team.id===selectedAffiliate)||affiliates[0];
  const name=affiliate?.name||(level==='MLB'?teamName:roster?.[level]?.[0]?.team||level+' AFFILIATE');
  const url=affiliate?.destinationUrl||(level==='MLB'&&teamId!==109?sponsor.destinationUrl:undefined);
  const label=affiliate?.destinationLabel||(url?'BUY TICKETS':undefined);
  const logoUrl=affiliate?.logoUrl||(level==='MLB'?sponsor.mlb?.logoUrl:undefined);
  const next=affiliate?.nextGame;
  const game=sponsorGameDisplay(next,sponsor.mlb?.schoolTimeZone);
  const fact=payload?.fact;
  const schoolLink=fact?(typeof window!=='undefined'&&window.location.hostname.endsWith('.vercel.app')?'/'+fact.schoolId:fact.schoolUrl)+'?view=alltime#sec-alltime':null;
  const hero=<div className={'mlb-homestand mlb-homestand--'+(game?.scene||'night')} data-game-scene={game?.scene||'night'}>
    <SponsorBallparkBackdrop scene={game?.scene||'night'}/>
    <div className="mlb-banner-shade"/>
    {/* Coordinates measured against Pete's supplied reference: 1062 x 370
        usable banner pixels. Logo 2/10/29/73%, schedule 37/23%, wordmark
        75/5/22%, running-field YaTi 73/25%, CTA 2/84%. The card and other players are unchanged. */}
    {logoUrl&&<img key={logoUrl} className="mlb-banner-logo" src={logoUrl} alt="" aria-label={name+' logo'} loading="eager" onError={e=>{e.currentTarget.style.visibility='hidden';}}/>}
    <div className="mlb-banner-game" title={next?.springTraining?'Spring Training':undefined}>{next&&game?<><span>NEXT GAME</span><span>{game.dateLine}</span><span>{next.home?'vs.':'@'} {next.opponent}</span><span className="mlb-banner-time">{game.timeLine}</span></>:<><span>NEXT GAME</span><span>{error?'Schedule unavailable':payload?'Schedule TBD':'Loading schedule…'}</span></>}</div>
    <img className="mlb-banner-wordmark" src="https://yatstats-assets.s3.us-west-2.amazonaws.com/yatstats/yslogo.png" alt="YAT?STATS"/>
    <div className="mlb-banner-yati-frame" aria-hidden="true"><img className="mlb-banner-yati" src="/img/yati-placeholders/yati-running-field.webp" alt="" loading="eager"/></div>
    <div className="mlb-banner-cta">{url?<><svg className="mlb-ticket-icon" viewBox="0 0 36 24" aria-hidden="true"><path d="M3 1h30v5a6 6 0 0 0 0 12v5H3v-5a6 6 0 0 0 0-12Z" fill="#ec95ac" stroke="#f4c1d0" strokeWidth="1.5"/><path d="M10 7h16v10H10z" fill="none" stroke="#9c4a62" strokeWidth="1.2" strokeDasharray="2 1"/></svg><span>{label==='VIEW SCHEDULE'?'VIEW '+name+' SCHEDULE':'BUY '+name+' TICKETS'}</span></>:name}</div>
  </div>;
  return <div className="yat-face yat-back yat-back-cq yat-mlb-sponsor-back" inert={!visible}>
    <div className="yat-back-texture"><div className="yat-back-inner">
      {url?<a className="yat-back-hero mlb-ticket-hero" href={url} target="_blank" rel="noopener sponsored" aria-label={label+' — '+name}>{hero}</a>:<div className="yat-back-hero mlb-ticket-hero" data-sponsor-interactive="true">{hero}</div>}
      {affiliates.length>1&&<div className="mlb-affiliate-choice" data-sponsor-interactive="true" onClick={e=>e.stopPropagation()}><select aria-label="Choose affiliate schedule" value={affiliate?.id||''} onChange={e=>setSelectedAffiliate(Number(e.target.value))}>{affiliates.map(team=><option key={team.id} value={team.id}>{team.name}</option>)}</select></div>}
      <div className="fz-root mlb-sponsor-fz" data-sponsor-interactive="true" onClick={e=>e.stopPropagation()}>
        {fact&&schoolLink&&<div className="mlb-fact-strip">{sponsor.frontImage&&<img className="mlb-fact-mascot" src={sponsor.frontImage} alt="" loading="lazy"/>}<a className="mlb-fact-bubble" href={schoolLink}><strong>Fun Fact:</strong> Did you know {fact.player} went to the same high school as {fact.other}? Who else went to {fact.school}?</a></div>}
        <div className="mlb-roster-heading"><strong>ORGANIZATION ALUMNI</strong><button type="button" className="mlb-flip-back" onClick={onFlipBack}>FLIP BACK</button></div>
        <div className="mlb-roster-panel" role="tabpanel" aria-label={level+' players'} tabIndex={0} onWheel={e=>e.stopPropagation()} onTouchStart={e=>e.stopPropagation()} onTouchMove={e=>e.stopPropagation()}>
          {error?<div className="mlb-roster-note">Roster temporarily unavailable. <button type="button" onClick={()=>setRetry(v=>v+1)}>Retry</button></div>:!resultHtml?<div className="mlb-roster-note">Loading roster…</div>:<div ref={resultRef} onClick={e=>{const button=(e.target as HTMLElement).closest<HTMLElement>('.yat-search-fav-btn');if(button){e.preventDefault();e.stopPropagation();if(button.getAttribute('aria-disabled')!=='true')void handleFavoriteButtonClick(button);}}} dangerouslySetInnerHTML={{__html:resultHtml}}/>}
        </div>
        <nav className="fz-tab-strip" role="tablist" aria-label="MLB organization levels">
          {SPONSOR_ROSTER_LEVELS.map(tab=><button type="button" key={tab} className={'fz-tab-btn'+(level===tab?' fz-tab-active':'')} role="tab" aria-selected={level===tab} onClick={()=>{setSelectedAffiliate(null);setLevel(tab);}}><span className="fz-tab-label">{tab}</span>{roster&&<span className="mlb-roster-count">{roster[tab].length}</span>}</button>)}
        </nav>
      </div>
    </div></div>
    <style>{`
        .yat-mlb-sponsor-back{ container-type:inline-size; container-name:yat-back; }
        .yat-mlb-sponsor-back .yat-back-texture{ width:100%; height:100%; position:relative; overflow:hidden; background-color:#c2b9ae; background-image:repeating-linear-gradient(168deg,transparent 0px,transparent 3px,rgba(255,255,255,0.05) 3px,rgba(255,255,255,0.05) 4px),repeating-linear-gradient(78deg,transparent 0px,transparent 5px,rgba(0,0,0,0.04) 5px,rgba(0,0,0,0.04) 6px); }
        .yat-mlb-sponsor-back .yat-back-inner{ position:relative; z-index:1; display:flex; flex-direction:column; height:calc(100% - clamp(4px,2cqi,10px) * 2); box-sizing:border-box; min-height:0; margin:clamp(4px,2cqi,10px); border:clamp(1.5px,0.7cqi,3px) solid rgba(30,22,14,0.65); border-radius:clamp(2px,1cqi,5px); overflow:hidden; }
        .yat-mlb-sponsor-back .yat-back-hero{ display:block; text-decoration:none; overflow:hidden; flex-shrink:0; aspect-ratio:20/7; width:100%; height:auto; min-height:0; max-height:none; background:#c2b9ae; position:relative; container-type:inline-size; }
        .yat-mlb-sponsor-back .yat-back-img{ position:absolute; inset:0; width:100%; height:100%; object-fit:cover; object-position:top center; display:block; z-index:1; }
        .yat-mlb-sponsor-back .yat-back-hero{flex-shrink:0}
        .yat-mlb-sponsor-back .yat-back-img{object-fit:contain;object-position:center}
        .yat-mlb-sponsor-back .mlb-ticket-hero{background:#181818}
        .yat-mlb-sponsor-back .mlb-affiliate-choice{padding:2px 4px;background:#181818;flex-shrink:0}
        .yat-mlb-sponsor-back .mlb-affiliate-choice select{width:100%;min-width:0;font:600 clamp(7px,3cqi,12px)/1.2 Oswald,sans-serif;color:#fff;background:#222;border:1px solid #777;border-radius:3px}
        .mlb-ticket-scrim{position:absolute;inset:0;background:linear-gradient(0deg,rgba(0,0,0,.75),transparent 55%);z-index:2;pointer-events:none}
        .mlb-ticket-name,.mlb-ticket-cta{position:absolute;bottom:clamp(4px,1.8cqi,8px);z-index:3;color:#fff;font:700 clamp(8px,3.6cqi,15px)/1.1 Oswald,sans-serif;text-transform:uppercase}
        .mlb-ticket-name{left:clamp(4px,1.8cqi,8px);max-width:60%}
        .mlb-ticket-cta{right:clamp(4px,1.8cqi,8px);padding:3px 5px;background:#8a1538;border-radius:3px}
        .yat-mlb-sponsor-back .mlb-sponsor-fz{display:flex;flex-direction:column;flex:1 1 0%;min-height:0;overflow:hidden;color:#21180e;border-top:1px solid rgba(30,22,14,.25);cursor:default}
        .mlb-roster-heading{display:flex;flex-shrink:0;justify-content:space-between;align-items:center;gap:4px;padding:clamp(3px,1.3cqi,6px);border-bottom:1px solid rgba(30,22,14,.25);font:700 clamp(8px,3cqi,13px)/1.1 Oswald,sans-serif}
        .mlb-flip-back{border:0;background:transparent;color:#302216;font:700 clamp(7px,2.6cqi,11px)/1.1 Oswald,sans-serif;cursor:pointer}
        .yat-mlb-sponsor-back .mlb-roster-panel{flex:1 1 0%;height:0;min-height:0;overflow-x:hidden;overflow-y:auto;overscroll-behavior-y:contain;touch-action:pan-y;-webkit-overflow-scrolling:touch;pointer-events:auto;position:relative;padding:0 clamp(4px,2cqi,8px);color:#21180e}
        .yat-mlb-sponsor-back .mlb-roster-panel>div{min-height:0;height:auto;max-height:none;overflow:visible}
        .mlb-roster-player{display:flex;flex-direction:column;gap:2px;padding:clamp(4px,1.7cqi,8px) 0;border-bottom:1px solid rgba(30,22,14,.22);color:#21180e;text-decoration:none;line-height:1.2}
        .mlb-roster-player strong{font:700 clamp(9px,3.7cqi,16px)/1.15 Oswald,sans-serif}
        .mlb-roster-player span{font:400 clamp(7px,2.5cqi,11px)/1.2 Arial,sans-serif;overflow-wrap:anywhere}
        .mlb-fact-strip{display:flex;align-items:center;gap:clamp(3px,1.8cqi,9px);padding:2px 4px;background:rgba(30,22,14,.06);flex-shrink:0}
        .mlb-fact-mascot{height:clamp(24px,12cqi,60px);width:auto;max-width:16%;object-fit:contain;border-radius:3px;align-self:flex-end}
        .mlb-fact-bubble{display:block;flex:1;border:1px solid rgba(30,22,14,.18);border-radius:clamp(4px,2cqi,10px);background:rgba(255,255,255,.9);padding:clamp(3px,1.5cqi,8px);font:700 clamp(7px,2.8cqi,13px)/1.18 Arial,sans-serif;color:#18130c;text-decoration:none}
        .mlb-roster-panel{background:rgba(255,255,255,.65);padding:clamp(2px,1cqi,5px);--fg:#181818;--muted:#555;--line:rgba(30,22,14,.17)}
        .mlb-roster-panel .yat-search-section-label{display:none}
        .yat-mlb-sponsor-back .mlb-roster-panel .yat-search-player-list{display:flex;flex-direction:column;gap:clamp(2px,1cqi,5px);height:auto;max-height:none;overflow:visible}
        .mlb-roster-panel .yat-search-player-result{display:grid;flex-shrink:0;grid-template-columns:9% 18% minmax(0,1fr) 14%;align-items:center;gap:2%;min-height:clamp(29px,19cqi,80px);padding:clamp(2px,1.2cqi,6px);border:1px solid var(--line);border-radius:clamp(3px,2cqi,10px);background:rgba(0,0,0,.035);box-sizing:border-box}
        .mlb-roster-panel .yat-search-player-headshot-link,.mlb-roster-panel .yat-search-player-flip-link{display:flex;align-items:center;justify-content:center;min-width:0}
        .mlb-roster-panel .yat-search-player-headshot,.mlb-roster-panel .yat-search-player-hs-logo{width:100%;height:auto;aspect-ratio:1;object-fit:contain}
        .mlb-roster-panel .yat-search-player-text-link{display:flex;flex-direction:column;min-width:0;gap:clamp(1px,.5cqi,3px);text-decoration:none;color:var(--fg)}
        .mlb-roster-panel .yat-search-player-text-link strong{font:800 clamp(8px,4.3cqi,19px)/1.1 Oswald,sans-serif;text-transform:uppercase;overflow-wrap:anywhere}
        .mlb-roster-panel .yat-search-player-text-link small{font:400 clamp(6px,3cqi,13px)/1.15 Oswald,sans-serif;text-transform:uppercase;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .mlb-roster-panel .yat-search-player-text-link small.yat-search-hs-line{color:#805600}
        .mlb-roster-panel .yat-search-fav-btn{border:none;background:none;cursor:pointer;color:#111;padding:0;font-size:clamp(11px,6cqi,26px)}
        .mlb-roster-panel .yat-search-fav-btn.is-favorited{color:#a77412}
        .yat-mlb-sponsor-back .mlb-homestand{position:absolute;inset:0;color:#fff;isolation:isolate;overflow:hidden;font-family:Arial,sans-serif}
        .yat-mlb-sponsor-back .mlb-banner-scene,.yat-mlb-sponsor-back .mlb-banner-shade{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:-1}
        .yat-mlb-sponsor-back .mlb-banner-shade{background:linear-gradient(90deg,rgba(2,3,8,.82) 0%,rgba(2,3,8,.74) 32%,rgba(2,3,8,.4) 50%,rgba(2,3,8,.3) 62%,rgba(2,3,8,.6) 80%,rgba(2,3,8,.72) 100%)}
        .yat-mlb-sponsor-back .mlb-homestand--day .mlb-banner-shade{background:linear-gradient(90deg,rgba(6,28,58,.82) 0%,rgba(6,28,58,.74) 32%,rgba(6,28,58,.45) 50%,rgba(6,28,58,.35) 62%,rgba(6,28,58,.62) 80%,rgba(6,28,58,.72) 100%)}
        .yat-mlb-sponsor-back .mlb-banner-logo,.yat-mlb-sponsor-back .mlb-banner-logo-fallback{position:absolute;left:2%;top:10%;width:29.3%;height:73%;object-fit:contain;object-position:center;filter:drop-shadow(0 1px 2px #1118)}
        .yat-mlb-sponsor-back .mlb-banner-logo-fallback{display:grid;place-items:center;font:700 6cqi/1 Arial,sans-serif}
        .yat-mlb-sponsor-back .mlb-banner-game{position:absolute;left:36.8%;top:23.5%;width:35.8%;display:flex;flex-direction:column;align-items:flex-start;gap:.55cqi;color:#fff;font:500 2.95cqi/1.23 Arial,sans-serif;letter-spacing:-.035em;text-shadow:0 1px 2px #000}
        .yat-mlb-sponsor-back .mlb-banner-game span{max-width:100%;overflow-wrap:normal;word-break:normal}
        .yat-mlb-sponsor-back .mlb-banner-time{font-weight:500;white-space:nowrap}
        .yat-mlb-sponsor-back .mlb-banner-wordmark{position:absolute;right:2.3%;top:5.1%;width:21.8%;height:10%;object-fit:contain;object-position:right top;filter:invert(1);z-index:2}
        .yat-mlb-sponsor-back .mlb-banner-yati-frame{position:absolute;right:0;top:21%;width:27%;bottom:0;overflow:hidden;pointer-events:none}
        .yat-mlb-sponsor-back .mlb-banner-yati{display:block;width:100%;height:auto;min-height:100%;object-fit:cover;object-position:right bottom}
        .yat-mlb-sponsor-back .mlb-banner-yati-frame::after{content:"";position:absolute;inset:auto 0 0;height:9%;pointer-events:none;background:linear-gradient(to bottom,transparent,rgba(2,3,8,.36))}
        .yat-mlb-sponsor-back .mlb-homestand--day .mlb-banner-yati-frame::after{background:linear-gradient(to bottom,transparent,rgba(6,28,58,.35))}
        .yat-mlb-sponsor-back .mlb-banner-cta{position:absolute;left:1.8%;bottom:3%;width:71.2%;display:flex;align-items:center;gap:.8cqi;color:#fff;text-transform:uppercase;font:800 3.8cqi/1.06 var(--yat-font-compact,"Barlow Condensed","Arial Narrow",sans-serif);letter-spacing:-.015em;text-align:left;white-space:normal;text-shadow:0 1px 2px #000;background:none;padding:0}
        .yat-mlb-sponsor-back .mlb-ticket-icon{width:3.6cqi;height:2.4cqi;flex-shrink:0}
        .yat-mlb-sponsor-back .mlb-banner-cta span{color:#fff;min-width:0;overflow-wrap:normal}
        .mlb-roster-note{padding:8px 0;font:500 clamp(8px,3cqi,12px)/1.3 Arial,sans-serif}
        .mlb-sponsor-fz .fz-tab-strip{
          display:flex;
          justify-content:space-around;
          align-items:stretch;
          border-top:2px solid rgba(30,22,14,0.2);
          flex-shrink:1;
          background:rgba(30,22,14,0.07);
        }
        .mlb-sponsor-fz .fz-tab-btn{
          flex:1;
          display:flex;
          flex-direction:column;
          align-items:center;
          justify-content:center;
          gap:clamp(1px,.5cqi,3px);
          padding:clamp(3px,1.2cqi,7px) 1px clamp(2px,1cqi,5px);
          background:none;
          border:none;
          border-top:2px solid transparent;
          margin-top:-2px;
          color:rgba(30,22,14,0.45);
          cursor:pointer;
          transition:color .15s,border-color .15s;
          min-width:0;
        }
        .mlb-sponsor-fz .fz-tab-btn i{
          font-size:clamp(9px,3.2cqi,14px);
          line-height:1;
        }
        .mlb-sponsor-fz .fz-tab-label{
          font:700 clamp(5px,1.8cqi,7.5px) "Bebas Neue",sans-serif;
          letter-spacing:.07em;
          text-transform:uppercase;
          line-height:1;
          white-space:nowrap;
        }
        .mlb-sponsor-fz .fz-tab-btn.fz-tab-active{
          color:rgba(30,22,14,0.9);
          border-top-color:rgba(30,22,14,0.8);
        }
        .mlb-sponsor-fz .fz-tab-btn:hover:not(.fz-tab-active){color:rgba(30,22,14,0.7)}

        
        .mlb-sponsor-fz .fz-tab-strip{flex-shrink:0}
        .mlb-sponsor-fz .fz-tab-btn{min-height:clamp(25px,10cqi,44px)}
        .mlb-sponsor-fz .fz-tab-label{font-size:clamp(8px,3.1cqi,12px)}
        .mlb-sponsor-fz .fz-tab-btn{min-width:0;overflow:hidden}
        .mlb-sponsor-fz .fz-tab-label{font-size:clamp(6px,3cqi,12px)}
        .mlb-roster-count{font:600 clamp(6px,2.4cqi,10px)/1 Arial,sans-serif}
    `}</style>
  </div>;
}
