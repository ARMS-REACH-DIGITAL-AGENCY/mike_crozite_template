import {notFound} from 'next/navigation';
import SponsorDemoForm from '@/components/yatstats/SponsorDemoForm';
import SponsorFlipCard from '@/components/yatstats/SponsorFlipCard';
import {getSponsorDemosForSchool} from '@/lib/sponsorDemoServer';
import {getMlbSponsorTeams,getMlbSponsorDetails} from '@/lib/mlbSponsorTeams';
export const metadata={title:'Baxter sponsor card format review',robots:{index:false,follow:false}};
export default async function SponsorCardPreview({params}:{params:Promise<{hsid:string}>}){
  const {hsid}=await params;
  if(process.env.VERCEL_ENV!=='preview'||hsid!=='5004')notFound();
  const [cards,teams,details]=await Promise.all([getSponsorDemosForSchool(hsid),getMlbSponsorTeams(),getMlbSponsorDetails(109,hsid)]);
  const original=cards.find(card=>card.sections.includes('active')&&card.id==='SPR000001');
  if(!original||!details)return <section id="sponsor-format-proof" style={{display:"block",width:"100%"}}><p>Hamilton sponsor preview data unavailable.</p></section>;
  // Historical facts verified from https://www.mlb.com/dbacks/history/retired-numbers.
  const updated={...original,...details,cardFormat:'player' as const,flipLabel:'FLIP FOR TICKETS',establishedYear:1998,worldSeriesYears:[2001],backImage:''};
  const current=cards.map(card=>card.id===original.id?updated:card);
  return <section id="sponsor-format-proof" style={{display:"block",width:"100%"}}><div style={{maxWidth:700,margin:'16px auto',padding:12}}>
    <h2>BAXTER — SPONSOR CARD FORMAT REVIEW</h2><p>Hamilton · live data, existing mascot artwork. Tap the redesigned card to see the ticket banner and roster. Production is unchanged.</p>
    <div style={{display:'grid',gridTemplateColumns:'repeat(2,minmax(0,1fr))',gap:8,maxWidth:620,margin:'12px auto'}}>
      <div><p>ORIGINAL</p><SponsorFlipCard sponsor={{...original,cardFormat:'artwork'}} section="active" eager/></div>
      <div><p>REDESIGNED</p><SponsorFlipCard sponsor={updated} section="active" eager/></div>
    </div>
    <details><summary>Review gallery selection and upload fields</summary><SponsorDemoForm hsid={hsid} schoolName="Hamilton High School" previewSeed={{teams,current,detailsByTeam:{109:details}}}/></details>
  </div></section>;
}
