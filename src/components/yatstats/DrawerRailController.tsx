'use client';

import { useEffect } from 'react';
import { touchLoadDrawerClassesToClear, linkedTeamSearchId, linkedGlobalSearch } from '@/lib/touchDrawerReset';

const RAIL_MIN_WIDTH = 780;
// Two 360px rails must leave a practical, centered reading surface.
const BOTH_RAILS_MIN_WIDTH = 1600;
const DRAWER_STATE_KEY = 'yat-drawer-state';
const THEME_KEY = 'yat-theme';

type DrawerState = {
  left: boolean;
  leftSearch: boolean;
  right: '' | 'sort' | 'filters' | 'account' | 'favorites';
};

function hasLeftOpen() {
  return document.body.classList.contains('drawer-left-open');
}

function getRightState(): DrawerState['right'] {
  if (document.body.classList.contains('drawer-sort-open')) return 'sort';
  if (document.body.classList.contains('drawer-right-open')) return 'filters';
  if (document.body.classList.contains('drawer-account-open')) return 'account';
  if (document.body.classList.contains('drawer-favorites-open')) return 'favorites';
  return '';
}

function hasAnyRightOpen() {
  return getRightState() !== '';
}

// Player stories are transient overlays, not persisted navigation rails.
// Keep their mask active when a resize or rail sync runs while one is open.
function hasOpenDrawer() {
  return hasLeftOpen() || hasAnyRightOpen()
    || document.body.classList.contains('drawer-story-open')
    || document.body.classList.contains('drawer-contribute-open');
}

function closeRightRails() {
  document.body.classList.remove('drawer-sort-open', 'drawer-right-open', 'drawer-account-open', 'drawer-favorites-open');
}

function applyThemeFromStorage() {
  try {
    const saved = localStorage.getItem(THEME_KEY) || 'dark';
    const isLight = saved === 'light';
    document.documentElement.classList.toggle('light-theme', isLight);
    document.body.classList.toggle('light-theme', isLight);
    const icon = document.querySelector('#theme-toggle i');
    if (icon) icon.className = isLight ? 'ri-moon-line' : 'ri-sun-line';
  } catch {}
}

