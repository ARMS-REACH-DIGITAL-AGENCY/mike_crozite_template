import { notFound } from 'next/navigation';
import { woodsRoster } from '@/lib/woodsTribute';
import WoodsTributeForm from '@/components/yatstats/WoodsTributeForm';

export const dynamic = 'force-dynamic';
export const metadata = {title:'Coach Woods Tribute | YAT?STATS',robots:{index:false,follow:false}};

export default async function WoodsTributePage({params,searchParams}:{params:Promise<{hsid:string}>;searchParams:Promise<{playerId?:string}>}){
  const {hsid}=await params;
  if(hsid!=='5004')notFound();
  const {playerId}=await searchParams;
  const roster=await woodsRoster();
  const initial=roster.some(p=>p.playerId===playerId)?playerId:'';
  return <section id="sec-mentor" className="yat-section visible"><WoodsTributeForm roster={roster} initialPlayerId={initial||''}/></section>;
}
