'use client';
import {useId} from 'react';

// The bracket's blue day sky and three illuminated towers, redrawn in the
// sponsor card's own 20:7 coordinate space. No shared bracket CSS, fixed
// positioning, or global SVG IDs. Safe with multiple cards in a gallery.
export default function SponsorBallparkBackdrop({scene}:{scene:'day'|'night'}){
  const id=useId().replace(/[^A-Za-z0-9_-]/g,'');
  const sky=id+'-sky',glow=id+'-glow',cloud=id+'-cloud',bloom=id+'-bloom';
  return <svg className="mlb-banner-scene" viewBox="0 0 600 210" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id={sky} x1="0" y1="0" x2="0" y2="1">{scene==='day'?<><stop offset="0" stopColor="#1d64c4"/><stop offset=".55" stopColor="#4c9ae6"/><stop offset="1" stopColor="#a9d4f6"/></>:<><stop offset="0" stopColor="#020308"/><stop offset=".6" stopColor="#070a18"/><stop offset="1" stopColor="#111633"/></>}</linearGradient>
      <radialGradient id={glow}><stop offset="0" stopColor="#fffbe8" stopOpacity=".7"/><stop offset=".3" stopColor="#fff1c4" stopOpacity=".23"/><stop offset="1" stopColor="#fff1c4" stopOpacity="0"/></radialGradient>
      <filter id={cloud} x="-30%" y="-200%" width="160%" height="500%"><feGaussianBlur stdDeviation="6 3"/></filter>
      {/* Same lamp bloom as FantasyTimeline/BallparkScene, with card-local IDs. */}
      <filter id={bloom} x="-20%" y="-60%" width="140%" height="220%"><feGaussianBlur stdDeviation="1.6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    </defs>
    <rect width="600" height="210" fill={'url(#'+sky+')'}/>
    {scene==='day'?<g fill="#fff" filter={'url(#'+cloud+')'} opacity=".66">{[[68,42,55],[235,27,77],[419,61,82],[560,35,46],[315,120,64]].map(([x,y,w])=><g key={x}><ellipse cx={x} cy={y} rx={w} ry={w*.095}/><ellipse cx={x+w*.25} cy={y-4} rx={w*.5} ry={w*.06}/></g>)}</g>:
      <g>{[{x:34,y:22,w:104,o:.45},{x:462,y:22,w:104,o:.45},{x:246,y:12,w:108,o:1}].map(({x,y,w,o})=><g key={x} opacity={o}>
        <ellipse cx={x+w/2} cy={y+13} rx={w*1.8} ry={w*.8} fill={'url(#'+glow+')'}/>
        <g stroke="#555966" strokeWidth="1.1" fill="none" opacity=".75"><path d={'M'+(x+w/2-7)+' '+(y+26)+' L'+(x+w/2-12)+' 210 M'+(x+w/2+7)+' '+(y+26)+' L'+(x+w/2+12)+' 210'}/>{Array.from({length:7},(_,i)=>{const top=y+26+i*(210-y-26)/7,bottom=y+26+(i+1)*(210-y-26)/7;return <path key={i} d={'M'+(x+w/2-9)+' '+top+' L'+(x+w/2+9)+' '+bottom+' M'+(x+w/2+9)+' '+top+' L'+(x+w/2-9)+' '+bottom}/>})}</g>
        <rect x={x-3} y={y-3} width={w+6} height="29" rx="2" fill="#0e1119"/>
        <g filter={'url(#'+bloom+')'}>{Array.from({length:52},(_,i)=><circle key={i} cx={x+3+(i%13)*(w-6)/12} cy={y+2+Math.floor(i/13)*6} r="2.1" fill="#fffdf4"/>)}</g>
      </g>)}</g>}
  </svg>;
}
