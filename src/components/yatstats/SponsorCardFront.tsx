import type { SponsorFlipCard } from '@/lib/sponsorFlipCards';
import CardPhoto from './CardPhoto';
import CardFrontStyles from './CardFrontStyles';

export default function SponsorCardFront({ sponsor, eager }: { sponsor: SponsorFlipCard; eager: boolean }) {
  const parts=sponsor.sponsorName.trim().split(/\s+/);
  const first=parts.length>1?parts.slice(0,-1).join(' '):parts[0];
  const last=parts.length>1?parts[parts.length-1]:'';
  return <div className="yat-face yat-front yat-front-cq yat-sponsor-player-front">
    <div className="yat-bg" style={{background:'#171717'}}><CardPhoto key={sponsor.frontImage} srcs={sponsor.frontImage?[sponsor.frontImage]:[]} eager={eager}/></div>
    <div className="yat-shade" />
    <div className="yat-front-print-frame" aria-hidden="true" />
    <img className="yat-front-brand-watermark" src="/img/yatstats-logo-stacked-white.svg" alt="" aria-hidden="true" />
    <span className="yat-sponsor-badge">{sponsor.demo?'DEMO':'SPONSOR'}</span>
    <div className="yat-front-content"><div className="yat-front-bottom-row">
      <div className="yat-front-left-meta">
        <div className="yat-name yat-front-name"><span>{first}</span>{last&&<span>{last}</span>}</div>
        {sponsor.teamName&&<div className="yat-front-team-name">{sponsor.teamName}</div>}
        <div className="yat-front-chip-stack"><span className="front-chip">SPONSOR</span>{sponsor.levelLabel&&<span className="front-chip">{sponsor.levelLabel}</span>}</div>
      </div>
      <div className="yat-front-right-meta">
        {sponsor.nextGame&&<div className="yat-front-next-game"><span className="front-chip">NEXT GAME</span><div className="yat-front-next-game-text"><span>{sponsor.nextGame.dateLine}</span><span>{sponsor.nextGame.opponentLine}</span><span>{sponsor.nextGame.timeLine}</span></div></div>}
        <span className="yat-front-flip-button" style={{background:'#8a1538',border:'1px solid rgba(255,255,255,.38)'}}>{sponsor.flipLabel||'FLIP FOR DETAILS'}</span>
      </div>
    </div></div>
    <CardFrontStyles />
    <style>{`
      .yat-sponsor-player-front .yat-front-name{overflow-wrap:anywhere}
      .yat-sponsor-player-front .yat-sponsor-badge{top:calc(var(--yat-corner) + 3px);right:calc(var(--yat-corner) + 3px)}
      @container yat-front (max-width:230px){.yat-sponsor-player-front .yat-front-next-game-text{display:flex;font-size:clamp(6px,2.8cqi,9px);overflow-wrap:anywhere}}
      @container yat-front (max-width:190px){.yat-sponsor-player-front .yat-front-next-game{display:flex;align-items:flex-end}.yat-sponsor-player-front .yat-front-right-meta{align-items:flex-end}.yat-sponsor-player-front .yat-front-bottom-row{grid-template-columns:minmax(0,1fr) minmax(0,42%);gap:3px}.yat-sponsor-player-front .yat-front-flip-button{font-size:clamp(6px,3cqi,8px);padding:0 4px;white-space:normal;text-align:center}}
    `}</style>
  </div>;
}
