import type { FaceDesign } from '@/lib/sponsorCardDesign';
import { hasSponsorText } from '@/lib/sponsorCardDesign';

export default function SponsorArtworkFace({image,alt,design,side,eager=false,preview=false,url,brandFrame=false}:{image:string;alt:string;design:FaceDesign;side:'front'|'back';eager?:boolean;preview?:boolean;url?:string;brandFrame?:boolean}) {
  const overlay=hasSponsorText(design);
  const creatorFront=brandFrame&&side==='front';
  const left={transform:'translate('+design.leftX+'%, '+design.leftY+'%)'};
  const right={transform:'translate('+design.rightX+'%, '+design.rightY+'%)'};
  return <div className={'yat-face yat-'+side+' yat-sponsor-art-design'+(preview?' yat-sponsor-art-preview':'')+(creatorFront?' yat-creator-front-framed':'')}>
    {image&&<img className="yat-sponsor-design-image" src={image} alt={alt} loading={eager?'eager':'lazy'} style={{objectPosition:design.imageX+'% '+design.imageY+'%',transform:'scale('+design.zoom/100+')',transformOrigin:design.imageX+'% '+design.imageY+'%'}}/>}
    {overlay&&<div className="yat-shade"/>}
    {creatorFront ? <>
      {/* A real, opaque white rule, above the artwork. The top-left gap
          is reserved for the same stacked logo used on every player card. */}
      <div className="yat-creator-white-frame" aria-hidden="true" style={{position:'absolute',inset:'clamp(7px,2.4cqi,10px)',zIndex:5,pointerEvents:'none'}}>
        <svg viewBox="0 0 500 700" preserveAspectRatio="none" width="100%" height="100%" style={{display:'block',overflow:'visible'}}>
          <path d="M 105 0 H 500 V 700 H 0 V 64" fill="none" stroke="#000" strokeOpacity=".65" strokeWidth="2.8" vectorEffect="non-scaling-stroke"/>
          <path d="M 105 0 H 500 V 700 H 0 V 64" fill="none" stroke="#fff" strokeWidth="1.5" vectorEffect="non-scaling-stroke"/>
        </svg>
      </div>
      <img className="yat-front-brand-watermark yat-creator-frame-logo" src="/img/yatstats-logo-stacked-white.svg" alt="" aria-hidden="true" style={{zIndex:6,filter:'drop-shadow(0 0 1px #000)'}}/>
    </> : (overlay||brandFrame)&&<>
      <div className="yat-front-print-frame" aria-hidden="true"/>
      <img className="yat-front-brand-watermark" src="/img/yatstats-logo-stacked-white.svg" alt="" aria-hidden="true"/>
    </>}
    {overlay&&<>
      {design.designation&&<span className="yat-sponsor-badge">{design.designation}</span>}
      <div className={'yat-front-content'+(side==='back'?' yat-sponsor-design-back-content':'')}>
        <div className="yat-front-bottom-row">
          <div className="yat-front-left-meta" style={left}>
            {design.name&&<div className={'yat-name yat-front-name'+(side==='back'?' ybm-name':'')}><span>{design.name}</span>{design.lastName&&<span>{design.lastName}</span>}</div>}
            {design.secondary&&<div className={'yat-front-team-name'+(side==='back'?' ybm-team':'')}>{design.secondary}</div>}
            {design.description&&<div className="yat-front-org-name">{design.description}</div>}
            <div className="yat-front-chip-stack">{[design.chip1,design.chip2,design.chip3].filter(Boolean).map((v,i)=><span key={i} className="front-chip" style={{width:'fit-content'}}>{v}</span>)}</div>
          </div>
          <div className="yat-front-right-meta" style={right}>
            <div className="yat-front-next-game">
              {(design.heading||design.eventDate||design.message||design.eventTime)&&<span className="front-chip" style={{width:'fit-content'}}>{design.heading||'NEXT GAME'}</span>}
              {(design.eventDate||design.message||design.eventTime)&&<div className="yat-front-next-game-text">{design.eventDate&&<span>{design.eventDate}</span>}{design.message&&<span>{design.message}</span>}{design.eventTime&&<span>{design.eventTime}</span>}</div>}
            </div>
            {design.cta&&(side==='back'&&url&&!preview?<a className="yat-front-flip-button" href={url} target="_blank" rel="noopener sponsored">{design.cta}</a>:<span className="yat-front-flip-button">{design.cta}</span>)}
          </div>
        </div>
      </div>
    </>}
    {side==='back'&&url&&!preview&&!design.cta&&<a className="yat-sponsor-cta" href={url} target="_blank" rel="noopener sponsored" aria-label={alt+': learn more'}/>}
    <style>{`
        .yat-sponsor-art-design {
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
        .yat-sponsor-art-design .yat-front-print-frame {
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
        .yat-sponsor-art-design .yat-front-brand-watermark {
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
        .yat-front-cq .yat-card-fav-slot {
          top:calc(var(--yat-corner) - 5.8px);
          right:calc(var(--yat-corner) - 4.8px);
        }

        .yat-sponsor-art-design .yat-front-content {
          height: 100%;
          display: flex;
          flex-direction: column;
          justify-content: flex-end;
          /* Sides and bottom clear the frame rule (inset 7-10px) by a hair. */
          padding: clamp(9px, 4.5cqi, 14px) clamp(13px, 5.4cqi, 18px) clamp(13px, 5.4cqi, 18px);
        }

        .yat-sponsor-art-design .yat-front-bottom-row {
          width: 100%;
          display: grid;
          grid-template-columns: minmax(0, 1fr) minmax(84px, 36%);
          align-items: end;
          gap: clamp(6px, 3cqi, 12px);
        }

        .yat-sponsor-art-design .yat-front-left-meta, .yat-sponsor-art-design .yat-front-right-meta {
          min-width: 0;
          display: flex;
          flex-direction: column;
        }

        .yat-sponsor-art-design .yat-front-left-meta {
          align-items: flex-start;
          gap: 0;
        }

        .yat-sponsor-art-design .yat-front-right-meta {
          align-items: flex-end;
          justify-content: flex-end;
          gap: clamp(3px, 1.7cqi, 5px);
        }

        .yat-sponsor-art-design .yat-front-name {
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

        .yat-sponsor-art-design .yat-front-name span {
          display: block;
          max-width: 100%;
        }

        .yat-sponsor-art-design .yat-front-team-name {
          margin-top: clamp(2px, 1.2cqi, 4px);
          max-width: 100%;
          font-size: clamp(8px, 4cqi, 13px);
          font-weight: 700;
          line-height: 1.02;
          color: rgba(255,255,255,0.96);
          text-shadow: 0 1px 6px rgba(0,0,0,0.35);
          overflow-wrap: anywhere;
        }

        .yat-sponsor-art-design .yat-front-org-name {
          margin-top: 1px;
          max-width: 100%;
          font-size: clamp(7px, 3cqi, 10px);
          font-weight: 400;
          line-height: 1.03;
          color: rgba(255,255,255,0.82);
          text-shadow: 0 1px 5px rgba(0,0,0,0.28);
          overflow-wrap: anywhere;
        }

        .yat-sponsor-art-design .yat-front-chip-stack {
          margin-top: clamp(4px, 2.2cqi, 6px);
          display: flex;
          flex-direction: column;
          align-items: flex-start;
          gap: clamp(2px, 1.2cqi, 3px);
          max-width: 100%;
        }

        .yat-sponsor-art-design .yat-front-chip-stack .front-chip, .yat-sponsor-art-design .yat-front-next-game .front-chip {
          display: inline-block;
          max-width: 100%;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          font-size: clamp(7px, 3cqi, 10px);
          line-height: 1;
          padding: clamp(3px, 1.2cqi, 5px) clamp(5px, 2.1cqi, 8px);
        }

        .yat-sponsor-art-design .yat-front-chip-stack .front-chip--commit {
          max-width: min(100%, 210px);
          white-space: normal;
          overflow-wrap: break-word;
          text-overflow: clip;
          line-height: 1.1;
        }

        .yat-sponsor-art-design .yat-front-chip-stack .front-chip--forty-man {
          background: rgba(10, 132, 255, 0.82);
          border-color: rgba(160, 210, 255, 0.72);
          color: #fff;
          letter-spacing: 0.04em;
        }

        .yat-sponsor-art-design .yat-front-year-dots {
          display: flex;
          gap: clamp(2px, 1.2cqi, 4px);
          flex-wrap: wrap;
          margin-top: 1px;
          max-width: 100%;
        }

        .yat-sponsor-art-design .yat-front-year-dots .yat-dot {
          width: clamp(17px, 7cqi, 23px);
          height: clamp(17px, 7cqi, 23px);
          font-size: clamp(8px, 3cqi, 11px);
        }

        .yat-sponsor-art-design .yat-front-next-game {
          display: flex;
          flex-direction: column;
          align-items: flex-end;
          gap: clamp(2px, 1.2cqi, 5px);
          max-width: 100%;
        }

        .yat-sponsor-art-design .yat-front-next-game-text {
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

        .yat-sponsor-art-design .yat-front-flip-button {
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
          .yat-sponsor-art-design .yat-front-bottom-row {
            grid-template-columns: minmax(0, 1fr) minmax(72px, 34%);
            gap: 5px;
          }

          .yat-sponsor-art-design .yat-front-name {
            font-size: clamp(19px, 12cqi, 27px);
          }

          .yat-sponsor-art-design .yat-front-team-name {
            font-size: clamp(7px, 3.4cqi, 10px);
          }

          .yat-sponsor-art-design .yat-front-org-name {
            font-size: clamp(6px, 2.8cqi, 8px);
          }

          .yat-sponsor-art-design .yat-front-next-game-text {
            display: none;
          }

          .yat-sponsor-art-design .yat-front-next-game .front-chip {
            font-size: clamp(6px, 2.8cqi, 8px);
            padding: 3px 5px;
          }

          .yat-sponsor-art-design .yat-front-flip-button {
            min-height: 20px;
            padding: 0 7px;
            font-size: 8px;
          }
        }

        @container yat-front (max-width: 190px) {
          .yat-sponsor-art-design .yat-front-content {
            padding: 8px 12px 12px;
          }

          .yat-sponsor-art-design .yat-front-bottom-row {
            grid-template-columns: minmax(0, 1fr) minmax(60px, 34%);
            gap: 6px;
          }

          .yat-sponsor-art-design .yat-front-right-meta {
            align-items: flex-end;
          }

          .yat-sponsor-art-design .yat-front-next-game {
            display: flex;
          }

          .yat-sponsor-art-design .yat-front-name {
            font-size: clamp(19px, 13cqi, 25px);
          }

          .yat-sponsor-art-design .yat-front-flip-button {
            align-self: flex-end;
          }
        }
      
      .yat-sponsor-art-design{overflow:hidden;background:#0b0b0b;color:#fff;position:absolute;inset:0;container-type:inline-size;container-name:yat-front}
      .yat-sponsor-art-design .yat-sponsor-design-image{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;display:block}
      .yat-sponsor-art-design .yat-front-content{position:relative;box-sizing:border-box;z-index:3}
      .yat-creator-front-framed{isolation:isolate}
      .yat-creator-front-framed .yat-sponsor-design-image{z-index:0}
      .yat-creator-front-framed .yat-creator-white-frame{inset:7px;inset:clamp(7px,2.4cqi,10px);background:none;border:0;opacity:1;visibility:visible}
      .yat-creator-front-framed .yat-creator-frame-logo{display:block;opacity:1;visibility:visible}
      .yat-sponsor-art-design .yat-front-name{overflow-wrap:normal;color:#fff}
      .yat-sponsor-art-design .yat-front-flip-button{background:#8a1538;border:1px solid rgba(255,255,255,.38);white-space:nowrap;text-align:center;text-decoration:none;overflow:hidden;text-overflow:ellipsis}
      .yat-sponsor-art-design .yat-front-next-game-text{overflow-wrap:anywhere}
      .yat-sponsor-art-design .yat-sponsor-design-back-content{justify-content:flex-start}
      .yat-sponsor-art-design .yat-sponsor-design-back-content .yat-front-bottom-row{height:100%;align-items:start}
      .yat-sponsor-art-design .yat-sponsor-design-back-content .yat-front-right-meta{align-self:end}
      .yat-sponsor-art-design .ybm-name{font:700 clamp(11px,5cqi,22px)/1.1 "Bebas Neue",sans-serif;letter-spacing:.04em;color:#fff;text-transform:uppercase;text-shadow:0 1px 4px rgba(0,0,0,.7)}
      .yat-sponsor-art-design .ybm-team{font:600 clamp(6px,2.6cqi,12px)/1.25 Oswald,sans-serif;letter-spacing:.05em;color:rgba(255,255,255,.95);text-transform:uppercase;text-shadow:0 1px 3px rgba(0,0,0,.6)}
      .yat-sponsor-art-preview{position:absolute;inset:0;transform:none!important;backface-visibility:visible!important}
    `}</style>
  </div>;
}
