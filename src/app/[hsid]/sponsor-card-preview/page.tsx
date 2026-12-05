import {notFound} from 'next/navigation';
import SponsorDemoForm from '@/components/yatstats/SponsorDemoForm';
import {getSponsorDemosForSchool} from '@/lib/sponsorDemoServer';
import {getMlbSponsorTeams,getMlbSponsorDetails} from '@/lib/mlbSponsorTeams';
export const metadata={title:'Sponsor gallery format review',robots:{index:false,follow:false}};
export default async function SponsorCardPreview({params}:{params:Promise<{hsid:string}>}){
  const {hsid}=await params;
  if(process.env.VERCEL_ENV!=='preview'||hsid!=='5004')notFound();
  const [cards,teams,details]=await Promise.all([getSponsorDemosForSchool(hsid),getMlbSponsorTeams(),getMlbSponsorDetails(109,hsid)]);
  const current=cards.map(card=>card.sections.includes('active')&&card.sponsorName==='Baxter'?{...card,...details,cardFormat:'player' as const,flipLabel:'FLIP FOR TICKETS'}:card);
  return <section className="yat-section visible"><div className="where-yat-claim" style={{maxWidth:520,margin:'16px auto',padding:16}}>
    <h2>SPONSOR GALLERY FORMAT REVIEW</h2><p>Hamilton · review only. The three choices use independent sponsor slots.</p>
    <SponsorDemoForm hsid={hsid} schoolName="Hamilton High School" previewSeed={{teams,current,detailsByTeam:details?{109:details}:{}}}/>
  </div></section>;
}
