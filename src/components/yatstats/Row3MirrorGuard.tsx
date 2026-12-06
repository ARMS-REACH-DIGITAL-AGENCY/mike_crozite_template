'use client';

import { useLayoutEffect } from 'react';
import { isActiveGalleryStatus } from '@/lib/galleryStatuses';
import { getOriginalForCardCopy, getPlayerHeadshotSources, PLAYER_HEADSHOT_FALLBACK_URL } from '@/lib/playerImage';
import { syncPlayerHeadshot } from '@/lib/playerHeadshotFallback';

const PLAYER_GALLERY_SECTIONS = new Set(['active', 'alltime', 'current']);
const UNCOMMITTED_BADGE_URL = '/img/uncommitted.jpg';

function getVisibleSectionKey(): string {
  const visibleSection = Array.from(document.querySelectorAll<HTMLElement>('.yat-section.visible'))
    .find((section) => section.id.startsWith('sec-'));

  if (visibleSection) return visibleSection.id.replace(/^sec-/, '').toLowerCase();

  const hash = window.location.hash || '';
  if (hash.startsWith('#sec-')) return hash.replace(/^#sec-/, '').toLowerCase();

  return 'active';
}

function isCardVisible(card: HTMLElement): boolean {
  const wrapper = card.closest<HTMLElement>('[data-player-card-wrap="true"]');

  // Row 3 is a visual mirror of the visible gallery, exactly like the
  // 2027 Current Team rail. Membership belongs to the gallery/filter layer;
  // Row 3 must not impose a second "has 2026 stats" eligibility rule.
  return !card.hidden
    && card.style.display !== 'none'
    && (!wrapper || (!wrapper.hidden && wrapper.style.display !== 'none'));
}

function getReactOwnedStrip(): HTMLElement | null {
  return document.querySelector<HTMLElement>(
    '.gallery-strip[data-react-mirrors-row5="true"]'
  );
}

function clean(value: string | undefined): string {
  const text = String(value || '').trim();
  return text && text.toLowerCase() !== 'null' && text.toLowerCase() !== 'undefined' ? text : '';
}

function playerNameFromCard(card: HTMLElement): string {
  return String(card.dataset.name || '').trim().replace(/\s+/g, ' ');
}

function lastNameFromCard(card: HTMLElement): string {
  const parts = playerNameFromCard(card).split(' ').filter(Boolean);
  return parts.length ? parts[parts.length - 1].toUpperCase() : '';
}

function sectionImage(card: HTMLElement, sectionKey: string): { src: string; fallback: string } {
  if (sectionKey === 'current') {
    return {
      src: clean(card.dataset.thumbnailCurrent) || UNCOMMITTED_BADGE_URL,
      fallback: clean(card.dataset.thumbnailCurrentFallback) || UNCOMMITTED_BADGE_URL,
    };
  }

  return {
    src: getPlayerHeadshotSources(String(card.dataset.photoId || card.dataset.playerid || ''), card.dataset.thumbnailNow)[0],
    fallback: PLAYER_HEADSHOT_FALLBACK_URL,
  };
}

function alignPlayerBelowRow3(card: HTMLElement): void {
  // Keep synthetic Row 3 slots on the same single navigation rule as InteractionStrip.
  const rail = document.querySelector<HTMLElement>('.gallery-strip[data-react-mirrors-row5="true"]');
  const targetY = Math.max(0, rail?.getBoundingClientRect().bottom ?? 166) + 8;
  const position = () => {
    const delta = card.getBoundingClientRect().top - targetY;
    if (Math.abs(delta) > 1) window.scrollBy({ top: delta, behavior: 'instant' });
  };
  position();
  requestAnimationFrame(position);
}

function wireSyntheticSlot(slot: HTMLElement) {
  if (slot.dataset.row3SyntheticWired === 'true') return;
  slot.dataset.row3SyntheticWired = 'true';

  slot.addEventListener('click', (event) => {
    const playerId = String(slot.dataset.playerid || '').trim();
    if (!playerId) return;

    const sectionKey = getVisibleSectionKey();
    // Synthetic headshots do not have React's delegated News click handler.
    if (sectionKey === 'news') {
      event.preventDefault();
      window.dispatchEvent(new CustomEvent('yat:news-player-filter', { detail: { playerId } }));
      return;
    }
    const section = document.getElementById(`sec-${sectionKey}`);
    const card = section?.querySelector<HTMLElement>(`.yat-card[data-playerid="${playerId}"]`);
    if (!card) return;

    event.preventDefault();
    slot.closest('.gallery-strip-inner')?.querySelectorAll('.gallery-slot.is-active').forEach((item) => {
      item.classList.remove('is-active');
      item.removeAttribute('aria-current');
    });
    slot.classList.add('is-active');
    slot.setAttribute('aria-current', 'true');
    alignPlayerBelowRow3(card);
  });
}

function createSyntheticSlot(template: HTMLElement | null): HTMLElement {
  if (template) {
    const clone = template.cloneNode(true) as HTMLElement;
    clone.removeAttribute('hidden');
    clone.style.display = '';
    clone.style.order = '';
    clone.dataset.row3Synthetic = 'true';
    clone.dataset.row3SyntheticWired = '';
    clone.removeAttribute('data-default-hidden');
    return clone;
  }

  const slot = document.createElement('a');
  slot.className = 'gallery-slot gallery-slot-link';
  slot.dataset.row3Synthetic = 'true';

  const media = document.createElement('div');
  media.className = 'gallery-slot-media';

  const image = document.createElement('img');
  image.className = 'gallery-slot-img';

  const gradient = document.createElement('div');
  gradient.className = 'gallery-slot-gradient';

  const label = document.createElement('div');
  label.className = 'gallery-slot-name-overlay';

  media.append(image, gradient);
  slot.append(media, label);
  return slot;
}

function configureSlot(
  slot: HTMLElement,
  card: HTMLElement,
  sectionKey: string,
  visualOrder: number
) {
  const playerId = String(card.dataset.playerid || '').trim();
  const playerName = playerNameFromCard(card);
  const lastName = lastNameFromCard(card);
  const status = String(card.dataset.status || '').trim();
  const { src, fallback } = sectionImage(card, sectionKey);
  const isCurrent = sectionKey === 'current';

  slot.dataset.playerid = playerId;
  slot.dataset.status = status;
  slot.dataset.row3MirrorVisible = 'true';
  slot.removeAttribute('data-default-hidden');
  slot.setAttribute('href', `#player-${encodeURIComponent(playerId)}`);
  slot.setAttribute('title', playerName || `Player ${playerId}`);
  slot.setAttribute('aria-label', playerName || `Player ${playerId}`);

  if (slot.hidden) slot.hidden = false;
  if (slot.style.display === 'none') slot.style.display = '';
  if (slot.style.order !== String(visualOrder)) slot.style.order = String(visualOrder);

  slot.classList.add('gallery-slot');
  slot.classList.toggle('gallery-current-slot-link', isCurrent);
  slot.classList.toggle('gallery-slot-link', !isCurrent);

  const image = slot.querySelector<HTMLImageElement>('.gallery-slot-img');
  if (image) {
    // The link already names the player. Empty alt also prevents a failed
    // pre-hydration image from drawing his name inside the small circle.
    image.alt = isCurrent ? playerName || `Player ${playerId}` : '';
    image.classList.toggle('gallery-slot-img--contain', isCurrent);
    image.loading = 'lazy';
    image.decoding = 'async';

    if (!isCurrent) {
      // A synthetic tile can later be reused for a current-team logo.
      // That transition must restore the logo even if it was shown earlier.
      delete image.dataset.guardDesiredSrc;
      syncPlayerHeadshot(image, playerId, card.dataset.thumbnailNow);
    } else {
      if (image.dataset.headshotManaged === 'true' && image.style.visibility === 'hidden') {
        image.style.visibility = '';
      }
      delete image.dataset.headshotManaged;
      // Preserve the existing team-logo fallback. Only reset it when the
      // desired logo changes, never because its fallback is displayed.
      const desiredChanged = image.dataset.guardDesiredSrc !== src;
      image.dataset.guardDesiredSrc = src;
      image.dataset.guardFallbackSrc = fallback;
      if (desiredChanged) image.dataset.guardFallbackApplied = '';

      image.onerror = () => {
        // A card-size copy that hasn't been made yet: try the original logo
        // before the generic fallback.
        const original = getOriginalForCardCopy(image.getAttribute('src'));
        if (original) {
          image.setAttribute('src', original);
          return;
        }
        const guardedFallback = clean(image.dataset.guardFallbackSrc);
        if (guardedFallback && image.getAttribute('src') !== guardedFallback) {
          image.setAttribute('src', guardedFallback);
        }
      };
      // A missing team-logo copy may have failed before this handler existed.
      if (image.getAttribute('src') && image.complete && image.naturalWidth === 0) {
        image.onerror(new Event('error'));
      }

      if (src && desiredChanged && image.getAttribute('src') !== src) {
        image.dataset.extensionFallbackApplied = 'true';
        image.dataset.fallbackApplied = 'true';
        image.setAttribute('src', src);
      }
    }
  }

  const gradient = slot.querySelector<HTMLElement>('.gallery-slot-gradient');
  if (gradient) gradient.style.display = isCurrent ? 'none' : '';

  const label = slot.querySelector<HTMLElement>('.gallery-slot-name-overlay');
  if (label) label.textContent = lastName;

  if (slot.dataset.row3Synthetic === 'true') wireSyntheticSlot(slot);
}

function dedupeSlots(slots: HTMLElement[]): Map<string, HTMLElement> {
  const slotByPlayerId = new Map<string, HTMLElement>();

  slots.forEach((slot) => {
    const playerId = String(slot.dataset.playerid || '').trim();
    if (!playerId) return;

    const existing = slotByPlayerId.get(playerId);
    if (!existing) {
      slotByPlayerId.set(playerId, slot);
      return;
    }

    const existingSynthetic = existing.dataset.row3Synthetic === 'true';
    const currentSynthetic = slot.dataset.row3Synthetic === 'true';

    if (existingSynthetic && !currentSynthetic) {
      existing.remove();
      slotByPlayerId.set(playerId, slot);
      return;
    }

    if (currentSynthetic) slot.remove();
    else {
      slot.hidden = true;
      slot.style.display = 'none';
    }
  });

  return slotByPlayerId;
}

// A sponsor is a separate rail anchor, never a synthetic player or News filter.
// It mirrors the rendered sponsor's position without changing player order.
function syncSponsorSlot(stripInner: HTMLElement, sectionKey: string, visibleCards: HTMLElement[]) {
  const wrapper = sectionKey === 'active' ? document.querySelector<HTMLElement>('#active-grid > [data-sponsor-wrap="active"][data-sponsor-mlb-team-id][data-sponsor-team-logo]') : null;
  const card = wrapper?.querySelector<HTMLElement>('.yat-card[data-sponsor-card="true"]');
  const logo = wrapper?.dataset.sponsorTeamLogo;
  const teamName = wrapper?.dataset.sponsorTeamName;
  let slot = stripInner.querySelector<HTMLAnchorElement>('[data-row3-sponsor="true"]');
  if (!wrapper || !card || !card.id || !logo || !teamName || !isCardVisible(card)) { slot?.remove(); return; }
  if (!slot) {
    slot = document.createElement('a');
    slot.className = 'gallery-slot gallery-slot-link';
    slot.dataset.row3Sponsor = 'true';
    const media = document.createElement('div');
    media.className = 'gallery-slot-media';
    const image = document.createElement('img');
    image.className = 'gallery-slot-img gallery-slot-img--contain';
    image.alt = ''; image.loading = 'lazy'; image.decoding = 'async';
    const label = document.createElement('div');
    label.className = 'gallery-slot-name-overlay';
    media.append(image); slot.append(media, label);
    const anchor = slot;
    anchor.addEventListener('click', event => {
      if (getVisibleSectionKey() !== 'active') return;
      const target = document.getElementById(anchor.dataset.sponsorTarget || '');
      if (!target || !isCardVisible(target)) return;
      event.preventDefault(); event.stopPropagation();
      anchor.closest('.gallery-strip-inner')?.querySelectorAll('.gallery-slot.is-active').forEach(item => {item.classList.remove('is-active'); item.removeAttribute('aria-current');});
      anchor.classList.add('is-active'); anchor.setAttribute('aria-current', 'true');
      alignPlayerBelowRow3(target);
    });
  }
  slot.dataset.sponsorTarget = card.id;
  slot.dataset.sponsorMlbTeamId = wrapper.dataset.sponsorMlbTeamId;
  slot.dataset.row3MirrorVisible = 'true';
  const href = '#' + card.id;
  if (slot.getAttribute('href') !== href) slot.setAttribute('href', href);
  if (slot.title !== teamName) { slot.title = teamName; slot.setAttribute('aria-label', teamName + ' sponsor card'); }
  const image = slot.querySelector<HTMLImageElement>('img');
  if (image && image.getAttribute('src') !== logo) { image.style.visibility = ''; image.src = logo; }
  const label = slot.querySelector<HTMLElement>('.gallery-slot-name-overlay');
  // Full club name is accessible; the small caption follows the surname rail.
  const shortName = teamName.split(' ').at(-1)?.toUpperCase() || teamName.toUpperCase();
  if (label && label.textContent !== shortName) label.textContent = shortName;
  const preceding = visibleCards.filter(player => !!(player.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING)).length;
  // Players have integer visual orders; an appended sponsor with the same
  // order as the preceding player appears immediately after that player.
  const order = String(preceding - 1);
  if (slot.style.order !== order) slot.style.order = order;
  if (slot.parentElement !== stripInner || slot !== stripInner.lastElementChild) stripInner.appendChild(slot);
}

function syncRow3VisualOrderAndImages(): void {
  const strip = getReactOwnedStrip();
  if (!strip) return;
  const sectionKey = getVisibleSectionKey();
  if (sectionKey !== 'active') strip.querySelectorAll('[data-row3-sponsor="true"]').forEach(slot => slot.remove());
  // All-Time Row 3 is a year filter rail, not a mirror of the player cards.
  if (sectionKey === 'alltime') {
    // Remove only guard-created headshots left behind when switching from a player gallery.
    // React owns the year plaques; never manipulate those nodes.
    strip.querySelectorAll<HTMLElement>('.gallery-strip-inner [data-row3-synthetic="true"]').forEach(slot => slot.remove());
    strip.dataset.activeSection = sectionKey;
    strip.dataset.row5Synced = 'true';
    return;
  }
  // News uses row 3 as a filter for the active alumni gallery, not a separate
  // player gallery. Mirror sec-active so fresh News slots receive the visible marker.
  const rowFiveSectionKey = sectionKey === 'news' ? 'active' : sectionKey;
  const stripInner = strip.querySelector<HTMLElement>('.gallery-strip-inner');
  strip.dataset.activeSection = sectionKey;
  if (!stripInner || !PLAYER_GALLERY_SECTIONS.has(rowFiveSectionKey)) {
    strip.dataset.row5Synced = 'true';
    return;
  }
  const blockFiveSection = document.getElementById(`sec-${rowFiveSectionKey}`);
  if (!blockFiveSection) {
    strip.dataset.row5Synced = 'true';
    return;
  }

  // Cross-school Super Fan favorites (data-superfan-synthetic="true") are
  // included here so row 3 actually mirrors row 5. They used to be
  // excluded because they were once mounted via a React portal and this
  // guard's plain DOM writes could conflict with React's reconciliation -
  // that's no longer how they're built (FavoritesDrawer injects them via
  // innerHTML, same as any other DOM), so there's nothing React-owned left
  // to avoid touching.
  const visibleCards = Array.from(
    blockFiveSection.querySelectorAll<HTMLElement>('.yat-card[data-playerid]')
  ).filter((card) =>
    isCardVisible(card)
    // Custom Active filters must never let RETIRED cards leak into News.
    && (sectionKey !== 'news' || isActiveGalleryStatus(card.dataset.status))
  );

  const visiblePlayerIds = visibleCards
    .map((card) => String(card.dataset.playerid || '').trim())
    .filter(Boolean);
  const visiblePlayerIdSet = new Set(visiblePlayerIds);

  const initialSlots = Array.from(
    stripInner.querySelectorAll<HTMLElement>(
      '.gallery-slot-link[data-playerid], .gallery-current-slot-link[data-playerid]'
    )
  );

  const template = initialSlots.find((slot) => slot.dataset.row3Synthetic !== 'true')
    || initialSlots[0]
    || null;
  const slotByPlayerId = dedupeSlots(initialSlots);

  visibleCards.forEach((card, index) => {
    const playerId = String(card.dataset.playerid || '').trim();
    if (!playerId) return;

    let slot = slotByPlayerId.get(playerId);
    if (!slot) {
      slot = createSyntheticSlot(template);
      stripInner.appendChild(slot);
      slotByPlayerId.set(playerId, slot);
    }

    configureSlot(slot, card, rowFiveSectionKey, index);
  });

  Array.from(
    stripInner.querySelectorAll<HTMLElement>(
      '.gallery-slot-link[data-playerid], .gallery-current-slot-link[data-playerid]'
    )
  ).forEach((slot) => {
    const playerId = String(slot.dataset.playerid || '').trim();
    const shouldShow = visiblePlayerIdSet.has(playerId)
      && (sectionKey !== 'news' || isActiveGalleryStatus(slot.dataset.status));

    // A positive News status flag blocks late All-Time nodes from surfacing.
    if (sectionKey === 'news' && shouldShow) slot.dataset.newsActiveEligible = 'true';
    else delete slot.dataset.newsActiveEligible;

    slot.removeAttribute('data-default-hidden');

    if (shouldShow) {
      slot.dataset.row3MirrorVisible = 'true';
      if (slot.hidden) slot.hidden = false;
      if (slot.style.display === 'none') slot.style.display = '';
    } else {
      delete slot.dataset.row3MirrorVisible;
      if (!slot.hidden) slot.hidden = true;
      if (slot.style.display !== 'none') slot.style.display = 'none';
    }
  });

  syncSponsorSlot(stripInner, sectionKey, visibleCards);
  strip.dataset.row5Synced = 'true';
}

export default function Row3MirrorGuard() {
  useLayoutEffect(() => {
    let frame = 0;
    let syncing = false;

    const runSync = () => {
      if (syncing) return;
      syncing = true;
      syncRow3VisualOrderAndImages();
      syncing = false;
    };

    const scheduleSync = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(runSync);
    };

    runSync();

    window.addEventListener('hashchange', scheduleSync);
    window.addEventListener('popstate', scheduleSync);
    window.addEventListener('yat:section-changed', scheduleSync);
    window.addEventListener('yat:gallery-filtered', scheduleSync as EventListener);

    const sectionObserver = new MutationObserver(scheduleSync);
    document.querySelectorAll('.yat-section').forEach((section) => {
      sectionObserver.observe(section, {
        attributes: true,
        attributeFilter: ['class'],
      });
    });

    const rowFive = document.querySelector('.yat-row5-shell');
    const rowFiveObserver = new MutationObserver(scheduleSync);
    if (rowFive) {
      rowFiveObserver.observe(rowFive, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: [
          'style',
          'hidden',
          'class',
          'data-thumbnail-now',
          'data-thumbnail-then',
          'data-thumbnail-current',
        ],
      });
    }

    const strip = getReactOwnedStrip();
    const stripInner = strip?.querySelector('.gallery-strip-inner');
    const stripObserver = new MutationObserver(scheduleSync);

    if (strip) {
      stripObserver.observe(strip, {
        attributes: true,
        attributeFilter: ['data-active-section'],
      });
    }

    if (stripInner) {
      stripObserver.observe(stripInner, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['src', 'class', 'style', 'hidden', 'data-default-hidden'],
      });
    }

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('hashchange', scheduleSync);
      window.removeEventListener('popstate', scheduleSync);
      window.removeEventListener('yat:section-changed', scheduleSync);
      window.removeEventListener('yat:gallery-filtered', scheduleSync as EventListener);
      sectionObserver.disconnect();
      rowFiveObserver.disconnect();
      stripObserver.disconnect();
    };
  }, []);

  return (
    <style jsx global>{`
      .gallery-strip[data-react-mirrors-row5="true"]:not([data-row5-synced="true"]) .gallery-strip-inner {
        visibility: hidden;
      }

      .gallery-strip[data-react-mirrors-row5="true"] [data-row3-synthetic="true"] .gallery-slot-media {
        position:relative; width:60px; height:60px; flex:0 0 60px;
        overflow:hidden; border-radius:50%; border:1px solid #c7c7c7;
        background:transparent;
      }
      .gallery-strip[data-react-mirrors-row5="true"] [data-row3-synthetic="true"] .gallery-slot-img {
        display:block; width:100%; height:100%; object-fit:contain; padding:0;
        border-radius:50%; background:transparent;
      }
      .gallery-strip[data-react-mirrors-row5="true"] [data-row3-synthetic="true"] .gallery-slot-gradient { display:none; }
      .gallery-strip[data-react-mirrors-row5="true"] [data-row3-synthetic="true"] .gallery-slot-name-overlay {
        position:static; display:block; flex:0 0 12px; width:100%; height:12px;
        padding:0; background:transparent; color:#e5e5e5;
        font:300 9px/1 Oswald,sans-serif; letter-spacing:0;
        text-align:center; text-shadow:none; text-transform:uppercase;
        overflow:hidden; text-overflow:ellipsis; white-space:nowrap;
      }
      body.light-theme .gallery-strip[data-react-mirrors-row5="true"] [data-row3-synthetic="true"] .gallery-slot-name-overlay { color:#555; }
      .gallery-strip[data-react-mirrors-row5="true"] [data-row3-sponsor="true"] .gallery-slot-media { background:transparent; }
      .gallery-strip[data-react-mirrors-row5="true"] [data-row3-sponsor="true"] .gallery-slot-img { object-fit:contain; padding:5px; box-sizing:border-box; }
      .gallery-strip[data-react-mirrors-row5="true"] [data-row3-sponsor="true"] .gallery-slot-name-overlay { text-overflow:ellipsis; }
    `}</style>
  );
}
