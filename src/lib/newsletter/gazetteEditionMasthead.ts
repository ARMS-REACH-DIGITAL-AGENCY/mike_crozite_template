/**
 * Owner-approved Dec 4, 2026 Gazette masthead.
 * The seven vector letterforms and layout are from gazette-font-locked (1).html.
 * No screenshot background, client fonts, or embedded Hamilton crest.
 * Render on the existing server-side Chromium, at 3x the 600px email width.
 */
const WORDMARK = "<svg class=\"wordmark\" viewBox=\"0 0 709 155\" role=\"img\" aria-label=\"gazette\" xmlns=\"http://www.w3.org/2000/svg\"><title>gazette — GFS Didot Regular</title><g fill=\"#171a18\"><path d=\"M353 464C322 465 295 465 269 465C207 464 156 447 116 416C74 382 54 335 56 278C57 240 73 208 102 181C126 160 148 148 169 147C141 130 124 118 116 111C92 89 80 69 80 47C80 20 101 1 143 -10C115 -14 91 -23 72 -39C45 -59 31 -87 31 -124C31 -166 51 -201 91 -228C131 -256 181 -270 241 -270C321 -270 386 -250 435 -210C481 -172 505 -126 505 -73C505 -4 466 33 390 38L234 50C210 51 194 53 186 56C169 62 160 72 160 88C160 97 166 108 177 119L205 143C214 140 223 139 233 139C265 139 300 148 336 168C389 196 430 259 427 320C426 359 410 392 379 421L494 411L514 464ZM345 289C346 222 304 174 244 174C181 174 135 221 135 303C135 374 170 430 233 430C270 430 300 415 319 385C336 362 344 329 345 289ZM428 -107C428 -185 355 -238 246 -238C206 -238 173 -228 148 -208C119 -185 106 -153 106 -113C106 -86 116 -64 136 -47C152 -32 169 -23 188 -22C241 -25 276 -30 292 -31C343 -36 377 -43 394 -51C416 -61 428 -81 428 -107Z\" transform=\"translate(34.00000 110.2) scale(.133985 -.127)\"/><path d=\"M480 28H422C410 28 399 36 399 50V268C399 337 386 388 360 420C334 449 294 464 242 464C211 464 182 459 153 448C109 430 85 401 84 361C83 326 99 309 133 309C148 306 178 320 176 341C173 349 153 362 153 379C154 417 184 436 239 436C272 436 295 420 308 389C317 367 321 332 320 285L222 268C165 258 122 243 93 225C52 199 32 159 32 107C32 70 43 40 67 19C89 -2 117 -12 152 -12C205 -12 261 20 320 82V0H480ZM320 122C289 79 236 44 194 45C153 48 117 78 117 125C117 164 141 206 177 219C218 235 265 245 320 252Z\" transform=\"translate(98.43742 110.2) scale(.133985 -.127)\"/><path d=\"M436 141H409C405 107 399 80 390 58C384 46 372 35 358 35L134 34L421 428V457C354 455 232 455 53 457V326H81C86 359 91 383 95 398C99 414 126 420 143 420L311 419L16 19V-3C205 -1 345 0 436 0Z\" transform=\"translate(159.39664 110.2) scale(.133985 -.127)\"/><path d=\"M431 232C432 245 433 257 433 269C433 325 416 370 383 406C348 445 303 464 247 464C179 464 124 438 83 388C43 340 24 283 24 214C24 148 43 94 80 54C120 12 175 -9 246 -9C316 -9 374 20 421 78L408 88C359 57 319 42 289 42C231 42 187 60 157 95C128 127 113 174 113 232ZM345 268C312 266 235 267 114 270C114 321 127 362 151 391C174 418 204 432 243 432C275 432 301 416 320 383C337 354 345 315 345 268Z\" transform=\"translate(215.14679 110.2) scale(.133985 -.127)\"/><path d=\"M129 541C128 500 119 467 104 444C94 428 78 416 59 409C45 405 34 403 21 399V372L96 374V92C96 22 129 -12 192 -13C237 -13 273 10 296 56L289 67C268 56 249 49 232 49C196 49 180 71 180 116V374H303L305 420L180 418V541Z\" transform=\"translate(271.40796 110.2) scale(.133985 -.127)\"/><path d=\"M129 541C128 500 119 467 104 444C94 428 78 416 59 409C45 405 34 403 21 399V372L96 374V92C96 22 129 -12 192 -13C237 -13 273 10 296 56L289 67C268 56 249 49 232 49C196 49 180 71 180 116V374H303L305 420L180 418V541Z\" transform=\"translate(308.11865 110.2) scale(.133985 -.127)\"/><path d=\"M431 232C432 245 433 257 433 269C433 325 416 370 383 406C348 445 303 464 247 464C179 464 124 438 83 388C43 340 24 283 24 214C24 148 43 94 80 54C120 12 175 -9 246 -9C316 -9 374 20 421 78L408 88C359 57 319 42 289 42C231 42 187 60 157 95C128 127 113 174 113 232ZM345 268C312 266 235 267 114 270C114 321 127 362 151 391C174 418 204 432 243 432C275 432 301 416 320 383C337 354 345 315 345 268Z\" transform=\"translate(344.82935 110.2) scale(.133985 -.127)\"/></g></svg>";
// Geometry is in the original 709-unit font-locked artwork, rasterized at 1800px.
const CSS = `
*{box-sizing:border-box}html,body{margin:0;padding:0;background:#fff;color:#171a18;font-family:Arial,Helvetica,sans-serif}
main{width:709px;margin:0;transform:scale(2.538787023977433);transform-origin:top left}
.masthead{position:relative;height:194px;width:100%;background:#fff;overflow:hidden}
.upper,.lower{position:absolute;background:#171a18;border-radius:1.3px;height:5px}
.upper{left:11px;top:25px;width:415px}.lower{left:33px;top:172px;width:657px}
.label,.tagline{position:absolute;display:flex;align-items:center;justify-content:center;white-space:nowrap;color:#fff;background:#171a18;height:24px;line-height:1}
.label{left:11px;top:7px;width:124px;padding:3px 5px;font:bold 16px Arial,Helvetica,sans-serif}
.label img{display:block;width:100%;height:100%;object-fit:contain}
.wordmark{position:absolute;top:0;left:0;width:100%;height:155px;display:block;pointer-events:none}
.date{position:absolute;left:112px;top:119px;font:400 18px/1.12 Arial,Helvetica,sans-serif;letter-spacing:-.012em;white-space:nowrap;overflow:hidden}
.school{position:absolute;left:112px;top:147px;width:462px;white-space:nowrap;line-height:1;overflow:hidden}
.school-name{font-weight:700}.school-place{font-weight:400;font-size:.84em}
.motto{position:absolute;right:132px;top:70px;font:bold 18px/1.38 Arial,Helvetica,sans-serif;text-align:right;letter-spacing:-.035em;white-space:nowrap}
.crest{position:absolute;left:584px;top:58px;width:112px;height:96px;object-fit:contain}
.tagline{left:419px;top:169px;width:271px;font-size:17px;letter-spacing:-.02em;font-weight:400}
`;
export const GAZETTE_TITLE = 'YAT?STATS Gazette';
export const GAZETTE_HUB_WORDMARK = 'https://yatstats-assets.s3.us-west-2.amazonaws.com/yatstats/yslogo.png';
export type GazetteSchool = {name:string;location:string};
const STATES:Record<string,string> = {AL:'Alabama',AK:'Alaska',AZ:'Arizona',AR:'Arkansas',CA:'California',CO:'Colorado',CT:'Connecticut',DE:'Delaware',DC:'District of Columbia',FL:'Florida',GA:'Georgia',HI:'Hawaii',ID:'Idaho',IL:'Illinois',IN:'Indiana',IA:'Iowa',KS:'Kansas',KY:'Kentucky',LA:'Louisiana',ME:'Maine',MD:'Maryland',MA:'Massachusetts',MI:'Michigan',MN:'Minnesota',MS:'Mississippi',MO:'Missouri',MT:'Montana',NE:'Nebraska',NV:'Nevada',NH:'New Hampshire',NJ:'New Jersey',NM:'New Mexico',NY:'New York',NC:'North Carolina',ND:'North Dakota',OH:'Ohio',OK:'Oklahoma',OR:'Oregon',PA:'Pennsylvania',RI:'Rhode Island',SC:'South Carolina',SD:'South Dakota',TN:'Tennessee',TX:'Texas',UT:'Utah',VT:'Vermont',VA:'Virginia',WA:'Washington',WV:'West Virginia',WI:'Wisconsin',WY:'Wyoming',PR:'Puerto Rico',VI:'Virgin Islands',GU:'Guam',AS:'American Samoa',MP:'Northern Mariana Islands'};
export function gazettePlace(value:string):string {
  const text=value.trim().replace(/^\(|\)$/g,'');
  const comma=text.lastIndexOf(',');
  if(comma<0)return text;
  const city=text.slice(0,comma).trim(),state=text.slice(comma+1).trim();
  const code=Object.keys(STATES).find(k=>k.toLowerCase()===state.toLowerCase()||STATES[k].toLowerCase()===state.toLowerCase());
  return city+', '+(code||state);
}
const esc=(value:string)=>value.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const dataImage=(v:string|null)=>v&&/^data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+$/i.test(v)?v:null;
export const GAZETTE_EDITION_WIDTH = 1800;
export const GAZETTE_EDITION_HEIGHT = 493;
export const GAZETTE_EDITION_ART_VERSION = 'masthead-v4';
function validDate(iso: string): Date {
  const d = new Date(iso + 'T12:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso) || !Number.isFinite(d.getTime()) || d.toISOString().slice(0,10)!==iso) throw new Error('Gazette masthead needs a valid ISO date');
  return d;
}
const label = (iso: string) => new Intl.DateTimeFormat('en-US',{month:'long',day:'numeric',timeZone:'UTC'}).format(validDate(iso)).toUpperCase();
export function gazetteWeekLabel(start: string, issue: string): string {
  if (validDate(issue) <= validDate(start)) throw new Error('Gazette issue must follow period start');
  return 'WEEK OF ' + label(start) + ' - ' + label(issue);
}
/** A weekly edition uses its Monday issue date, not the wall clock or last stat day. */
export function gazetteIssueDate(start: string): string {
  const date = validDate(start);
  date.setUTCDate(date.getUTCDate()+7);
  return date.toISOString().slice(0,10);
}
/** Immutable per-school, per-edition URL; old emails never get a different week's date. */
export function gazetteEditionBannerFile(hsid: number, start: string, issue: string): string {
  gazetteWeekLabel(start, issue);
  if (!Number.isSafeInteger(hsid) || hsid<=0) throw new Error('Invalid masthead HSID');
  return GAZETTE_EDITION_ART_VERSION + '/' + start + '/' + issue + '/' + hsid + '.png';
}
export function gazetteEditionBannerHtml(logo: string | null, start: string, issue: string, school: GazetteSchool, brand: string | null): string {
  const date=gazetteWeekLabel(start,issue), place=gazettePlace(school.location);
  const crest=dataImage(logo)?'<img class="crest" alt="" src="'+logo+'">':'';
  const wordmark=dataImage(brand)?'<img data-required-art="YAT?STATS hub wordmark" alt="YAT?STATS" src="'+brand+'">':'YAT?STATS';
  // Fit the date and the *whole* school+place row, not just the school. The row
  // runs below REMEMBER but ends 10 units before the crest. No truncation.
  return '<!doctype html><html><head><meta charset="utf-8"><style>'+CSS
    +'#banner{width:1800px;height:493px;overflow:hidden;background:#fff}</style></head><body><div id="banner"><main><header class="masthead" aria-label="YAT?STATS Gazette"><div class="upper"></div><span class="label">'+wordmark+'</span>'
    +WORDMARK+'<div class="date nm" style="max-width:310px">'+esc(date)+'</div>'
    +'<div class="motto">CONNECT<br>CONTRIBUTE<br>REMEMBER</div>'+crest
    +'<div class="school" style="font-size:18px"><span class="school-name">'+esc(school.name.toUpperCase())+'</span>'+(place?' <span class="school-place">('+esc(place)+')</span>':'')+'</div>'
    +'<div class="lower"></div><span class="tagline">ALUMNI WEEKLY STATS &amp; MORE</span></header></main></div>'
    +'<script>(()=>{const e=document.querySelector(".school");let size=18;while(e.scrollWidth>e.clientWidth&&size>7){size-=.25;e.style.fontSize=size+"px";}if(e.scrollWidth>e.clientWidth){e.style.whiteSpace="normal";e.style.overflowWrap="anywhere";e.style.fontSize="7px";}})()</script></body></html>';
}
/** Shared by the sender and the read-only proof CLI. A missing, inaccessible,
 * or non-image response selects the asset-free HTML fallback, never old branding. */
export async function gazetteEditionBannerAvailable(base: string, file: string, request: typeof fetch = fetch): Promise<boolean> {
  if (!base) return false;
  try {
    const result = await request(base + '/' + file, {method:'HEAD',signal:AbortSignal.timeout(3000),cache:'no-store'});
    return result.ok && (result.headers.get('content-type') || '').startsWith('image/');
  } catch { return false; }
}
