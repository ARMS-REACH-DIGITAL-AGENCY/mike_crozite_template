// src/components/yatstats/shell/SchoolContextBar.tsx
'use client';

import { useContext, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { highSchoolTeamLabel } from '@/lib/playerUtils';
import { SchoolContext } from '@/context/SchoolContext';
import { PlayerProfileContext } from '@/context/PlayerProfileContext';
import { CREST_FALLBACK_PATH } from '@/lib/schoolAssets';
import FavoriteButton from '@/components/yatstats/FavoriteButton';
import FlipCardIcon from '@/components/yatstats/icons/FlipCardIcon';
import { flipCardReturnHref, selectProfileGalleryView } from '@/lib/profileFlipCardRouting';
import { useProfileCardId } from '@/lib/useProfileCardId';
import type { ProfileCardPair } from '@/lib/profileCardIds';

interface SchoolContextBarProps {
  isPlayerProfile: boolean;
  profileRouteCard?: ProfileCardPair | null;
  profileActivePlayerIds: string[];
  profileCurrentPlayerIds: string[];
  isGallery: boolean;
  isNews: boolean;
  activeSection: string;
}

function joinSchoolUrl(base: string, suffix = ''): string {
  const cleanBase = String(base || '').replace(/\/$/, '');
  return cleanBase ? `${cleanBase}${suffix}` : suffix || '/';
}

function getVisibleGallerySection(): HTMLElement | null {
  return Array.from(document.querySelectorAll<HTMLElement>('.yat-section.visible'))
    .find((section) => ['sec-active', 'sec-alltime', 'sec-current'].includes(section.id)) || null;
}

function getVisibleGalleryCards(): HTMLElement[] {
  const visibleSection = getVisibleGallerySection();
  if (!visibleSection) return [];

  return Array.from(visibleSection.querySelectorAll<HTMLElement>('.yat-card[data-playerid]')).filter((card) => {
    const wrapper = card.closest<HTMLElement>('[data-player-card-wrap="true"]');
    return card.style.display !== 'none' && (!wrapper || wrapper.style.display !== 'none');
  });
}

function scrollThumbnailToPlayer(playerId: string) {
  const visibleSection = getVisibleGallerySection();
  if (!visibleSection || !playerId) return;

  const safePlayerId = typeof CSS !== 'undefined' && CSS.escape
    ? CSS.escape(playerId)
    : playerId.replace(/[^a-zA-Z0-9_-]/g, '');

  const target = visibleSection.querySelector<HTMLElement>(`.yat-card[data-playerid="${safePlayerId}"]`)
    || visibleSection.querySelector<HTMLElement>(`#player-${safePlayerId}`);

  if (!target) return;

  const wrapper = target.closest<HTMLElement>('[data-player-card-wrap="true"]');
  if (wrapper) {
    wrapper.style.display = '';
    wrapper.hidden = false;
    wrapper.classList.remove('is-hidden');
  }

  target.style.display = '';
  target.hidden = false;
  target.classList.remove('is-hidden');
  target.scrollIntoView({ behavior: 'smooth', block: 'start', inline: 'nearest' });
}

function applyTheme(theme: 'light' | 'dark') {
  const isLight = theme === 'light';
  document.body.classList.toggle('light-theme', isLight);
  document.documentElement.classList.toggle('light-theme', isLight);
  localStorage.setItem('yat-theme', theme);

  const button = document.getElementById('theme-toggle');
  const icon = button?.querySelector('i');
  if (icon) icon.className = isLight ? 'ri-moon-line' : 'ri-sun-line';
}

const SECTION_LABELS: Record<string, string> = {
  active: 'ACTIVE BASEBALL ALUMNI',
  news: 'ACTIVE ALUMNI NEWS',
  alltime: 'ALL-TIME NEXT-LEVEL LIST',
  current: highSchoolTeamLabel(),
  fantasy: 'FANTASY BRACKET TOURNEY',
  mentor: 'CONNECT & CONTRIBUTE PORTAL',
  partner: 'PARTNERSHIP PROGRAM',
};

export default function SchoolContextBar({
  isPlayerProfile,
  profileActivePlayerIds,
  profileCurrentPlayerIds,
  profileRouteCard = null,
  isGallery,
  isNews,
  activeSection,
}: SchoolContextBarProps) {
  const schoolData = useContext(SchoolContext);
  const [crestRevision, setCrestRevision] = useState('row2-v1');
  const schoolId = String(schoolData?.hsid || '');
  const crestSrc = /^\d+$/.test(schoolId)
    ? '/api/icon/school?hsid=' + encodeURIComponent(schoolId) + '&size=192&purpose=any&rev=' + encodeURIComponent(crestRevision)
    : CREST_FALLBACK_PATH;
  useEffect(() => {
    const refresh = (event: Event) => {
      const detail = (event as CustomEvent<{purpose?: string; hsid?: string; uploadId?: string}>).detail;
      if (detail?.purpose === 'school_logo' && String(detail.hsid) === schoolId) {
        setCrestRevision(String(detail.uploadId || Date.now()).replace(/[^A-Za-z0-9-]/g, '').slice(0, 60) || String(Date.now()));
      }
    };
    window.addEventListener('yat:contribute-photo-published', refresh);
    return () => window.removeEventListener('yat:contribute-photo-published', refresh);
  }, [schoolId]);
  const playerProfile = useContext(PlayerProfileContext);
  const pathname = usePathname();
  // Cycle: front -> 7-Day Snapshot / Where YAT Now? -> Stats -> News ->
  // Social -> Connect -> Stories -> front -> idle click -> first tab.
  // The extra idle click avoids overshooting on the next Flip All.
  const FLIP_ALL_TABS = ['schedule', 'stats', 'news', 'social', 'connect', 'upload'] as const;
  const [flipAllStep, setFlipAllStep] = useState(0);
  const allCardsFlipped = flipAllStep >= 1 && flipAllStep <= FLIP_ALL_TABS.length;
  const playerRouteMatch = pathname.match(/\/player\/([^/]+)(?:\/([^/?#]+))?/);
  const profilePlayerId = useProfileCardId(playerRouteMatch ? playerRouteMatch[1] : null, profileRouteCard);
  const slugDerivedName = playerRouteMatch?.[2]
    ? playerRouteMatch[2].split('-').map((w: string) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
    : '';
  const resolvedPlayerName = playerProfile?.playerName || slugDerivedName;
  const resolvedPlayerHsid = playerProfile?.playerHsid || schoolData?.hsid || '';
  const resolvedPlayerSchoolUrl = playerProfile?.playerSchoolUrl;
  // The header sits above the nested PlayerProfileContext provider, so
  // playerProfile.statusLabel is inaccessible here. Trust school membership.
  const galleryView = selectProfileGalleryView(profilePlayerId, profileActivePlayerIds, profileCurrentPlayerIds);

  useEffect(() => {
    const savedTheme = localStorage.getItem('yat-theme') === 'light' ? 'light' : 'dark';
    applyTheme(savedTheme);

    const button = document.getElementById('theme-toggle');
    if (!button) return;

    const handleThemeClick = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
      const nextTheme = document.body.classList.contains('light-theme') ? 'dark' : 'light';
      applyTheme(nextTheme);
    };

    button.addEventListener('click', handleThemeClick);
    return () => button.removeEventListener('click', handleThemeClick);
  }, []);

  // Row 3 headshot clicks are intentionally not handled here.
  // InteractionStrip owns React-rendered slots; Row3MirrorGuard owns synthetic slots.

  const getPageLabel = () => {
    if (isPlayerProfile) {
      // Deliberately generic, not the player's name: this row-2 breadcrumb
      // is the page's actual identity -- the "Career Path Timeline" is
      // just one element ON this page, not what the page itself is --
      // matching the ACTIVE ALUMNI NEWS / ALL-TIME LIST pattern used by
      // every other section label below. The player's name belongs in
      // row 3, inside the Career Path Timeline carousel itself (see
      // .zt-persist-id in ZoomableCareerTimeline.tsx), not duplicated
      // here too -- per direct feedback, resolvedPlayerName (computed
      // above) is the right way to resolve it, just not the right place
      // to show it.
      return 'ALUMNI PROFILE PAGE';
    }

    return SECTION_LABELS[activeSection] || activeSection.toUpperCase();
  };

  const schoolHomeHref = isPlayerProfile && resolvedPlayerSchoolUrl
    ? joinSchoolUrl(resolvedPlayerSchoolUrl)
    : `/${schoolData?.hsid || ''}`;

  const handleFlipAll = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();

    // Steps 1-6 show the back and advance through all six tabs.
    // Step 7 returns to the front. Step 8 is a no-op safety click.
    const nextStep = flipAllStep >= 8 ? 1 : flipAllStep + 1;
    if (nextStep !== 8) {
      const onBack = nextStep >= 1 && nextStep <= FLIP_ALL_TABS.length;
      const tab = onBack ? FLIP_ALL_TABS[nextStep - 1] : null;
      getVisibleGalleryCards().forEach((card) => {
        // Mark the back visible before selecting the panel: the lazy 7-day
        // loader must see is-flipped when the first tab becomes active.
        card.classList.toggle('is-flipped', onBack);
        if (tab) {
          card.dispatchEvent(new CustomEvent('yat:flip-all-tab', { detail: { tab } }));
          // Cross-school favorites are inserted as unhydrated HTML.
          // Their Fun Zone tabs are driven by the delegated click listener.
          if (!card.querySelector('[data-reactroot]') && card.dataset.superfanSynthetic === 'true') {
            card.querySelector<HTMLElement>(`.fz-tab-btn[data-fz-tab="${tab}"]`)?.click();
          }
        }
      });
    }
    setFlipAllStep(nextStep);
  };

  return (
    <div className="yat-schoolrow">
      <a href={schoolHomeHref} aria-label="Go to school microsite homepage">
        <img key={crestSrc} src={crestSrc} alt={`${schoolData?.hsName || 'School'} crest`} className="yat-crest" style={{ width: 'var(--crestH)', flexShrink: 0 }} onError={(e) => { if (e.currentTarget.getAttribute('src') !== CREST_FALLBACK_PATH) e.currentTarget.src = CREST_FALLBACK_PATH; }} />
      </a>
      <div className="yat-schooltext">
        <div className="small">{schoolData?.hsLocation || '...'}</div>
        <div className="big1">{schoolData?.hsName || '...'}</div>
        <div id="yatSectionLabel" className="big2">{getPageLabel()}</div>
      </div>
      <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '8px' }}>
        {isPlayerProfile && profilePlayerId && resolvedPlayerHsid && (
          <a href={flipCardReturnHref(
              resolvedPlayerSchoolUrl,
              resolvedPlayerHsid,
              profilePlayerId,
              galleryView,
            )} className="yat-icon-btn" aria-label="Back to Flip Card" title="Back to Flip Card" style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }}>
            <FlipCardIcon size={20} />
          </a>
        )}
        {isPlayerProfile && profilePlayerId && (
          <FavoriteButton variant="star" playerId={profilePlayerId} playerName={resolvedPlayerName} playerHsid={resolvedPlayerHsid} />
        )}
        {isGallery && (
          <>
            <button id="flipAllCards" className="yat-icon-btn" aria-label={flipAllStep === 7 ? 'Pause before flipping all cards again' : flipAllStep === 8 || flipAllStep === 0 ? 'Flip all cards to 7-Day Snapshot or Where YAT Now' : flipAllStep === 6 ? 'Return all cards to front' : `Show all cards: ${FLIP_ALL_TABS[flipAllStep] === 'schedule' ? 'Game Log' : FLIP_ALL_TABS[flipAllStep] === 'upload' ? 'Stories' : FLIP_ALL_TABS[flipAllStep] || 'Stats'}`} aria-pressed={allCardsFlipped} title={flipAllStep === 7 ? 'Safety pause (no change)' : 'Cycle all flip cards through Fun Zone tabs'} onClick={handleFlipAll} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '34px', height: '34px', padding: 0, border: 'none', background: 'transparent', color: 'inherit', opacity: 1 }}>
              <img data-flip-all-icon="true" src="/img/flip-all-icon.review.png" alt="" aria-hidden="true" style={{ width: '20px', height: '20px', objectFit: 'contain', display: 'block', transform: allCardsFlipped ? 'rotate(180deg)' : 'none', transition: 'transform .2s ease' }} />
            </button>
            <button id="openSort" className="yat-icon-btn" aria-label="Open sort"><i className="ri-sort-desc" /></button>
            <button id="openFilters" className="yat-icon-btn" aria-label="Open filters"><i className="ri-filter-3-line" /></button>
            <button id="filtersReset2" className="yat-icon-btn" aria-label="Reset filters"><i className="ri-restart-line" /></button>
          </>
        )}
      </div>
    </div>
  );
}
