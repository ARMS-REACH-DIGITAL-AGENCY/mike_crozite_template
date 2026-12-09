import { NextResponse, type NextRequest } from 'next/server';
import { getAssignedSplashSponsor } from '@/lib/splashSponsors';

export const runtime = 'nodejs';
export const preferredRegion = 'iad1';

export async function GET(_request: NextRequest, context: { params: Promise<{ hsid: string }> }) {
  const { hsid } = await context.params;
  if (!/^\d{1,12}$/.test(hsid)) {
    return NextResponse.json({ sponsor: null }, { status: 400 });
  }
  try {
    const sponsor = await getAssignedSplashSponsor(hsid);
    return NextResponse.json({ sponsor: sponsor ? { ...sponsor, websiteUrl: sponsor.websiteUrl ?? null } : null }, {
      // Do not cache a random selection. Database eligibility is already
      // revalidated at most once per school per two minutes on the server.
      headers: { 'Cache-Control': 'private, no-store', 'Vary': 'Cookie' },
    });
  } catch (error) {
    console.error('[splash-sponsor] lookup unavailable', {
      hsid, message: error instanceof Error ? error.message : 'unknown',
    });
    return NextResponse.json({ sponsor: null }, { headers: { 'Cache-Control': 'no-store' } });
  }
}
