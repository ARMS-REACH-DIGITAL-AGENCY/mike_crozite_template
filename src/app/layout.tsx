import type { Metadata } from "next";
import "./globals.css";
import "./contribution-forms.css";
import StyledJsxRegistry from "./registry";
import { AnalyticsPageViews } from "@/components/analytics/Analytics";
import { GA_MEASUREMENT_ID, META_PIXEL_ID } from "@/lib/analytics";

// Google Analytics, on the live yatstats.com sites only (not Vercel
// previews or localhost). Page views are sent by AnalyticsPageViews so each
// carries the school, player and tab, so GA's own automatic one is off.
// The Meta pixel ("The YAT?STATS Platform" dataset, YAT?Stats business,
// Pete Nov 11 2026) loads with it under the same rules, so internal visits
// (?yat_internal=1) and previews stay out of the ad audiences too. One
// pixel covers yatstats.com and every school site; audiences are split by
// URL in Meta. Its PageView is sent by AnalyticsPageViews, like GA's.
const GA_BOOTSTRAP = `(function(){var h=location.hostname.toLowerCase();if(h!=='yatstats.com'&&!/\\.yatstats\\.com$/.test(h))return;try{var q=new URLSearchParams(location.search),flag=q.get('yat_internal');if(flag==='1'){document.cookie='yat_ga_internal=1;path=/;max-age=31536000;SameSite=Lax;Secure;domain=.yatstats.com';}else if(flag==='0'){document.cookie='yat_ga_internal=;path=/;max-age=0;SameSite=Lax;Secure;domain=.yatstats.com';}if(flag==='1'||flag==='0'){q.delete('yat_internal');var qs=q.toString();history.replaceState(null,'',location.pathname+(qs?'?'+qs:'')+location.hash);}}catch(e){}if(/(?:^|;\\s*)yat_ga_internal=1(?:;|$)/.test(document.cookie))return;window.dataLayer=window.dataLayer||[];window.gtag=function(){window.dataLayer.push(arguments);};window.gtag('js',new Date());window.gtag('config','${GA_MEASUREMENT_ID}',{send_page_view:false});var s=document.createElement('script');s.async=true;s.src='https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}';document.head.appendChild(s);if(!window.fbq){var f=window.fbq=function(){f.callMethod?f.callMethod.apply(f,arguments):f.queue.push(arguments);};if(!window._fbq)window._fbq=f;f.push=f;f.loaded=true;f.version='2.0';f.queue=[];var m=document.createElement('script');m.async=true;m.src='https://connect.facebook.net/en_US/fbevents.js';document.head.appendChild(m);window.fbq('init','${META_PIXEL_ID}');}})();`;

export const metadata: Metadata = {
  title: {
    default: "YAT?STATS",
    template: "%s | YAT?STATS",
  },
  description: "Where high school baseball alumni play now: live college and pro stats, news and career timelines for 17,000 high school programs.",
  manifest: "/manifest.webmanifest",
};

const BOOTSTRAP_SECTIONS = ['news', 'alltime', 'current', 'fantasy', 'mentor', 'partner'];

// The deep-linked section must stay pinned until SharedShell hydrates and
// confirms the visible section. A load/elapsed-time cleanup could expose the
// server's default Active gallery while slower school queries were still
// streaming, making All-Time flash and then jump back to the home gallery.

const SECTION_BOOTSTRAP =
  "try{var d=document.documentElement,m=(location.hash||'').match(/^#sec-([a-z]+)/);" +
  "if(/[?&]team=\\d{4}(?:&|$)/.test(location.search))m=[0,'alltime'];" +
  "if(m&&" + JSON.stringify(BOOTSTRAP_SECTIONS) + ".indexOf(m[1])!==-1){" +
  "d.setAttribute('data-yat-sec',m[1]);}}catch(e){}";

