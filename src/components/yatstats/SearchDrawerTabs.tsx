'use client';

import { useEffect } from 'react';
import { auth, onAuthStateChanged } from '@/lib/firebase';
import { track } from '@/lib/analytics';
import { teamLogoPath } from '@/lib/teamLogo';
import { loadFavoriteIds } from './FavoriteButton';

type SearchMode = 'name' | 'school' | 'team';

const S3_BASE = 'https://yatstats-assets.s3.us-west-2.amazonaws.com';
const YAT_CIRCLE_CREST_FALLBACK = '/img/yatstats-logo-circle.png';
const HEADSHOT_SILHOUETTE_FALLBACK = '/img/headshot-silhouette.png';

const STATE_NAMES: Record<string, string> = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming', DC: 'District of Columbia',
};

function esc(value: unknown) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function slugify(value: unknown) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function playerIdOf(player: any) {
  return String(player.playerId || player.playerid || player.id || '').trim();
}

function schoolIdOf(item: any) {
  return String(item.schoolId || item.hsid || '').trim();
}

function teamIdOf(item: any) {
  return String(item.currentTeamId || item.current_team_id || item.currentTeamid || item.current_teamid || item.teamid || item.teamId || item.team_id || '').trim();
}

// Keep search navigation inside the deployed preview instead of sending
// unpublished player IDs to their production school subdomains.
function isolatedPreviewSchoolPath(hsid: string): string | null {
  if (typeof window === 'undefined') return null;
  const hostname = String(window.location?.hostname || '').toLowerCase();
  if (!hostname.endsWith('.vercel.app') || !/^\d+$/.test(hsid)) return null;
  return `/${encodeURIComponent(hsid)}`;
}

function playerUrl(player: any) {
  const hsid = encodeURIComponent(schoolIdOf(player));
  // Profile addresses use the YAT ID (Pete, Nov 17 2026); the old number is
  // the fallback for a player without one. The flip card link below keeps the
  // card's own id, which the gallery uses.
  const yatId = String(player.yatId || player.yatid || '').trim();
  const playerId = encodeURIComponent(/^YAT[0-9]{6,}$/i.test(yatId) ? yatId : playerIdOf(player));
  const fallbackSlug = slugify(`${player.firstName || player.firstname || ''}-${player.lastName || player.lastname || ''}`);
  const slug = encodeURIComponent(String(player.slug || fallbackSlug));
  const microsite = String(player.micrositeUrl || player.microsite_url || '').trim().replace(/\/$/, '');

  const previewBase = isolatedPreviewSchoolPath(schoolIdOf(player));
  if (previewBase) return `${previewBase}/player/${playerId}/${slug}`;
  if (microsite) return `${microsite}/player/${playerId}/${slug}`;
  return `/${hsid}/player/${playerId}/${slug}`;
}

function playerFlipCardUrl(player: any) {
  const playerId = encodeURIComponent(playerIdOf(player));
  const microsite = String(player.micrositeUrl || player.microsite_url || '').trim().replace(/\/$/, '');
  const base = isolatedPreviewSchoolPath(schoolIdOf(player)) || microsite || `/${encodeURIComponent(schoolIdOf(player))}`;
  // A retired player's school crest opens his All-Time card, not an empty
  // Active Alumni gallery. The status comes from his actual school card.
  const status = String(player.statusLabel || player.status_label || player.status || '').trim().toUpperCase();
  const view = status.startsWith('RETIRED') || status === 'UNKNOWN' ? 'alltime' : 'active';
  return `${base}?view=${view}&player=${playerId}#player-${playerId}`;
}

function schoolUrl(program: any) {
  const previewBase = isolatedPreviewSchoolPath(String(program.hsid || program.schoolId || '').trim());
  if (previewBase) return previewBase;
  const microsite = String(program.microsite_url || program.micrositeUrl || '');
  if (microsite) return microsite;
  return `/${encodeURIComponent(String(program.hsid || program.schoolId || ''))}`;
}

function schoolSectionUrl(program: Record<string, unknown>, section: 'active' | 'fantasy') {
  return `${schoolUrl(program).trim().split('#')[0]}#sec-${section}`;
}

function splitSchoolLocation(raw: unknown) {
  const parts = String(raw || '').split(',');
  return {
    city: (parts[0] || '').trim(),
    state: (parts.slice(1).join(',') || '').trim(),
  };
}

function cleanStateCode(value: unknown) {
  return String(value || '').trim().toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2);
}

function stateFullName(value: unknown) {
  const code = cleanStateCode(value);
  return STATE_NAMES[code] || String(value || 'Other').trim() || 'Other';
}

