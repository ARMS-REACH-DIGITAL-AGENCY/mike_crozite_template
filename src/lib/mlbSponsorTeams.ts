import 'server-only';
import { unstable_cache } from 'next/cache';
import { query } from '@/lib/db';
import { cardNextGameLines } from '@/lib/nextGameLine';
import type { SponsorFlipCard } from '@/lib/sponsorFlipCards';
const MLB_IDS=[108,109,110,111,112,113,114,115,116,117,118,119,120,121,133,134,135,136,137,138,139,140,141,142,143,144,145,146,147,158];
export type MlbSponsorTeam={id:number;name:string;level:'MLB'};
export const getMlbSponsorTeams=unstable_cache(async():Promise<MlbSponsorTeam[]>=>{
  const {rows}=await query<MlbSponsorTeam>(`SELECT m.mlb_stats_api_id AS id,u.current_team_name AS name,u.level_label AS level FROM public.team_id_map m JOIN public.teamid_universe_mapping u ON u.teamid=m.tbc_teamid WHERE m.mlb_stats_api_id=ANY($1::int[]) AND upper(u.level_label)='MLB' ORDER BY u.current_team_name`,[MLB_IDS]);
  return rows;
},['sponsor-mlb-clubs'],{revalidate:3600});
type GameRow={game_date:string;game_time_utc:string;home_away:string;opponent:string};
const nextForTeam=(id:number)=>unstable_cache(async()=>{
  const {rows}=await query<GameRow>(`SELECT game_date::text,game_time_utc::text,CASE WHEN home_team_id=$1 THEN 'home' ELSE 'away' END AS home_away,CASE WHEN home_team_id=$1 THEN away_team_name ELSE home_team_name END AS opponent FROM public.team_schedules WHERE sport_id=1 AND (home_team_id=$1 OR away_team_id=$1) AND game_time_utc>=now() AND lower(trim(status)) IN ('scheduled','pre-game','warmup') ORDER BY game_time_utc,game_pk LIMIT 1`,[id]);
  return rows[0]||null;
},['sponsor-next-mlb-game',String(id)],{revalidate:60})();
const timeZoneForSchool=(hsid:string)=>unstable_cache(async()=>{
  const {rows}=await query<{school_timezone:string}>(`SELECT school_timezone FROM public.flip_card_front_stage WHERE hsid=$1 AND NULLIF(trim(school_timezone),'') IS NOT NULL GROUP BY school_timezone ORDER BY count(*) DESC,school_timezone LIMIT 1`,[hsid]);
  const zone=rows[0]?.school_timezone||'UTC';
  try{new Intl.DateTimeFormat('en-US',{timeZone:zone});return zone;}catch{return 'UTC';}
},['sponsor-school-timezone',hsid],{revalidate:3600})();
export async function getMlbSponsorDetails(id:number,hsid:string):Promise<Pick<SponsorFlipCard,'mlbTeamId'|'teamName'|'levelLabel'|'nextGame'>|null>{
  if(!MLB_IDS.includes(id))return null;
  const team=(await getMlbSponsorTeams()).find(t=>t.id===id);
  if(!team)return null;
  const result:Pick<SponsorFlipCard,'mlbTeamId'|'teamName'|'levelLabel'|'nextGame'>={mlbTeamId:id,teamName:team.name,levelLabel:'MLB'};
  const [game,zone]=await Promise.all([nextForTeam(id),timeZoneForSchool(hsid)]).catch(()=>[null,'UTC'] as const);
  if(game?.opponent&&game.game_time_utc){const time=new Date(game.game_time_utc);const lines=cardNextGameLines(game.game_date,time.toISOString(),zone,game.home_away,game.opponent);if(lines)result.nextGame={...lines,timeLine:new Intl.DateTimeFormat('en-US',{timeZone:zone,hour:'numeric',minute:'2-digit',timeZoneName:'short'}).format(time)};}
  return result;
}
