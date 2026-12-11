import { notFound } from 'next/navigation';
import { woodsPlayer } from '@/lib/woodsTribute';
import WoodsTributeForm from '@/components/yatstats/WoodsTributeForm';

export const dynamic = 'force-dynamic';
export const metadata = {title:'Coach Woods Tribute | YAT?STATS',robots:{index:false,follow:false}};

export default async function WoodsTributePage({params,searchParams}:{params:Promise<{hsid:string}>;searchParams:Promise<{playerId?:string}>}){
  const {hsid}=await params;
  if(hsid!=='5004')notFound();
  const {playerId}=await searchParams;
  const selected=playerId?await woodsPlayer(playerId):null;
  const roster=selected?[selected]:[];
  const initial=selected?.playerId||'';
  return <section id="sec-mentor" className="yat-section visible"><WoodsTributeForm roster={roster} initialPlayerId={initial||''}/></section>;
}
