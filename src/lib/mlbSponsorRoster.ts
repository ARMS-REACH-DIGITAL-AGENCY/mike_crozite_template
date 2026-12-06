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
// Official league ticket directories, verified 2026-12-05 against canonical team IDs.
// https://www.mlb.com/tickets
// https://www.mlb.com/milb/tickets
const officialDestinations:Record<number,{url:string;label:NonNullable<SponsorAffiliate['destinationLabel']>}>= {
  108:{url:'https://www.mlb.com/angels/tickets',label:'BUY TICKETS'},
  561:{url:'https://www.milb.com/salt-lake/tickets',label:'BUY TICKETS'},
  559:{url:'https://www.milb.com/rocket-city/tickets',label:'BUY TICKETS'},
  460:{url:'https://www.milb.com/tri-city-dust-devils/tickets',label:'BUY TICKETS'},
  526:{url:'https://www.milb.com/rancho-cucamonga/tickets',label:'BUY TICKETS'},
  109:{url:'https://www.mlb.com/dbacks/tickets',label:'BUY TICKETS'},
  2310:{url:'https://www.milb.com/reno/tickets',label:'BUY TICKETS'},
  5368:{url:'https://www.milb.com/amarillo/tickets',label:'BUY TICKETS'},
  419:{url:'https://www.milb.com/hillsboro/tickets',label:'BUY TICKETS'},
  516:{url:'https://www.milb.com/visalia/tickets',label:'BUY TICKETS'},
  110:{url:'https://www.mlb.com/orioles/tickets',label:'BUY TICKETS'},
  568:{url:'https://www.milb.com/norfolk/tickets',label:'BUY TICKETS'},
  418:{url:'https://www.milb.com/chesapeake/tickets',label:'BUY TICKETS'},
  493:{url:'https://www.milb.com/frederick/tickets',label:'BUY TICKETS'},
  548:{url:'https://www.milb.com/delmarva/tickets',label:'BUY TICKETS'},
  111:{url:'https://www.mlb.com/redsox/tickets',label:'BUY TICKETS'},
  533:{url:'https://www.milb.com/worcester/tickets',label:'BUY TICKETS'},
  546:{url:'https://www.milb.com/portland/tickets',label:'BUY TICKETS'},
  428:{url:'https://www.milb.com/greenville/tickets',label:'BUY TICKETS'},
  414:{url:'https://www.milb.com/salem/tickets',label:'BUY TICKETS'},
  112:{url:'https://www.mlb.com/cubs/tickets',label:'BUY TICKETS'},
  451:{url:'https://www.milb.com/iowa/tickets',label:'BUY TICKETS'},
  553:{url:'https://www.milb.com/knoxville/tickets',label:'BUY TICKETS'},
  550:{url:'https://www.milb.com/south-bend/tickets',label:'BUY TICKETS'},
  521:{url:'https://www.milb.com/myrtle-beach/tickets',label:'BUY TICKETS'},
  113:{url:'https://www.mlb.com/reds/tickets',label:'BUY TICKETS'},
  416:{url:'https://www.milb.com/louisville/tickets',label:'BUY TICKETS'},
  498:{url:'https://www.milb.com/chattanooga/tickets',label:'BUY TICKETS'},
  459:{url:'https://www.milb.com/dayton/tickets',label:'BUY TICKETS'},
  450:{url:'https://www.milb.com/daytona/tickets',label:'BUY TICKETS'},
  114:{url:'https://www.mlb.com/guardians/tickets',label:'BUY TICKETS'},
  445:{url:'https://www.milb.com/columbus/tickets',label:'BUY TICKETS'},
  402:{url:'https://www.milb.com/akron/tickets',label:'BUY TICKETS'},
  437:{url:'https://www.milb.com/lake-county/tickets',label:'BUY TICKETS'},
  481:{url:'https://www.milb.com/hill-city/tickets',label:'BUY TICKETS'},
  115:{url:'https://www.mlb.com/rockies/tickets',label:'BUY TICKETS'},
  342:{url:'https://www.milb.com/albuquerque/tickets',label:'BUY TICKETS'},
  538:{url:'https://www.milb.com/hartford/tickets',label:'BUY TICKETS'},
  486:{url:'https://www.milb.com/spokane/tickets',label:'BUY TICKETS'},
  259:{url:'https://www.milb.com/fresno/tickets',label:'BUY TICKETS'},
  116:{url:'https://www.mlb.com/tigers/tickets',label:'BUY TICKETS'},
  512:{url:'https://www.milb.com/toledo/tickets',label:'BUY TICKETS'},
  106:{url:'https://www.milb.com/erie/tickets',label:'BUY TICKETS'},
  582:{url:'https://www.milb.com/west-michigan/tickets',label:'BUY TICKETS'},
  570:{url:'https://www.milb.com/lakeland/tickets',label:'BUY TICKETS'},
  117:{url:'https://www.mlb.com/astros/tickets',label:'BUY TICKETS'},
  5434:{url:'https://www.milb.com/sugar-land/tickets',label:'BUY TICKETS'},
  482:{url:'https://www.milb.com/corpus-christi/tickets',label:'BUY TICKETS'},
  573:{url:'https://www.milb.com/asheville/tickets',label:'BUY TICKETS'},
  3712:{url:'https://www.milb.com/fayetteville/tickets',label:'BUY TICKETS'},
  118:{url:'https://www.mlb.com/royals/tickets',label:'BUY TICKETS'},
  541:{url:'https://www.milb.com/omaha/tickets',label:'BUY TICKETS'},
  1350:{url:'https://www.milb.com/northwest-arkansas/tickets',label:'BUY TICKETS'},
  565:{url:'https://www.milb.com/quad-cities/tickets',label:'BUY TICKETS'},
  3705:{url:'https://www.milb.com/columbia/tickets',label:'BUY TICKETS'},
  119:{url:'https://www.mlb.com/dodgers/tickets',label:'BUY TICKETS'},
  238:{url:'https://www.milb.com/oklahoma-city/tickets',label:'BUY TICKETS'},
  260:{url:'https://www.milb.com/tulsa/tickets',label:'BUY TICKETS'},
  456:{url:'https://www.milb.com/great-lakes/tickets',label:'BUY TICKETS'},
  6482:{url:'https://www.milb.com/ontario/tickets',label:'BUY TICKETS'},
  120:{url:'https://www.mlb.com/nationals/tickets',label:'BUY TICKETS'},
  534:{url:'https://www.milb.com/rochester/tickets',label:'BUY TICKETS'},
  547:{url:'https://www.milb.com/harrisburg/tickets',label:'BUY TICKETS'},
  426:{url:'https://www.milb.com/wilmington/tickets',label:'BUY TICKETS'},
  436:{url:'https://www.milb.com/fredericksburg/tickets',label:'BUY TICKETS'},
  121:{url:'https://www.mlb.com/mets/tickets',label:'BUY TICKETS'},
  552:{url:'https://www.milb.com/syracuse/tickets',label:'BUY TICKETS'},
  505:{url:'https://www.milb.com/binghamton/tickets',label:'BUY TICKETS'},
  453:{url:'https://www.milb.com/brooklyn/tickets',label:'BUY TICKETS'},
  507:{url:'https://www.milb.com/st-lucie/tickets',label:'BUY TICKETS'},
  133:{url:'https://www.mlb.com/athletics/tickets',label:'BUY TICKETS'},
  400:{url:'https://www.milb.com/las-vegas/tickets',label:'BUY TICKETS'},
  237:{url:'https://www.milb.com/midland/tickets',label:'BUY TICKETS'},
  499:{url:'https://www.milb.com/lansing/tickets',label:'BUY TICKETS'},
  524:{url:'https://www.milb.com/stockton/tickets',label:'BUY TICKETS'},
  134:{url:'https://www.mlb.com/pirates/tickets',label:'BUY TICKETS'},
  484:{url:'https://www.milb.com/indianapolis/tickets',label:'BUY TICKETS'},
  452:{url:'https://www.milb.com/altoona/tickets',label:'BUY TICKETS'},
  477:{url:'https://www.milb.com/greensboro/tickets',label:'BUY TICKETS'},
  3390:{url:'https://www.milb.com/bradenton/tickets',label:'BUY TICKETS'},
  135:{url:'https://www.mlb.com/padres/tickets',label:'BUY TICKETS'},
  4904:{url:'https://www.milb.com/el-paso/tickets',label:'BUY TICKETS'},
  510:{url:'https://www.milb.com/san-antonio/tickets',label:'BUY TICKETS'},
  584:{url:'https://www.milb.com/fort-wayne/tickets',label:'BUY TICKETS'},
  103:{url:'https://www.milb.com/lake-elsinore/tickets',label:'BUY TICKETS'},
  136:{url:'https://www.mlb.com/mariners/tickets',label:'BUY TICKETS'},
  529:{url:'https://www.milb.com/tacoma/tickets',label:'BUY TICKETS'},
  574:{url:'https://www.milb.com/arkansas/tickets',label:'BUY TICKETS'},
  403:{url:'https://www.milb.com/everett/tickets',label:'BUY TICKETS'},
  401:{url:'https://www.milb.com/inland-empire/tickets',label:'BUY TICKETS'},
  137:{url:'https://www.mlb.com/giants/tickets',label:'BUY TICKETS'},
  105:{url:'https://www.milb.com/sacramento/tickets',label:'BUY TICKETS'},
  3410:{url:'https://www.milb.com/richmond/tickets',label:'BUY TICKETS'},
  461:{url:'https://www.milb.com/eugene/tickets',label:'BUY TICKETS'},
  476:{url:'https://www.milb.com/san-jose/tickets',label:'BUY TICKETS'},
  138:{url:'https://www.mlb.com/cardinals/tickets',label:'BUY TICKETS'},
  235:{url:'https://www.milb.com/memphis/tickets',label:'BUY TICKETS'},
  440:{url:'https://www.milb.com/springfield/tickets',label:'BUY TICKETS'},
  443:{url:'https://www.milb.com/peoria/tickets',label:'BUY TICKETS'},
  279:{url:'https://www.milb.com/palm-beach/tickets',label:'BUY TICKETS'},
  139:{url:'https://www.mlb.com/rays/tickets',label:'BUY TICKETS'},
  234:{url:'https://www.milb.com/durham/tickets',label:'BUY TICKETS'},
  421:{url:'https://www.milb.com/montgomery/tickets',label:'BUY TICKETS'},
  2498:{url:'https://www.milb.com/bowling-green/tickets',label:'BUY TICKETS'},
  233:{url:'https://www.milb.com/charleston/tickets',label:'BUY TICKETS'},
  140:{url:'https://www.mlb.com/rangers/tickets',label:'BUY TICKETS'},
  102:{url:'https://www.milb.com/round-rock/tickets',label:'BUY TICKETS'},
  540:{url:'https://www.milb.com/frisco/tickets',label:'BUY TICKETS'},
  6324:{url:'https://www.milb.com/hub-city/tickets',label:'BUY TICKETS'},
  448:{url:'https://www.milb.com/hickory/tickets',label:'BUY TICKETS'},
  141:{url:'https://www.mlb.com/bluejays/tickets',label:'BUY TICKETS'},
  422:{url:'https://www.milb.com/buffalo/tickets',label:'BUY TICKETS'},
  463:{url:'https://www.milb.com/new-hampshire/tickets',label:'BUY TICKETS'},
  435:{url:'https://www.milb.com/vancouver/tickets',label:'BUY TICKETS'},
  424:{url:'https://www.milb.com/dunedin/tickets',label:'BUY TICKETS'},
  142:{url:'https://www.mlb.com/twins/tickets',label:'BUY TICKETS'},
  1960:{url:'https://www.milb.com/st-paul/tickets',label:'BUY TICKETS'},
  3898:{url:'https://www.milb.com/wichita/tickets',label:'BUY TICKETS'},
  492:{url:'https://www.milb.com/cedar-rapids/tickets',label:'BUY TICKETS'},
  509:{url:'https://www.milb.com/fort-myers/tickets',label:'BUY TICKETS'},
  143:{url:'https://www.mlb.com/phillies/tickets',label:'BUY TICKETS'},
  1410:{url:'https://www.milb.com/lehigh-valley/tickets',label:'BUY TICKETS'},
  522:{url:'https://www.milb.com/reading/tickets',label:'BUY TICKETS'},
  427:{url:'https://www.milb.com/jersey-shore/tickets',label:'BUY TICKETS'},
  566:{url:'https://www.milb.com/clearwater/tickets',label:'BUY TICKETS'},
  144:{url:'https://www.mlb.com/braves/tickets',label:'BUY TICKETS'},
  431:{url:'https://www.milb.com/gwinnett/tickets',label:'BUY TICKETS'},
  6325:{url:'https://www.milb.com/columbus-clingstones/tickets',label:'BUY TICKETS'},
  432:{url:'https://www.milb.com/rome/tickets',label:'BUY TICKETS'},
  478:{url:'https://www.milb.com/augusta/tickets',label:'BUY TICKETS'},
  145:{url:'https://www.mlb.com/whitesox/tickets',label:'BUY TICKETS'},
  494:{url:'https://www.milb.com/charlotte-knights/tickets',label:'BUY TICKETS'},
  247:{url:'https://www.milb.com/birmingham/tickets',label:'BUY TICKETS'},
  580:{url:'https://www.milb.com/winston-salem/tickets',label:'BUY TICKETS'},
  487:{url:'https://www.milb.com/kannapolis/tickets',label:'BUY TICKETS'},
  146:{url:'https://www.mlb.com/marlins/tickets',label:'BUY TICKETS'},
  564:{url:'https://www.milb.com/jacksonville/tickets',label:'BUY TICKETS'},
  4124:{url:'https://www.milb.com/pensacola/tickets',label:'BUY TICKETS'},
  554:{url:'https://www.milb.com/beloit/tickets',label:'BUY TICKETS'},
  479:{url:'https://www.milb.com/jupiter/tickets',label:'BUY TICKETS'},
  147:{url:'https://www.mlb.com/yankees/tickets',label:'BUY TICKETS'},
  531:{url:'https://www.milb.com/scranton-wb/tickets',label:'BUY TICKETS'},
  1956:{url:'https://www.milb.com/somerset/tickets',label:'BUY TICKETS'},
  537:{url:'https://www.milb.com/hudson-valley/tickets',label:'BUY TICKETS'},
  587:{url:'https://www.milb.com/tampa/tickets',label:'BUY TICKETS'},
  158:{url:'https://www.mlb.com/brewers/tickets',label:'BUY TICKETS'},
  556:{url:'https://www.milb.com/nashville/tickets',label:'BUY TICKETS'},
  5015:{url:'https://www.milb.com/biloxi/tickets',label:'BUY TICKETS'},
  572:{url:'https://www.milb.com/wisconsin/tickets',label:'BUY TICKETS'},
  249:{url:'https://www.milb.com/wilson/tickets',label:'BUY TICKETS'},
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
