'use client';
import {useEffect,useState} from 'react';
import type {SponsorFlipCard as Sponsor} from '@/lib/sponsorFlipCards';
import {SPONSOR_ROSTER_LEVELS,type SponsorRoster,type SponsorRosterLevel} from '@/lib/sponsorRosterTypes';

export default function SponsorMlbCardBack({sponsor,visible,onFlipBack}:{sponsor:Sponsor;visible:boolean;onFlipBack:()=>void}){
  const [level,setLevel]=useState<SponsorRosterLevel>('MLB');
  const [roster,setRoster]=useState<SponsorRoster|null>(null);
  const [error,setError]=useState(false);
  const [retry,setRetry]=useState(0);
  useEffect(()=>{if(!visible||!sponsor.mlbTeamId||roster)return;let alive=true;setError(false);
    (async()=>{try{const response=await fetch('/api/sponsors/mlb-roster?teamId='+sponsor.mlbTeamId);if(!response.ok)throw new Error('Unavailable');const data=await response.json();if(alive)setRoster(data.roster);}catch{if(alive)setError(true);}})();
    return()=>{alive=false;};
  },[visible,sponsor.mlbTeamId,roster,retry]);
  const url=sponsor.destinationUrl;
  const hero=<>{sponsor.backImage&&<img className="yat-back-img" src={sponsor.backImage} alt="" loading="lazy" decoding="async"/>}<div className="mlb-ticket-scrim"/><span className="mlb-ticket-name">{sponsor.teamName||sponsor.sponsorName}</span>{url&&<span className="mlb-ticket-cta">BUY TICKETS</span>}</>;
  return <div className="yat-face yat-back yat-back-cq yat-mlb-sponsor-back" inert={!visible}>
    <div className="yat-back-texture"><div className="yat-back-inner">
      {url?<a className="yat-back-hero mlb-ticket-hero" href={url} target="_blank" rel="noopener sponsored" aria-label={'Buy '+(sponsor.teamName||sponsor.sponsorName)+' tickets'}>{hero}</a>:<div className="yat-back-hero mlb-ticket-hero">{hero}</div>}
      <div className="fz-root mlb-sponsor-fz" data-sponsor-interactive="true" onClick={e=>e.stopPropagation()}>
        <div className="mlb-roster-heading"><strong>ORGANIZATION ALUMNI</strong><button type="button" className="mlb-flip-back" onClick={onFlipBack}>FLIP BACK</button></div>
        <div className="mlb-roster-panel" role="tabpanel" aria-label={level+' players'} tabIndex={0}>
          {error?<div className="mlb-roster-note">Roster temporarily unavailable. <button type="button" onClick={()=>setRetry(v=>v+1)}>Retry</button></div>:!roster?<div className="mlb-roster-note">Loading roster…</div>:!roster[level].length?<div className="mlb-roster-note">No current players at this level on YAT?STATS.</div>:roster[level].map(player=><a key={player.id} className="mlb-roster-player" href={player.href} aria-label={player.name+' — '+player.team+' — '+player.school}><strong>{player.name}</strong><span>{[player.team,player.school].filter(Boolean).join(' · ')}</span></a>)}
        </div>
        <nav className="fz-tab-strip" role="tablist" aria-label="MLB organization levels">
          {SPONSOR_ROSTER_LEVELS.map(tab=><button type="button" key={tab} className={'fz-tab-btn'+(level===tab?' fz-tab-active':'')} role="tab" aria-selected={level===tab} onClick={()=>setLevel(tab)}><span className="fz-tab-label">{tab}</span>{roster&&<span className="mlb-roster-count">{roster[tab].length}</span>}</button>)}
        </nav>
      </div>
    </div></div>
    <style>{`
        .yat-mlb-sponsor-back{ container-type:inline-size; container-name:yat-back; }
        .yat-mlb-sponsor-back .yat-back-texture{ width:100%; height:100%; position:relative; overflow:hidden; background-color:#c2b9ae; background-image:repeating-linear-gradient(168deg,transparent 0px,transparent 3px,rgba(255,255,255,0.05) 3px,rgba(255,255,255,0.05) 4px),repeating-linear-gradient(78deg,transparent 0px,transparent 5px,rgba(0,0,0,0.04) 5px,rgba(0,0,0,0.04) 6px); }
        .yat-mlb-sponsor-back .yat-back-inner{ position:relative; z-index:1; display:flex; flex-direction:column; height:calc(100% - clamp(4px,2cqi,10px) * 2); margin:clamp(4px,2cqi,10px); border:clamp(1.5px,0.7cqi,3px) solid rgba(30,22,14,0.65); border-radius:clamp(2px,1cqi,5px); overflow:hidden; }
        .yat-mlb-sponsor-back .yat-back-hero{ display:block; text-decoration:none; overflow:hidden; flex-shrink:1; aspect-ratio:20/7; min-height:clamp(60px,28cqi,155px); max-height:clamp(85px,40cqi,215px); width:100%; background:#c2b9ae; position:relative; }
        .yat-mlb-sponsor-back .yat-back-img{ position:absolute; inset:0; width:100%; height:100%; object-fit:cover; object-position:top center; display:block; z-index:1; }
        .yat-mlb-sponsor-back .yat-back-hero{flex-shrink:0}
        .yat-mlb-sponsor-back .yat-back-img{object-fit:contain;object-position:center}
        .yat-mlb-sponsor-back .mlb-ticket-hero{background:#181818}
        .mlb-ticket-scrim{position:absolute;inset:0;background:linear-gradient(0deg,rgba(0,0,0,.75),transparent 55%);z-index:2;pointer-events:none}
        .mlb-ticket-name,.mlb-ticket-cta{position:absolute;bottom:clamp(4px,1.8cqi,8px);z-index:3;color:#fff;font:700 clamp(8px,3.6cqi,15px)/1.1 Oswald,sans-serif;text-transform:uppercase}
        .mlb-ticket-name{left:clamp(4px,1.8cqi,8px);max-width:60%}
        .mlb-ticket-cta{right:clamp(4px,1.8cqi,8px);padding:3px 5px;background:#8a1538;border-radius:3px}
        .mlb-sponsor-fz{display:flex;flex-direction:column;flex:1;min-height:0;color:#21180e;border-top:1px solid rgba(30,22,14,.25);cursor:default}
        .mlb-roster-heading{display:flex;justify-content:space-between;align-items:center;gap:4px;padding:clamp(3px,1.3cqi,6px);border-bottom:1px solid rgba(30,22,14,.25);font:700 clamp(8px,3cqi,13px)/1.1 Oswald,sans-serif}
        .mlb-flip-back{border:0;background:transparent;color:#302216;font:700 clamp(7px,2.6cqi,11px)/1.1 Oswald,sans-serif;cursor:pointer}
        .mlb-roster-panel{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y;padding:0 clamp(4px,2cqi,8px);color:#21180e}
        .mlb-roster-player{display:flex;flex-direction:column;gap:2px;padding:clamp(4px,1.7cqi,8px) 0;border-bottom:1px solid rgba(30,22,14,.22);color:#21180e;text-decoration:none;line-height:1.2}
        .mlb-roster-player strong{font:700 clamp(9px,3.7cqi,16px)/1.15 Oswald,sans-serif}
        .mlb-roster-player span{font:400 clamp(7px,2.5cqi,11px)/1.2 Arial,sans-serif;overflow-wrap:anywhere}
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
        .mlb-roster-count{font:600 clamp(6px,2.4cqi,10px)/1 Arial,sans-serif}
    `}</style>
  </div>;
}
