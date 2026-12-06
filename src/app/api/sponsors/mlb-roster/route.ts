import {NextRequest,NextResponse} from 'next/server';
import {getMlbSponsorRoster} from '@/lib/mlbSponsorRoster';
export const runtime='nodejs';
export async function GET(req:NextRequest){
  const id=Number(req.nextUrl.searchParams.get('teamId'));
  if(!Number.isSafeInteger(id)||id<1)return NextResponse.json({error:'Invalid MLB club.'},{status:400});
  try{
    const payload=await getMlbSponsorRoster(id);
    if(!payload)return NextResponse.json({error:'MLB club not found.'},{status:404});
    return NextResponse.json(payload,{headers:{'Cache-Control':'public, s-maxage=300, stale-while-revalidate=60'}});
  }catch(error){
    console.error('[mlb-sponsor-roster]',error);
    return NextResponse.json({error:'Roster temporarily unavailable.'},{status:503});
  }
}
