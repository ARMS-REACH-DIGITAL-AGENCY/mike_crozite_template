import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { getSchoolByUrl } from '@/lib/db';
import { woodsPlayer } from '@/lib/woodsTribute';
import WoodsTributeForm from '@/components/yatstats/WoodsTributeForm';

export const dynamic = 'force-dynamic';
export const metadata = {title:'Coach Woods Tribute | YAT?STATS',robots:{index:false,follow:false}};

// On hamilton.az.yatstats.com the route segment can arrive as "hamilton"
// instead of 5004; the school layout then finds the school by its saved
// address. Do the same here so the tribute opens on Hamilton's own address.
async function isHamilton(hsid:string):Promise<boolean>{
  if(hsid==='5004')return true;
  const host=(await headers()).get('host')||'';
  if(!host)return false;
  try{
    const school=await getSchoolByUrl(`https://${host}`) as Record<string,unknown>|null;
    return String(school?.hsid??'')==='5004';
  }catch{return false;}
}

export default async function WoodsTributePage({params,searchParams}:{params:Promise<{hsid:string}>;searchParams:Promise<{playerId?:string}>}){
  const {hsid}=await params;
  if(!(await isHamilton(hsid)))notFound();
  const {playerId}=await searchParams;
  const selected=playerId?await woodsPlayer(playerId):null;
  const roster=selected?[selected]:[];
  const initial=selected?.playerId||'';
  return <section id="sec-mentor" className="yat-section visible"><WoodsTributeForm roster={roster} initialPlayerId={initial||''}/></section>;
}
