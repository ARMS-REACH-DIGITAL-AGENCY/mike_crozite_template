import 'server-only';
import { unstable_cache } from 'next/cache';
import { query } from '@/lib/db';
import type { Contributor } from '@/lib/contributeServer';
import { storyAssetUrl } from '@/lib/storyAssets';
import type { SponsorFlipCard, SponsorSection } from '@/lib/sponsorFlipCards';
import { readSponsorDesign } from '@/lib/sponsorCardDesign';
import { readCreatorAccounts, sponsorArtworkUrl } from '@/lib/sponsorCreator';
import { cardNextGameLines } from '@/lib/nextGameLine';
import { normalizeTeamLogoId } from '@/lib/teamLogo';

export const sponsorDemoTag = (hsid: string) => 'sponsor-demo:' + hsid;
export const isSponsorDemoAdmin = (who: Contributor | null) => Boolean(who?.publishingRoles?.some(
  role => role.role === 'publisher' && role.hsid === null && role.playerid === null
));
export const validSponsorHsid = (hsid: string) => /^\d{1,10}$/.test(hsid);
export const sponsorDemoId = (id: string) => 'SPR' + String(id).padStart(6, '0');
type DemoRow = { id: string; sponsor_name: string; message: string; destination_url: string | null; front_key: string | null; back_key: string | null; mlb_team_id: number | null; team_name: string | null; logo_teamid: string | null; established_year: number | null; world_series_years: number[] | null; game_date: string | null; game_time_utc: string | null; home_away: string | null; opponent: string | null; school_timezone: string | null };
type Standing = { team?: { id?: number }; divisionRank?: string; gamesPlayed?: number; leagueRecord?: { wins?: number; losses?: number } };
const readStandings = (season: number) => unstable_cache(async () => {
  const response = await fetch('https://statsapi.mlb.com/api/v1/standings?leagueId=103,104&standingsTypes=regularSeason&season=' + season, { signal: AbortSignal.timeout(2000) });
  if (!response.ok) throw new Error('MLB standings unavailable');
  const body = await response.json() as { records?: { teamRecords?: Standing[] }[] };
  return (body.records || []).flatMap(r => r.teamRecords || []);
}, ['mlb-sponsor-standings', String(season)], { revalidate: 900 })();

async function clubStanding(teamId: number) {
  const year = new Date().getUTCFullYear();
  const places = ['', 'FIRST', 'SECOND', 'THIRD', 'FOURTH', 'FIFTH', 'SIXTH'];
  for (const season of [year, year - 1]) {
    try {
      const row = (await readStandings(season)).find(r => r.team?.id === teamId);
      const played = row?.gamesPlayed ?? ((row?.leagueRecord?.wins || 0) + (row?.leagueRecord?.losses || 0));
      const rank = Number(row?.divisionRank);
      if (played > 0 && Number.isInteger(rank) && rank > 0 && rank < places.length) return { divisionPlace: places[rank] + ' PLACE', standingsSeason: season };
    } catch { /* Standings failure must never hide the card. */ }
  }
  return {};
}

