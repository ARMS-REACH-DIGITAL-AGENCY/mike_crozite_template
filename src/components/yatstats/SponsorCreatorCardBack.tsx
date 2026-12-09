'use client';
import {useEffect,useState} from 'react';
import type {SponsorFlipCard as Sponsor} from '@/lib/sponsorFlipCards';
import {CREATOR_PLATFORMS,CREATOR_LABELS,type CreatorPlatform} from '@/lib/sponsorCreator';

type Post={id:string;caption:string|null;permalink:string|null;thumbnail_url:string|null;media_type:string|null;published_at:string|null};
const icons:Record<CreatorPlatform,string>={instagram:'ri-instagram-line',youtube:'ri-youtube-fill',tiktok:'ri-tiktok-fill',x:'ri-twitter-x-fill',facebook:'ri-facebook-fill'};
const https=(value:string|null|undefined)=>{try{return value&&new URL(value).protocol==='https:'?value:undefined;}catch{return undefined;}};
export default function SponsorCreatorCardBack({sponsor,visible,onFlipBack}:{sponsor:Sponsor;visible:boolean;onFlipBack:()=>void}){
  const accounts=sponsor.creator||{};
  const [tab,setTab]=useState<CreatorPlatform>('instagram');
  const [posts,setPosts]=useState<Post[]>([]);
  const [status,setStatus]=useState<'loading'|'ready'|'error'>('loading');
  const [retry,setRetry]=useState(0);
  const link=accounts[tab];
  const website=https(sponsor.destinationUrl)||accounts.instagram||CREATOR_PLATFORMS.map(p=>accounts[p]).find(Boolean);
  useEffect(()=>{
    if(!visible||!link)return;
    const controller=new AbortController();
    setPosts([]);setStatus('loading');
    fetch('/api/social/creator/'+encodeURIComponent(sponsor.id)+'?platform='+tab,{signal:controller.signal,cache:'no-store'})
      .then(async r=>{if(!r.ok)throw Error('Feed unavailable');const data=await r.json();if(!controller.signal.aborted){setPosts(Array.isArray(data.posts)?data.posts:[]);setStatus('ready');}})
      .catch(()=>{if(!controller.signal.aborted)setStatus('error');});
    return()=>controller.abort();
  },[sponsor.id,tab,link,visible,retry]);
  return <div className="yat-face yat-back yat-back-cq yat-creator-back" inert={!visible}>
    <div className="yat-back-texture"><div className="yat-back-inner">
      <div className="creator-hero" data-sponsor-interactive="true">
        {(sponsor.backImage||sponsor.frontImage)&&<img src={sponsor.backImage||sponsor.frontImage} alt="" loading="lazy"/>}
        <div><small>CONTENT CREATOR NETWORK</small><strong>{sponsor.sponsorName}</strong>{website&&<a href={website} target="_blank" rel="noopener noreferrer sponsored">VISIT CREATOR <i className="ri-external-link-line" aria-hidden="true"/></a>}</div>
      </div>
      <div className="fz-root creator-fz" data-sponsor-interactive="true" onClick={e=>e.stopPropagation()}>
        <div className="creator-heading"><strong>FUN ZONE · {CREATOR_LABELS[tab]}</strong><button type="button" onClick={onFlipBack}>FLIP BACK</button></div>
        <div className="creator-feed" role="tabpanel" aria-label={CREATOR_LABELS[tab]+' content'} tabIndex={0} onWheel={e=>e.stopPropagation()} onTouchStart={e=>e.stopPropagation()} onTouchMove={e=>e.stopPropagation()}>
          {link&&<a className="creator-follow" href={link} target="_blank" rel="noopener noreferrer sponsored"><i className={icons[tab]} aria-hidden="true"/> VIEW {CREATOR_LABELS[tab].toUpperCase()} PROFILE ↗</a>}
          {!link?<p>Account not added yet.</p>:status==='loading'?<p>Loading posts…</p>:status==='error'?<p>Feed temporarily unavailable. <button type="button" onClick={()=>setRetry(n=>n+1)}>Retry</button></p>:!posts.length?<p>No synced posts yet. Visit the profile for the latest content.</p>:posts.map(post=><a key={post.id} className="creator-post" href={https(post.permalink)||link} target="_blank" rel="noopener noreferrer sponsored">{https(post.thumbnail_url)&&<img src={post.thumbnail_url!} alt="" loading="lazy"/>}<span>{post.caption||'View post'}{post.published_at&&<small>{new Date(post.published_at).toLocaleDateString()}</small>}</span></a>)}
        </div>
        <nav className="fz-tab-strip" role="tablist" aria-label="Creator social media">
          {CREATOR_PLATFORMS.map(p=><button type="button" key={p} role="tab" aria-selected={tab===p} className={'fz-tab-btn'+(tab===p?' fz-tab-active':'')} onClick={()=>{if(tab!==p){setPosts([]);setStatus('loading');setTab(p);}}}><i className={icons[p]} aria-hidden="true"/><span className="fz-tab-label">{CREATOR_LABELS[p]}</span></button>)}
        </nav>
      </div>
    </div></div>
    <style>{`
      .yat-creator-back{container-type:inline-size;container-name:yat-back}
      .yat-creator-back .yat-back-texture{width:100%;height:100%;overflow:hidden;background:#c2b9ae}
      .yat-creator-back .yat-back-inner{display:flex;flex-direction:column;min-height:0;height:calc(100% - 4cqi);margin:2cqi;border:1px solid #615247;box-sizing:border-box;overflow:hidden;border-radius:4px}
      .yat-creator-back .creator-hero{flex:none;display:flex;align-items:center;gap:3cqi;padding:2.5cqi;background:#181818;color:#fff;min-height:25cqi}
      .creator-hero img{width:25%;max-height:30cqi;object-fit:contain;border-radius:3px}
      .creator-hero>div{min-width:0;display:flex;flex-direction:column;gap:1.5cqi}
      .creator-hero small{font:700 3.2cqi/1.15 Oswald,Arial,sans-serif;color:#ffd84a}
      .creator-hero strong{font:800 6cqi/1.05 Oswald,Arial,sans-serif;text-transform:uppercase;overflow-wrap:anywhere}
      .creator-hero a{font:700 3.5cqi/1.25 Oswald,Arial,sans-serif;color:#fff;text-decoration:underline}
      .yat-creator-back .creator-fz{display:flex;flex-direction:column;flex:1 1 0%;min-height:0;overflow:hidden;background:#eee7dc;color:#21180e;cursor:default}
      .creator-heading{display:flex;align-items:center;justify-content:space-between;flex:none;padding:2cqi;gap:2cqi;font:700 3.5cqi/1.1 Oswald,Arial,sans-serif;border-bottom:1px solid #998f83}
      .creator-heading button,.creator-feed button{cursor:pointer;color:inherit;font:inherit;border:0;background:transparent;text-decoration:underline}
      .creator-feed{flex:1 1 0%;min-height:0;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;touch-action:pan-y;padding:2cqi;color:#21180e;font:400 4cqi/1.35 Arial,sans-serif}
      .creator-follow{display:block;text-align:center;padding:2cqi;background:#292621;color:#fff;border-radius:3px;text-decoration:none;font:700 3.7cqi/1.2 Oswald,Arial,sans-serif}
      .creator-post{display:flex;gap:2cqi;padding:2cqi 0;border-bottom:1px solid #c9bfb0;text-decoration:none;color:inherit;align-items:flex-start}
      .creator-post img{width:38%;aspect-ratio:1;object-fit:cover;border-radius:3px}
      .creator-post span{flex:1;min-width:0;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:5;-webkit-box-orient:vertical;overflow:hidden}
      .creator-post small{display:block;color:#625a51;font-size:3cqi}
      .yat-creator-back .fz-tab-strip{display:flex;flex:none;gap:0;width:100%}
      .yat-creator-back .fz-tab-btn{flex:1 1 0%;min-width:0;padding:2cqi 0;display:flex;flex-direction:column;align-items:center;gap:1cqi}
      .yat-creator-back .fz-tab-btn i{font-size:6cqi}
      .yat-creator-back .fz-tab-label{font-size:2.75cqi;white-space:nowrap}
    `}</style>
  </div>;
}
