// src/components/yatstats/SharedShell.tsx

'use client';

import { ReactNode, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';

import GlobalTopbar from './shell/GlobalTopbar';
import SchoolContextBar from './shell/SchoolContextBar';
import InteractionStrip from './shell/InteractionStrip';
import MetadataRow from './shell/MetadataRow';
import ClubhouseFooter from './shell/ClubhouseFooter';
import PageMessageStrip from './shell/PageMessageStrip';
import ZoomableCareerTimeline from './ZoomableCareerTimeline';
import { playerPhotoId } from '@/lib/playerImage';
import { useProfileCardId } from '@/lib/useProfileCardId';
import type { ProfileCardPair } from '@/lib/profileCardIds';
import TimelineCleanup from './TimelineCleanup';
import GalleryFilterController from './GalleryFilterController';
import Row3MirrorGuard from './Row3MirrorGuard';
import SponsorBanner from './SponsorBanner';
import FantasyTimeline from '../bracket/FantasyTimeline';
import BracketTicker from '../bracket/BracketTicker';
import ContributeViewportLayout, { ContributePortalRail } from './ContributeViewportLayout';

type StripPlayer = {
  id: string;
  name: string;
  image?: string;
  nowImage?: string;
  thenImage?: string;
  fallbackImage?: string;
  imageFit?: 'cover' | 'contain';
  status?: string;
  has2026Stats?: boolean;
};

type TeamSeasonResult = {
  seasonYear: number;
  achievement: string;
  wins: number;
  losses: number;
  seasonNote: string | null;
  displayLine1: string | null;
  displayLine2: string | null;
};

type SchoolMeta = {
  activeAlumni: number | null;
  activeStatsPending?: boolean;
  mlb: number | null;
  natRank: number | null;
  stateRank: string | null;
  allTime: number | null;
  draftedRatio: string | null;
  currentRosterSize?: number | null;
  collegeCommits?: number | null;
  overallRecord?: string | null;
  regionRecord?: string | null;
};

const VALID_SECTIONS = new Set([
  'active', 'news', 'alltime', 'current', 'fantasy', 'mentor', 'partner',
]);

const GALLERY_SECTIONS = new Set(['active', 'alltime', 'news', 'current']);
// Partnership Row 3 mirrors the actual five rate-card packages.
const PARTNER_LEVELS = [
  { id: 'title', label: 'Title Sponsor', lines: ['TITLE', 'SPONSOR'] },
  { id: 'active', label: 'Player Profile Partner — Active', lines: ['PROFILE', 'PARTNER', 'ACTIVE'] },
  { id: 'retired', label: 'Player Profile Partner — Retired', lines: ['PROFILE', 'PARTNER', 'RETIRED'] },
  { id: 'bracket', label: 'Fantasy Bracket Partner', lines: ['FANTASY', 'BRACKET', 'PARTNER'] },
  { id: 'team', label: 'All-Time Sponsor a Team', lines: ['SPONSOR', 'A TEAM'] },
] as const;

function normalizeSection(value: string): string {
  const section = String(value || '').replace(/^#?sec-/, '').trim().toLowerCase();
  return VALID_SECTIONS.has(section) ? section : 'active';
}

function readRequestedSection(): string {
  if (typeof document === 'undefined' || typeof window === 'undefined') return 'active';

  // The Connect & Contribute Portal is its own page (/connect-contribute),
  // and so are its review queue (/contribute-review) and bulk upload
  // (/contribute-review/bulk).
  if (/\/(connect-contribute|contribute-review(\/bulk)?)\/?$/.test(window.location.pathname)) return 'mentor';

  const hash = window.location.hash || '';
  if (hash.startsWith('#sec-')) return normalizeSection(hash);

  const visible = document.querySelector<HTMLElement>('.yat-section.visible');
  if (visible?.id?.startsWith('sec-')) return normalizeSection(visible.id);

  return 'active';
}

function applyVisibleSection(section: string) {
  document.querySelectorAll<HTMLElement>('.yat-section').forEach((candidate) => {
    candidate.classList.toggle('visible', candidate.id === `sec-${section}`);
  });
}

export default function SharedShell({
  children,
  hsid,
  players = [],
  profileActivePlayerIds = [],
  profileCurrentPlayerIds = [],
  profileRouteCard = null,
  teamSeasonResults = [],
  teamYearOptions = [],
  schoolMeta,
  row3Content,
  row4Content,
  initialTeamYear = null,
  initialTeamCount = null,
}: {
  children: ReactNode;
  hsid: string;
  players?: StripPlayer[];
  profileActivePlayerIds?: string[];
  profileCurrentPlayerIds?: string[];
  /** The first page's profile address id -> card id (YAT ID addresses). */
  profileRouteCard?: ProfileCardPair | null;
  teamSeasonResults?: TeamSeasonResult[];
  teamYearOptions?: string[];
  schoolMeta: SchoolMeta;
  row3Content?: ReactNode;
  row4Content?: ReactNode;
  // A shared team link (?team=2017): the page is rendered on the server
  // already on All-Time with that team picked, rows 2-3 and the count box
  // included, so nothing switches once the phone takes over.
  initialTeamYear?: string | null;
  initialTeamCount?: number | null;
}) {
  const pathname = usePathname();
  const playerRouteMatch = pathname.match(/\/player\/([^/]+)(?:\/|$)/);
  const profilePlayerId = useProfileCardId(playerRouteMatch ? playerRouteMatch[1] : null, profileRouteCard);
  // Profile addresses carry the YAT ID; photo files are named by it (step 6).
  const profilePhotoId = playerPhotoId(playerRouteMatch ? decodeURIComponent(playerRouteMatch[1]) : '', profilePlayerId);
  const isPlayerProfile = pathname.includes('/player/') || pathname.includes('/profile/');
  const isContributeRoute = /\/(connect-contribute|contribute-review(?:\/bulk)?)\/?$/.test(pathname);
  // A saved Where YAT Now proof is a private standalone page, not a gallery tab.
  // The gallery section controller must not hide it or show an empty roster strip.
  const isPrivateProofRoute = /\/where-yat-proof\/?$/.test(pathname);
  const teamYear = isPlayerProfile ? null : initialTeamYear;
  const initialSection = isContributeRoute ? 'mentor' : teamYear ? 'alltime' : 'active';
  const [activeSection, setActiveSection] = useState(initialSection);
  const [partnerLevel, setPartnerLevel] = useState<string>('title');
  useEffect(() => {
    const onPartnerLevel = (event: Event) => {
      const id = String((event as CustomEvent<{ id?: string }>).detail?.id || '');
      if (PARTNER_LEVELS.some((level) => level.id === id)) setPartnerLevel(id);
    };
    window.addEventListener('yat:partner-package-change', onPartnerLevel);
    return () => window.removeEventListener('yat:partner-package-change', onPartnerLevel);
  }, []);
  const openPartnerLevel = (id: string) => {
    window.dispatchEvent(new CustomEvent('yat:partner-package-change', { detail: { id } }));
    // Select the package in the real page, not a heading with a similarly named word.
    const target = document.getElementById('yp-partner-option-' + id);
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const isNews = activeSection === 'news';
  const isGallery = !isPlayerProfile && !isContributeRoute && !isPrivateProofRoute && GALLERY_SECTIONS.has(activeSection);

  useEffect(() => {
    if (isPlayerProfile || isPrivateProofRoute) return;

    let frame = 0;
    let lastVisibleSection = readRequestedSection();
    let allTimeLandingReset = false;
    const resetAllTimeLanding = () => {
      const params = new URLSearchParams(window.location.search);
      // A linked player intentionally opens at that card; do not override it.
      if (readRequestedSection() !== 'alltime' || params.has('player') || window.location.hash.startsWith('#player-')) return;
      // A single landing reset per visit: repeated page-ready / delayed frame
      // callbacks used to pull the page upward again after users started reading.
      if (allTimeLandingReset) return;
      allTimeLandingReset = true;
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    };
    const syncSection = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        const requestedSection = readRequestedSection();
        if (requestedSection !== 'alltime') allTimeLandingReset = false;
        const enteringAllTime = requestedSection === 'alltime' && lastVisibleSection !== 'alltime';
        lastVisibleSection = requestedSection;
        applyVisibleSection(requestedSection);
        setActiveSection(requestedSection);
        // Switching tabs preserves the prior document scroll offset on mobile.
        // Reset at the switch, then after React swaps the sticky header/rail.
        if (enteringAllTime) window.requestAnimationFrame(resetAllTimeLanding);
        // The section is applied: drop the first-paint mark set in
        // app/layout.tsx (after React has rendered rows 3-4 for it).
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(() => {
            document.documentElement.removeAttribute('data-yat-sec');
            document.documentElement.removeAttribute('data-yat-switching');
          });
        });
      });
    };

    // A tab tap swaps the gallery at once, but rows 3-4 wait for React:
    // hide them for that moment (as on first paint) so the old tab's row
    // never shows over the new gallery.
    let switchTimer = 0;
    const onTabTap = (event: MouseEvent) => {
      const tab = (event.target as Element | null)?.closest?.<HTMLElement>('[data-tab]');
      if (!tab || tab.closest('#drawerAccount') || !tab.dataset.tab) return;
      if (normalizeSection(`sec-${tab.dataset.tab}`) === readRequestedSection()) return;
      document.documentElement.setAttribute('data-yat-switching', '');
      window.clearTimeout(switchTimer);
      switchTimer = window.setTimeout(() => document.documentElement.removeAttribute('data-yat-switching'), 1500);
    };
    document.addEventListener('click', onTabTap, true);

    syncSection();

    // Also handle direct All-Time loads and browser scroll restoration.
    window.requestAnimationFrame(() => window.requestAnimationFrame(resetAllTimeLanding));
    window.addEventListener('yat:page-ready', resetAllTimeLanding, { once: true });

    // Switching galleries changes the hash without navigating to a new page.
    // Browsers (especially mobile) otherwise keep the old gallery's scroll
    // offset, landing halfway down the All-Time cards instead of at Coach Woods.
    const onSectionNavigation = () => {
      syncSection();
      if (window.location.hash === '#sec-alltime') {
        window.requestAnimationFrame(() => window.requestAnimationFrame(resetAllTimeLanding));
      }
    };
    window.addEventListener('hashchange', onSectionNavigation);
    window.addEventListener('popstate', onSectionNavigation);
    window.addEventListener('yat:section-changed', onSectionNavigation);

    const observer = new MutationObserver(syncSection);
    document.querySelectorAll('.yat-section').forEach((section) => {
      observer.observe(section, { attributes: true, attributeFilter: ['class'] });
    });

    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(switchTimer);
      document.removeEventListener('click', onTabTap, true);
      window.removeEventListener('yat:page-ready', resetAllTimeLanding);
      window.removeEventListener('hashchange', onSectionNavigation);
      window.removeEventListener('popstate', onSectionNavigation);
      window.removeEventListener('yat:section-changed', onSectionNavigation);
      observer.disconnect();
    };
  }, [isPlayerProfile, isPrivateProofRoute, pathname]);

  return (
    <>
      <TimelineCleanup />
      {isContributeRoute && <ContributeViewportLayout />}
      {!isPlayerProfile && !isContributeRoute && !isPrivateProofRoute && <GalleryFilterController />}
      {!isPlayerProfile && !isContributeRoute && !isPrivateProofRoute && <Row3MirrorGuard />}

      <div className={`yat-row1-shell${isPlayerProfile ? ' pp-hero-row' : ''}`}>
        <GlobalTopbar hsid={hsid} />
      </div>

      {!isPrivateProofRoute && <div className={`yat-row2-shell${isPlayerProfile ? ' pp-hero-row' : ''}`}>
        <SchoolContextBar
          isPlayerProfile={isPlayerProfile}
          profileActivePlayerIds={profileActivePlayerIds}
          profileCurrentPlayerIds={profileCurrentPlayerIds}
          profileRouteCard={profileRouteCard}
          isGallery={isGallery}
          isNews={isNews}
          activeSection={activeSection}
        />
      </div>}

      <main>
        {!isPrivateProofRoute && <div className="yat-row3-shell">
          {row3Content
            ? row3Content
            : isContributeRoute
              ? <ContributePortalRail />
              : activeSection === 'fantasy' && !isPlayerProfile
              // The Fantasy Bracket Tourney tab: the school's season, a
              // slide per week, where a profile has its Career Path Timeline.
              ? <FantasyTimeline />
              : activeSection === 'partner' && !isPlayerProfile
              ? <nav className="yat-section-anchor-strip" aria-label="Partnership package levels">
                  {PARTNER_LEVELS.map((level) => (
                    <button
                      type="button"
                      key={level.id}
                      title={level.label}
                      aria-label={level.label}
                      aria-pressed={partnerLevel === level.id}
                      className={partnerLevel === level.id ? 'is-active' : ''}
                      onClick={() => openPartnerLevel(level.id)}
                    >
                      {level.lines.map((line) => <span key={line}>{line}</span>)}
                    </button>
                  ))}
                </nav>
              : profilePlayerId
              ? (
                  <div className="yat-profile-career-strip" style={{ display: 'block', width: '100%' }} aria-label="Golden Line event images">
                    <ZoomableCareerTimeline playerId={profilePlayerId} photoId={profilePhotoId} variant="images" />
                  </div>
                )
              : (
                  <InteractionStrip
                    isPlayerProfile={isPlayerProfile}
                    isGallery={isGallery}
                    isNews={isNews}
                    players={players}
                    teamSeasonResults={teamSeasonResults}
                    teamYearOptions={teamYearOptions}
                    initialSection={initialSection}
                    initialTeamYear={teamYear}
                  />
                )}
        </div>}

        {/* The former Row 5 gallery is now visual Row 4. Keep legacy class for existing gallery styling. */}
        <div className="yat-row5-shell yat-visual-row4-gallery">{children}</div>
      </main>

      {!isPlayerProfile && !isPrivateProofRoute && <footer className={`yat-row6-shell yat-footer yat-clubhouse-footer`}>
        <div className="yat-unified-footer">
          <div className="yat-unified-footer-art" aria-hidden="true" />
          <PageMessageStrip hsid={hsid} pageKey={activeSection} activeAlumni={schoolMeta.activeAlumni} activeStatsPending={schoolMeta.activeStatsPending} initialTeamYear={teamYear} initialTeamCount={teamYear ? initialTeamCount : null} />
          <div className="yat-unified-footer-ticker">
            {activeSection === 'fantasy'
              ? <BracketTicker hsid={hsid} />
              : <ClubhouseFooter activeAlumni={schoolMeta.activeAlumni} />}
          </div>
          {/* Permanent contact stays below either ticker, independent of announcements. */}
          <div className="yat-footer-contact" role="region" aria-label="YAT?STATS business contact details; scroll horizontally to read all details" tabIndex={0}>
            <address className="yat-footer-contact-line">
              <strong>Primary Source LLC dba YATSTATS</strong>
              {' · '}PO Box 11861, Chandler, AZ 85248{' · '}
              <a href="tel:+19289282228">(928) 928-2228</a>
              {' · '}<a href="mailto:info@yatstats.com">info@yatstats.com</a>
            </address>
          </div>
        </div>
        <style jsx global>{`
          .yat-section-anchor-strip{height:84px;display:flex;align-items:center;gap:12px;overflow-x:auto;padding:4px 18px;scrollbar-width:thin;background:var(--bg,#111)}
          .yat-section-anchor-strip button{flex:0 0 72px;width:72px;height:72px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;padding:7px 3px;border:1px solid #777;border-radius:50%;background:transparent;color:var(--fg,#fff);font:800 10px/1.1 var(--yat-font-compact,'Barlow Condensed',Oswald,sans-serif);letter-spacing:.025em;text-align:center;cursor:pointer}
          .yat-section-anchor-strip button span{display:block;white-space:nowrap}
          .yat-section-anchor-strip button:hover,.yat-section-anchor-strip button:focus-visible,.yat-section-anchor-strip button.is-active{border-color:var(--fg,#fff);color:var(--fg,#fff);background:var(--card-bg,#222)}
          .yat-section-anchor-strip button:focus-visible{outline:2px solid var(--fg,#fff);outline-offset:2px}
          .yat-unified-footer{--yat-footer-art-width:min(var(--yat-card-left-edge,clamp(64px,10vw,110px)),clamp(64px,10vw,110px));--yat-ticker-left:calc(var(--yat-footer-art-right,var(--yat-footer-art-width)) + 2px);--yat-ticker-fade:12px;--yat-contact-h:14px;width:100%;height:100%;display:flex;flex-direction:column;min-height:0;position:relative;isolation:isolate;overflow:visible}
          .yat-unified-footer-art{position:absolute;z-index:8;pointer-events:none;bottom:var(--yat-contact-h,24px);left:0;width:var(--yat-footer-art-width);height:calc(100% - var(--yat-contact-h,24px) + 12px);background-image:var(--yat-footer-campaign-image,url("https://yatstats-assets.s3.us-west-2.amazonaws.com/yatstats/YaTi.png"));background-position:left bottom;background-repeat:no-repeat;background-size:contain;filter:drop-shadow(0 1px 2px #0005)}
          @media(max-width:640px){.yat-unified-footer{--yat-footer-art-width:min(var(--yat-card-left-edge,clamp(55px,12vw,76px)),clamp(55px,12vw,76px))}}
          .yat-unified-footer-ticker{flex:1;min-height:0;width:100%;position:relative}
          .yat-unified-footer-ticker .yat-clubhouse,.yat-unified-footer-ticker .ybt-footer-stack{height:100%;width:100%}
          .yat-unified-footer-ticker .yat-clubhouse-nav{height:100%}
          .yat-footer-contact{flex:0 0 var(--yat-contact-h,14px);height:var(--yat-contact-h,14px);width:100%;min-width:0;overflow-x:auto;overflow-y:hidden;scrollbar-width:none;overscroll-behavior-x:contain;background:#fff;color:#777}
          .yat-footer-contact::-webkit-scrollbar{display:none}
          .yat-footer-contact-line{display:block;width:max-content;min-width:100%;margin:0;padding:1px 8px;font:400 7px/12px Arial,sans-serif;font-style:normal;text-align:center;white-space:nowrap}
          .yat-footer-contact-line strong{font-weight:700}
          .yat-footer-contact-line a{color:inherit;text-decoration:underline;text-underline-offset:2px}
          .yat-footer-contact:focus-visible{outline:1px solid #999;outline-offset:-1px}
          .yat-footer-contact-line a:focus-visible{outline:1px solid #777;outline-offset:2px}
        `}</style>
      </footer>}
    </>
  );
}
