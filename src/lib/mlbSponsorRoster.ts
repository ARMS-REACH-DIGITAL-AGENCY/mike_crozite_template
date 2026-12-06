import 'server-only';
import {unstable_cache} from 'next/cache';
import {query} from '@/lib/db';
import {ROSTER_STATUSES} from '@/lib/galleryStatuses';
import {toPlayerSlug} from '@/lib/slug';
import {schoolHostnamePattern} from '@/lib/schoolDirectoryRouting';

import type {SponsorRoster,SponsorRosterLevel,SponsorFunFact,SponsorAffiliate,SponsorAffiliates,SponsorRosterPayload} from '@/lib/sponsorRosterTypes';
import {getBatchPlayerHeadshots} from '@/lib/playerHeadshots';
import {getPlayerHeadshotSources,playerPhotoId} from '@/lib/playerImage';
import {normalizeTeamLogoId} from '@/lib/teamLogo';

// Use a sponsor-only same-origin image reader, not cross-origin redirects.
// The shared player image, school crest and team logo paths are unchanged.
function sponsorArtwork(kind:'team'|'school',id:unknown):string{
  const key=normalizeTeamLogoId(id);
  return key?'/api/sponsors/artwork?kind='+kind+'&id='+key:'/img/yatstats-logo-circle.png';
}