function cleanRank(value: unknown) {
  return String(value || '').trim().replace(/^#/, '').replace(/\s*\([A-Z]{2}\)\s*$/i, '');
}

function cleanLocation(city?: unknown, state?: unknown, fallback?: unknown) {
  const c = String(city || '').trim();
  const s = String(state || '').trim();
  if (c && s) return `${c}, ${s}`;
  if (c) return c;
  if (s) return s;
  return String(fallback || '').trim();
}

function schoolCrestUrl(hsid: unknown, fallback?: unknown) {
  const custom = String(fallback || '').trim();
  if (custom) return custom;
  return `${S3_BASE}/schools/${esc(hsid)}.png`;
}

function playerHeadshotUrl(player: any) {
  const custom = String(player.headshotUrl || player.headshot_url || player.playerImageUrl || player.player_image_url || player.imageUrl || player.image_url || player.photoUrl || player.photo_url || '').trim();
  if (custom) return custom;
  // Photo files are named by the YAT ID (YAT key step 6).
  const yatId = String(player.yatId || player.yatid || '').trim();
  return `${S3_BASE}/players/now/${esc(/^YAT[0-9]{6,}$/.test(yatId) ? yatId : playerIdOf(player))}.jpg`;
}

function teamLogoUrl(item: any) {
  const custom = String(item.teamLogoUrl || item.team_logo_url || item.currentTeamLogoUrl || item.current_team_logo_url || '').trim();
  if (custom) return custom;
  const id = teamIdOf(item);
  const url = teamLogoPath(id);
  if (url) return url;
  return YAT_CIRCLE_CREST_FALLBACK;
}

function schoolLogoFallback() {
  return YAT_CIRCLE_CREST_FALLBACK;
}

function playerHeadshotHtml(player: any) {
  // The API supplies the shared, identity-verified fallback chain. Keep the
  // existing URL contract for callers that have not supplied that field yet.
  const supplied = Array.isArray(player.headshotSources)
    ? player.headshotSources.filter((url: unknown): url is string => typeof url === 'string' && Boolean(url.trim()))
    : [playerHeadshotUrl(player)];
  const sources = [...new Set([...supplied.filter((url: string) => url !== HEADSHOT_SILHOUETTE_FALLBACK), HEADSHOT_SILHOUETTE_FALLBACK])];
  const fallback = sources[0] === HEADSHOT_SILHOUETTE_FALLBACK;
  return `<img src="${esc(sources[0])}" alt="" class="yat-search-thumb yat-search-player-headshot" data-headshot-sources="${esc(JSON.stringify(sources))}" data-headshot-index="0" data-silhouette-fallback="${fallback}" onerror="const sources=JSON.parse(this.dataset.headshotSources||'[]');const index=Number(this.dataset.headshotIndex||0)+1;this.dataset.headshotIndex=String(index);if(!sources[index]){this.onerror=null;return;}this.dataset.silhouetteFallback=String(index===sources.length-1);if(index===sources.length-1)this.onerror=null;this.src=sources[index];" />`;
}

// Tag search is a selection, never a favorite or navigation action.
function tagPlayerRowHtml(p:any,name:string,secondLine:string,crest:string) {
  return `<button type="button" class="yat-search-card yat-search-player-result ypt-result" data-player-id="${esc(playerIdOf(p))}" data-player-name="${esc(name)}" data-headshot-url="${esc(playerHeadshotUrl(p))}" data-school-id="${esc(schoolIdOf(p))}" data-school-name="${esc(String(p.schoolName || p.hsname || ''))}" aria-label="Tag ${esc(name)}">
    ${playerHeadshotHtml(p)}
    <span class="yat-search-player-text-link"><strong>${esc(name)}</strong>${secondLine ? `<small class="yat-search-hs-line">${esc(secondLine)}</small>` : ''}</span>
    <img src="${esc(crest)}" alt="" class="yat-search-thumb yat-search-player-hs-logo" onerror="this.src='${schoolLogoFallback()}';this.onerror=null" />
    <span class="ypt-add"><i class="ri-add-line" aria-hidden="true"></i> TAG</span>
  </button>`;
}
export function renderPlayerRows(players: any[], emptyText: string, options:{tagPicker?:boolean}={}) {
  if (!players.length) return `<div class="yat-search-empty">${esc(emptyText)}</div>`;

  return `
    <div class="yat-search-section-label">Players</div>
    <div class="yat-search-card-list yat-search-player-list">
      ${players.map((p) => {
        const name = String(p.displayName || `${p.firstName || p.firstname || ''} ${p.lastName || p.lastname || ''}`.trim() || p.playerId || 'Player');
        const school = String(p.schoolName || p.hsname || '').trim();
        const location = cleanLocation(p.city, p.state);
        const secondLine = [school, location ? `(${location})` : ''].filter(Boolean).join(' ');
        const team = String(p.currentTeamName || p.current_team_name || '').trim();
        const schoolHover = school ? `${school}${location ? ` (${location})` : ''} · Flip card gallery` : 'Flip card gallery';
        const crest = schoolCrestUrl(schoolIdOf(p), p.crestUrl || p.crest_url || p.logoUrl || p.logo_url || p.schoolLogoUrl || p.school_logo_url);
        if(options.tagPicker)return tagPlayerRowHtml(p,name,secondLine,crest);
        return `
          <div class="yat-search-card yat-search-player-card yat-search-player-result" data-player-id="${esc(playerIdOf(p))}" data-player-name="${esc(name)}" data-headshot-url="${esc(playerHeadshotUrl(p))}" data-school-id="${esc(schoolIdOf(p))}" data-school-name="${esc(school)}">
            ${favoriteButtonHtml(p, name)}
            <a class="yat-search-player-headshot-link" href="${esc(playerUrl(p))}" title="Open ${esc(name)} profile">
              ${playerHeadshotHtml(p)}
            </a>
            <a class="yat-search-player-text-link" href="${esc(playerUrl(p))}" title="Open ${esc(name)} profile">
              <strong>${esc(name)}</strong>
              ${team ? `<small>${esc(team)}</small>` : ''}
              ${secondLine ? `<small class="yat-search-hs-line">${esc(secondLine)}</small>` : ''}
            </a>
            <a class="yat-search-player-flip-link" href="${esc(playerFlipCardUrl(p))}" title="${esc(schoolHover)}" aria-label="${esc(schoolHover)}">
              <img src="${esc(crest)}" alt="" class="yat-search-thumb yat-search-player-hs-logo" onerror="this.src='${schoolLogoFallback()}';this.onerror=null" />
            </a>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

function favoriteButtonHtml(player: any, name: string) {
  const playerId = esc(playerIdOf(player));
  const schoolId = esc(schoolIdOf(player));
  return `
    <button
      type="button"
      class="yat-search-fav-btn"
      data-fav-player-id="${playerId}"
      data-fav-player-name="${esc(name)}"
      data-fav-school-id="${schoolId}"
      aria-pressed="false"
      aria-label="Add ${esc(name)} to favorites"
      title="Favorite ${esc(name)}"
    >
      <i class="ri-heart-line" aria-hidden="true"></i>
    </button>
  `;
}

export function renderSchoolRows(
  programs: any[],
  emptyText: string,
  includeBracketLinks = false,
  viewOnly = false,
  options: { globalSearch?: boolean; showAdminHsid?: boolean } = {},
) {
  if (!programs.length) return `<div class="yat-search-empty">${esc(emptyText)}</div>`;
  // Contribute's picker and the post-upload crest review share this renderer.
  // Opt in only for normal Global Search results so those approved rows stay intact.
  const globalSearch = options.globalSearch === true && !viewOnly;

  const grouped = new Map<string, any[]>();
  programs.forEach((s) => {
    const loc = splitSchoolLocation(s.hslocation || s.location);
    const stateCode = cleanStateCode(s.regionid || loc.state || s.state || 'OTHER') || 'OTHER';
    if (!grouped.has(stateCode)) grouped.set(stateCode, []);
    grouped.get(stateCode)!.push(s);
  });

  return Array.from(grouped.entries()).map(([state, rows]) => `
    <div class="yat-search-section-label yat-search-state-label">${esc(stateFullName(state))}</div>
    <div class="yat-search-card-list yat-search-school-list">
      ${rows.map((school) => {
        const hsid = String(school.hsid || school.schoolId || '');
        const name = String(school.hsname || school.schoolName || 'School');
        const loc = splitSchoolLocation(school.hslocation || school.location);
        const location = cleanLocation(loc.city, loc.state, school.hslocation || school.location);
        const crest = schoolCrestUrl(hsid, school.crestUrl || school.crest_url || school.logoUrl || school.logo_url || school.schoolLogoUrl || school.school_logo_url);
        const activeCount = Number(school.current_aa ?? 0);
        const statsPending = school.active_stats_pending === true;
        const activeLabel = statsPending
          ? (activeCount > 0 ? `${activeCount}+ ACTIVE ALUMNI · MORE 2026 STATS PENDING` : '2026 STATS PENDING')
          : `${activeCount} ACTIVE ALUMNI`;
        // Only explicitly seeded 2026 tournament schools get a bracket shortcut.
        // Having a player-linked school page does NOT imply tournament membership.
        const hasSchoolDestination = Boolean(String(school.microsite_url || school.micrositeUrl || '').trim());
        const bracketEligible = school.bracket_eligible === true || school.bracket_eligible === 'true';
        const unavailable = viewOnly || !hasSchoolDestination;
        const microsite = String(school.microsite_url || school.micrositeUrl || '').trim();
        const displayUrl = microsite.replace(/^https?:\/\//i, '').replace(/\/$/, '');
        const displayUrlHtml = esc(displayUrl).replace(/\./g, '.<wbr>');
        // Search HSIDs are useful for an owner sharing a school-specific signup link.
        // Only the server-verified global-publisher UI enables this label.
        const adminId = globalSearch && options.showAdminHsid && /^\d+$/.test(hsid)
          ? `<span class="yat-search-school-admin-hsid">(${esc(hsid)})</span>` : '';
        const globalClass = globalSearch ? ' yat-search-school-global-card' : '';
        const meta = `data-school-id="${esc(hsid)}" data-school-name="${esc(name)}" data-school-location="${esc(location)}"`;
        const crestImg = `<img src="${esc(crest)}" alt="" loading="lazy" decoding="async" class="yat-search-thumb yat-search-school-thumb" onerror="this.src='${schoolLogoFallback()}';this.onerror=null" />`;
        const identity = `
          <span class="yat-search-row-text yat-search-school-identity">
            ${location || adminId ? `<small class="yat-search-school-location">${esc(location)}${location && adminId ? ' ' : ''}${adminId}</small>` : ''}
            <strong>${esc(name)}</strong>
            ${globalSearch
              ? `${hasSchoolDestination ? `<small class="yat-search-school-url">${displayUrlHtml}</small>` : '<small class="yat-search-school-status">SCHOOL PAGE NOT AVAILABLE YET</small>'}`
              : `<small class="yat-search-school-status">${esc(activeLabel)}${unavailable ? ' · SCHOOL PAGE NOT AVAILABLE YET' : ''}</small>`}
          </span>
        `;
        const count = globalSearch ? (statsPending
          ? (activeCount > 0
            ? `<span class="yat-search-school-count is-partial" title="At least ${esc(activeCount)} active alumni are confirmed by 2026 game statistics. Additional 2026 statistics are pending."><strong>${esc(activeCount)}+</strong><small>ACTIVE<br />ALUMNI<span class="yat-search-count-note">STATS<br />PENDING</span></small></span>`
            : '<span class="yat-search-school-count is-pending" title="2026 statistics are not yet available for this school; the active count is pending."><strong>—</strong><small>2026<br />STATS<br />PENDING</small></span>')
          : `<span class="yat-search-school-count"><strong>${esc(activeCount)}</strong><small>ACTIVE<br />ALUMNI</small></span>`) : '';

        if (includeBracketLinks && hasSchoolDestination && bracketEligible && !viewOnly) return `
          <div class="yat-search-card yat-search-school-card yat-search-school-bracket-card${globalClass}" ${meta}>
            <div class="yat-search-school-topline">
              <a class="yat-search-school-crest-link yat-search-school-gallery-crest-link" href="${esc(schoolSectionUrl(school, 'active'))}" title="Open ${esc(name)} flip cards" aria-label="Open ${esc(name)} flip cards">
                ${crestImg}
              </a>
              <a class="yat-search-school-gallery-link" href="${esc(schoolSectionUrl(school, 'active'))}" title="Open ${esc(name)} flip cards" aria-label="Open ${esc(name)} flip cards">
                ${identity}
              </a>
              <a class="yat-search-school-bracket-link" href="${esc(schoolSectionUrl(school, 'fantasy'))}" title="${esc(name)} fantasy bracket · Starts February 1st" aria-label="Open ${esc(name)} fantasy bracket tournament. Starts February 1st.">
                <span class="yat-bracket-symbol" aria-hidden="true"></span>
              </a>
              ${count}
            </div>
          </div>
        `;

        // A school with no microsite can display a crest, but no fake link.
        // The school picker and post-upload crest review also remain view-only.
        const tag = unavailable ? 'div' : 'a';
        return `
          <${tag} class="yat-search-card yat-search-school-card${globalClass}" ${unavailable ? '' : `href="${esc(schoolUrl(school))}"`} ${meta}>
            <div class="yat-search-school-topline">
              <span class="yat-search-school-crest-link" aria-hidden="true">${crestImg}</span>
              ${identity}
              ${count}
            </div>
          </${tag}>
        `;
      }).join('')}
    </div>
  `).join('');
}

export function renderTeamRows(players: any[], emptyText: string, options:{tagPicker?:boolean}={}) {
  if (!players.length) return `<div class="yat-search-empty">${esc(emptyText)}</div>`;

  const grouped = new Map<string, any[]>();
  players.forEach((p) => {
    const team = String(p.currentTeamName || p.current_team_name || 'Current Team Unknown').trim() || 'Current Team Unknown';
    const level = String(p.levelLabel || p.level_label || '').trim();
    const key = `${team}${level ? ` - ${level}` : ''}`;
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key)!.push(p);
  });

  return Array.from(grouped.entries()).map(([teamLevel, rows]) => {
    const first = rows[0] || {};
    return `
      <div class="yat-search-team-group">
        <div class="yat-search-team-heading">
          <img src="${esc(teamLogoUrl(first))}" data-team-logo-id="${esc(teamIdOf(first))}" alt="" class="yat-search-thumb yat-search-team-thumb" onerror="this.src='${schoolLogoFallback()}';this.onerror=null" />
          <span>${esc(teamLevel)}</span>
        </div>
        <div class="yat-search-card-list yat-search-team-player-list">
          ${rows.map((p) => {
            const name = String(p.displayName || `${p.firstName || p.firstname || ''} ${p.lastName || p.lastname || ''}`.trim() || p.playerId || 'Player');
            const school = String(p.schoolName || p.hsname || '').trim();
            const location = cleanLocation(p.city, p.state);
            const secondLine = [school, location ? `(${location})` : ''].filter(Boolean).join(' ');
        const team = String(p.currentTeamName || p.current_team_name || '').trim();
        const schoolHover = school ? `${school}${location ? ` (${location})` : ''} · Flip card gallery` : 'Flip card gallery';
            const crest = schoolCrestUrl(schoolIdOf(p), p.crestUrl || p.crest_url || p.logoUrl || p.logo_url || p.schoolLogoUrl || p.school_logo_url);
        if(options.tagPicker)return tagPlayerRowHtml(p,name,secondLine,crest);
            return `
              <div class="yat-search-card yat-search-team-player-card yat-search-player-result" data-player-id="${esc(playerIdOf(p))}" data-player-name="${esc(name)}" data-headshot-url="${esc(playerHeadshotUrl(p))}" data-school-id="${esc(schoolIdOf(p))}" data-school-name="${esc(school)}">
                ${favoriteButtonHtml(p, name)}
                <a class="yat-search-player-headshot-link" href="${esc(playerUrl(p))}" title="Open ${esc(name)} profile">
                  ${playerHeadshotHtml(p)}
                </a>
                <a class="yat-search-player-text-link" href="${esc(playerUrl(p))}" title="Open ${esc(name)} profile">
                  <strong>${esc(name)}</strong>
                  ${team ? `<small>${esc(team)}</small>` : ''}
              ${secondLine ? `<small class="yat-search-hs-line">${esc(secondLine)}</small>` : ''}
                </a>
                <a class="yat-search-player-flip-link" href="${esc(playerFlipCardUrl(p))}" title="${esc(schoolHover)}" aria-label="${esc(schoolHover)}">
                  <img src="${esc(crest)}" alt="" class="yat-search-thumb yat-search-player-hs-logo" onerror="this.src='${schoolLogoFallback()}';this.onerror=null" />
                </a>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }).join('');
}

export async function fetchJson(url: string) {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) return {};
  return res.json();
}

