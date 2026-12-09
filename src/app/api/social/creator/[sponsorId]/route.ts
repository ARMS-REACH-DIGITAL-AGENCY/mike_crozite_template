import {NextRequest,NextResponse} from 'next/server';
import {query} from '@/lib/db';
import {CREATOR_PLATFORMS,creatorHandle,readCreatorAccounts,type CreatorPlatform} from '@/lib/sponsorCreator';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(req:NextRequest,context:{params:Promise<{sponsorId:string}>}){
  const {sponsorId}=await context.params;
  const platform=req.nextUrl.searchParams.get('platform') as CreatorPlatform;
  if(!/^SPR\d{1,16}$/.test(sponsorId)||!CREATOR_PLATFORMS.includes(platform))return NextResponse.json({posts:[]},{status:400});
  try{
    const card=await query<{graphics:Record<string,unknown>|null}>(`SELECT graphics FROM public.sponsor_gallery_cards WHERE active AND legacy_demo_id=$1::bigint AND jsonb_typeof(graphics->'creator')='object' ORDER BY id LIMIT 1`,[sponsorId.slice(3)]);
    const handle=creatorHandle(platform,readCreatorAccounts(card.rows[0]?.graphics?.creator)?.[platform]);
    if(!handle)return NextResponse.json({posts:[]});
    const {rows}=await query(`SELECT p.external_post_id AS id,p.media_type,p.caption,p.permalink,p.thumbnail_url, CASE WHEN p.media_url_expires_at > now() THEN p.media_url ELSE NULL END AS media_url,p.published_at,s.handle FROM public.social_sources s JOIN public.social_posts p ON p.social_source_id=s.id WHERE s.platform=$1 AND lower(s.handle)=lower($2) AND s.status='active' AND p.thumbnail_url IS NOT NULL ORDER BY p.published_at DESC NULLS LAST LIMIT 30`,[platform,handle]);
    return NextResponse.json({posts:rows},{headers:{'Cache-Control':'no-store'}});
  }catch(error){console.error('[creator-social] feed unavailable',error instanceof Error?error.name:'unknown');return NextResponse.json({posts:[]},{status:500});}
}
