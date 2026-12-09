import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Coach Mike Woods Field Dedication & Hamilton Baseball Alumni Game | December 12, 2026',
  description: 'Celebrate Coach Mike Woods, reconnect with Hamilton Baseball alumni and join the Huskies at 1 PM Saturday, December 12, 2026 in Chandler, Arizona.',
  openGraph: {
    title: 'Come Home to Hamilton Baseball | December 12, 2026',
    description: 'Coach Mike Woods Field dedication at 1 PM. Alumni Game follows. Reconnect, contribute and remember.',
    type: 'website',
  },
};

const joinUrl = 'https://hamilton.az.yatstats.com/?join=1&utm_source=woods_field_event&utm_medium=event_page&utm_campaign=hamilton_alumni_2026';
const schoolUrl = 'https://hamilton.az.yatstats.com/?utm_source=woods_field_event&utm_medium=event_page&utm_campaign=hamilton_alumni_2026';

export default function HamiltonAlumni2026Event() {
  return (
    <main className="woods-event">
      <div className="woods-spotlight" aria-hidden="true" />
      <header className="woods-head">
        <span className="woods-kicker">HAMILTON HIGH SCHOOL · CHANDLER, ARIZONA</span>
        <span className="woods-mark">H <span>BASEBALL</span></span>
        <p className="woods-eyebrow">ONE LEGEND. GENERATIONS OF HUSKIES.</p>
        <h1>COME HOME TO<br /><em>HAMILTON BASEBALL</em></h1>
        <p className="woods-intro">Celebrate Coach Mike Woods. Reconnect with teammates.<br />Help preserve the memories that built Hamilton Baseball.</p>
        <div className="woods-date">SATURDAY · DECEMBER 12, 2026</div>
      </header>

      <section className="woods-schedule" aria-label="Event schedule">
        <div><span className="woods-label">1:00 PM</span><strong>COACH MIKE WOODS FIELD DEDICATION</strong><p>Honoring a legendary Hamilton coach and 10-time state champion.</p></div>
        <div><span className="woods-label">AFTER THE CEREMONY</span><strong>HAMILTON BASEBALL ALUMNI GAME</strong><p>Come watch former Huskies return to the field.</p></div>
      </section>

      <section className="woods-join" aria-label="Join the Hamilton alumni community">
        <p className="woods-eyebrow">YOUR ALUMNI COMMUNITY LIVES HERE</p>
        <h2>THE GAME LASTS A DAY.<br />THE CONNECTION LASTS LONGER.</h2>
        <p>Join the Hamilton Baseball community powered by YAT?STATS. Discover alumni player profiles, favorite the players you follow, and contribute the photos and stories worth remembering.</p>
        <div className="woods-offer"><strong>EVENT REGISTRATION BONUS</strong><span>3 FREE months of Super Fan access</span><small>Promotional code WOODSFIELD26 is pre-applied to the registration link. No purchase or text opt-in required.</small></div>
        <div className="woods-actions">
          <a className="woods-button" href={joinUrl}>JOIN THE HAMILTON COMMUNITY</a>
          <a className="woods-button woods-button-secondary" href={schoolUrl}>EXPLORE HAMILTON ALUMNI</a>
        </div>
      </section>

      <section className="woods-memories" aria-label="Ways to reconnect">
        <h2>CONNECT. CONTRIBUTE. REMEMBER.</h2>
        <div className="woods-three">
          <div><b>01</b><h3>FIND YOUR TEAMMATES</h3><p>Look up former Huskies and revisit the seasons that brought you together.</p></div>
          <div><b>02</b><h3>SHARE A MEMORY</h3><p>Add a photo, story or moment from Hamilton baseball history.</p></div>
          <div><b>03</b><h3>BRING SOMEONE BACK</h3><p>Share this invitation with a former teammate, coach or family member.</p></div>
        </div>
        <a href={joinUrl} className="woods-button">RECONNECT WITH THE HUSKIES</a>
      </section>

      <footer>Celebrating Hamilton Baseball and Coach Mike Woods. Community experience powered by YAT?STATS. <Link href="/">YAT?STATS</Link></footer>

      <style>{`
        .woods-event{min-height:100vh;background:#08090a;color:#fff;font-family:Arial,Helvetica,sans-serif;text-align:center;overflow:hidden}
        .woods-head{position:relative;max-width:1100px;margin:auto;padding:74px 20px 60px}
        .woods-spotlight{position:absolute;left:0;right:0;top:0;height:760px;pointer-events:none;background:radial-gradient(ellipse at 50% 4%,#7a0a26 0%,#2b0914 32%,transparent 70%)}
        .woods-kicker,.woods-eyebrow{display:block;font-size:12px;letter-spacing:.23em;font-weight:800;color:#e0b8c3}
        .woods-mark{display:block;margin:26px auto 36px;width:142px;height:142px;border:6px solid #f7f7f7;outline:5px solid #7a0a26;border-radius:16px;color:#fff;background:#6b001e;font-family:Georgia,serif;font-size:100px;font-weight:900;line-height:115px;text-shadow:2px 3px #111}
        .woods-mark span{display:block;font-family:Arial,sans-serif;letter-spacing:.24em;font-size:10px;line-height:20px;background:#08090a;position:relative;bottom:7px}
        .woods-head h1{font-size:clamp(38px,7.5vw,96px);letter-spacing:-.055em;line-height:.98;font-weight:900;margin:18px 0 24px}
        .woods-head h1 em{font-style:normal;color:#fff;text-shadow:0 3px #8b1230}
        .woods-intro{font-size:clamp(16px,2vw,22px);line-height:1.55;color:#e4e4e4}
        .woods-date{font-size:clamp(18px,3.6vw,34px);letter-spacing:.045em;font-weight:900;background:#8b0e30;padding:17px 20px;margin:35px auto 0;max-width:720px}
        .woods-schedule{position:relative;display:grid;grid-template-columns:1fr 1fr;gap:2px;max-width:1020px;margin:0 auto 72px;background:#7f253c;border:1px solid #7f253c}
        .woods-schedule>div{background:#121315;padding:35px 24px}.woods-label{display:block;color:#f0bdc8;font-weight:900;font-size:15px;letter-spacing:.13em;margin-bottom:13px}
        .woods-schedule strong{display:block;font-size:clamp(20px,2.5vw,29px);line-height:1.1}.woods-schedule p{color:#bbb;line-height:1.5;margin:15px 0 0}
        .woods-join{background:#f5f2ef;color:#171717;padding:68px 20px 76px}.woods-join>h2,.woods-memories>h2{font-size:clamp(28px,4.3vw,51px);line-height:1.03;margin:18px auto;letter-spacing:-.025em}.woods-join>p:not(.woods-eyebrow){max-width:710px;margin:18px auto 24px;line-height:1.7}.woods-join .woods-eyebrow{color:#921134}
        .woods-offer{display:flex;flex-direction:column;gap:10px;border:2px solid #8b1230;max-width:680px;margin:29px auto;padding:21px;background:#fff}
        .woods-offer strong{color:#8b1230;font-size:13px;letter-spacing:.13em}.woods-offer span{font-size:clamp(20px,3vw,30px);font-weight:900}.woods-offer small{line-height:1.5;color:#555}
        .woods-actions{display:flex;justify-content:center;gap:12px;flex-wrap:wrap}.woods-button{display:inline-block;background:#850c2a;color:#fff!important;text-decoration:none;padding:18px 24px;font-size:14px;font-weight:900;letter-spacing:.04em;border-radius:3px}.woods-button-secondary{background:#191919}
        .woods-memories{padding:70px 20px 90px;max-width:1150px;margin:auto}.woods-three{display:grid;grid-template-columns:repeat(3,1fr);gap:20px;margin:40px auto}.woods-three>div{padding:30px 22px;border:1px solid #383838;background:#151515;text-align:left}.woods-three b{color:#ebacbb}.woods-three h3{font-size:19px}.woods-three p{line-height:1.6;color:#b8b8b8}
        .woods-event footer{border-top:1px solid #333;padding:24px 14px;color:#aaa;font-size:12px;line-height:1.5}.woods-event footer a{color:#eee}
        @media(max-width:680px){.woods-head{padding-top:45px}.woods-schedule,.woods-three{grid-template-columns:1fr}.woods-schedule{margin:0 12px 35px}.woods-mark{transform:scale(.85);margin:14px auto 22px}.woods-actions{flex-direction:column}.woods-button{width:100%;box-sizing:border-box}.woods-head h1{letter-spacing:-.04em}.woods-three{margin-top:25px}}
      `}</style>
    </main>
  );
}
