// Sponsor banner only. Match the site's school-local first-pitch convention.
// The sky follows the displayed start hour, not the visitor's theme or clock.
import type {SponsorNextGame} from './sponsorRosterTypes';
export type SponsorGameDisplay={dateLine:string;timeLine:string;scene:'day'|'night'};
export function sponsorGameDisplay(game:SponsorNextGame|null|undefined,schoolTimeZone:string|undefined):SponsorGameDisplay|null{
  if(!game)return null;
  const scheduledDate=new Date(game.date+'T12:00:00Z');
  const dateOnly=Number.isNaN(scheduledDate.getTime())?game.date:new Intl.DateTimeFormat('en-US',{weekday:'short',month:'short',day:'numeric',timeZone:'UTC'}).format(scheduledDate);
  const unknown:SponsorGameDisplay={dateLine:dateOnly,timeLine:'Time TBD',scene:'night'};
  if(!game.timeUtc)return unknown;
  const start=new Date(game.timeUtc);
  if(Number.isNaN(start.getTime()))return unknown;
  // If school zone is unavailable, use explicitly labelled UTC. Never silently
  // substitute a different community's time zone.
  const format=(timeZone:string):SponsorGameDisplay=>{
    const dateLine=new Intl.DateTimeFormat('en-US',{weekday:'short',month:'short',day:'numeric',timeZone}).format(start);
    const timeLine=new Intl.DateTimeFormat('en-US',{hour:'numeric',minute:'2-digit',hour12:true,timeZone,timeZoneName:'short'}).format(start);
    const hour=Number(new Intl.DateTimeFormat('en-US',{hour:'numeric',hourCycle:'h23',timeZone}).format(start));
    return {dateLine,timeLine,scene:hour>=6&&hour<17?'day':'night'};
  };
  try{return format(schoolTimeZone||'UTC')}catch{return format('UTC')}
}
