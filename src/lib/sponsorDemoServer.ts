import 'server-only';
import { unstable_cache } from 'next/cache';
import { query } from '@/lib/db';
import type { Contributor } from '@/lib/contributeServer';
import { storyAssetUrl } from '@/lib/storyAssets';
import type { SponsorFlipCard, SponsorSection } from '@/lib/sponsorFlipCards';
import {getMlbSponsorDetails} from '@/lib/mlbSponsorTeams';
export const sponsorDemoTag=(hsid:string)=>'sponsor-demo:'+hsid;
export const sponsorPlatformTag='sponsor-demo-platform';
export const isSponsorDemoAdmin = (who: Contributor | null) => Boolean(who?.publishingRoles?.some(
  role => role.role === 'publisher' && role.hsid === null && role.playerid === null
));
export const validSponsorHsid=(hsid:string)=>/^\d{1,10}$/.test(hsid);
export const sponsorDemoId = (id: string) => 'SPR' + String(id).padStart(6, '0');
export const validSponsorGallery=(value:string):value is SponsorSection=>['active','current','alltime'].includes(value);
type DemoRow={id:string;sponsor_name:string;message:string;destination_url:string|null;front_key:string|null;back_key:string|null;gallery?:SponsorSection;scope?:'school'|'platform';card_format?:'artwork'|'player';mlb_team_id?:number|null;flip_label?:string|null;mascot_cutout_key?:string|null;established_year?:number|null;world_series_years?:number[]|null};
export async function getSponsorDemosForSchool(hsid:string):Promise<SponsorFlipCard[]>{
  if(!validSponsorHsid(hsid))return [];
  return unstable_cache(async()=>{
    const legacy=`SELECT id::text,sponsor_name,message,destination_url,front_key,back_key FROM public.sponsor_gallery_demos WHERE hsid=$1 AND active LIMIT 1`;
    const {rows}=await query<DemoRow>(`SELECT id::text,sponsor_name,message,destination_url,front_key,back_key,gallery,scope,card_format,mlb_team_id,flip_label,mascot_cutout_key,established_year,world_series_years FROM public.sponsor_gallery_demos WHERE active AND ((scope='school' AND hsid=$1) OR (scope='platform' AND gallery='alltime')) ORDER BY id DESC`,[hsid]).catch(error=>{
      if(process.env.VERCEL_ENV==='preview'&&error?.code==='42703')return query<DemoRow>(legacy,[hsid]);
      throw error;
    });
    return Promise.all(rows.map(async(row):Promise<SponsorFlipCard>=>{
      const details=row.gallery==='active'&&row.mlb_team_id?await getMlbSponsorDetails(row.mlb_team_id,hsid):null;
      return {id:sponsorDemoId(row.id),sponsorName:row.sponsor_name,frontImage:storyAssetUrl(row.front_key)||'',backImage:storyAssetUrl(row.back_key)||'',mascotCutoutUrl:storyAssetUrl(row.mascot_cutout_key)||undefined,frontAlt:row.sponsor_name+' demo sponsor card',backAlt:row.message||row.sponsor_name+' demo message',destinationUrl:row.destination_url||undefined,schoolIds:row.scope==='platform'?'*':[hsid],sections:[row.gallery||'active'],demo:true,demoMessage:row.message,cardFormat:row.card_format||'artwork',flipLabel:row.flip_label||undefined,establishedYear:row.established_year||undefined,worldSeriesYears:row.world_series_years||[],...details};
    }));
  },['sponsor-gallery-slots-v2',hsid],{revalidate:60,tags:[sponsorDemoTag(hsid),sponsorPlatformTag]})();
}
