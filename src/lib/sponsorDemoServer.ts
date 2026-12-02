import 'server-only';
import { unstable_cache } from 'next/cache';
import { query } from '@/lib/db';
import type { Contributor } from '@/lib/contributeServer';
import { storyAssetUrl } from '@/lib/storyAssets';
import type { SponsorFlipCard } from '@/lib/sponsorFlipCards';

export const sponsorDemoTag = (hsid: string) => 'sponsor-demo:' + hsid;
export const isSponsorDemoAdmin = (who: Contributor | null) => Boolean(who?.publishingRoles?.some(
  role => role.role === 'publisher' && role.hsid === null && role.playerid === null
));
export const validSponsorHsid = (hsid: string) => /^\d{1,10}$/.test(hsid);
export const sponsorDemoId = (id: string) => 'SPR' + String(id).padStart(6, '0');
type DemoRow = { id: string; sponsor_name: string; message: string; destination_url: string | null; front_key: string | null; back_key: string | null };

export async function getSponsorDemoForSchool(hsid: string): Promise<SponsorFlipCard | null> {
  if (!validSponsorHsid(hsid)) return null;
  return unstable_cache(async () => {
    const { rows } = await query<DemoRow>(`SELECT id::text, sponsor_name, message, destination_url, front_key, back_key
      FROM public.sponsor_gallery_demos WHERE hsid=$1 AND active LIMIT 1`, [hsid]);
    const row = rows[0];
    return row ? {
      id: sponsorDemoId(row.id), sponsorName: row.sponsor_name,
      frontImage: storyAssetUrl(row.front_key) || '', backImage: storyAssetUrl(row.back_key) || '',
      frontAlt: row.sponsor_name + ' demo sponsor card', backAlt: row.message || row.sponsor_name + ' demo message',
      destinationUrl: row.destination_url || undefined, schoolIds: [hsid],
      sections: ['active', 'current', 'alltime'], demo: true, demoMessage: row.message,
    } satisfies SponsorFlipCard : null;
  }, ['sponsor-gallery-demo', hsid], { revalidate: 60, tags: [sponsorDemoTag(hsid)] })();
}