export async function getSponsorDemoForSchool(hsid: string, localOnly = false): Promise<SponsorFlipCard | null> {
  if (!validSponsorHsid(hsid)) return null;
  // Allow the newly staged club artwork only on Vercel preview deployments.
  // Production continues to require active sponsor records.
  const includeStagedMlb = process.env.VERCEL_ENV === 'preview';
  return unstable_cache(async () => {
    const { rows } = await query<DemoRow>(`SELECT d.id::text, d.sponsor_name, d.message, d.destination_url, d.front_key, d.back_key,
        d.mlb_team_id, club.team_name, club.logo_teamid, m.established_year, m.world_series_years,
        g.game_date, g.game_time_utc, g.home_away, g.opponent, tz.school_timezone
      FROM public.school_success s
      JOIN LATERAL (
        -- Match the public runtime's column-level SELECT grants.
        SELECT d.id, d.sponsor_name, d.message, d.destination_url,
               d.front_key, d.back_key, d.mlb_team_id
        FROM public.sponsor_gallery_demos d
        WHERE (d.active OR ($2::boolean AND d.mlb_team_id IS NOT NULL AND d.front_key LIKE 'sponsor-demos/mlb/%')) AND (NOT $3::boolean OR d.mlb_team_id IS NULL) AND (
          (s.preferred_mlb_team_id IS NOT NULL AND d.mlb_team_id=s.preferred_mlb_team_id)
          OR (d.hsid=s.hsid::text AND d.mlb_team_id IS NULL)
        )
        ORDER BY (d.mlb_team_id IS NOT NULL) DESC, d.id LIMIT 1
      ) d ON true
      LEFT JOIN public.mlb_sponsor_mascots m ON m.mlb_team_id=d.mlb_team_id
      LEFT JOIN LATERAL (
        SELECT u.current_team_name AS team_name, u.teamid::text AS logo_teamid
        FROM public.team_id_map t JOIN public.teamid_universe_mapping u ON u.teamid=t.tbc_teamid
        WHERE t.mlb_stats_api_id=d.mlb_team_id AND upper(u.level_label)='MLB'
        ORDER BY u.teamid LIMIT 1
      ) club ON true
      LEFT JOIN LATERAL (
        SELECT game_date::text, game_time_utc::text,
          CASE WHEN home_team_id=d.mlb_team_id THEN 'home' ELSE 'away' END AS home_away,
          CASE WHEN home_team_id=d.mlb_team_id THEN away_team_name ELSE home_team_name END AS opponent
        FROM public.team_schedules WHERE sport_id=1 AND (home_team_id=d.mlb_team_id OR away_team_id=d.mlb_team_id)
          AND game_time_utc>=now() AND lower(trim(status)) IN ('scheduled','pre-game','warmup')
        ORDER BY game_time_utc,game_pk LIMIT 1
      ) g ON true
      LEFT JOIN LATERAL (
        SELECT school_timezone FROM public.flip_card_front_stage
        WHERE hsid=s.hsid::text AND d.mlb_team_id IS NOT NULL AND nullif(trim(school_timezone),'') IS NOT NULL
        GROUP BY school_timezone ORDER BY count(*) DESC,school_timezone LIMIT 1
      ) tz ON true
      WHERE s.hsid=$1::integer LIMIT 1`, [hsid, includeStagedMlb, localOnly]);
    const row = rows[0];
    let mlb: SponsorFlipCard['mlb'];
    const logoId = normalizeTeamLogoId(row?.logo_teamid);
    // Do not turn an unmapped MLB record into a traditional artwork sponsor.
    if (row?.mlb_team_id && (!row.team_name || !logoId)) return null;
    if (row?.mlb_team_id && row.team_name && logoId) {
      mlb = { teamId: row.mlb_team_id, teamName: row.team_name, logoUrl: '/api/sponsors/artwork?kind=team&id=' + logoId, schoolTimeZone: row.school_timezone || undefined, establishedYear: row.established_year || undefined,
        championshipYears: [...new Set(row.world_series_years || [])].sort((a,b) => a-b),
        ...await clubStanding(row.mlb_team_id) };
      if (row.game_date && row.game_time_utc && row.opponent) {
        try {
          const timeZone = row.school_timezone || 'UTC';
          const time = new Date(row.game_time_utc);
          const lines = cardNextGameLines(row.game_date, time.toISOString(), timeZone, row.home_away || '', row.opponent);
          if (lines) mlb.nextGame = { ...lines, timeLine: new Intl.DateTimeFormat('en-US', { timeZone, hour:'numeric', minute:'2-digit', timeZoneName:'short' }).format(time) };
        } catch { /* Invalid schedule data must never hide a sponsor. */ }
      }
    }
    return row ? {
      id: sponsorDemoId(row.id), sponsorName: row.sponsor_name,
      frontImage: sponsorArtworkUrl(row.front_key, storyAssetUrl), backImage: sponsorArtworkUrl(row.back_key, storyAssetUrl),
      frontAlt: row.sponsor_name + ' demo sponsor card', backAlt: row.message || row.sponsor_name + ' demo message',
      destinationUrl: row.destination_url || undefined, schoolIds: [hsid],
      sections: mlb ? ['active'] : ['active', 'current', 'alltime'], demo: true, demoMessage: row.message, mlb,
    } satisfies SponsorFlipCard : null;
  }, ['sponsor-gallery-demo-v8', hsid, includeStagedMlb ? 'preview' : 'published', localOnly ? 'local' : 'preferred'], { revalidate: 60, tags: [sponsorDemoTag(hsid), 'sponsor-mlb-defaults'] })();
}

// The existing gallery assignment table is authoritative for school-specific
// replacements and the platform-wide All-Time default. Legacy SPR IDs stay
// canonical; the gallery row's separate primary key must never replace them.
type GalleryAssignmentRow = { hsid: string | null; gallery: SponsorSection; sponsor_name: string; message: string; destination_url: string | null; front_key: string; back_key: string; legacy_demo_id: string; graphics: Record<string,unknown> | null };
export async function getSponsorGalleryAssignments(hsid: string): Promise<SponsorFlipCard[]> {
  if (!validSponsorHsid(hsid)) return [];
  return unstable_cache(async () => {
    const { rows } = await query<GalleryAssignmentRow>(`SELECT hsid, gallery, sponsor_name, message, destination_url, front_key, back_key, legacy_demo_id::text, graphics
      FROM public.sponsor_gallery_cards
      WHERE active AND legacy_demo_id IS NOT NULL AND (hsid=$1 OR hsid IS NULL)
      ORDER BY (hsid IS NULL), gallery, id`, [hsid]);
    return rows.map(row => ({
      id: sponsorDemoId(row.legacy_demo_id), sponsorName: row.sponsor_name,
      frontImage: sponsorArtworkUrl(row.front_key, storyAssetUrl), backImage: sponsorArtworkUrl(row.back_key, storyAssetUrl),
      frontAlt: row.sponsor_name + ' sponsor card', backAlt: row.message || row.sponsor_name,
      destinationUrl: row.destination_url || undefined, schoolIds: row.hsid === null ? '*' : [hsid],
      sections: [row.gallery], demo: false, demoMessage: row.message,
      placement: row.graphics?.placement === 'add' ? 'add' : 'replace', design: readSponsorDesign(row.graphics?.design), creator: readCreatorAccounts(row.graphics?.creator),
    } satisfies SponsorFlipCard));
  }, ['sponsor-gallery-assignments-v3', hsid], { revalidate:60, tags:[sponsorDemoTag(hsid), 'sponsor-gallery-defaults'] })();
}
