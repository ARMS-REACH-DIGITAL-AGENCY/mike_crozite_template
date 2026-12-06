import {NextRequest,NextResponse} from 'next/server';
import {normalizeTeamLogoId,teamLogoAssetUrls} from '@/lib/teamLogo';
import {getSchoolCrestUrl} from '@/lib/schoolAssets';

export const runtime='nodejs';
export const maxDuration=20;

// Sponsor-only reader for public, canonical image assets. The client cannot
// supply a URL, path, hostname, credentials or any private object key.
// Send the image itself rather than a redirect: protected preview browsers
// must not lose images when navigating between origins.
export async function GET(request:NextRequest){
  const kind=request.nextUrl.searchParams.get('kind');
  const id=normalizeTeamLogoId(request.nextUrl.searchParams.get('id'));
  const urls=kind==='mascot'
    ?['https://yatstats-assets.s3.us-west-2.amazonaws.com/yatstats/YaTi.png']
    :kind==='team'&&id?teamLogoAssetUrls(id)
    :kind==='school'&&id?[getSchoolCrestUrl(id)]:[];
  if(!urls.length)return new NextResponse(null,{status:400});
  for(const url of urls){
    try{
      const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(1800),next:{revalidate:3600}});
      const contentType=response.headers.get('content-type')?.split(';')[0]||'';
      if(!response.ok||!/^image\/(?:png|jpeg|webp|gif|svg\+xml)$/i.test(contentType))continue;
      const data=await response.arrayBuffer();
      if(!data.byteLength||data.byteLength>8*1024*1024)continue;
      return new NextResponse(data,{headers:{'Content-Type':contentType,'Cache-Control':'public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400','X-Content-Type-Options':'nosniff','X-Sponsor-Artwork':'published'}});
    }catch{/* try the next exact, approved identity asset */}
  }
  return new NextResponse(null,{status:404,headers:{'Cache-Control':'public, max-age=60'}});
}
