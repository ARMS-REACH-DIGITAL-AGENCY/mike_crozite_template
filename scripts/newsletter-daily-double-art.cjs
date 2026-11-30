// Draws the Digest's Daily Double (Pete, Nov 30 2026) as one 1200 px picture; cut it into the
// slices in public/img/newsletter/daily-double (top band 0 to the cards' top, then one slice per card).
//   node scripts/newsletter-daily-double-art.cjs out.png pair "<flyer>::PROGRAM ANNOUNCEMENT::fit" "<card>::SPONSOR ANNOUNCEMENT::cover"
// "stack" (Pete, Nov 30 2026): one card wide, the cards one above the other (phones, and a school
// with only the sponsor card). The burst is as wide as one card and taller (logo-tall.png), the
// lettering at its top and the DID YOU KNOW...? callout on the red under it. 700 px wide, shown at 350.
// The Daily Double as Pete drew it (Nov 30 2026): the flat-bottomed DAILY DOUBLE starburst spans the width over the cards, the DID YOU KNOW...? callout
// sits on top, tucked under the lettering,
// each card a flip-card face, and a red badge in the logo's yellow cartoon lettering under each.
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const [,, out, variant, ...cards] = process.argv; // cards: "image::badge::mode"
const b64 = (f) => 'data:' + (f.endsWith('.png') ? 'image/png' : f.endsWith('.webp') ? 'image/webp' : 'image/jpeg') + ';base64,' + fs.readFileSync(f).toString('base64');
(async () => {
  const stack = variant === 'stack';
  // Pete's mock-up (Nov 30 2026, "Like this!!!"): the cards fill the width and tuck up under the
  // burst right below DID YOU KNOW...?, the burst running on behind them; each badge as wide as its card.
  const W = stack ? 700 : 1200, CW = stack ? 650 : 576, CH = Math.round(CW * 7 / 5), GAP = 24;
  const PILL = stack ? 400 : 477, BADGE_FONT = stack ? 46 : 42;
  const LW = stack ? 696 : 1196, LH = stack ? 455 : 346, LTOP = 6; // the burst (logo-tall / logo-flat)
  const LETTERS = LTOP + Math.round(LW * (stack ? 240 : 250) / 1080); // the lettering's bottom edge
  const CALLOUT = LETTERS + 36, TOP = CALLOUT + 46; // the callout's center, then the cards' top
  const ROW = CH + 22 + 82 + 34; // one stacked card with its badge
  const n = cards.length, total = n * CW + (n - 1) * GAP, x0 = (W - (stack ? CW : total)) / 2;
  const at = (i) => stack ? { x: x0, y: TOP + i * ROW } : { x: x0 + i * (CW + GAP), y: TOP };
  const font = fs.readFileSync(path.join(process.cwd(), 'public/fonts/lilita-one-latin.woff2')).toString('base64');
  const logo = b64(path.join(process.cwd(), `public/img/newsletter/daily-double/${stack ? 'logo-tall' : 'logo-flat'}.png`));
  const cardHtml = cards.map((c, i) => {
    const [img, badge, mode] = c.split('::'); const src = b64(img); const { x, y } = at(i);
    const face = mode === 'fit'
      ? `<div style="position:absolute;inset:-30px;background:url(${src}) center/cover;filter:blur(18px) brightness(.55)"></div><img src="${src}" style="position:absolute;left:0;top:50%;width:100%;transform:translateY(-50%)">`
      : `<img src="${src}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover">`;
    return `<div style="position:absolute;z-index:1;left:${x}px;top:${y}px;width:${CW}px;height:${CH}px;overflow:hidden;background:#111;border-radius:10px;box-shadow:0 1px 2px rgba(0,0,0,.12),0 6px 14px rgba(0,0,0,.18),0 18px 36px rgba(0,0,0,.22)">${face}</div>`
      + `<div class="badge" style="z-index:1;left:${x + CW / 2}px;top:${y + CH + 22}px">${badge}</div>`;
  }).join('');
  const H = stack ? TOP + n * ROW - 10 : TOP + CH + 22 + 82 + 24;
  const html = `<html><head><style>@font-face{font-family:Lilita;src:url(data:font/woff2;base64,${font}) format('woff2')}
    body{margin:0;background:#fff}#c{position:relative;width:${W}px;height:${H}px;background:#fff;overflow:hidden}
    .badge,.callout{position:absolute;box-sizing:border-box;width:${PILL}px;text-align:center;white-space:nowrap;border:5px solid #173b21;border-radius:16px;padding:8px 10px 6px;font:400 34px/1 Lilita,sans-serif;letter-spacing:1px;box-shadow:0 0 0 4px #fff,0 4px 10px rgba(0,0,0,.25)}
    .badge{width:${CW}px;font-size:${BADGE_FONT}px;padding:10px 10px 8px;transform:translateX(-50%);background:#d0021b;color:#f6d66b;-webkit-text-stroke:2px #173b21;paint-order:stroke fill;text-shadow:0 3px 0 #173b21}
    .callout{z-index:3;transform:translate(-50%,-50%);background:#fff;color:#173b21}
    .callout:before{content:"";position:absolute;left:50%;bottom:-25px;transform:translateX(-50%);border-left:17px solid transparent;border-right:17px solid transparent;border-top:21px solid #173b21}
    .callout:after{content:"";position:absolute;left:50%;bottom:-16px;transform:translateX(-50%);border-left:11px solid transparent;border-right:11px solid transparent;border-top:14px solid #fff}
  </style></head><body><div id="c">${cardHtml}<div class="callout" style="left:${W / 2}px;top:${CALLOUT}px">DID YOU KNOW...?</div><img src="${logo}" style="position:absolute;left:${(W - LW) / 2}px;top:${LTOP}px;width:${LW}px;z-index:0;filter:drop-shadow(7px 0 0 #fff) drop-shadow(-7px 0 0 #fff) drop-shadow(0 7px 0 #fff) drop-shadow(0 -7px 0 #fff) drop-shadow(0 3px 6px rgba(0,0,0,.25))"></div></body></html>`;
  const b = await chromium.launch(); const p = await b.newPage({ deviceScaleFactor: 1 });
  await p.setContent(html); await p.evaluate(() => document.fonts.ready); await p.evaluate(() => Promise.all([...document.images].map(i => i.decode())));
  await (await p.$('#c')).screenshot({ path: out });
  await b.close();
  console.log(JSON.stringify({ W, H, TOP, x0, CW, GAP, n, ROW: stack ? ROW : undefined }));
})();