// Favorite toggle in the search results list mirrors FavoriteButton.tsx exactly -
// same auth source (localStorage 'yat-user'/'yat-plan'), same /api/favorites
// contract, and the same pending_fav_* handoff AccountDrawer.tsx already resumes
// after login - so favoriting from a search result while logged out completes
// automatically post-login, identical to favoriting from a profile page.
interface YatUser {
  uid: string;
  contactId?: string | null;
  homeHsid?: string | null;
}

function readYatUser(): YatUser | null {
  try {
    const raw = localStorage.getItem('yat-user');
    return raw ? (JSON.parse(raw) as YatUser) : null;
  } catch {
    return null;
  }
}

function readIsSuperfan(): boolean {
  try {
    return localStorage.getItem('yat-plan') === 'superfan';
  } catch {
    return false;
  }
}

function openAccountDrawer() {
  document.body.classList.add('drawer-account-open', 'drawer-open');
  document.body.classList.remove('drawer-left-open', 'drawer-sort-open', 'drawer-right-open', 'drawer-favorites-open');
}

let searchFavToastEl: HTMLDivElement | null = null;

function showSearchFavToast(message: string, tone: 'success' | 'info' | 'warn' = 'success') {
  if (!searchFavToastEl) {
    searchFavToastEl = document.createElement('div');
    searchFavToastEl.setAttribute('role', 'status');
    searchFavToastEl.setAttribute('aria-live', 'polite');
    searchFavToastEl.className = 'yat-search-fav-toast';
    document.body.appendChild(searchFavToastEl);
  }
  const colors: Record<typeof tone, string> = {
    success: '#16a34a',
    info: 'rgba(255,255,255,.7)',
    warn: '#b8860b',
  };
  searchFavToastEl.style.borderColor = colors[tone];
  searchFavToastEl.style.color = colors[tone];
  searchFavToastEl.textContent = message;
  searchFavToastEl.classList.add('visible');
  window.clearTimeout(Number(searchFavToastEl.dataset.timer) || undefined);
  const timer = window.setTimeout(() => searchFavToastEl?.classList.remove('visible'), 3500);
  searchFavToastEl.dataset.timer = String(timer);
}

function setFavButtonState(button: HTMLElement, favorited: boolean) {
  const name = button.dataset.favPlayerName || 'Player';
  button.setAttribute('aria-pressed', String(favorited));
  button.setAttribute('aria-label', favorited ? `Remove ${name} from favorites` : `Add ${name} to favorites`);
  button.classList.toggle('is-favorited', favorited);
  const icon = button.querySelector('i');
  if (icon) icon.className = favorited ? 'ri-heart-fill' : 'ri-heart-line';
}

export async function hydrateFavoriteButtons(container: HTMLElement) {
  const buttons = Array.from(container.querySelectorAll<HTMLElement>('.yat-search-fav-btn'));
  if (!buttons.length) return;

  const user = readYatUser();
  if (!user?.uid) {
    buttons.forEach((button) => setFavButtonState(button, false));
    return;
  }

  try {
    const ids = await loadFavoriteIds(user.uid);
    if (readYatUser()?.uid !== user.uid) return;
    buttons.forEach((button) => {
      if (button.isConnected) setFavButtonState(button, ids.has(String(button.dataset.favPlayerId)));
    });
  } catch {
    // Do not erase previously confirmed hearts on a transient API failure.
  }
}