const levels:Record<string,SponsorRosterLevel>={'MLB':'MLB','TRIPLE-A':'AAA','DOUBLE-A':'AA','HIGH-A':'A+','SINGLE-A':'A','ROOKIE':'ROOKIE'};
type Row={teamid:string;playerid:string;yatid:string|null;hsid:string;display_name:string|null;first_name:string|null;last_name:string|null;level:string;team_name:string;hsname:string;hslocation:string|null;microsite_url:string;status:string};
export async function getMlbSponsorRoster(id:number):Promise<SponsorRosterPayload|null>{
  const {rows: clubs}=await query<{name:string}>(`SELECT u.current_team_name AS name
    FROM public.mlb_sponsor_mascots m JOIN public.team_id_map t ON t.mlb_stats_api_id=m.mlb_team_id
    JOIN public.teamid_universe_mapping u ON u.teamid=t.tbc_teamid
    WHERE m.mlb_team_id=$1 AND upper(u.level_label)='MLB' ORDER BY u.teamid LIMIT 1`,[id]);
  const club=clubs[0];
  if(!club)return null;
  return unstable_cache(async()=>{
    // Current, verified organization affiliation, not historical or college stats.
    // Canonical mapping + roster status must agree; do not count retired or free agents.
    const {rows}=await query<Row>(`SELECT DISTINCT ON (coalesce(nullif(f.yatid,''),f.playerid))
      f.current_teamid AS teamid,f.playerid,f.yatid,f.hsid,f.display_name,f.first_name,f.last_name,
      upper(trim(f.current_level_label)) AS level,f.current_team_name AS team_name,
      s.hsname,s.hslocation,s.microsite_url,upper(trim(f.status_label)) AS status
      FROM public.flip_card_front_stage f
      JOIN public.teamid_universe_mapping u ON u.teamid=f.current_teamid
      JOIN public.school_success s ON s.hsid::text=f.hsid
      WHERE u.current_org_or_conference_name=$1 AND f.current_org_or_conference_name=$1
        AND f.current_team_source IN ('mlb_api','mlb_api_canonical_teamid')
        AND upper(trim(f.status_label))=ANY($2::text[])
        AND upper(trim(f.current_level_label))=ANY($3::text[])
        AND nullif(trim(s.microsite_url),'') IS NOT NULL
        AND nullif(trim(f.playerid),'') IS NOT NULL
      ORDER BY coalesce(nullif(f.yatid,''),f.playerid),f.current_team_last_verified DESC NULLS LAST,f.hsid,f.playerid`,[club.name,[...ROSTER_STATUSES],Object.keys(levels)]);
    const roster:SponsorRoster={MLB:[],AAA:[],AA:[],'A+':[],A:[],ROOKIE:[]};
    const headshots=await getBatchPlayerHeadshots(rows.map(row=>row.playerid)).catch(()=>new Map<string,{image_url:string}>());
    for(const row of rows){
      const level=levels[row.level];
      if(!level)continue;
      let site:URL;
      try{site=new URL(row.microsite_url);if(site.protocol!=='https:'||!site.hostname.endsWith('.yatstats.com'))continue;}catch{continue;}
      const name=(row.display_name||[row.first_name,row.last_name].filter(Boolean).join(' ')).trim();
      if(!name)continue;
      const [first,...rest]=name.split(/\s+/);
      const slug=toPlayerSlug(row.first_name||first,row.last_name||rest.join(' '));
      // Match the existing sitemap's canonical named-host / numeric-host route.
      const prefix=schoolHostnamePattern(site.hostname)?.type==='named'?'':'/'+encodeURIComponent(row.hsid);
      const playerId=/^YAT\d{6,}$/.test(row.yatid||'')?row.yatid!:row.playerid;
      const [city,...state]=String(row.hslocation||'').split(',');
      roster[level].push({id:playerId,name,team:row.team_name||club.name,school:row.hsname||'',href:site.origin+prefix+'/player/'+encodeURIComponent(playerId)+'/'+slug,playerId:row.playerid,yatId:row.yatid||'',schoolId:row.hsid,displayName:name,firstName:row.first_name||first,lastName:row.last_name||rest.join(' '),slug,schoolName:row.hsname||'',city:city.trim(),state:state.join(',').trim(),micrositeUrl:site.origin+prefix,currentTeamName:row.team_name||club.name,statusLabel:row.status,crestUrl:sponsorArtwork('school',row.hsid),headshotSources:getPlayerHeadshotSources(playerPhotoId(row.yatid,row.playerid),headshots.get(row.playerid)?.image_url)});
    }
    for(const list of Object.values(roster))list.sort((a,b)=>a.lastName.localeCompare(b.lastName)||a.firstName.localeCompare(b.firstName));
    // Pick a real shared HSID, never a generated or same-name school match.
    // Prefer another active MLB player outside this organization; rotate daily.
    const facts=await query<{player:string;other:string;hsid:string}>(`WITH members AS (
      SELECT * FROM unnest($1::text[],$2::text[],$3::text[],$4::text[]) AS m(playerid,yatid,hsid,display_name)
    ) SELECT m.display_name AS player,other.display_name AS other,m.hsid FROM members m
      JOIN LATERAL (SELECT f.display_name FROM public.flip_card_front_stage f WHERE f.hsid=m.hsid
        AND f.playerid<>m.playerid AND coalesce(nullif(f.yatid,''),f.playerid)<>coalesce(nullif(m.yatid,''),m.playerid)
        AND nullif(trim(f.display_name),'') IS NOT NULL
        AND upper(trim(f.current_level_label))='MLB' AND upper(trim(f.status_label))=ANY($5::text[])
        AND f.current_org_or_conference_name<>$6
        ORDER BY md5(f.playerid||current_date::text),f.playerid LIMIT 1) other ON true
      ORDER BY md5(m.playerid||current_date::text),m.playerid LIMIT 1`,
      [roster.MLB.map(p=>p.playerId),roster.MLB.map(p=>p.yatId),roster.MLB.map(p=>p.schoolId),roster.MLB.map(p=>p.displayName),[...ROSTER_STATUSES],club.name]).catch(()=>({rows:[]}));
    const match=facts.rows[0],member=match&&roster.MLB.find(p=>p.schoolId===match.hsid&&p.displayName===match.player);
    const fact:SponsorFunFact|null=member&&match?{player:match.player,other:match.other,school:member.schoolName,schoolId:member.schoolId,schoolUrl:member.micrositeUrl}:null;
    const affiliates=await readAffiliateHeaders(id,club.name,rows).catch(error=>{
      console.error('[sponsor-affiliate-headers]',error instanceof Error?error.message:'lookup failed');
      return emptyAffiliates();
    });
    return {roster,fact,affiliates};
  },['mlb-sponsor-roster-v5',String(id)],{revalidate:300})();
}

