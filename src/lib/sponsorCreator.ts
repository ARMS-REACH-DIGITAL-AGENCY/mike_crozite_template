// Content Creator Network metadata lives with the sponsor gallery assignment.
export const CREATOR_PLATFORMS = ['instagram','youtube','tiktok','x','facebook'] as const;
export type CreatorPlatform = typeof CREATOR_PLATFORMS[number];
export type CreatorAccounts = Partial<Record<CreatorPlatform,string>>;
export const CREATOR_LABELS: Record<CreatorPlatform,string> = {instagram:'Instagram',youtube:'YouTube',tiktok:'TikTok',x:'X',facebook:'Facebook'};
const hosts: Record<CreatorPlatform,string[]> = {instagram:['instagram.com','www.instagram.com'],youtube:['youtube.com','www.youtube.com','m.youtube.com'],tiktok:['tiktok.com','www.tiktok.com'],x:['x.com','www.x.com','twitter.com','www.twitter.com'],facebook:['facebook.com','www.facebook.com','m.facebook.com']};
export function creatorAccountUrl(platform:CreatorPlatform,value:unknown):string|undefined {
  if(typeof value!=='string'||!value.trim())return undefined;
  try {const u=new URL(value.trim());if(u.protocol!=='https:'||u.username||u.password||u.port||!hosts[platform].includes(u.hostname.toLowerCase())||!u.pathname.split('/').filter(Boolean).length)return undefined;
    u.hash='';return u.href;
  }catch{return undefined;}
}
export function readCreatorAccounts(value:unknown):CreatorAccounts|undefined {
  if(!value||typeof value!=='object'||Array.isArray(value))return undefined;
  const raw=value as Record<string,unknown>, out:CreatorAccounts={};
  for(const p of CREATOR_PLATFORMS){const url=creatorAccountUrl(p,raw[p]);if(url)out[p]=url;}
  return out;
}
export function creatorHandle(platform:CreatorPlatform,url:string|undefined):string|undefined {
  if(!url)return undefined;
  try {const parts=new URL(url).pathname.split('/').filter(Boolean);
    if(platform==='youtube'&&parts[0]==='channel')return parts[1];
    const handle=parts[0]?.replace(/^@/,'');
    if(platform==='instagram')return /^[A-Za-z0-9._]{1,30}$/.test(handle||'')&&!['p','reel','reels','stories','explore','accounts'].includes(handle.toLowerCase())?handle.toLowerCase():undefined;
    return handle||undefined;
  }catch{return undefined;}
}
export function sponsorArtworkUrl(key:string|null|undefined,asset:(key:string|null|undefined)=>string|null):string {
  // Repository artwork is supported for the initial pilot, subsequent admin uploads use S3.
  return key?.startsWith('local:/img/sponsors/creators/') ? key.slice(6) : asset(key)||'';
}