export async function handleFavoriteButtonClick(button: HTMLElement) {
  const playerId = button.dataset.favPlayerId || '';
  const playerName = button.dataset.favPlayerName || playerId;
  const schoolId = button.dataset.favSchoolId || '';
  if (!playerId) return;

  const user = readYatUser();
  if (!user?.uid) {
    try {
      sessionStorage.setItem('pending_fav_pid', playerId);
      sessionStorage.setItem('pending_fav_name', playerName);
      sessionStorage.setItem('pending_fav_hsid', schoolId);
    } catch {}
    openAccountDrawer();
    return;
  }

  const isSuperfan = readIsSuperfan();
  const isSameSchool = user.homeHsid === schoolId;

  if (!isSuperfan && !isSameSchool) {
    if (!user.homeHsid) {
      showSearchFavToast('Account setup incomplete. Please sign out and sign back in to finish setting up your account.', 'warn');
    } else {
      try {
        sessionStorage.setItem('pending_superfan', '1');
      } catch {}
      // The account drawer explains it above its Superfan button.
      window.dispatchEvent(new CustomEvent('yat:superfan-ask', { detail: { playerName } }));
    }
    openAccountDrawer();
    return;
  }

  const isFavorited = button.classList.contains('is-favorited');
  button.setAttribute('aria-disabled', 'true');

  try {
    if (isFavorited) {
      const res = await fetch('/api/favorites', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ firebaseUid: user.uid, playerId }),
      });
      const data = await res.json();
      if (data?.success) {
        setFavButtonState(button, false);
        track('favorite_remove', { favorite_playerid: playerId, favorite_from: 'search' });
        showSearchFavToast(`${playerName} removed from favorites`, 'info');
        window.dispatchEvent(new CustomEvent('yat-favorites-changed'));
      } else {
        showSearchFavToast('Could not remove favorite. Please try again.', 'warn');
      }
    } else {
      const res = await fetch('/api/favorites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          firebaseUid: user.uid,
          contactId: user.contactId,
          playerId,
          playerName,
          schoolId,
          type: isSuperfan ? 'superfan' : 'fan',
        }),
      });
      const data = await res.json();
      if (data?.success) {
        setFavButtonState(button, true);
        track('favorite_add', { favorite_playerid: playerId, favorite_from: 'search', favorite_type: isSuperfan ? 'superfan' : 'fan' });
        showSearchFavToast(`${playerName} added to your favorites`);
        window.dispatchEvent(new CustomEvent('yat-favorites-changed'));
      } else {
        showSearchFavToast(data?.error || 'Could not save favorite. Please try again.', 'warn');
      }
    }
  } catch {
    showSearchFavToast('Network error. Please try again.', 'warn');
  } finally {
    button.removeAttribute('aria-disabled');
  }
}