function readSavedDrawerState(): DrawerState | null {
  try {
    const parsed = JSON.parse(sessionStorage.getItem(DRAWER_STATE_KEY) || 'null') as DrawerState | null;
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

function saveDrawerState() {
  try {
    const state: DrawerState = {
      left: hasLeftOpen(),
      leftSearch: document.body.classList.contains('yat-left-search-mode'),
      right: getRightState(),
    };
    sessionStorage.setItem(DRAWER_STATE_KEY, JSON.stringify(state));
  } catch {}
}

function applyRightState(right: DrawerState['right']) {
  closeRightRails();
  if (right === 'sort') document.body.classList.add('drawer-sort-open');
  if (right === 'filters') document.body.classList.add('drawer-right-open');
  if (right === 'account') document.body.classList.add('drawer-account-open');
  if (right === 'favorites') {
    document.body.classList.add('drawer-favorites-open');
    window.dispatchEvent(new CustomEvent('yat:open-favorites'));
  }
}

function forceAccountDrawerOpen() {
  const body = document.body;
  body.classList.add('drawer-account-open', 'drawer-open');
  body.classList.remove('drawer-sort-open', 'drawer-right-open', 'drawer-favorites-open', 'drawer-story-open');
  saveDrawerState();
}

function consumeDrawerClick(event: MouseEvent) {
  event.preventDefault();
  event.stopPropagation();
  event.stopImmediatePropagation();
}

function openRightDrawer(right: Exclude<DrawerState['right'], ''>) {
  const body = document.body;
  body.classList.remove('drawer-story-open');
  closeRightRails();
  body.classList.add('drawer-open');

  if (right === 'sort') body.classList.add('drawer-sort-open');
  if (right === 'filters') body.classList.add('drawer-right-open');
  if (right === 'account') body.classList.add('drawer-account-open');
  if (right === 'favorites') {
    body.classList.add('drawer-favorites-open');
    window.dispatchEvent(new CustomEvent('yat:open-favorites'));
  }

  if (window.innerWidth < BOTH_RAILS_MIN_WIDTH) {
    body.classList.remove('drawer-left-open', 'yat-left-search-mode');
  }

  syncRailMode();
}

function closeRightDrawer(right: DrawerState['right']) {
  const body = document.body;
  if (right === 'sort') body.classList.remove('drawer-sort-open');
  if (right === 'filters') body.classList.remove('drawer-right-open');
  if (right === 'account') body.classList.remove('drawer-account-open');
  if (right === 'favorites') body.classList.remove('drawer-favorites-open');
  syncRailMode();
}

function restoreDrawerState() {
  // An explicit sign-up deep link overrides any saved desktop rail state.
  // Otherwise restore could close the account drawer opened by AccountDrawer.
  if (new URLSearchParams(window.location.search).get('join') === '1') {
    forceAccountDrawerOpen();
    return;
  }
  // Android's "Desktop site" can report a desktop-width viewport while
  // remaining touch-only. Never resurrect a remembered desktop side rail
  // there: it can reserve an empty right column across the school rows.
  // A rail opened deliberately with a tap still works until navigation.
  // A ?join=1 link keeps the JOIN drawer (see touchLoadDrawerClassesToClear).
  if (window.matchMedia('(hover: none) and (pointer: coarse)').matches) {
    document.body.classList.remove(...touchLoadDrawerClassesToClear(window.location.search));
    return;
  }
  // The explicit newsletter handoff takes precedence over a previous desktop rail.
  if (linkedTeamSearchId(window.location.search) || linkedGlobalSearch(window.location.search)) return;
  const saved = readSavedDrawerState();
  if (!saved) return;

  const width = window.innerWidth;
  const railCapable = width >= RAIL_MIN_WIDTH;
  const bothCapable = width >= BOTH_RAILS_MIN_WIDTH;

  if (!railCapable) return;

  document.body.classList.toggle('drawer-left-open', Boolean(saved.left));
  document.body.classList.toggle('yat-left-search-mode', Boolean(saved.left && saved.leftSearch));

  if (bothCapable || !saved.left) {
    applyRightState(saved.right || '');
  } else {
    applyRightState('');
  }

  syncRailMode();
}

function syncRailMode() {
  const width = window.innerWidth;
  const railCapable = width >= RAIL_MIN_WIDTH;
  const bothCapable = width >= BOTH_RAILS_MIN_WIDTH;

  document.body.classList.toggle('yat-rail-capable', railCapable);
  document.body.classList.toggle('yat-both-rails-capable', bothCapable);

  if (!railCapable) {
    document.body.classList.remove('yat-both-rails-capable', 'yat-desktop-docked-drawers');
    document.body.classList.toggle('drawer-open', hasOpenDrawer());
    saveDrawerState();
    return;
  }

  if (!bothCapable && hasLeftOpen() && hasAnyRightOpen()) {
    closeRightRails();
  }

  document.body.classList.toggle('drawer-open', hasOpenDrawer());
  saveDrawerState();
}

function restoreAfterLegacyHandlers() {
  window.setTimeout(() => {
    applyThemeFromStorage();
    restoreDrawerState();
    syncRailMode();
  }, 0);
}

export default function DrawerRailController() {
  useEffect(() => {
    applyThemeFromStorage();
    restoreDrawerState();
    syncRailMode();

    let timer: ReturnType<typeof setTimeout> | null = null;
    const onResize = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        applyThemeFromStorage();
        syncRailMode();
      }, 80);
    };

    const onClickCapture = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      const body = document.body;
      const bothCapable = window.innerWidth >= BOTH_RAILS_MIN_WIDTH;
      const railCapable = window.innerWidth >= RAIL_MIN_WIDTH;

      if (target.closest('#theme-toggle')) {
        window.setTimeout(() => {
          applyThemeFromStorage();
          saveDrawerState();
        }, 0);
        return;
      }

      if (target.closest('#closeAccount')) {
        window.setTimeout(() => {
          body.classList.remove('drawer-account-open');
          syncRailMode();
        }, 0);
        return;
      }

      // A contribution shortcut *leaves* the account drawer. Do not run
      // the legacy "keep account open" callback after the shortcut closes
      // Account and opens Contribute: that callback used to reopen Account
      // on top of the newly selected form.
      if (target.closest('#drawerAccount [data-drawer-handoff="contribute"]')) return;
      if (target.closest('#drawerAccount')) {
        window.setTimeout(() => {
          if (!body.classList.contains('drawer-account-open')
            || body.classList.contains('drawer-contribute-open')) return;
          forceAccountDrawerOpen();
          syncRailMode();
        }, 0);
        return;
      }

      if (target.closest('#openSort')) {
        consumeDrawerClick(event);
        window.setTimeout(() => openRightDrawer('sort'), 0);
        return;
      }

      if (target.closest('#openFilters')) {
        consumeDrawerClick(event);
        window.setTimeout(() => openRightDrawer('filters'), 0);
        return;
      }

      if (target.closest('#btnAccount')) {
        consumeDrawerClick(event);
        window.setTimeout(() => openRightDrawer('account'), 0);
        return;
      }

      if (target.closest('#openFavorites')) {
        consumeDrawerClick(event);
        window.setTimeout(() => openRightDrawer('favorites'), 0);
        return;
      }

      if (target.closest('#closeSort')) {
        consumeDrawerClick(event);
        window.setTimeout(() => closeRightDrawer('sort'), 0);
        return;
      }

      if (target.closest('#closeFilters')) {
        consumeDrawerClick(event);
        window.setTimeout(() => closeRightDrawer('filters'), 0);
        return;
      }

      if (target.closest('#closeFavorites')) {
        consumeDrawerClick(event);
        window.setTimeout(() => closeRightDrawer('favorites'), 0);
        return;
      }

      if (target.closest('#drawerMask')) {
        consumeDrawerClick(event);
        window.setTimeout(() => {
          body.classList.remove('drawer-left-open', 'drawer-sort-open', 'drawer-right-open', 'drawer-account-open', 'drawer-favorites-open', 'drawer-story-open', 'drawer-open', 'yat-left-search-mode');
          syncRailMode();
        }, 0);
        return;
      }

      if (!railCapable) return;

      if (target.closest('#btnMenu, #openMenu')) {
        window.setTimeout(() => {
          body.classList.add('drawer-left-open', 'drawer-open');
          body.classList.remove('yat-left-search-mode');
          if (!bothCapable) closeRightRails();
          syncRailMode();
        }, 0);
        return;
      }

      if (target.closest('#openSearch')) {
        window.setTimeout(() => {
          body.classList.add('drawer-left-open', 'drawer-open', 'yat-left-search-mode');
          if (!bothCapable) closeRightRails();
          syncRailMode();
        }, 0);
        return;
      }

      if (target.closest('#closeLeft')) {
        window.setTimeout(() => {
          body.classList.remove('drawer-left-open', 'yat-left-search-mode');
          syncRailMode();
        }, 0);
        return;
      }

      // Selecting a navigation destination or a search result must reveal the page.
      const selectedDrawerLink = target.closest('#drawerLeft a[href]') as HTMLAnchorElement | null;
      if (selectedDrawerLink) {
        window.setTimeout(() => {
          body.classList.remove('drawer-left-open', 'yat-left-search-mode');
          syncRailMode();
        }, 0);
        return;
      }

      const link = target.closest('a[href]') as HTMLAnchorElement | null;
      if (link) {
        saveDrawerState();
        try {
          localStorage.setItem(THEME_KEY, document.documentElement.classList.contains('light-theme') ? 'light' : 'dark');
        } catch {}
      }

      if (target.closest('[data-tab]')) {
        restoreAfterLegacyHandlers();
      }
    };

    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', syncRailMode);
    window.addEventListener('pageshow', () => {
      applyThemeFromStorage();
      restoreDrawerState();
    });
    document.addEventListener('click', onClickCapture, true);

    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', syncRailMode);
      document.removeEventListener('click', onClickCapture, true);
      document.body.classList.remove('yat-rail-capable', 'yat-both-rails-capable');
    };
  }, []);

  return null;
}
