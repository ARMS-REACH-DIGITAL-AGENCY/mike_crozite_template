// Choose one sponsor per genuine splash load, not on every internal page.
import manifest from '@/generated/splash-sponsors.json';
import type { TitlePartner } from '@/lib/titlePartners';
import { unstable_cache } from 'next/cache';
import { query } from '@/lib/db';
import { SPONSOR_LOGO_TAG } from '@/lib/sponsorLogos';

const pools = manifest as Record<string, TitlePartner[]>;

function getStaticSplashSponsor(hsid: string): TitlePartner | null {
  // School-specific inventory wins; a global pool fills schools without one.
  const local = pools[hsid];
  const pool = local?.length ? local : pools.global;
  if (!pool?.length) return null;
  return pool[Math.floor(Math.random() * pool.length)] ?? null;
}

// Keep database work cached; select the displayed brand PER request so
// unrelated fans do not all receive the same logo from an edge-cached response.
type SponsorRow = {
  id: string;
  name: string;
  logo_url: string;
  website_url: string | null;
  priority: number;
};
const eligibleSponsorPool = unstable_cache(async (hsid: string): Promise<SponsorRow[]> => {
  const { rows } = await query<SponsorRow>(`
    SELECT b.id::text AS id, b.name, b.logo_url, b.website_url, s.priority
    FROM public.school_splash_sponsorships s
    JOIN public.sponsor_brands b ON b.id = s.sponsor_id
    WHERE s.hsid = $1 AND s.status = 'active' AND b.is_active = true
      AND s.starts_at <= now() AND (s.ends_at IS NULL OR s.ends_at > now())
      AND (s.sponsor_order_id IS NULL OR EXISTS (
        SELECT 1 FROM public.sponsor_orders o WHERE o.id = s.sponsor_order_id
          AND lower(o.status) IN ('paid','active','completed','succeeded')
      ))
    ORDER BY s.priority DESC, s.starts_at DESC, s.id DESC
    LIMIT 256
  `, [hsid]);
  return rows;
}, ['splash-sponsor-rotation-v1'], { revalidate: 120, tags: [SPONSOR_LOGO_TAG] });

export function selectSplashSponsor(rows: SponsorRow[], random = Math.random): SponsorRow | null {
  // Priority is an entitlement tier, NOT a preference for oldest/latest brand.
  // Equal-priority sponsor assignments receive an equal share of new splashes.
  const valid = rows.filter((row) => {
    const url = row.logo_url;
    return typeof url === 'string' && (/^https:\/\//i.test(url) || url.startsWith('/img/'));
  });
  if (!valid.length) return null;
  const highest = Math.max(...valid.map((row) => Number(row.priority)));
  const seen = new Set<string>();
  const pool = valid.filter((row) => {
    if (Number(row.priority) !== highest || seen.has(String(row.id))) return false;
    seen.add(String(row.id));
    return true;
  });
  return pool[Math.min(pool.length - 1, Math.floor(Math.max(0, random()) * pool.length))] || null;
}

// Both the API and SSR use the same entitlement and rotation logic.
export async function getAssignedSplashSponsor(hsid: string): Promise<TitlePartner | null> {
  const row = selectSplashSponsor(await eligibleSponsorPool(hsid));
  return row ? { name: row.name, logoUrl: row.logo_url, ...(row.website_url ? { websiteUrl: row.website_url } : {}) } : null;
}

// Never let a cold sponsor query delay the whole hub indefinitely.
// Use the static default only after a successful lookup confirms no assigned brand.
export async function getSplashSponsor(hsid: string): Promise<TitlePartner | null> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const assigned = await Promise.race([
      getAssignedSplashSponsor(hsid),
      new Promise<never>((_resolve, reject) => { timeout = setTimeout(() => reject(new Error('Sponsor lookup timeout')), 2500); }),
    ]);
    return assigned ?? getStaticSplashSponsor(hsid);
  } catch (error) {
    console.warn('[splash-sponsor] SSR lookup unavailable', { hsid, message: error instanceof Error ? error.message : 'unknown' });
    return null;
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}
