// The drawer classes a touch-only device clears when a school page loads
// (DrawerRailController.restoreDrawerState). A ?join=1 link (event QR
// codes, Nov 2026) opens the JOIN drawer on purpose, so it is kept then:
// clearing it hid the sign-up on every real phone. Kept separate so the
// rule has a test (scripts/test-touch-drawer-reset.cjs).
const TOUCH_LOAD_CLEARED = [
  'drawer-left-open', 'yat-left-search-mode', 'drawer-sort-open',
  'drawer-right-open', 'drawer-account-open', 'drawer-favorites-open',
  'yat-desktop-docked-drawers',
];

/** Explicit newsletter deep links must win over stale drawer state on first load. */
export function linkedTeamSearchId(search: string): string | null {
  const params=new URLSearchParams(search);
  const id=params.get('teamSearch')||'';
  return params.get('join')!=='1' && /^[A-Za-z0-9_-]{1,40}$/.test(id) ? id : null;
}

/** ?search=1 (Pete, Dec 6 2026: the outreach email's "Search thousands of high school baseball
 *  programs" links): the hub opens with Global Search open. A JOIN link wins. */
export function linkedGlobalSearch(search: string): boolean {
  const params=new URLSearchParams(search);
  return params.get('search')==='1' && params.get('join')!=='1';
}

export function touchLoadDrawerClassesToClear(search: string): string[] {
  const joining = new URLSearchParams(search).get('join') === '1';
  const keepSearch = Boolean(linkedTeamSearchId(search)) || linkedGlobalSearch(search);
  return TOUCH_LOAD_CLEARED.filter(name=>!(joining&&name==='drawer-account-open')&&!(keepSearch&&(name==='drawer-left-open'||name==='yat-left-search-mode')));
}
