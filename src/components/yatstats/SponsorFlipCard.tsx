'use client';

// A sponsor's 5x7 flip card in a school gallery (src/lib/sponsorFlipCards.ts).
// Same card shell as a player card (.yat-card > .yat-card-inner > .yat-flip
// with a front and a back face), so it has the same size, frame and flip.
// It deliberately has no data-playerid: the gallery's player scripts
// (filters, sorts, favorites, Flip All, the headshot strip, the alumni
// count) only look at cards with a playerid, so they leave it alone.
import { useCallback, useState, type KeyboardEvent, type MouseEvent } from 'react';
import type { SponsorFlipCard as Sponsor, SponsorSection } from '@/lib/sponsorFlipCards';
import MlbSponsorCardFront from './MlbSponsorCardFront';
import SponsorMlbCardBack from './SponsorMlbCardBack';
import SponsorArtworkFace from './SponsorArtworkFace';
import { blankFace } from '@/lib/sponsorCardDesign';
import SponsorCreatorCardBack from './SponsorCreatorCardBack';

export default function SponsorFlipCard({ sponsor, section, eager = false }: {
  sponsor: Sponsor; section: SponsorSection; eager?: boolean;
}) {
  const [flipped, setFlipped] = useState(false);
  const toggle = useCallback(() => setFlipped((v) => !v), []);
  const onClick = (event: MouseEvent<HTMLElement>) => {
    if ((event.target as Element).closest('a,button,[data-sponsor-interactive]')) { event.stopPropagation(); return; }
    // The page also has a delegated card-click handler; this card flips itself.
    event.stopPropagation();
    toggle();
  };
  const onKey = (event: KeyboardEvent<HTMLElement>) => {
    if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return;
    event.preventDefault();
    toggle();
  };
  const url = String(sponsor.destinationUrl || '').trim();
  return (
    <div
      data-player-card-wrap="true"
      data-sponsor-wrap={section}
      data-sponsor-id={sponsor.id}
      data-sponsor-mlb-team-id={sponsor.mlb?.teamId}
      data-sponsor-team-logo={sponsor.mlb?.logoUrl}
      data-sponsor-team-name={sponsor.mlb?.teamName}
    >
      <article
        className={'yat-card yat-sponsor-card' + (flipped ? ' is-flipped' : '')}
        data-sponsor-card="true"
        id={`sponsor-${section}-${sponsor.id}`}
        data-sponsor-id={sponsor.id}
        role={flipped && (sponsor.mlb || sponsor.creator) ? undefined : 'button'}
        tabIndex={flipped && (sponsor.mlb || sponsor.creator) ? -1 : 0}
        aria-pressed={flipped && (sponsor.mlb || sponsor.creator) ? undefined : flipped}
        aria-label={`${sponsor.sponsorName} sponsor card. Tap to flip.`}
        onClick={onClick}
        onKeyDown={onKey}
      >
        <div className="yat-card-inner">
          <div className="yat-flip">
            {sponsor.mlb ? <MlbSponsorCardFront sponsor={sponsor} eager={eager}/> : (sponsor.design || sponsor.creator) ? <SponsorArtworkFace image={sponsor.frontImage} alt={sponsor.frontAlt} design={sponsor.design?.front || blankFace()} side="front" eager={eager} brandFrame={Boolean(sponsor.creator)}/> : <div className="yat-face yat-front yat-sponsor-face">
              {sponsor.frontImage ? <img src={sponsor.frontImage} alt={sponsor.frontAlt} loading={eager ? 'eager' : 'lazy'} decoding="async" /> : <div className="yat-sponsor-demo-art"><small>YAT?STATS</small><strong>{sponsor.sponsorName}</strong><span>PARTNER CARD</span></div>}
              <span className="yat-sponsor-badge">{sponsor.demo ? 'DEMO' : 'FOUNDING PARTNER'}</span>
            </div>}
            {sponsor.mlb ? <SponsorMlbCardBack key={sponsor.mlb.teamId} sponsor={sponsor} visible={flipped} onFlipBack={toggle}/> : sponsor.creator ? <SponsorCreatorCardBack sponsor={sponsor} visible={flipped} onFlipBack={toggle}/> : sponsor.design ? <SponsorArtworkFace image={sponsor.backImage} alt={sponsor.backAlt} design={sponsor.design.back} side="back" url={url}/> : <div className="yat-face yat-back yat-sponsor-face">
              {sponsor.backImage ? <img src={sponsor.backImage} alt={sponsor.backAlt} loading="lazy" decoding="async" /> : <div className="yat-sponsor-demo-art is-back"><small>{sponsor.sponsorName}</small><strong>{sponsor.demoMessage || 'Supporting hometown baseball'}</strong>{url && <span>LEARN MORE</span>}</div>}
              {url && (
                <a className="yat-sponsor-cta" href={url} target="_blank" rel="noopener sponsored"
                  aria-label={`${sponsor.sponsorName}: ${sponsor.demo ? 'learn more' : 'see if you qualify'}`} />
              )}
            </div>}
          </div>
        </div>
      </article>
      <style>{`
        .yat-sponsor-card{cursor:pointer}
        .yat-sponsor-card:focus-visible{outline:3px solid #e5ba42;outline-offset:3px}
        .yat-sponsor-face{overflow:hidden;background:#0b0b0b}
        .yat-sponsor-face>img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block}
        .yat-sponsor-badge{position:absolute;top:6px;right:6px;z-index:2;padding:2px 5px;border-radius:3px;background:rgba(0,0,0,.62);color:#ffd84a;font:800 8px/1 Oswald,Arial,sans-serif;letter-spacing:.08em}
        .yat-sponsor-cta{position:absolute;left:8%;right:8%;bottom:4%;height:12%;z-index:2;border-radius:6px}
        .yat-sponsor-demo-art{position:absolute;inset:0;padding:16% 8%;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:10%;text-align:center;color:#fff;background:linear-gradient(155deg,#111,#333 70%,#111);overflow:hidden;border:3px solid #555;box-sizing:border-box;font-family:Oswald,Arial,sans-serif}
        .yat-sponsor-demo-art small{font-size:12px;text-transform:uppercase;color:#ddd;overflow-wrap:anywhere}
        .yat-sponsor-demo-art strong{font-size:clamp(14px,2vw,26px);line-height:1.15;overflow-wrap:anywhere;max-width:100%}
        .yat-sponsor-demo-art.is-back strong{font-size:clamp(11px,1.4vw,19px)}
        .yat-sponsor-demo-art span{position:absolute;bottom:6%;left:5%;right:5%;font-size:10px;letter-spacing:.08em;color:#fff}
        .yat-sponsor-cta:focus-visible{outline:3px solid #fff}
      `}</style>
    </div>
  );
}
