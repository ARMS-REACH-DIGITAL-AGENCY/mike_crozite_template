import 'server-only';
import { unstable_cache } from 'next/cache';
import { query } from '@/lib/db';
import { cardNextGameLines } from '@/lib/nextGameLine';
import type { SponsorFlipCard } from '@/lib/sponsorFlipCards';
const MLB_IDS=[108,109,110,111,112,113,114,115,116,117,118,119,120,121,133,134,135,136,137,138,139,140,141,142,143,144,145,146,147,158];
export type MlbSponsorTeam={id:number;name:string;level:'MLB';mascotName:string|null};
export const getMlbSponsorTeams=unstable_cache(async():Promise<MlbSponsorTeam[]>=>{
  const {rows}=await query<MlbSponsorTeam>(`SELECT m.mlb_stats_api_id AS id,u.current_team_name AS name,u.level_label AS level,mc.mascot_name AS "mascotName" FROM public.team_id_map m JOIN public.teamid_universe_mapping u ON u.teamid=m.tbc_teamid LEFT JOIN public.mlb_sponsor_mascots mc ON mc.mlb_team_id=m.mlb_stats_api_id WHERE m.mlb_stats_api_id=ANY($1::int[]) AND upper(u.level_label)='MLB' ORDER BY u.current_team_name`,[MLB_IDS]);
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
type Standing={team?:{id?:number};divisionRank?:string|number;gamesPlayed?:number;leagueRecord?:{wins?:number;losses?:number}};
const placeWords=['','FIRST','SECOND','THIRD','FOURTH','FIFTH','SIXTH'];
const standingsForSeason=(season:number)=>unstable_cache(async()=>{
  const res=await fetch('https://statsapi.mlb.com/api/v1/standings?leagueId=103,104&standingsTypes=regularSeason&season='+season,{signal:AbortSignal.timeout(5000)});
  if(!res.ok)throw Error('MLB standings unavailable');
  const data=await res.json() as {records?:{teamRecords?:Standing[]}[]};
  return (data.records||[]).flatMap(r=>r.teamRecords||[]);
},['mlb-sponsor-standings',String(season)],{revalidate:900})();
async function getDivisionPlace(id:number):Promise<Pick<SponsorFlipCard,'divisionPlace'|'standingsSeason'>>{
  const current=new Date().getUTCFullYear();
  for(const season of [current,current-1]){
    try{const row=(await standingsForSeason(season)).find(x=>x.team?.id===id);if(!row)continue;
      const played=row.gamesPlayed??((row.leagueRecord?.wins||0)+(row.leagueRecord?.losses||0));
      const rank=Number(row.divisionRank);
      if(played>0&&Number.isInteger(rank)&&rank>0&&rank<placeWords.length)return {divisionPlace:placeWords[rank]+' PLACE',standingsSeason:season};
    }catch(error){console.warn('[mlb-sponsor-standings]',season,error instanceof Error?error.message:'unavailable');}
  }
  return {};
}
type Detail=Pick<SponsorFlipCard,'mlbTeamId'|'teamName'|'levelLabel'|'nextGame'|'divisionPlace'|'standingsSeason'>;
export async function getMlbSponsorDetails(id:number,hsid:string):Promise<Detail|null>{
  if(!MLB_IDS.includes(id))return null;
  const team=(await getMlbSponsorTeams()).find(t=>t.id===id);
  if(!team)return null;
  const result:Detail={mlbTeamId:id,teamName:team.name,levelLabel:'MLB'};
  const [game,zone,standing]=await Promise.all([nextForTeam(id).catch(()=>null),timeZoneForSchool(hsid).catch(()=>'UTC'),getDivisionPlace(id)]);
  Object.assign(result,standing);
  if(game?.opponent&&game.game_time_utc){const time=new Date(game.game_time_utc);const lines=cardNextGameLines(game.game_date,time.toISOString(),zone,game.home_away,game.opponent);if(lines)result.nextGame={...lines,timeLine:new Intl.DateTimeFormat('en-US',{timeZone:zone,hour:'numeric',minute:'2-digit',timeZoneName:'short'}).format(time)};}
  return result;
}
