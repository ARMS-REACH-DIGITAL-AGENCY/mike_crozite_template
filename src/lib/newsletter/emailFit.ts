// Mobile-first, conservative Arial width estimates; no JavaScript in mail.
// Keep every value intact. Only unusually long cells get smaller type.
export function fitEmailText(value:string, budget:number, preferred:number, bold=false, minimum=7):number {
  const units=Array.from(value).reduce((n,c)=>n+(/[MW@%&]/.test(c)?0.98:/[A-Z]/.test(c)?0.75:/[0-9]/.test(c)?0.62:/[ilI.,:;'!| ]/.test(c)?0.32:/[mw]/.test(c)?0.90:0.63),0)*(bold?1.06:1);
  return Math.max(minimum,Math.min(preferred,Math.floor(budget/Math.max(units,1)*10)/10));
}
