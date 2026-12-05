import 'server-only';
import {unstable_cache} from 'next/cache';
import {query} from '@/lib/db';
import {ROSTER_STATUSES} from '@/lib/galleryStatuses';
import {toPlayerSlug} from '@/lib/slug';
import {schoolHostnamePattern} from '@/lib/schoolDirectoryRouting';
import {getMlbSponsorTeams} from '@/lib/mlbSponsorTeams';
import type {SponsorRoster,SponsorRosterLevel} from '@/lib/sponsorRosterTypes';

const levels:Record<string,SponsorRosterLevel>={'MLB':'MLB','TRIPLE-A':'AAA','DOUBLE-A':'AA','HIGH-A':'A+','SINGLE-A':'A','ROOKIE':'ROOKIE'};
type Row={playerid:string;yatid:string|null;hsid:string;display_name:string|null;first_name:string|null;last_name:string|null;level:string;team_name:string;hsname:string;microsite_url:string;status:string};
export async function getMlbSponsorRoster(id:number):Promise<SponsorRoster|null>{
  const club=(await getMlbSponsorTeams()).find(team=>team.id===id);
  if(!club)return null;
  return unstable_cache(async()=>{
    // Current, verified organization affiliation, not historical or college stats.
    // Canonical mapping + roster status must agree; do not count retired or free agents.
    const {rows}=await query<Row>(`SELECT DISTINCT ON (coalesce(nullif(f.yatid,''),f.playerid))
      f.playerid,f.yatid,f.hsid,f.display_name,f.first_name,f.last_name,
      upper(trim(f.current_level_label)) AS level,f.current_team_name AS team_name,
      s.hsname,s.microsite_url,upper(trim(f.status_label)) AS status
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
      roster[level].push({id:playerId,name,team:row.team_name||club.name,school:row.hsname||'',href:site.origin+prefix+'/player/'+encodeURIComponent(playerId)+'/'+slug});
    }
    for(const list of Object.values(roster))list.sort((a,b)=>a.team.localeCompare(b.team)||a.name.localeCompare(b.name));
    return roster;
  },['mlb-sponsor-roster-v1',String(id)],{revalidate:300})();
}