export default function SearchDrawerTabs() {
  useEffect(() => {
    const drawer = document.querySelector('#drawerLeft .yat-left-search-content') as HTMLElement | null;
    const searchInput = document.getElementById('gsInput') as HTMLInputElement | null;
    const searchResults = document.getElementById('gsResults') as HTMLElement | null;
    const title = document.getElementById('gsTitle');
    const sub = drawer?.querySelector('.yat-search-drawer-sub') as HTMLElement | null;
    if (!drawer || !searchInput || !searchResults) return;

    const input = searchInput;
    const results = searchResults;

    if (title) title.textContent = 'SEARCH THE YAT?STATS DATABASE';
    if (sub) sub.textContent = "Browse by the player's name, the high school he attended, or by his current college or professional team";
    input.placeholder = 'Search by name, school, or team...';

    const oldModeLabel = drawer.querySelector('.yat-search-mode-label');
    if (oldModeLabel) oldModeLabel.remove();

    if (!document.getElementById('yatSearchModeTabs')) {
      const tabs = document.createElement('div');
      tabs.id = 'yatSearchModeTabs';
      tabs.className = 'yat-search-mode-tabs';
      tabs.innerHTML = `
        <div class="yat-search-mode-buttons" role="tablist" aria-label="Search mode">
          <button type="button" class="yat-search-mode-btn active" data-search-mode="name">PLAYER NAME</button>
          <button type="button" class="yat-search-mode-btn" data-search-mode="school">HIGH SCHOOL</button>
          <button type="button" class="yat-search-mode-btn" data-search-mode="team">CURRENT TEAM</button>
        </div>
      `;
      input.closest('.yat-gs-input-wrap')?.insertAdjacentElement('afterend', tabs);
    }

    const modeButtons = Array.from(drawer.querySelectorAll<HTMLButtonElement>('[data-search-mode]'));
    const selectedMode = modeButtons.find((button) => button.classList.contains('active'))?.dataset.searchMode;
    let mode: SearchMode = selectedMode === 'school' || selectedMode === 'team' ? selectedMode : 'name';
    let timer: ReturnType<typeof setTimeout> | null = null;
    let requestId = 0;
    let controller: AbortController | null = null;
    let disposed = false;
    let canSeeAdminHsid = false;
    let adminPermissionVersion = 0;
    let lastSchoolPrograms: any[] | null = null;
    let intendedKey: string | null = null;
    let lockedTeam: { id: string; name: string } | null = null;
    let phase: 'idle' | 'waiting' | 'loading' | 'ready' | 'error' = 'idle';
    const cache = new Map<string, { data: any; expiresAt: number }>();
    const cacheLifetimeMs = 30_000;
    const cacheLimit = 24;
    const debounceMs = 90;
    // Page the Current Team results without changing the existing live search.
    let nextTeamOffset: number | null = null;
    let loadingTeamPage = false;
    let teamPageObserver: IntersectionObserver | null = null;
    const pageSize = 75;
    const status = document.createElement('div');
    status.className = 'yat-search-status';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    status.hidden = true;
    results.insertAdjacentElement('beforebegin', status);

    const isCurrent = (id: number) => !disposed && id === requestId;
    const searchKey = (searchMode: SearchMode, q: string) => `${searchMode}\u0000${q}`;
    const setStatus = (message = '') => {
      status.textContent = message;
      status.hidden = !message;
      results.setAttribute('aria-busy', String(Boolean(message)));
    };

    function invalidateSearch() {
      // Invalidate at the keystroke, before the debounce delay. An older response
      // may still resolve after abort and must never render under a newer query.
      requestId += 1;
      if (timer !== null) clearTimeout(timer);
      timer = null;
      controller?.abort();
      controller = null;
      teamPageObserver?.disconnect();
      teamPageObserver = null;
      nextTeamOffset = null;
      loadingTeamPage = false;
      return requestId;
    }

    function readCache(key: string) {
      const now = Date.now();
      for (const [entryKey, entry] of cache) {
        if (entry.expiresAt <= now) cache.delete(entryKey);
      }
      const entry = cache.get(key);
      if (entry) {
        cache.delete(key);
        cache.set(key, entry);
      }
      return entry;
    }

    function writeCache(key: string, data: any) {
      cache.delete(key);
      cache.set(key, { data, expiresAt: Date.now() + cacheLifetimeMs });
      while (cache.size > cacheLimit) cache.delete(cache.keys().next().value!);
    }

    async function loadSearch(url: string, signal: AbortSignal) {
      // Keep the shared Contribute fetch helper unchanged. Global Search must
      // distinguish an API failure from a successful search with no matches.
      const response = await fetch(url, { cache: 'no-store', signal });
      if (!response.ok) throw new Error(`Search returned ${response.status}`);
      return response.json();
    }

    function installTeamPageTrigger() {
      teamPageObserver?.disconnect();
      teamPageObserver = null;
      // A visible button is the accessibility and IntersectionObserver fallback.
      const button = results.querySelector<HTMLButtonElement>('.yat-search-load-more');
      if (!button || nextTeamOffset === null) return;
      if (typeof IntersectionObserver !== 'undefined') {
        teamPageObserver = new IntersectionObserver((entries) => {
          if (entries.some((entry) => entry.isIntersecting)) void loadNextTeamPage();
        }, { rootMargin: '260px 0px' });
        teamPageObserver.observe(button);
      }
    }

    async function loadNextTeamPage() {
      if (mode !== 'team' || nextTeamOffset === null || loadingTeamPage || !intendedKey || disposed) return;
      const id = requestId;
      const q = input.value.trim();
      if (searchKey('team', q) !== intendedKey) return;
      const offset = nextTeamOffset;
      loadingTeamPage = true;
      teamPageObserver?.disconnect();
      teamPageObserver = null;
      const button = results.querySelector<HTMLButtonElement>('.yat-search-load-more');
      if (button) { button.disabled = true; button.textContent = 'Loading more teams…'; }
      const pageController = new AbortController();
      controller = pageController;
      try {
        // A linked team keeps paging by its Team ID while its name is still in the box.
        const byId = lockedTeam && lockedTeam.name === q ? `teamid=${encodeURIComponent(lockedTeam.id)}` : `q=${encodeURIComponent(q)}`;
        const data = await loadSearch(`/api/teams/search?${byId}&limit=${pageSize}&offset=${offset}`, pageController.signal);
        if (!isCurrent(id) || pageController.signal.aborted || mode !== 'team') return;
        const rows = Array.isArray(data.teams) ? data.teams : [];
        const markup = renderTeamRows(rows, '');
        button?.remove();
        if (markup) results.insertAdjacentHTML('beforeend', markup);
        nextTeamOffset = data.hasMore && Number.isFinite(data.nextOffset) && data.nextOffset > offset ? data.nextOffset : null;
        if (nextTeamOffset !== null) {
          results.insertAdjacentHTML('beforeend', '<button type="button" class="yat-search-load-more">Load more teams</button>');
        }
        void hydrateFavoriteButtons(results);
      } catch {
        if (!isCurrent(id) || pageController.signal.aborted) return;
        if (button) { button.disabled = false; button.textContent = 'Retry loading more teams'; }
      } finally {
        if (controller === pageController) controller = null;
        loadingTeamPage = false;
        if (isCurrent(id)) installTeamPageTrigger();
      }
    }

    function renderData(searchMode: SearchMode, data: any) {
      if (searchMode === 'school') {
        lastSchoolPrograms = Array.isArray(data.programs) ? data.programs : [];
        results.innerHTML = renderSchoolRows(lastSchoolPrograms || [], 'No school matches.', true, false, { globalSearch: true, showAdminHsid: canSeeAdminHsid });
      } else {
        results.innerHTML = searchMode === 'name'
          ? renderPlayerRows(Array.isArray(data.players) ? data.players : [], 'No player matches.')
          : renderTeamRows(Array.isArray(data.teams) ? data.teams : [], 'No current team matches.');
        nextTeamOffset = searchMode === 'team' && data.hasMore && Number.isFinite(data.nextOffset) ? data.nextOffset : null;
        if (nextTeamOffset !== null) {
          results.insertAdjacentHTML('beforeend', '<button type="button" class="yat-search-load-more">Load more teams</button>');
        }
        void hydrateFavoriteButtons(results);
      }
      installTeamPageTrigger();
      phase = 'ready';
      setStatus();
    }

    async function runSearch(q: string, searchMode: SearchMode, key: string, id: number) {
      if (!isCurrent(id)) return;
      const activeController = new AbortController();
      controller = activeController;
      phase = 'loading';
      const endpoint = searchMode === 'name' ? 'players' : searchMode === 'school' ? 'schools' : 'teams';
      const limit = searchMode === 'name' ? 200 : searchMode === 'school' ? 30 : 75;
      try {
        const data = await loadSearch(`/api/${endpoint}/search?q=${encodeURIComponent(q)}&limit=${limit}`, activeController.signal);
        if (!isCurrent(id) || activeController.signal.aborted) return;
        writeCache(key, data);
        renderData(searchMode, data);
      } catch {
        if (!isCurrent(id) || activeController.signal.aborted) return;
        phase = 'error';
        setStatus();
        results.innerHTML = '<div class="yat-search-empty" role="alert">Search failed. Try again.</div>';
      } finally {
        if (controller === activeController) controller = null;
      }
    }

    function requestSearch(immediate = false) {
      if (disposed) return;
      const q = input.value.trim();
      const key = searchKey(mode, q);
      if (key === intendedKey && phase !== 'error') {
        // Enter can flush a pending debounce, but input/search/keyup events for
        // the same query must not restart a request or rebuild focused results.
        if (immediate && timer !== null) {
          clearTimeout(timer);
          timer = null;
          void runSearch(q, mode, key, requestId);
        }
        return;
      }

      const id = invalidateSearch();
      intendedKey = key;
      if (!q) {
        phase = 'idle';
        setStatus();
        results.innerHTML = '';
        return;
      }

      const cached = readCache(key);
      if (cached) {
        renderData(mode, cached.data);
        return;
      }

      phase = 'waiting';
      // Keep the last complete rows in place while the new query is pending.
      // This status is separate so fast typing does not repeatedly wipe the list.
      setStatus(`Searching for “${q}”…`);
      const searchMode = mode;
      if (immediate) {
        void runSearch(q, searchMode, key, id);
      } else {
        timer = setTimeout(() => {
          timer = null;
          void runSearch(q, searchMode, key, id);
        }, debounceMs);
      }
    }

    function updateMode(next: SearchMode) {
      mode = next;
      modeButtons.forEach((button) => {
        button.classList.toggle('active', button.dataset.searchMode === next);
      });
    }

    function scheduleSearch(event?: Event) {
      if (event && event.target !== input) return;
      // Input events already cover typing/paste. A bubbled Tab/Enter from a
      // result link must not rebuild the list and discard keyboard focus.
      if (event instanceof KeyboardEvent && event.key !== 'Enter') return;
      event?.preventDefault?.();
      event?.stopPropagation?.();
      event?.stopImmediatePropagation?.();
      requestSearch(event instanceof KeyboardEvent);
    }

    drawer.addEventListener('input', scheduleSearch, true);
    drawer.addEventListener('keyup', scheduleSearch, true);
    drawer.addEventListener('search', scheduleSearch, true);

    const onModeClick = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      const next = (event.currentTarget as HTMLButtonElement).dataset.searchMode;
      if (next !== 'name' && next !== 'school' && next !== 'team') return;
      updateMode(next);
      requestSearch(true);
    };
    modeButtons.forEach((button) => button.addEventListener('click', onModeClick, true));

    const onResultsClick = (event: Event) => {
      const more = (event.target as HTMLElement)?.closest('.yat-search-load-more');
      if (more) { event.preventDefault(); void loadNextTeamPage(); return; }
      const button = (event.target as HTMLElement)?.closest('.yat-search-fav-btn') as HTMLElement | null;
      if (!button || button.hasAttribute('aria-disabled')) return;
      event.preventDefault();
      event.stopPropagation();
      handleFavoriteButtonClick(button);
    };
    results.addEventListener('click', onResultsClick);

    // Reuse the very same server-verified global-publisher permission used by
    // the additional photo/sponsor upload options. A stored email/UID is not
    // proof of admin rights. Keep public Global Search free of admin labels.
    function showAdminSchoolIds(allowed: boolean) {
      if (disposed || canSeeAdminHsid === allowed) return;
      canSeeAdminHsid = allowed;
      if (mode === 'school' && phase === 'ready' && lastSchoolPrograms) {
        results.innerHTML = renderSchoolRows(lastSchoolPrograms, 'No school matches.', true, false, {
          globalSearch: true, showAdminHsid: canSeeAdminHsid,
        });
      }
    }
    async function refreshAdminPermission() {
      const version = ++adminPermissionVersion;
      const user = auth.currentUser;
      if (!user) { showAdminSchoolIds(false); return; }
      let allowed = false;
      try {
        const token = await user.getIdToken();
        const res = await fetch('/api/contribute/sponsor-demo', {
          credentials: 'include', cache: 'no-store',
          headers: { 'x-firebase-token': token },
        });
        if (res.ok) allowed = (await res.json()).allowed === true;
      } catch { /* Fail closed on expired identity or unavailable API. */ }
      if (version === adminPermissionVersion) showAdminSchoolIds(allowed);
    }
    const stopAuthListener = onAuthStateChanged(auth, () => { void refreshAdminPermission(); });
    const onSearchAuthChanged = () => { void refreshAdminPermission(); };
    const onSearchSignOut = () => {
      ++adminPermissionVersion;
      showAdminSchoolIds(false);
    };
    window.addEventListener('yat-auth-success', onSearchAuthChanged);
    window.addEventListener('yat-sign-out', onSearchSignOut);

    // AccountDrawer resumes a pending_fav_* favorite after login and fires this
    // same event FavoriteButton.tsx listens for - pick it up here too so a
    // favorite started from a search result reflects as saved once login
    // completes, even though the row was rendered before the user signed in.
    const onAuthSuccess = (event: Event) => {
      const detail = (event as CustomEvent).detail || {};
      if (detail.favoriteSaved !== true || !detail.playerId) return;
      results
        .querySelectorAll<HTMLElement>(`.yat-search-fav-btn[data-fav-player-id="${detail.playerId}"]`)
        .forEach((button) => setFavButtonState(button, true));
    };
    window.addEventListener('yat-auth-success', onAuthSuccess);
    // Keep already-rendered search results current even when the user
    // signs in, signs out or changes a favorite somewhere else.
    const refreshHearts = () => { window.setTimeout(() => { if (!disposed) void hydrateFavoriteButtons(results); }, 0); };
    window.addEventListener('yat-auth-success', refreshHearts);
    window.addEventListener('yat-sign-out', refreshHearts);
    window.addEventListener('yat-favorites-changed', refreshHearts);

    // Handle the crest handoff once at mount, rather than recursively entering
    // an empty search whenever the fan clears the input.
    const uploadedSchoolId = new URLSearchParams(window.location.search).get('schoolSearch');
    const linkedTeamId = new URLSearchParams(window.location.search).get('teamSearch');
    if (uploadedSchoolId && /^\d+$/.test(uploadedSchoolId)) {
      document.body.classList.add('drawer-open', 'drawer-left-open', 'yat-left-search-mode');
      updateMode('school');
      input.value = '';
      const id = invalidateSearch();
      intendedKey = `crest:${uploadedSchoolId}`;
      phase = 'loading';
      setStatus('Loading uploaded school crest…');
      const activeController = new AbortController();
      controller = activeController;
      loadSearch(`/api/schools/search?hsid=${encodeURIComponent(uploadedSchoolId)}`, activeController.signal)
        .then((data) => {
          if (!isCurrent(id) || activeController.signal.aborted) return;
          const schools = Array.isArray(data.programs) ? data.programs : [];
          results.innerHTML = renderSchoolRows(schools, 'School not found in Global Search.', false, true);
          if (schools[0]) input.value = String(schools[0].hsname || '');
          phase = 'ready';
          setStatus();
        })
        .catch(() => {
          if (!isCurrent(id) || activeController.signal.aborted) return;
          phase = 'error';
          setStatus();
          results.innerHTML = '<div class="yat-search-empty" role="alert">Unable to load the school. Search by name.</div>';
        })
        .finally(() => { if (controller === activeController) controller = null; });
    } else if (linkedTeamId && /^[A-Za-z0-9_-]{1,40}$/.test(linkedTeamId)) {
      // A team link from the newsletters (Pete, Dec 1 2026: "click that Louisville Bats link and
      // open up the search that shows all the Louisville Bats players"): ?teamSearch=<Team ID>
      // opens Global Search on CURRENT TEAM with exactly that team's players.
      document.body.classList.add('drawer-open', 'drawer-left-open', 'yat-left-search-mode');
      updateMode('team');
      input.value = '';
      const id = invalidateSearch();
      phase = 'loading';
      setStatus('Loading the team…');
      const activeController = new AbortController();
      controller = activeController;
      loadSearch(`/api/teams/search?teamid=${encodeURIComponent(linkedTeamId)}&limit=${pageSize}`, activeController.signal)
        .then((data) => {
          if (!isCurrent(id) || activeController.signal.aborted) return;
          const name = String(data.teamName || '').trim();
          if (name) { input.value = name; lockedTeam = { id: linkedTeamId, name }; intendedKey = searchKey('team', name); }
          renderData('team', data);
          if (!name) results.innerHTML = '<div class="yat-search-empty" role="alert">Team not found. Search by name.</div>';
        })
        .catch(() => {
          if (!isCurrent(id) || activeController.signal.aborted) return;
          phase = 'error';
          setStatus();
          results.innerHTML = '<div class="yat-search-empty" role="alert">Unable to load the team. Search by name.</div>';
        })
        .finally(() => { if (controller === activeController) controller = null; });
    } else {
      // ?search=1 (Pete, Dec 6 2026): the hub opens with Global Search open.
      // Same rule as linkedGlobalSearch (lib/touchDrawerReset.ts): a JOIN link wins.
      const opening = new URLSearchParams(window.location.search);
      if (opening.get('search') === '1' && opening.get('join') !== '1') document.body.classList.add('drawer-open', 'drawer-left-open', 'yat-left-search-mode');
      updateMode(mode);
      requestSearch(true);
    }

    return () => {
      disposed = true;
      invalidateSearch();
      cache.clear();
      teamPageObserver?.disconnect();
      drawer.removeEventListener('input', scheduleSearch, true);
      drawer.removeEventListener('keyup', scheduleSearch, true);
      drawer.removeEventListener('search', scheduleSearch, true);
      modeButtons.forEach((button) => button.removeEventListener('click', onModeClick, true));
      results.removeEventListener('click', onResultsClick);
      ++adminPermissionVersion;
      stopAuthListener();
      window.removeEventListener('yat-auth-success', onSearchAuthChanged);
      window.removeEventListener('yat-sign-out', onSearchSignOut);
      window.removeEventListener('yat-auth-success', onAuthSuccess);
      window.removeEventListener('yat-auth-success', refreshHearts);
      window.removeEventListener('yat-sign-out', refreshHearts);
      window.removeEventListener('yat-favorites-changed', refreshHearts);
      results.removeAttribute('aria-busy');
      status.remove();
    };
  }, []);

  return (
    <style jsx global>{`
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-mode-label { display: none !important; }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-mode-buttons { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6px; margin: 10px 0 12px; }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-mode-btn { min-height: 30px; padding: 5px 3px; border: 1px solid var(--line); border-radius: 6px; background: rgba(255,255,255,.04); color: var(--ink); font: 600 11px/1.2 var(--yat-font-ui); letter-spacing: 0; text-transform: none; cursor: pointer; }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-mode-btn.active { background: rgba(255,255,255,.14); color: var(--fg); border-color: var(--fg) !important; box-shadow: inset 0 0 0 .5px var(--fg); }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-empty { color: var(--muted); font: 400 13px/1.4 var(--yat-font-ui); padding: 8px 0; }
      #drawerLeft .yat-search-status { color: var(--muted); font: 400 12px/1.4 var(--yat-font-ui); padding: 4px 0; overflow-wrap: anywhere; }
      #drawerLeft .yat-search-status[hidden] { display: none; }
      #drawerLeft .yat-search-load-more { display:block; width:100%; min-height:42px; margin:12px 0 20px; border:1px solid var(--line); border-radius:6px; background:transparent; color:var(--fg); font:600 13px/1.3 var(--yat-font-ui); cursor:pointer; }
      #drawerLeft .yat-search-load-more:disabled { opacity:.6; cursor:wait; }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-section-label { margin: 12px 0 8px; color: var(--muted); font: 800 10px/1 Oswald, sans-serif; letter-spacing: .18em; text-transform: uppercase; }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-state-label { color: var(--ink); font-size: 11px; letter-spacing: .16em; }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-card-list { display: flex; flex-direction: column; gap: 6px; }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-card { display: flex; align-items: center; gap: 10px; min-height: 56px; padding: 8px 10px; border: 1px solid var(--line); border-radius: 10px; background: rgba(255,255,255,.045); color: var(--ink); text-decoration: none; }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-card:hover { color: var(--fg); background: rgba(255,255,255,.08); }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-thumb { width: 36px; height: 36px; object-fit: cover; border-radius: 5px; flex: 0 0 auto; background: rgba(255,255,255,.08); }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-school-thumb, :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-team-thumb { object-fit: contain; }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-row-text { display: flex; min-width: 0; flex-direction: column; gap: 3px; }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-row-text strong { font: 700 14px/1.05 Oswald, sans-serif; text-transform: uppercase; }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-row-text small { color: var(--muted); font: 400 10px/1.2 Oswald, sans-serif; text-transform: uppercase; }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-player-text-link small.yat-search-hs-line { color: var(--accent, #c8a96e); opacity: .85; }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-school-card { align-items: stretch; flex-direction: column; gap: 8px; padding: 10px; }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-school-card { padding: 8px 10px; }
      #drawerLeft .yat-search-school-card .yat-search-school-topline { grid-template-columns: 50px minmax(0, 1fr); align-items:center; gap: 10px; }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-school-active-count { display: flex; flex-direction: column; align-items: center; justify-content: center; min-width: 34px; }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-school-active-count strong { font: 800 22px/1 Oswald, sans-serif; color: #00e08a; }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-school-active-count small { margin-top: 4px; font: 600 8px/1 Oswald, sans-serif; letter-spacing: .05em; color: var(--muted); }

      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-school-topline { display: grid; grid-template-columns: minmax(0, 1fr) 54px; align-items: center; gap: 9px; width: 100%; }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-school-crest-link { display: flex; align-items: center; justify-content: center; width: 50px; height: 50px; }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-school-card .yat-search-school-thumb { width: 48px; height: 48px; object-fit:contain; border-radius:0; background:transparent; }
      #drawerLeft .yat-search-school-bracket-card .yat-search-school-topline { grid-template-columns: 50px minmax(0, 1fr) 34px; gap: 8px; }
      #drawerLeft .yat-search-school-gallery-link { display: block; min-width: 0; color: inherit; text-decoration: none; }
      #drawerLeft .yat-search-school-identity { display:flex; flex-direction:column; gap:1px; min-width:0; width:100%; }
      #drawerLeft .yat-search-school-identity .yat-search-school-location {
        font: 300 10px/1.1 Oswald, sans-serif; letter-spacing:.065em; text-transform:uppercase;
        color:var(--muted); white-space:normal; overflow-wrap:anywhere;
      }
      #drawerLeft .yat-search-school-identity strong {
        font:700 18px/1.03 "Bebas Neue",sans-serif; letter-spacing:.02em;
        text-transform:uppercase; overflow-wrap:anywhere; color:var(--ink);
      }
      #drawerLeft .yat-search-school-identity .yat-search-school-status {
        font:400 9px/1.25 Oswald,sans-serif; letter-spacing:.02em;
        text-transform:uppercase; color:var(--muted); white-space:normal; overflow:visible;
      }
      #drawerLeft .yat-search-school-global-card .yat-search-school-topline { grid-template-columns: 50px minmax(0, 1fr) 40px; }
      #drawerLeft .yat-search-school-global-card.yat-search-school-bracket-card .yat-search-school-topline { grid-template-columns: 50px minmax(0, 1fr) 34px 40px; }
      #drawerLeft .yat-search-school-global-card .yat-search-school-url { font: 400 10px/1.25 var(--yat-font-ui); letter-spacing: 0; text-transform: none; color: var(--accent, #c8a96e); text-decoration: underline; text-underline-offset: 2px; white-space: normal; overflow-wrap: anywhere; }
      #drawerLeft .yat-search-school-global-card .yat-search-school-count { display: flex; flex-direction: column; align-items: center; justify-content: center; width: 40px; min-width: 0; text-align: center; }
      #drawerLeft .yat-search-school-global-card .yat-search-school-count strong { color: #00e08a; font: 800 24px/1 Oswald, sans-serif; }
      #drawerLeft .yat-search-school-global-card .yat-search-school-count small { margin-top: 4px; color: var(--muted); font: 600 8px/1.15 Oswald, sans-serif; letter-spacing: .04em; }
      #drawerLeft .yat-search-school-bracket-link { display: flex; align-items: center; justify-content: center; width: 34px; height: 44px; padding: 0; border: 0; border-radius: 0; background: none; box-shadow: none; outline: none; color: var(--yat-bracket-accent); text-decoration: none; cursor: pointer; }
      #drawerLeft .yat-search-school-bracket-link .yat-bracket-symbol { width: 22px; height: 22px; }
      #drawerLeft .yat-search-school-bracket-link:is(:hover, :focus-visible) .yat-bracket-symbol { filter: drop-shadow(0 0 3px currentColor); transform: scale(1.1); }
      #drawerLeft :is(.yat-search-school-gallery-link, .yat-search-school-gallery-crest-link):focus-visible { outline: none; }
      #drawerLeft .yat-search-school-gallery-link:focus-visible .yat-search-row-text strong { text-decoration: underline; text-underline-offset: 3px; }
      #drawerLeft .yat-search-school-gallery-crest-link:is(:hover, :focus-visible) .yat-search-school-thumb { filter: drop-shadow(0 0 4px var(--yat-bracket-accent)); }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-school-badge { border: 1px solid rgba(255,255,255,.18); border-radius: 5px; padding: 4px 6px; color: var(--muted); font: 700 8px/1 Oswald, sans-serif; letter-spacing: .1em; text-transform: uppercase; white-space: nowrap; }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-school-badge.live { border-color: rgba(0,255,140,.55); color: #00ff8c; }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-school-badge.candidate { border-color: rgba(255,209,102,.7); color: #ffd166; }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-school-stats { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 1px; border-top: 1px solid var(--line); padding-top: 7px; }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-school-stats span { display: flex; flex-direction: column; align-items: center; justify-content: center; min-width: 0; }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-school-stats strong { color: var(--fg); font: 900 14px/1 Oswald, sans-serif; white-space: nowrap; }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-school-stats small { color: var(--muted); font: 400 7px/1.1 Oswald, sans-serif; text-transform: uppercase; white-space: nowrap; }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-team-group { margin: 12px 0 4px; }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-team-heading { display: grid; grid-template-columns: 52px minmax(0,1fr); align-items: center; gap: 10px; margin-bottom: 7px; color: var(--fg); font: 800 12px/1.1 Oswald, sans-serif; letter-spacing: .05em; text-transform: uppercase; }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-team-heading .yat-search-team-thumb { width: 46px; height: 46px; object-fit: contain; border-radius: 0; background: transparent; }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-team-player-card { min-height: 52px; border-radius: 0; border-width: 0 0 1px; background: transparent; }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-player-result { display: grid !important; grid-template-columns: 34px 52px minmax(0, 1fr) 46px; align-items: center; column-gap: 10px; padding: 8px 10px; }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-player-result a { color: inherit; text-decoration: none; }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-player-headshot-link { display: flex; align-items: center; justify-content: center; }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-player-headshot { width: 46px; height: 46px; object-fit: cover; border-radius: 4px; background: rgba(0,0,0,.08); }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-player-text-link { display: flex; min-width: 0; flex-direction: column; gap: 3px; }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-player-text-link strong { font: 900 14px/1.05 Oswald, sans-serif; text-transform: uppercase; }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-player-text-link small { color: var(--muted); font: 400 10px/1.15 Oswald, sans-serif; text-transform: uppercase; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-player-flip-link { display: flex; align-items: center; justify-content: flex-end; }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-player-hs-logo { width: 40px; height: 40px; object-fit: contain; border-radius: 0; background: transparent; }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-fav-btn { display: flex; align-items: center; justify-content: center; width: 34px; height: 34px; padding: 0; border: none; background: transparent; color: var(--muted); font-size: 19px; line-height: 1; cursor: pointer; flex: 0 0 auto; }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-fav-btn:hover { color: var(--accent, #c8a96e); }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-fav-btn.is-favorited { color: var(--accent, #c8a96e); }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-fav-btn[aria-disabled] { opacity: .5; cursor: wait; }
      .yat-search-fav-toast { position: fixed; bottom: 80px; left: 50%; transform: translateX(-50%) translateY(12px); background: var(--surface, #1a1a1a); border: 1px solid rgba(255,255,255,.2); padding: 10px 18px; border-radius: 8px; font: 700 12px/1.4 Oswald, sans-serif; letter-spacing: .06em; z-index: 9999; pointer-events: none; white-space: nowrap; box-shadow: 0 4px 16px rgba(0,0,0,.4); opacity: 0; transition: opacity .2s ease, transform .2s ease; }
      .yat-search-fav-toast.visible { opacity: 1; transform: translateX(-50%) translateY(0); }

      /* Global Search follows the approved Connect & Contribute list: Archivo
         titles, compact context, open rows and a neutral hover/focus highlight.
         Keep these rules scoped here because Contribute shares the renderers. */
      body.yat-left-search-mode #drawerLeft { background: var(--bg); }
      #drawerLeft .yat-left-search-content { --yat-search-positive: #00e08a; color: var(--fg); font-family: var(--yat-font-ui); }
      body.light-theme #drawerLeft .yat-left-search-content { --yat-search-positive: #08784c; }
      #drawerLeft .yat-left-search-content .yat-search-drawer-title {
        font: 800 clamp(13px, 3.4vw, 23px)/1.05 Oswald,sans-serif;
        letter-spacing: -.025em; text-transform: uppercase; white-space:nowrap; color: var(--fg);
      }
      #drawerLeft .yat-left-search-content .yat-search-drawer-sub { line-height: 1.45; }
      #drawerLeft .yat-gs-input { min-height: 42px; border-radius: 6px; background: var(--card-bg); border-color: var(--line); }
      #drawerLeft .yat-gs-input:focus { border-color: var(--muted); outline: 2px solid var(--line); outline-offset: 2px; }
      #drawerLeft .yat-search-mode-buttons { gap: 4px; margin: 10px 0 14px; }
      #drawerLeft .yat-search-mode-btn { min-height: 36px; border: 0; border-radius: 4px; background: transparent; color: var(--muted); font-weight: 600; }
      #drawerLeft .yat-search-mode-btn:is(:hover, :focus-visible),
      #drawerLeft .yat-search-mode-btn.active { background: var(--line); color: var(--fg); box-shadow: none; }
      #drawerLeft .yat-search-mode-btn.active { font-weight: 800; }
      #drawerLeft .yat-search-mode-btn {font:800 clamp(10px,2.7vw,14px)/1.1 Oswald,sans-serif!important;text-transform:uppercase!important;letter-spacing:.015em!important;white-space:nowrap;}
      #drawerLeft .yat-search-mode-btn:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
      #drawerLeft .yat-search-section-label {
        margin: 16px 6px 5px; color: var(--muted); font: 600 11px/1.2 var(--yat-font-compact);
        font-family: var(--yat-font-compact) !important; letter-spacing: .07em;
      }
      #drawerLeft .yat-search-card-list { gap: 2px; }
      #drawerLeft .yat-search-card {
        min-height: 62px; padding: 10px 6px; border: 0; border-radius: 4px;
        background: transparent; color: var(--fg); box-shadow: none;
        transition: background-color .15s ease;
      }
      #drawerLeft .yat-search-card:is(:hover, :focus-within) { background: var(--line); color: var(--fg); }
      #drawerLeft .yat-search-card:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
      #drawerLeft .yat-search-school-identity { gap: 3px; }
      /* School result names match the approved condensed, uppercase player names. */
      #drawerLeft .yat-search-school-global-card .yat-search-school-identity strong,
      #drawerLeft .yat-search-school-bracket-card .yat-search-school-identity strong {
        font:800 16px/1.1 Oswald,sans-serif!important;
        letter-spacing:0!important;
        text-transform:uppercase!important;
      }
      #drawerLeft .yat-search-school-identity strong,
      #drawerLeft .yat-search-player-text-link strong {
        color: var(--fg); font: 800 14px/1.2 var(--yat-font-ui);
        letter-spacing: -.02em; text-transform: none; overflow-wrap: anywhere;
      }
      #drawerLeft .yat-search-school-identity .yat-search-school-location,
      #drawerLeft .yat-search-school-identity .yat-search-school-status {
        color: var(--muted); font: 500 10px/1.2 var(--yat-font-compact); letter-spacing: .045em;
      }
      #drawerLeft .yat-search-school-global-card .yat-search-school-url {
        color: var(--muted); font: 400 10px/1.35 var(--yat-font-ui); text-decoration: none;
      }
      #drawerLeft .yat-search-school-global-card .yat-search-school-count strong {
        color: var(--yat-search-positive); font-family: var(--yat-font-compact);
      }
      #drawerLeft .yat-search-school-global-card .yat-search-school-count small { color: var(--muted); font-family: var(--yat-font-compact); }
      #drawerLeft .yat-search-school-global-card .yat-search-school-count.is-pending strong { color: var(--muted); }
      #drawerLeft .yat-search-count-note { display: block; margin-top: 3px; font-size: 7px; letter-spacing: .02em; }
      #drawerLeft .yat-search-player-text-link { gap: 3px; }
      #drawerLeft .yat-search-player-text-link small,
      #drawerLeft .yat-search-player-text-link small.yat-search-hs-line {
        color: var(--muted); opacity: 1; font: 500 11px/1.25 var(--yat-font-compact);
        text-transform: none; white-space: normal; overflow: visible; text-overflow: clip; overflow-wrap: anywhere;
      }
      #drawerLeft .yat-search-team-group { margin: 14px 0 6px; }
      #drawerLeft .yat-search-team-heading {
        margin: 0 6px 6px; color: var(--fg); font: 800 14px/1.25 var(--yat-font-ui);
        letter-spacing: -.02em; text-transform: none;
      }
      #drawerLeft .yat-search-team-player-card { border: 0; border-radius: 4px; }
      #drawerLeft .yat-search-player-headshot { border-radius: 4px; background: transparent; }
      body.light-theme #drawerLeft .yat-search-player-headshot[data-silhouette-fallback="true"] { filter: invert(1); }
      #drawerLeft .yat-search-fav-btn:is(:hover, .is-favorited) { color: var(--fg); }
      #drawerLeft .yat-search-school-badge.candidate { color: var(--muted); border-color: var(--line); }
      #drawerLeft :is(.yat-search-player-text-link, .yat-search-school-gallery-link):hover strong,
      #drawerLeft .yat-search-school-global-card:where(a):hover strong { text-decoration: underline; text-underline-offset: 3px; }
      #drawerLeft .yat-search-player-result a:focus-visible,
      #drawerLeft .yat-search-school-bracket-link:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; border-radius: 4px; }
      body.light-theme #drawerLeft .yat-search-school-bracket-link { color: var(--muted); }

      /* School searches use the exact result cards and uppercase condensed
         typography already approved for Player and Current Team. */
      #drawerLeft .yat-search-school-list{gap:6px!important;}
      #drawerLeft .yat-search-school-list .yat-search-school-global-card{
        border:1px solid var(--line)!important;
        border-radius:10px!important;
        background:rgba(255,255,255,.045)!important;
        min-height:64px!important;
        padding:8px 10px!important;
        box-shadow:none!important;
      }
      body.light-theme #drawerLeft .yat-search-school-list .yat-search-school-global-card{background:rgba(0,0,0,.035)!important;}
      #drawerLeft .yat-search-school-list .yat-search-school-identity strong{
        font:800 15px/1.15 Oswald,sans-serif!important;
        text-transform:uppercase!important;
        letter-spacing:0!important;
        white-space:normal!important;
        overflow-wrap:anywhere!important;
      }
      /* Approved result reference: Beau Brieske in production Favorites.
         Match its condensed player typography, bordered cards and gold school
         location in every search context, without touching API or interaction. */
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-player-list { gap:6px; }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-player-result {
        min-height:64px;
        padding:8px 10px;
        border:1px solid var(--line);
        border-radius:10px;
        background:rgba(255,255,255,.045);
        box-shadow:none;
        grid-template-columns:26px 46px minmax(0,1fr) 40px;
        column-gap:10px;
      }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-player-text-link {gap:3px;}
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-player-text-link strong {
        font:800 15px/1.15 Oswald, sans-serif;
        letter-spacing:0;
        text-transform:uppercase;
        color:var(--fg);
        white-space:normal;
        overflow-wrap:anywhere;
      }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-player-text-link small {
        font:400 11px/1.2 Oswald, sans-serif;
        text-transform:uppercase;
        color:var(--muted);
        white-space:nowrap;
        overflow:hidden;
        text-overflow:ellipsis;
      }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-player-text-link small.yat-search-hs-line {
        color:#c8a96e;
        opacity:1;
        font:400 11px/1.2 Oswald, sans-serif;
        text-transform:uppercase;
        white-space:nowrap;
        overflow:hidden;
        text-overflow:ellipsis;
      }
      body.light-theme :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-player-text-link small.yat-search-hs-line {
        color:#805600;
      }
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-player-result .yat-search-player-headshot {width:46px;height:46px;}
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-player-result .yat-search-player-hs-logo {width:34px;height:34px;}
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-player-result .yat-search-fav-btn {width:26px;color:var(--muted);}
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-player-result .yat-search-fav-btn.is-favorited {color:#ffb238;}
      body.light-theme :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-player-result {background:rgba(0,0,0,.035);}
      /* Theme-aware states: outlined/empty until saved; saved amber on
         dark backgrounds and deeper gold on light backgrounds. */
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-player-result .yat-search-fav-btn:not(.is-favorited) {color:#111;}
      body:not(.light-theme) :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-player-result .yat-search-fav-btn:not(.is-favorited) {color:#f2f2f2;}
      :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-player-result .yat-search-fav-btn.is-favorited {color:#ffb21c;}
      body.light-theme :is(#drawerLeft, #drawerContribute, #drawerStory) .yat-search-player-result .yat-search-fav-btn.is-favorited {color:#a77412;}

    `}</style>
  );
}