// The school splash (SchoolSplash, sent by the school layout before any
// roster loads). Two modes, decided per person before the first paint:
// - full, for someone new to YAT?STATS: the logo slides in from the right,
//   the crest from the left, then they shine; sponsor enters 2.2s after the splash mounts;\n//   allow at least 5.5s for the brand-and-sponsor sequence;
// - no splash for returning visitors to the SAME school within 30 days.
//   Host-only school cookies prevent visits to one school from hiding another's.
//   Direct /{hsid} previews use a school-keyed cookie on the preview hostname.
//   Normal navigation waits for the destination without a takeover overlay.
// On exit the splash slides right, revealing the already-loaded school
// home page underneath. A short transition sound plays
// when the browser allows it - usually only once the visitor has tapped.
// ?splash=... in the address forces the full one (to show it off, or test).
// Ready = 'yat:page-ready' (the gallery strip) or, on pages without a
// gallery, the load event; fallback readiness at 8s, finish by 9s\n// after the splash is mounted if the sponsor is slow. The splash is driven
// through one <style> in <head> (React leaves those alone), never by
// touching the element; its rules start with "html " to outrank the
// splash's own.
const SPLASH_BOOTSTRAP = `try{(function(){
var d=document,parts=location.pathname.split('/').filter(Boolean),replayId=parts.length===2&&parts[0]==='replay'&&/^[1-9][0-9]*$/.test(parts[1])?parts[1]:'',replayRoute=location.pathname==='/splash'||!!replayId;
var host=location.hostname.toLowerCase(),liveSchool=host.endsWith('.yatstats.com')&&host!=='www.yatstats.com';
var st=d.createElement('style');st.id='yat-splash-state';d.head.appendChild(st);
var P='html #yatSplash',OFF=P+'{display:none!important;pointer-events:none!important}';
var set=function(css){st.textContent=css;};
var query=new URLSearchParams(location.search);
if(query.get('splash')==='done'&&!replayRoute){
 set(OFF);query.delete('splash');try{var q=query.toString();history.replaceState(history.state,'',location.pathname+(q?'?'+q:'')+location.hash);}catch(e){}return;
}
var RM=false;try{RM=matchMedia('(prefers-reduced-motion: reduce)').matches;}catch(e){}
var EXIT=RM?P+'{opacity:0!important;pointer-events:none!important}':P+'{pointer-events:none!important;animation:yatSplashSlideAway .55s cubic-bezier(.3,.75,.2,1) forwards!important}';
var leaving=false,mounted=0,ready=false,observer=null,timer=0,hardTimer=0;
function finish(){
 if(leaving)return;leaving=true;clearTimeout(timer);clearTimeout(hardTimer);if(observer)observer.disconnect();
 if(replayRoute){location.replace((replayId&&!liveSchool?'/'+replayId:'/')+'?splash=done#sec-active');return;}
 set(EXIT);setTimeout(function(){set(OFF);},600);
}
function tick(){
 if(leaving||!mounted)return;var el=d.getElementById('yatSplash');if(!el){finish();return;}
 var now=Date.now(),elapsed=now-mounted,state=el.getAttribute('data-yat-sponsor-state'),at=Number(el.getAttribute('data-yat-sponsor-at'))||0;
 var pending=state!=='ready'&&state!=='none',minimum=state==='none'?3600:5500,earliest=Math.max(mounted+minimum,at?at+2200:0);
 if(elapsed>=9000||(!pending&&now>=earliest&&(ready||elapsed>=6500||replayRoute))){finish();return;}
 timer=setTimeout(tick,150);
}
function mount(){
 if(mounted||leaving||!d.getElementById('yatSplash'))return;mounted=Date.now();if(observer)observer.disconnect();
 hardTimer=setTimeout(finish,9000);tick();
}
addEventListener('yat:page-ready',function(){ready=true;});
addEventListener('load',function(){ready=true;mount();});
addEventListener('DOMContentLoaded',mount);
addEventListener('pageshow',function(e){if(e.persisted&&d.getElementById('yatSplash')&&!replayRoute)location.reload();});
addEventListener('click',function(e){var el=e.target;if(el&&el.closest&&el.closest('#yatSplash .yat-splash-continue'))finish();});
if(typeof MutationObserver==='function'){observer=new MutationObserver(mount);observer.observe(d.documentElement,{childList:true,subtree:true});}
mount();
})();}catch(e){}`;

const SECTION_BOOTSTRAP_CSS =
  "html[data-yat-sec] .yat-section{display:none!important}" +
  BOOTSTRAP_SECTIONS.map((s) => `html[data-yat-sec="${s}"] #sec-${s}{display:block!important}`).join('') +
  "html[data-yat-sec] .yat-row3-shell,html[data-yat-sec] .yat-row4-shell{visibility:hidden}" +
  "html[data-yat-switching] .yat-row3-shell,html[data-yat-switching] .yat-row4-shell{visibility:hidden}";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* ESPN-inspired preview: Archivo for UI/headlines, Barlow Condensed
            for compact sports data, Source Serif 4 for editorial reading. */}
        <script dangerouslySetInnerHTML={{ __html: GA_BOOTSTRAP }} />
        <link rel="preconnect" href="https://cdn.jsdelivr.net" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://yatstats-assets.s3.us-west-2.amazonaws.com" />
        <link
          href="https://cdn.jsdelivr.net/npm/remixicon@3.5.0/fonts/remixicon.css"
          rel="stylesheet"
        />
        <link
          href="https://fonts.googleapis.com/css2?family=Archivo:wght@400;500;600;700;800;900&family=Barlow+Condensed:wght@500;600;700;800&family=Caveat:wght@500;700&family=Source+Serif+4:opsz,wght@8..60,400;8..60,600;8..60,700&family=Oswald:wght@300;400;500;700&family=Bebas+Neue&family=Doto:wght@700;900&display=swap"
          rel="stylesheet"
        />
        {/* Opening a school page on a section (/<school>#sec-news from a
            profile, the portal, a shared link) painted the Active gallery
            first - the server always renders it - and only switched once
            the shell's JS ran: a flash of the home page between pages.
            Mark the requested section before the first paint and show only
            it; SharedShell clears the mark once it has switched. The
            fallback (in case the shell never runs) counts from the page's
            load, not its first byte: a fixed 3s from the first byte ran out
            before a slow school page hydrated and flashed the gallery
            anyway. Rows 3-4 wait too, since they render for the gallery
            until the shell knows the section. */}
        <script dangerouslySetInnerHTML={{ __html: SECTION_BOOTSTRAP }} />
        <script dangerouslySetInnerHTML={{ __html: SPLASH_BOOTSTRAP }} />
        <style dangerouslySetInnerHTML={{ __html: SECTION_BOOTSTRAP_CSS }} />
      </head>
      <body suppressHydrationWarning>
        {/* Applies a saved light theme before the first paint. Without it
            the page painted dark and flipped to light a moment later, once
            the drawer script read localStorage. Same key and classes as
            DrawerRailController. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{if(localStorage.getItem('yat-theme')==='light'){document.documentElement.classList.add('light-theme');document.body.classList.add('light-theme');}}catch(e){}",
          }}
        />
        <StyledJsxRegistry>{children}</StyledJsxRegistry>
        <AnalyticsPageViews />
      </body>
    </html>
  );
}