// Sponsor-only display data. No player, team-map or schedule writes.
function emptyAffiliates():SponsorAffiliates{return {MLB:[],AAA:[],AA:[],'A+':[],A:[],ROOKIE:[]};}
type AffiliateRow={teamid:string;id:number;name:string;level:string;game_date:string|null;game_time_utc:string|null;opponent:string|null;home:boolean|null;game_type:string|null};
// Official destinations checked for the Hamilton/Baxter proof. Other
// organizations can add reviewed links without changing the card or player tables.
const officialDestinations:Record<number,{url:string;label:NonNullable<SponsorAffiliate['destinationLabel']>}>={
  2310:{url:'https://www.milb.com/reno/tickets',label:'BUY TICKETS'},
  5368:{url:'https://www.milb.com/amarillo/tickets',label:'BUY TICKETS'},
  419:{url:'https://www.milb.com/hillsboro/tickets',label:'BUY TICKETS'},
  516:{url:'https://www.milb.com/visalia/tickets',label:'BUY TICKETS'},
  1991:{url:'https://www.mlb.com/milb/arizona-complex',label:'VIEW SCHEDULE'},
};
function destinationFor(row:AffiliateRow){
  if(row.id===109){
    // Use the month of the actual next game (including Spring Training).
    const month=row.game_date?.slice(0,7);
    return {url:month&&/^\d{4}-\d{2}$/.test(month)?'https://www.mlb.com/dbacks/schedule/'+month+'/list':'https://www.mlb.com/dbacks/schedule',label:'TICKETS & SCHEDULE' as const};
  }
  return officialDestinations[row.id];
}
async function readAffiliateHeaders(id:number,clubName:string,players:Row[]):Promise<SponsorAffiliates>{
  const {rows}=await query<AffiliateRow>(`WITH clubs AS (
    SELECT DISTINCT ON (t.mlb_stats_api_id) u.teamid, t.mlb_stats_api_id AS id,
      u.current_team_name AS name, upper(trim(u.level_label)) AS level
    FROM public.teamid_universe_mapping u
    JOIN public.team_id_map t ON t.tbc_teamid=u.teamid
    WHERE (t.mlb_stats_api_id=$1 OR u.current_org_or_conference_name=$2)
      AND t.mlb_stats_api_id IS NOT NULL
      AND upper(trim(u.level_label))=ANY($3::text[])
    ORDER BY t.mlb_stats_api_id,u.teamid
  ) SELECT c.*,g.game_date,g.game_time_utc,g.opponent,g.home,g.game_type FROM clubs c
    LEFT JOIN LATERAL (
      SELECT game_date::text,game_time_utc::text,CASE WHEN home_team_id=c.id THEN away_team_name ELSE home_team_name END AS opponent,
        home_team_id=c.id AS home,game_type
      FROM public.team_schedules
      WHERE (home_team_id=c.id OR away_team_id=c.id)
        AND sport_id=CASE c.level WHEN 'MLB' THEN 1 WHEN 'TRIPLE-A' THEN 11 WHEN 'DOUBLE-A' THEN 12
          WHEN 'HIGH-A' THEN 13 WHEN 'SINGLE-A' THEN 14 WHEN 'ROOKIE' THEN 16 END
        AND game_date>=current_date AND (game_time_utc>=now() OR game_time_utc IS NULL)
        AND lower(trim(status)) IN ('scheduled','pre-game','warmup')
        AND game_type IN ('S','R','E')
      ORDER BY game_date,game_time_utc NULLS LAST,game_pk LIMIT 1
    ) g ON true ORDER BY c.level,c.name`,[id,clubName,Object.keys(levels)]);
  const result=emptyAffiliates();
  const used=new Set(players.map(p=>p.teamid));
  for(const row of rows){
    const level=levels[row.level];if(!level)continue;
    const destination=destinationFor(row);
    result[level].push({id:row.id,name:row.name,logoUrl:sponsorArtwork('team',row.teamid),
      nextGame:row.game_date&&row.opponent?{date:row.game_date,timeUtc:row.game_time_utc?new Date(row.game_time_utc).toISOString():null,opponent:row.opponent,home:row.home===true,springTraining:row.game_type==='S'}:null,
      destinationUrl:destination?.url,destinationLabel:destination?.label});
  }
  // Show roster-relevant teams first. Multiple Rookie affiliates can exist;
  // never pretend they are one club or give one club another club's schedule.
  for(const level of Object.keys(result) as SponsorRosterLevel[]){
    const mapped=rows.filter(row=>levels[row.level]===level&&used.has(row.teamid)).map(row=>row.id);
    const active=new Set(mapped);
    if(active.size)result[level]=result[level].filter(t=>active.has(t.id));
  }
  return result;
}
