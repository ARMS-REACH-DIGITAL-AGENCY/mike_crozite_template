import type { SponsorFlipCard } from '@/lib/sponsorFlipCards';
import CardPhoto from './CardPhoto';

// Same markup and typography as the player front. All sponsor-only CSS
// is scoped to this face; player rendering and identity are unchanged.
export default function MlbSponsorCardFront({sponsor,eager}:{sponsor:SponsorFlipCard;eager:boolean}){
  const club=sponsor.mlb;
  if(!club)return null;
  return <div className="yat-face yat-front yat-front-cq yat-mlb-sponsor-front">
    <div className="yat-bg"><CardPhoto srcs={sponsor.frontImage?[sponsor.frontImage]:[]} eager={eager}/></div>
    <div className="yat-shade"/>
    <div className="yat-front-print-frame" aria-hidden="true"/>
    <img className="yat-front-brand-watermark" src="/img/yatstats-logo-stacked-white.svg" alt="" aria-hidden="true"/>
    <span className="yat-sponsor-badge">{sponsor.demo?'DEMO':'SPONSOR'}</span>
    <div className="yat-front-content"><div className="yat-front-bottom-row">
      <div className="yat-front-left-meta">
        <div className="yat-name yat-front-name"><span>{sponsor.sponsorName}</span></div>
        <div className="yat-front-team-name">{club.teamName}</div>
        {/* Match the existing player card's organization-line height so a
            one-word mascot aligns with a player's surname and team line. */}
        <div className="yat-front-org-name yat-sponsor-org-spacer" aria-hidden="true">&nbsp;</div>
        <div className="yat-front-chip-stack">
          <span className="front-chip" title={club.standingsSeason?club.standingsSeason+' division standings':undefined}>{club.divisionPlace||'STANDINGS TBD'}</span>
          <span className="front-chip">MLB</span>
          {club.establishedYear&&<span className="front-chip">EST. {club.establishedYear}</span>}
          {club.championshipYears.length>0&&<div className="yat-front-year-dots">{club.championshipYears.map(year=><div className="yat-dot" key={year} title={'World Series champion '+year}>{"'"+String(year).slice(-2)}</div>)}</div>}
        </div>
      </div>
      <div className="yat-front-right-meta">
        {club.nextGame&&<div className="yat-front-next-game"><span className="front-chip">NEXT GAME</span><div className="yat-front-next-game-text"><span>{club.nextGame.dateLine}</span><span>{club.nextGame.opponentLine}</span><span>{club.nextGame.timeLine}</span></div></div>}
        <span className="yat-front-flip-button" style={{background:'#8a1538',border:'1px solid rgba(255,255,255,.38)'}}><span>FLIP FOR TICKETS</span></span>
      </div>
    </div></div>
    <style>{`

        .yat-mlb-sponsor-front {
          container-type: inline-size;
          container-name: yat-front;
          /* Corner geometry shared by the frame, the wordmark and the heart:
             the frame inset and the wordmark's width. */
          --yat-corner: clamp(7px,2.4cqi,10px);
          --yat-logo-w: clamp(35px,15.5cqi,57.5px);
          /* The wordmark sits this far up and left of the frame's corner. */
          --yat-logo-out: 3px;
        }
        /* Hairline inset, just like a printed baseball card: a full frame
           with the player copy kept inside it. At the wordmark (top left)
           the top and left rules fade to nothing just before its letters:
           the top row "YAT?" ends at .798w, the wider "STATS" row at .966w,
           and the letters end .458w below the frame top. The top right is
           a plain corner with the heart tucked inside it. */
        .yat-mlb-sponsor-front .yat-front-print-frame {
          position:absolute; z-index:2; pointer-events:none;
          inset:var(--yat-corner);
          border:0; box-shadow:none;
          --yat-rule: rgba(255,255,255,.66);
          background:
            linear-gradient(to right, transparent 0, var(--yat-rule) calc(.168 * var(--yat-logo-w) + 4px)) left calc(.798 * var(--yat-logo-w) + 2px - var(--yat-logo-out)) top 0 / calc(100% - .798 * var(--yat-logo-w) - 2px + var(--yat-logo-out)) 1px no-repeat,
            linear-gradient(to bottom, transparent 0, var(--yat-rule) calc(.09 * var(--yat-logo-w) + 4px)) left 0 top calc(.458 * var(--yat-logo-w) + 2px - var(--yat-logo-out)) / 1px calc(100% - .458 * var(--yat-logo-w) - 2px + var(--yat-logo-out)) no-repeat,
            linear-gradient(var(--yat-rule), var(--yat-rule)) right 0 top 0 / 1px 100% no-repeat,
            linear-gradient(var(--yat-rule), var(--yat-rule)) left 0 bottom 0 / 100% 1px no-repeat;
        }
        /* The PNG has more empty space above the letters than left of them
           (186px vs 37px of 1536), so lift it .097w: the letters then sit
           as far from the top edge as from the left. */
        .yat-mlb-sponsor-front .yat-front-brand-watermark {
          position:absolute; z-index:3; pointer-events:none;
          top:calc(var(--yat-corner) - .097 * var(--yat-logo-w) - var(--yat-logo-out)); left:calc(var(--yat-corner) - var(--yat-logo-out));
          width:var(--yat-logo-w); height:auto; max-height:38px;
          object-fit:contain; object-position:left top;
          /* Outline only: no drop shadow, which bled into the thin letters
             and read as a gray fill. */
        }
        /* The heart tucks into the frame's top-right corner, 4px inside both
           rules (its outline sits 9.8px down and 8.8px in from its 36px
           button's corner). */
        .yat-mlb-sponsor-front .yat-front-cq .yat-card-fav-slot {
          top:calc(var(--yat-corner) - 5.8px);
          right:calc(var(--yat-corner) - 4.8px);
        }

        .yat-mlb-sponsor-front .yat-front-content {
          height: 100%;
          display: flex;
          flex-direction: column;
          justify-content: flex-end;
          /* Sides and bottom clear the frame rule (inset 7-10px) by a hair. */
          padding: clamp(9px, 4.5cqi, 14px) clamp(13px, 5.4cqi, 18px) clamp(13px, 5.4cqi, 18px);
        }

        .yat-mlb-sponsor-front .yat-front-bottom-row {
          width: 100%;
          display: grid;
          grid-template-columns: minmax(0, 1fr) minmax(84px, 36%);
          align-items: end;
          gap: clamp(6px, 3cqi, 12px);
        }

        .yat-mlb-sponsor-front .yat-front-left-meta,
        .yat-mlb-sponsor-front .yat-front-right-meta {
          min-width: 0;
          display: flex;
          flex-direction: column;
        }

        .yat-mlb-sponsor-front .yat-front-left-meta {
          align-items: flex-start;
          gap: 0;
        }

        .yat-mlb-sponsor-front .yat-front-right-meta {
          align-items: flex-end;
          justify-content: flex-end;
          gap: clamp(3px, 1.7cqi, 5px);
        }

        .yat-mlb-sponsor-front .yat-front-name {
          font-family: var(--yat-font-compact, "Barlow Condensed", "Arial Narrow", sans-serif);
          font-size: clamp(22px, 12.8cqi, 40px);
          font-weight: 800;
          line-height: 0.92;
          letter-spacing: -0.015em;
          text-transform: uppercase;
          text-shadow: 0 2px 10px rgba(0,0,0,0.48);
          max-width: 100%;
          overflow-wrap: normal;
          word-break: normal;
        }

        .yat-mlb-sponsor-front .yat-front-name span {
          display: block;
          max-width: 100%;
        }

        .yat-mlb-sponsor-front .yat-front-team-name {
          margin-top: clamp(2px, 1.2cqi, 4px);
          max-width: 100%;
          font-size: clamp(8px, 4cqi, 13px);
          font-weight: 700;
          line-height: 1.02;
          color: rgba(255,255,255,0.96);
          text-shadow: 0 1px 6px rgba(0,0,0,0.35);
          overflow-wrap: anywhere;
        }

        .yat-mlb-sponsor-front .yat-front-org-name {
          margin-top: 1px;
          max-width: 100%;
          font-size: clamp(7px, 3cqi, 10px);
          font-weight: 400;
          line-height: 1.03;
          color: rgba(255,255,255,0.82);
          text-shadow: 0 1px 5px rgba(0,0,0,0.28);
          overflow-wrap: anywhere;
        }

        .yat-mlb-sponsor-front .yat-front-chip-stack {
          margin-top: clamp(4px, 2.2cqi, 6px);
          display: flex;
          flex-direction: column;
          align-items: flex-start;
          gap: clamp(2px, 1.2cqi, 3px);
          max-width: 100%;
        }

        .yat-mlb-sponsor-front .yat-front-chip-stack .front-chip,
        .yat-mlb-sponsor-front .yat-front-next-game .front-chip {
          display: inline-block;
          max-width: 100%;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          font-size: clamp(7px, 3cqi, 10px);
          line-height: 1;
          padding: clamp(3px, 1.2cqi, 5px) clamp(5px, 2.1cqi, 8px);
        }

        .yat-mlb-sponsor-front .yat-front-chip-stack .front-chip--commit {
          max-width: min(100%, 210px);
          white-space: normal;
          overflow-wrap: break-word;
          text-overflow: clip;
          line-height: 1.1;
        }

        .yat-mlb-sponsor-front .yat-front-chip-stack .front-chip--forty-man {
          background: rgba(10, 132, 255, 0.82);
          border-color: rgba(160, 210, 255, 0.72);
          color: #fff;
          letter-spacing: 0.04em;
        }

        .yat-mlb-sponsor-front .yat-front-year-dots {
          display: flex;
          gap: clamp(2px, 1.2cqi, 4px);
          flex-wrap: wrap;
          margin-top: 1px;
          max-width: 100%;
        }

        .yat-mlb-sponsor-front .yat-front-year-dots .yat-dot {
          width: clamp(17px, 7cqi, 23px);
          height: clamp(17px, 7cqi, 23px);
          font-size: clamp(8px, 3cqi, 11px);
        }

        .yat-mlb-sponsor-front .yat-front-next-game {
          display: flex;
          flex-direction: column;
          align-items: flex-end;
          gap: clamp(2px, 1.2cqi, 5px);
          max-width: 100%;
        }

        .yat-mlb-sponsor-front .yat-front-next-game-text {
          text-align: right;
          font-size: clamp(7px, 3cqi, 10px);
          font-weight: 700;
          line-height: 1.1;
          color: #fff;
          text-shadow: 0 1px 6px rgba(0,0,0,0.35);
          display: flex;
          flex-direction: column;
          gap: 1px;
          max-width: 100%;
        }

        .yat-mlb-sponsor-front .yat-front-flip-button {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: clamp(5px, 2cqi, 8px);
          min-height: clamp(20px, 8cqi, 24px);
          padding: 0 clamp(7px, 3cqi, 10px);
          border-radius: clamp(4px, 2cqi, 6px);
          color: #fff;
          font-size: clamp(8px, 3.2cqi, 10px);
          font-weight: 900;
          line-height: 1;
          letter-spacing: 0.03em;
          text-transform: uppercase;
          box-shadow: 0 2px 8px rgba(0,0,0,0.24);
          margin-top: 2px;
          white-space: nowrap;
          max-width: 100%;
        }

        @container yat-front (max-width: 230px) {
          .yat-mlb-sponsor-front .yat-front-bottom-row {
            grid-template-columns: minmax(0, 1fr) minmax(72px, 34%);
            gap: 5px;
          }

          .yat-mlb-sponsor-front .yat-front-name {
            font-size: clamp(19px, 12cqi, 27px);
          }

          .yat-mlb-sponsor-front .yat-front-team-name {
            font-size: clamp(7px, 3.4cqi, 10px);
          }

          .yat-mlb-sponsor-front .yat-front-org-name {
            font-size: clamp(6px, 2.8cqi, 8px);
          }

          .yat-mlb-sponsor-front .yat-front-next-game-text {
            display: none;
          }

          .yat-mlb-sponsor-front .yat-front-next-game .front-chip {
            font-size: clamp(6px, 2.8cqi, 8px);
            padding: 3px 5px;
          }

          .yat-mlb-sponsor-front .yat-front-flip-button {
            min-height: 20px;
            padding: 0 7px;
            font-size: 8px;
          }
        }

        @container yat-front (max-width: 190px) {
          .yat-mlb-sponsor-front .yat-front-content {
            padding: 8px 12px 12px;
          }

          .yat-mlb-sponsor-front .yat-front-bottom-row {
            grid-template-columns: 1fr;
            gap: 6px;
          }

          .yat-mlb-sponsor-front .yat-front-right-meta {
            align-items: flex-start;
          }

          .yat-mlb-sponsor-front .yat-front-next-game {
            display: none;
          }

          .yat-mlb-sponsor-front .yat-front-name {
            font-size: clamp(19px, 13cqi, 25px);
          }

          .yat-mlb-sponsor-front .yat-front-flip-button {
            align-self: flex-end;
          }
        }
      
      .yat-mlb-sponsor-front .yat-front-content{box-sizing:border-box;z-index:3}
      .yat-mlb-sponsor-front .yat-sponsor-badge{top:calc(var(--yat-corner) + 3px);right:calc(var(--yat-corner) + 3px);z-index:4}
      .yat-mlb-sponsor-front .yat-sponsor-org-spacer{visibility:hidden}
      .yat-mlb-sponsor-front .yat-front-team-name{white-space:nowrap}
      .yat-mlb-sponsor-front .yat-front-name{overflow-wrap:anywhere}
      .yat-mlb-sponsor-front .yat-front-flip-button{text-align:center;white-space:normal}
      @container yat-front (max-width:230px){
        .yat-mlb-sponsor-front .yat-front-bottom-row{grid-template-columns:minmax(0,1fr) minmax(0,42%);gap:3px}
        .yat-mlb-sponsor-front .yat-front-next-game{display:flex}
        .yat-mlb-sponsor-front .yat-front-next-game-text{display:flex;font-size:clamp(5px,2.8cqi,9px);overflow-wrap:anywhere}
        .yat-mlb-sponsor-front .yat-front-right-meta{align-items:flex-end}
        .yat-mlb-sponsor-front .yat-front-next-game .front-chip{font-size:clamp(6px,3cqi,8px);padding:2px 3px}
        .yat-mlb-sponsor-front .yat-front-flip-button{font-size:clamp(6px,3cqi,8px);padding:0 3px;min-height:15px}
      }
    `}</style>
  </div>;
}
