// Draws the Digest's Daily Double (Pete, Nov 30 2026) as one picture; cut it into the slices in
// public/img/newsletter/daily-double (top band 0 to the cards' top, then one slice per card).
//   node scripts/newsletter-daily-double-art.cjs out.png pair  "<flyer>::PROGRAM ANNOUNCEMENT::fit" "<card>::SPONSOR ANNOUNCEMENT::cover"
//   node scripts/newsletter-daily-double-art.cjs out.png stack "<flyer>::PROGRAM ANNOUNCEMENT::fit" "<card>::SPONSOR ANNOUNCEMENT::cover"
// pair: 1200 px, shown at 600 (computers). stack: one card wide, the cards one above the other,
// 700 px, shown at 350 (phones, and a school with only the sponsor card).
//
// Every size is measured from Pete's mock-ups (Nov 30 2026), in units of the burst's width = 1080
// (the burst always spans the picture's full width; his mock-ups use this same lettering):
//   DID YOU KNOW...? callout: top 200, 58 tall, 428 wide, centered (on the red, inside the arch).
//   The burst ends 22 under the callout in a flat, outlined edge (logo-cut.png, 280 tall), a half
//   starburst; then a white gap of 10 px as shown (20 in the picture), then the cards (Pete's
//   second mock-up).
//   Cards: the 5:7 flip-card face. pair: 519 wide, 6 apart. stack: 1044 wide.
//   Badge words: the logo's own lettering (yellow, dark outline, drop shadow).
//   Badge: right under its card, as wide as the card, about 0.12 of the card's width tall.
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const [,, out, variant, ...cards] = process.argv; // cards: "image::badge::mode"
const b64 = (f) => 'data:' + (f.endsWith('.png') ? 'image/png' : f.endsWith('.webp') ? 'image/webp' : 'image/jpeg') + ';base64,' + fs.readFileSync(f).toString('base64');
(async () => {
  const stack = variant === 'stack';
  const W = stack ? 700 : 1200, u = W / 1080, r = (v) => Math.round(v * u);
  const CALL = { top: r(200), h: r(58), w: r(428) };
  const BURST = r(280), TOP = BURST + 20, CW = r(stack ? 1044 : 519), GAP = stack ? 0 : r(6), CH = Math.round(CW * 7 / 5);
  const BADGE_H = Math.round(CW * 0.12), BADGE_GAP = r(stack ? 4 : 15), STACK_GAP = r(48);
  const ROW = CH + BADGE_GAP + BADGE_H + STACK_GAP; // one stacked card with its badge
  const n = cards.length, x0 = Math.round((W - (stack ? CW : n * CW + (n - 1) * GAP)) / 2);
  const at = (i) => stack ? { x: x0, y: TOP + i * ROW } : { x: x0 + i * (CW + GAP), y: TOP };
  const H = stack ? TOP + n * ROW - STACK_GAP + r(10) : TOP + CH + BADGE_GAP + BADGE_H + r(14);
  const font = fs.readFileSync(path.join(process.cwd(), 'public/fonts/lilita-one-latin.woff2')).toString('base64');
  const logo = b64(path.join(process.cwd(), 'public/img/newsletter/daily-double/logo-cut.png'));
  const badgeFont = Math.round(CW * 0.85 / 12.6); // Lilita One: the badge's words fill about 85% of it
  const callFont = Math.round(CALL.h * 0.52), line = Math.max(2, Math.round(CALL.h * 0.08));
  const cardHtml = cards.map((c, i) => {
    const [img, badge, mode] = c.split('::'); const src = b64(img); const { x, y } = at(i);
    const face = mode === 'fit'
      ? `<div style="position:absolute;inset:-30px;background:url(${src}) center/cover;filter:blur(18px) brightness(.55)"></div><img src="${src}" style="position:absolute;left:0;top:50%;width:100%;transform:translateY(-50%)">`
      : `<img src="${src}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover">`;
    return `<div style="position:absolute;z-index:1;left:${x}px;top:${y}px;width:${CW}px;height:${CH}px;overflow:hidden;background:#111;border-radius:${r(8)}px;box-shadow:0 1px 2px rgba(0,0,0,.12),0 6px 14px rgba(0,0,0,.18)">${face}</div>`
      + `<div class="badge" style="left:${x}px;top:${y + CH + BADGE_GAP}px"><span class="bt"><span class="sh">${badge}</span><span class="fg">${badge}</span></span></div>`;
  }).join('');
  const html = `<html><head><style>@font-face{font-family:Lilita;src:url(data:font/woff2;base64,${font}) format('woff2')}
    body{margin:0;background:#fff}#c{position:relative;width:${W}px;height:${H}px;background:#fff;overflow:hidden}
    .badge,.callout{position:absolute;box-sizing:border-box;display:flex;align-items:center;justify-content:center;white-space:nowrap;border:${line}px solid #173b21;font-family:Lilita,sans-serif;letter-spacing:1px}
    .badge{z-index:1;width:${CW}px;height:${BADGE_H}px;border-radius:${r(12)}px;font-size:${badgeFont}px;background:#d0021b}
    .bt{position:relative;display:inline-block;line-height:1;margin-top:-${Math.round(badgeFont * 0.1)}px}
    .bt span{display:block;-webkit-text-stroke:${(badgeFont * 0.16).toFixed(1)}px #132a16;paint-order:stroke fill}
    .bt .fg{position:relative;color:#f6d76d}
    .bt .sh{position:absolute;left:${(badgeFont * 0.03).toFixed(1)}px;top:${(badgeFont * 0.12).toFixed(1)}px;color:#132a16}
    .callout{z-index:3;left:${Math.round((W - CALL.w) / 2)}px;top:${CALL.top}px;width:${CALL.w}px;height:${CALL.h}px;border-radius:${r(10)}px;font-size:${callFont}px;background:#fff;color:#173b21}
    .callout:before{content:"";position:absolute;left:50%;top:100%;transform:translateX(-50%);border-left:${r(12)}px solid transparent;border-right:${r(12)}px solid transparent;border-top:${r(14)}px solid #173b21}
    .callout:after{content:"";position:absolute;left:50%;top:calc(100% - ${line + 1}px);transform:translateX(-50%);border-left:${r(12) - line - 1}px solid transparent;border-right:${r(12) - line - 1}px solid transparent;border-top:${r(14) - line - 1}px solid #fff}
  </style></head><body><div id="c">${cardHtml}<div class="callout">DID YOU KNOW...?</div><img src="${logo}" style="position:absolute;left:0;top:0;width:${W}px;z-index:0"></div></body></html>`;
  const b = await chromium.launch(); const p = await b.newPage({ deviceScaleFactor: 1 });
  await p.setContent(html); await p.evaluate(() => document.fonts.ready); await p.evaluate(() => Promise.all([...document.images].map(i => i.decode())));
  await (await p.$('#c')).screenshot({ path: out });
  await b.close();
  console.log(JSON.stringify({ W, H, TOP, x0, CW, CH, GAP, n, ROW: stack ? ROW : undefined, callout: CALL }));
})();
