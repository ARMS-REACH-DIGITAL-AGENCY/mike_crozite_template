import 'server-only';
import {unstable_cache} from 'next/cache';
import {query} from '@/lib/db';
import {ROSTER_STATUSES} from '@/lib/galleryStatuses';
import {toPlayerSlug} from '@/lib/slug';
import {schoolHostnamePattern} from '@/lib/schoolDirectoryRouting';

import type {SponsorRoster,SponsorRosterLevel,SponsorFunFact,SponsorHomeSeries,SponsorRosterPayload} from '@/lib/sponsorRosterTypes';
import {getBatchPlayerHeadshots} from '@/lib/playerHeadshots';
import {getPlayerHeadshotSources,playerPhotoId} from '@/lib/playerImage';
import {getSchoolCrestUrl} from '@/lib/schoolAssets';

const levels:Record<string,SponsorRosterLevel>={'MLB':'MLB','TRIPLE-A':'AAA','DOUBLE-A':'AA','HIGH-A':'A+','SINGLE-A':'A','ROOKIE':'ROOKIE'};
type Row={playerid:string;yatid:string|null;hsid:string;display_name:string|null;first_name:string|null;last_name:string|null;level:string;team_name:string;hsname:string;hslocation:string|null;microsite_url:string;status:string};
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
      f.playerid,f.yatid,f.hsid,f.display_name,f.first_name,f.last_name,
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
      roster[level].push({id:playerId,name,team:row.team_name||club.name,school:row.hsname||'',href:site.origin+prefix+'/player/'+encodeURIComponent(playerId)+'/'+slug,playerId:row.playerid,yatId:row.yatid||'',schoolId:row.hsid,displayName:name,firstName:row.first_name||first,lastName:row.last_name||rest.join(' '),slug,schoolName:row.hsname||'',city:city.trim(),state:state.join(',').trim(),micrositeUrl:site.origin+prefix,currentTeamName:row.team_name||club.name,statusLabel:row.status,crestUrl:getSchoolCrestUrl(row.hsid),headshotSources:getPlayerHeadshotSources(playerPhotoId(row.yatid,row.playerid),headshots.get(row.playerid)?.image_url)});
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
    const homeSeries=await nextHomestand(id).catch(()=>[]);
    return {roster,fact,homeSeries};
  },['mlb-sponsor-roster-v2',String(id)],{revalidate:300})();
}

// Next regular-season home block, ending before the next road game. No
// spring-training dates or postponed games masquerading as regular home games.
export async function nextHomestand(id:number):Promise<SponsorHomeSeries[]>{
  const {rows}=await query<{date:string;home:boolean;opponent:string}>(`SELECT game_date::text AS date,home_team_id=$1 AS home,CASE WHEN home_team_id=$1 THEN away_team_name ELSE home_team_name END AS opponent FROM public.team_schedules WHERE sport_id=1 AND game_type='R' AND (home_team_id=$1 OR away_team_id=$1) AND game_date>=current_date AND lower(trim(status)) IN ('scheduled','pre-game','warmup') ORDER BY game_date,game_time_utc,game_pk LIMIT 60`,[id]);
  const start=rows.findIndex(r=>r.home);if(start<0)return [];
  const series:SponsorHomeSeries[]=[];
  for(const game of rows.slice(start)){if(!game.home)break;const last=series[series.length-1];if(last?.opponent===game.opponent)last.end=game.date;else series.push({opponent:game.opponent,start:game.date,end:game.date});}
  return series;
}
