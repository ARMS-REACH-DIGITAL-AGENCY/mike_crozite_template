'use client';

import { CSSProperties, Fragment, MouseEvent, PointerEvent as ReactPointerEvent, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { auth } from '@/lib/firebase';
import { usePathname } from 'next/navigation';
import { usePlayerProfile } from '@/context/PlayerProfileContext';
import { teamLogoPath } from '@/lib/teamLogo';
import { SchoolContext } from '@/context/SchoolContext';
import { track } from '@/lib/analytics';
import { cancelPendingStoryDrawerOpen, openStoryDrawer } from '@/lib/storyDrawer';
import StoryViewer, { type Story } from '@/components/yatstats/StoryViewer';
import { everyCareerYear, isCareerYearSlide, storyYearSlideIndex, withCareerMemoryYears } from '@/lib/careerTimelinePlacement';

const S3_BASE = 'https://yatstats-assets.s3.us-west-2.amazonaws.com';
// Display-ready cutouts built ahead of time by the Build Web Cutouts job
// (scripts/build-web-cutouts-s3.py): trimmed, faded and shrunk to ~30-100KB,
// loaded straight from S3. /api/cutout does the same work on the fly and
// stays as the fallback for a cutout the job hasn't reached yet.
function webCutoutUrl(kind: 'then' | 'back' | 'now', playerId: string) {
  return `${S3_BASE}/players/${kind}-web/${encodeURIComponent(playerId)}.webp`;
}
// The platform-session cookie doesn't prove who's signed in to the server
// anymore (and isn't even readable server-side in the cross-site iframe
// demo) - send the Firebase ID token too, same as elsewhere (e.g.
// WhereYatReactions.tsx's sessionHeaders()).
async function momentAuthHeaders(): Promise<Record<string, string>> {
  await auth.authStateReady?.();
  const token = await auth.currentUser?.getIdToken().catch(() => '');
  return token ? { 'x-firebase-token': token } : {};
}
function apiCutoutUrl(kind: 'then' | 'back' | 'now', playerId: string) {
  return `/api/cutout?kind=${kind}&id=${encodeURIComponent(playerId)}`;
}
// One-slide-per-season carousel. ONE continuous frame -- no grid split, no
// second box, no border -- at every breakpoint. The cutout is confined to
// roughly the left third of the frame; copy sits in the right two-thirds,
// vertically centered, over a gradient that darkens specifically on that
// side for legibility. Same single-frame structure on mobile too, just
// smaller type -- it never restructures into two stacked boxes.
// Height stays local to the row3 budget this component already owned
// before this redesign (156px). Now that the background photo bleeds up
// behind rows 1 & 2, row3 itself doesn't need to carry that height on its
// own to read as a full hero -- shrunk from 260 accordingly. Deliberately
// not touching the FunZone panel's height budget below this component.
const ROW_H = 200;
// Mobile carries the exact same content (kicker/title/bodycopy still
// vertically centered) at a shorter box -- 200px was leaving real dead
// space above the hero image/headline once the type scaled down for
// narrow screens, per direct feedback ("very tall with a lot of dead
// space").
const ROW_H_MOBILE = 150;
// The reference frame is the existing phone timeline, rendered at its
// native size and uniformly scaled to fit the upload drawer.
export const CAREER_TIMELINE_PREVIEW_WIDTH = 384;
export const CAREER_TIMELINE_PREVIEW_HEIGHT = ROW_H_MOBILE;
const TIMELINE_YELLOW = '#c8c8c8';
// Approved orange-gold highlights: hero eyebrow, metadata Class/Level, and career rail only.
const TIMELINE_ACCENT = '#ffb21c';
const DRAFT_GOLD = TIMELINE_ACCENT;
// Same asset the corporate hero and this component's own HS anchor slide
// have always pointed at (audience-site.js's BG) -- one canonical
// background image, not a separate copy.
const HERO_BG = '/img/career-path-default.webp';
const YS_CREST_FALLBACK = '/img/ys-crest.png';
const YATI_PLACEHOLDERS = [
  '/img/yati-placeholders/yati-standing-hips.webp',
  '/img/yati-placeholders/yati-running-field.webp',
  '/img/yati-placeholders/yati-catcher-back.webp',
  '/img/yati-placeholders/yati-thinking.webp',
];

// One life-lesson quote per pre-HS life-year screen (age 1 through
// LIFE_YEAR_COUNT, defined further down), standing in for the old "this
// year is still a blank page" placeholder copy on any of those 17 screens
// that has no fan photo dated to it yet. The two even-earlier screens
// (EARLY_YEAR_COUNT) aren't part of this map -- see their own comment.
const LIFE_YEAR_QUOTES: Record<number, string> = {
  1: "There's No Crying in Baseball.\nYou Win Some. You Lose Some.",
  2: 'The wonder years are when the seeds are planted for the love of the game.',
  3: "You can't win if you don't play. Take your hacks or always wonder.",
  4: "A hero can shape the greatness in a child that's waiting to be discovered.",
  5: "Practice doesn't make perfect.\nIt makes permanent.\nSo practice perfectly.",
  6: 'Courage is the absence of fear. Adversity is the opportunity to overcome it.',
  7: "Sometimes it's the simplest things that make the biggest difference.\nDo simple better.",
  8: 'Have Fun. Winning is Fun.\nALWAYS Play to Win.',
  9: 'Baseball at its simplest form,\nis basically just playing catch.',
  10: 'Some of the best friendships began in the dugout.',
  11: 'Adversity met with grace\nreveals the character of a man.',
  12: 'Great plays are made\nbefore the pitch is even thrown.',
  13: 'The stage may be bigger,\nbut the game is still the same.',
  14: 'Trust in those beside you transforms individual talent\ninto collective strength.',
  15: 'Check your ego at the door.\nYou’ll either win as a team\nor lose as a team.\nThere’s no "I" team.',
  16: 'True accountability is doing the unseen work when nobody is watching.',
  17: 'Relentlessly pursue your dreams; greatness is earned through the courage to never stop chasing them.',
};

type StatRow = {
  year?: string | number;
  age?: string | number;
  team?: string;
  teamid?: string | number;
  team_id?: string | number;
  level?: string;
  org_conf?: string;
  league?: string;
  // batting
  avg?: string | number;
  bavg?: string | number;
  hr?: string | number;
  rbi?: string | number;
  obp?: string | number;
  slg?: string | number;
  ops?: string | number;
  // pitching
  w?: string | number;
  l?: string | number;
  era?: string | number;
  ip?: string | number;
  whip?: string | number;
  so_bb?: string | number;
  g?: string | number;
};

type BigStat = { label: string; value: string };

// 'hsyear' is the grad year itself (senior year of high school). The anchor
// (graduation, the opening screen) comes right after it, at the end of that
// year; the first college/pro season follows the anchor.
type SlideKind = 'anchor' | 'hsyear' | 'season' | 'upload' | 'today' | 'lifeyear' | 'future' | 'draft' | 'coachyear' | 'memoryyear';

type MomentComment = {
  id: string;
  contributor_name: string;
  body: string;
  created_at: string;
};

type Slide = {
  id: string;
  kind: SlideKind;
  year: number;
  title: string;
  caption?: string;
  headline?: string;
  src?: string;
  srcs?: string[];
  teamLogoSrcs?: string[];
  seasonHeroSrcs?: string[];
  yatiFallback?: string;
  // season-kind only -- normalizeLevel()'s output, kept alongside caption
  // so same-year stints can be ordered by level (see seasonOrderRank)
  // without re-parsing it back out of the caption string.
  level?: string;
  // season-kind only -- the 4 headline numbers for that stint (ERA/WHIP/
  // K-BB/GP for a pitching season, AVG/OBP/SLG/OPS for a batting one --
  // see buildBigStats()), shown as plain enlarged label+number pairs
  // under the season heading, not as card graphics.
  bigStats?: BigStat[];
  // lifeyear-kind only (the empty, no-photo-yet placeholder for a
  // pre-high-school year of the player's life)
  age?: number;
  // lifeyear-kind only -- true for the standardized birth-year screen
  // further back than age 1 (see EARLY_YEAR_COUNT below), so its
  // kicker/title can skip the age-keyed LIFE_YEAR_QUOTES lookup that age
  // isn't in and render as a plain headline instead of a quote.
  isEarly?: boolean;
  // anchor-kind only -- true for a coach's opening slide (his seasons with
  // the program). A coach who played also gets the player's graduation
  // anchor at his grad year, which this leaves false.
  coachOpening?: boolean;
  // draft-kind only -- the pick this slide is about
  draft?: DraftPick;
  // coachyear-kind only -- which season of his tenure (1 = his first) and
  // whether it was his last (a retired coach's final season)
  coachYear?: number;
  finalSeason?: boolean;
  // upload-kind only
  momentDbId?: string;
  contributorName?: string;
  relationship?: string;
  reactionCount?: number;
  viewerReacted?: boolean;
  comments?: MomentComment[];
};

type SubmittedMoment = {
  id: string;
  title?: string;
  caption?: string;
  image_data_url?: string;
  image_url?: string;
  photo_taken_date?: string | null;
  photo_taken_year?: number | null;
  contributor_name?: string;
  relationship?: string;
  reaction_count?: number;
  viewer_reacted?: boolean;
  comments?: MomentComment[];
};

type FanSession = { uid: string; email: string; firstName?: string | null; lastName?: string | null };

function yearOf(value: unknown): number | null {
  const match = String(value ?? '').match(/\d{4}/);
  const year = match ? Number(match[0]) : NaN;
  return Number.isFinite(year) ? year : null;
}

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

function normalizeLevel(value: unknown) {
  const raw = String(value || '').trim().toUpperCase();
  if (!raw) return '';
  // Checked before the generic "HIGH" -> High-A branch below: "HIGH
  // SCHOOL" contains that same substring, and was silently being
  // normalized to the pro level High-A -- which also broke same-year
  // season ordering downstream (an amateur row needs to be recognizable
  // as amateur, not accidentally sorted in among Double-A/Triple-A rows).
  if (raw.includes('HIGH SCHOOL') || raw === 'HS') return 'HS';
  if (raw.includes('MLB')) return 'MLB';
  if (raw.includes('TRIPLE') || raw === 'AAA') return 'Triple-A';
  if (raw.includes('DOUBLE') || raw === 'AA') return 'Double-A';
  if (raw.includes('HIGH') || raw === 'A+') return 'High-A';
  if (raw.includes('SINGLE') || raw.includes('LOW') || raw === 'A') return 'SINGLE-A';
  if (raw.includes('ROOKIE') || raw === 'RK') return 'Rookie';
  if (raw.includes('INDY') || raw.includes('INDEPENDENT')) return 'INDY';
  if (raw.includes('NAIA')) return 'NAIA';
  if (raw.includes('NCAA-D1')) return 'NCAA-D1';
  if (raw.includes('NCAA-D2')) return 'NCAA-D2';
  if (raw.includes('NCAA-D3')) return 'NCAA-D3';
  if (raw.includes('CCCAA')) return 'CCCAA';
  if (raw.includes('NWAC')) return 'NWAC';
  if (raw.includes('NJCAA') || raw.includes('JUCO')) return 'NJCAA';
  return raw;
}

// Best-effort chronological ordering for two stints tagged to the SAME
// year (a college season plus the pro debut after being drafted, a
// mid-season promotion, a demotion, etc.) -- this data has no per-stint
// date, only a level, so there's no way to know the real order for
// certain. Amateur ball (HS/JUCO/NAIA/NCAA) is a safe bet to always sort
// before affiliated pro ball in the same year, since the draft always
// follows the amateur season. Ordering WITHIN pro ball lowest-level-first
// is NOT a safe bet -- a call-up moves up, a demotion moves down, and
// nothing here says which happened -- but it's right far more often than
// not (a draftee's first pro assignment is normally their lowest level
// that year), so it's kept as the best available default until real
// stint dates exist. An unrecognized level sits in the middle rather
// than at either end, so one bad guess doesn't get sorted to a hard edge.
const SEASON_LEVEL_ORDER: Record<string, number> = {
  HS: 0, JUCO: 0, NAIA: 0, 'NCAA-D3': 0, 'NCAA-D2': 0, 'NCAA-D1': 0,
  Rookie: 1, 'A Ball': 2, 'High-A': 3, 'Double-A': 4, 'Triple-A': 5, INDY: 5, MLB: 6,
};
function seasonOrderRank(level: string): number {
  return level in SEASON_LEVEL_ORDER ? SEASON_LEVEL_ORDER[level] : 3;
}

function teamLogoCandidates(row: StatRow) {
  const logo = teamLogoPath(row.teamid || row.team_id);
  return logo ? [logo] : [];
}

// Season-specific hero assets, keyed by {playerId}_{year}. Prefer the
// background-removed cutout; if that service did not produce one, use the
// already-published full photo before falling back to YaTi.
function seasonCutoutCandidates(playerId: string, year: number) {
  const id = encodeURIComponent(playerId);
  return [
    `/api/cutout?kind=season&id=${id}_${year}`,
  ];
}

function yatiPlaceholderFor(index: number) {
  return YATI_PLACEHOLDERS[index % YATI_PLACEHOLDERS.length];
}

function firstName(full?: string) {
  return String(full || '').trim().split(/\s+/)[0] || 'Player';
}

// A season on a coach's timeline, as the school's All-Time year badge has
// it (school_team_season_results): record, finish, the badge's two lines.
type TeamSeason = { seasonYear: number; achievement: string; wins: number; losses: number; ties?: number; seasonNote: string | null; displayLine1: string | null; displayLine2: string | null };

// The season's headline and write-up: "2003: Hamilton wins the State
// Championship" / "23-10 · State Champions".
function coachSeasonCopy(year: number, school: string, season?: TeamSeason | null): { headline: string; line: string } {
  const name = school.replace(/\s+high\s+school$/i, '').trim() || 'The team';
  if (!season) return { headline: `The ${year} season`, line: '' };
  const a = String(season.achievement || '').trim();
  const record = Number.isFinite(season.wins) && Number.isFinite(season.losses) ? `${season.wins}-${season.losses}${(season.ties || 0) > 0 ? `-${season.ties}` : ''}` : '';
  const line = [record, a, season.seasonNote].filter(Boolean).join(' · ');
  const champs = /^(.*?)\s*State Champ/i.exec(a);
  const lost = /Lost (\w+) Round/i.exec(a);
  let headline: string;
  if (champs) headline = `${year}: ${name} wins the ${champs[1] ? `${champs[1]} ` : ''}State Championship`;
  else if (/runner.?up/i.test(a)) headline = `${year}: ${name} finishes ${a.split(',')[0].trim()}`;
  else if (/semi.?final/i.test(a)) headline = `${year}: ${name} reaches the State Semi-Finals`;
  else if (/final (six|6)/i.test(a)) headline = `${year}: ${name} reaches the State Final Six`;
  else if (/#1 nationally|#1 nat/i.test(a)) headline = `${year}: ${name} ranked #1 in the nation`;
  else if (/established/i.test(a)) headline = `${year}: ${name} baseball is born`;
  else if (lost) headline = `${year}: ${name}'s run ends in the ${lost[1].toLowerCase()} round`;
  else if (/regional/i.test(a)) headline = `${year}: ${name}'s run ends in the regional playoff`;
  else headline = record ? `${year}: ${name} goes ${record}` : `The ${year} season`;
  return { headline, line };
}

// "Woods" from "MIKE WOODS" - a coach's name as his players say it.
function lastName(full?: string) {
  const last = String(full || '').trim().split(/\s+/).pop() || '';
  return last ? last[0].toUpperCase() + last.slice(1).toLowerCase() : '';
}

function isCurrentHeadshotUrl(value: unknown, playerId: string) {
  const src = String(value || '').toLowerCase();
  const id = encodeURIComponent(playerId).toLowerCase();
  return Boolean(src && src.includes('/players/now/') && src.includes(`${id}.`));
}

function timeAgo(iso: string) {
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return '';
  const days = Math.floor((Date.now() - then) / 86400000);
  if (days <= 0) return 'today';
  if (days === 1) return '1 day ago';
  if (days < 30) return `${days} days ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months} mo ago`;
  return `${Math.floor(months / 12)} yr ago`;
}

// Plain, factual, computed-from-real-stats headline. No judgment calls, no
// invented narrative -- just the numbers, so it is never wrong and never
// empty for a season that has stats. A hand-written headline (added later,
// per player, per season) can override this; this is only the default.
function statLineHeadline(row: StatRow, teamName: string): string {
  const isPitching = row.w !== undefined || row.l !== undefined || row.era !== undefined || row.ip !== undefined;
  const parts: string[] = [];

  if (isPitching) {
    const w = row.w, l = row.l, era = row.era, ip = row.ip;
    if (w !== undefined && w !== '' && l !== undefined && l !== '') parts.push(`${w}-${l}`);
    if (era !== undefined && era !== '') parts.push(`${era} ERA`);
    if (ip !== undefined && ip !== '') parts.push(`${ip} IP`);
  } else {
    const avg = row.avg ?? row.bavg;
    if (avg !== undefined && avg !== '') parts.push(`${avg} AVG`);
    if (row.hr !== undefined && row.hr !== '' && Number(row.hr) > 0) parts.push(`${row.hr} HR`);
    if (row.rbi !== undefined && row.rbi !== '') parts.push(`${row.rbi} RBI`);
  }

  if (!parts.length) return teamName ? `Played for ${teamName}.` : 'A season on the roster.';
  return `${parts.join(' · ')}${teamName ? ` — ${teamName}` : ''}`;
}

// The 4 headline numbers for a season, shown big under the heading --
// same isPitching detection as statLineHeadline, different (larger, more
// scannable) set of stats than that one-line summary: ERA/WHIP/K-BB/GP
// for a pitching season, AVG/OBP/SLG/OPS for a batting one. Only include
// a stat the row actually has a value for, so a partial row still shows
// whatever it has instead of a blank/zero.
function buildBigStats(row: StatRow): BigStat[] {
  const isPitching = row.w !== undefined || row.l !== undefined || row.era !== undefined || row.ip !== undefined;
  const stats: BigStat[] = [];

  if (isPitching) {
    if (row.era !== undefined && row.era !== '') stats.push({ label: 'ERA', value: String(row.era) });
    if (row.whip !== undefined && row.whip !== '') stats.push({ label: 'WHIP', value: String(row.whip) });
    if (row.so_bb !== undefined && row.so_bb !== '') stats.push({ label: 'K/BB', value: String(row.so_bb) });
    if (row.g !== undefined && row.g !== '') stats.push({ label: 'GP', value: String(row.g) });
  } else {
    const avg = row.avg ?? row.bavg;
    if (avg !== undefined && avg !== '') stats.push({ label: 'AVG', value: String(avg) });
    if (row.obp !== undefined && row.obp !== '') stats.push({ label: 'OBP', value: String(row.obp) });
    if (row.slg !== undefined && row.slg !== '') stats.push({ label: 'SLG', value: String(row.slg) });
    if (row.ops !== undefined && row.ops !== '') stats.push({ label: 'OPS', value: String(row.ops) });
  }

  return stats;
}

function openAccountDrawer(tab: 'signin' | 'register') {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('yat:acct-tab', { detail: tab }));
  const drawer = document.getElementById('drawerAccount');
  const mask = document.getElementById('drawerMask');
  drawer?.classList.add('open', 'is-open', 'active');
  drawer?.setAttribute('aria-hidden', 'false');
  mask?.classList.add('open', 'is-open', 'active');
}

function useFanSession(enabled = true) {
  const [session, setSession] = useState<FanSession | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;

    async function refresh() {
      try {
        const res = await fetch('/api/auth/session', { credentials: 'include', cache: 'no-store' });
        const data = await res.json();
        if (cancelled) return;
        setSession(data?.authenticated && data?.session?.uid ? (data.session as FanSession) : null);
      } catch {
        if (!cancelled) setSession(null);
      }
    }

    refresh();
    const onChange = () => refresh();
    window.addEventListener('yat-auth-success', onChange);
    window.addEventListener('yat-sign-out', onChange);
    return () => {
      cancelled = true;
      window.removeEventListener('yat-auth-success', onChange);
      window.removeEventListener('yat-sign-out', onChange);
    };
  }, [enabled]);

  return session;
}

type Reveal = 'left' | 'right';
// One keyframe pinned at offset 0 = "animate FROM this to the element's
// own resting state", so the entrance lands exactly on the slide's
// scroll-driven inline opacity and the CSS position, whatever those are.
// The explicit offset matters: a lone keyframe without one is treated as
// the END state, which ran the animation backwards (image shown, faded
// out, then snapped back in -- a double flash).
const REVEAL_KEYFRAMES: Record<Reveal, Keyframe[]> = {
  left: [{ offset: 0, opacity: 0, transform: 'translateX(-56px)' }],
  right: [{ offset: 0, opacity: 0, transform: 'translateX(56px)' }],
};

function SmartImage({ src, srcs, alt, className, style, reveal, hold = false, revealDelay = 0, onSettled, fallbackAt = 1 }: {
  src?: string; srcs?: string[]; alt: string; className?: string; style?: CSSProperties;
  // Index of the first source that counts as a fallback for data-fallback.
  // The anchor's secondary image tries THREE back-card action-photo sources
  // (API cutout, back-card WebP, original JPG); only after all three fail
  // may a headshot appear, including its freshly uploaded original.
  fallbackAt?: number;
  // Set only for the anchor slide's first appearance (always rendered
  // client-side, after the timeline's data fetches, so onLoad reliably
  // fires even for a cached image): the image stays
  // hidden until it has fully loaded AND hold is false, then slides in
  // from that side. Without it the image renders like a plain <img>.
  reveal?: Reveal; hold?: boolean; revealDelay?: number;
  // Called once per source list: true when an image loaded, false when
  // every source failed (so a caller waiting on it is never stuck).
  onSettled?: (ok: boolean) => void;
}) {
  const sources = useMemo(() => Array.from(new Set([...(srcs || []), ...(src ? [src] : [])].filter(Boolean))), [src, srcs]);
  const sourcesKey = sources.join('|');
  const [index, setIndex] = useState(0);
  const [loadedSrc, setLoadedSrc] = useState('');
  // Resetting the fallback index during render (not in an effect) when the
  // source list changes avoids the extra render pass an effect-based
  // reset would cause.
  const [prevSourcesKey, setPrevSourcesKey] = useState(sourcesKey);
  if (sourcesKey !== prevSourcesKey) {
    setPrevSourcesKey(sourcesKey);
    setIndex(0);
    setLoadedSrc('');
  }
  const active = sources[index];
  const imgRef = useRef<HTMLImageElement | null>(null);
  const animatedFor = useRef('');
  const onSettledRef = useRef(onSettled);
  useEffect(() => { onSettledRef.current = onSettled; }, [onSettled]);
  const visible = !reveal || (Boolean(active) && loadedSrc === active && !hold);

  // Every source failed: report it, so the anchor slide's HS-first
  // sequencing moves on to the pro image instead of waiting forever.
  useEffect(() => { if (!active) onSettledRef.current?.(false); }, [active]);
  // Layout effect so the animation is in place before the browser paints
  // the first visible frame -- as a plain effect, the image would flash
  // fully visible for a frame before sliding in.
  useLayoutEffect(() => {
    const img = imgRef.current;
    if (!reveal || !visible || !img || !active || animatedFor.current === active) return;
    animatedFor.current = active;
    img.animate?.(REVEAL_KEYFRAMES[reveal], { duration: 620, delay: revealDelay, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' });
  }, [reveal, visible, active, revealDelay]);

  if (!active) return null;
  function handleLoad() {
    if (loadedSrc === active) return;
    setLoadedSrc(active);
    onSettledRef.current?.(true);
  }
  // data-fallback lets CSS style the "gave up on the preferred source and
  // is showing a later one instead" case differently if ever needed, since
  // CSS has no other way to tell which URL actually loaded. .zt-person-now
  // uses it: an action shot's right edge sits just past the headline
  // column's left edge, the headshot fallback flush on it.
  return <img ref={imgRef} key={active} className={className} style={visible ? style : { ...style, visibility: 'hidden' }} src={active} alt={alt} loading="eager" decoding="async" data-fallback={index >= fallbackAt ? 'true' : undefined} onLoad={handleLoad} onError={() => setIndex((next) => next + 1)} />;
}

function ReactionButton({ moment, session, onToggled }: { moment: Slide; session: FanSession | null; onToggled: (id: string, reacted: boolean, count: number) => void }) {
  const [busy, setBusy] = useState(false);

  async function handleClick(event: MouseEvent) {
    event.stopPropagation();
    if (busy || !moment.momentDbId) return;

    if (!session) {
      openAccountDrawer('signin');
      return;
    }

    setBusy(true);
    const prevReacted = Boolean(moment.viewerReacted);
    const prevCount = moment.reactionCount || 0;
    onToggled(moment.id, !prevReacted, prevReacted ? Math.max(0, prevCount - 1) : prevCount + 1);

    try {
      const res = await fetch(`/api/player-moments/${moment.momentDbId}/react`, {
        method: 'POST',
        credentials: 'include',
        headers: await momentAuthHeaders(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Reaction failed');
      onToggled(moment.id, Boolean(data.reacted), Number(data.count) || 0);
    } catch {
      onToggled(moment.id, prevReacted, prevCount);
    } finally {
      setBusy(false);
    }
  }

  return (
    <button type="button" className={`zt-yatzaboy${moment.viewerReacted ? ' active' : ''}`} onClick={handleClick} disabled={busy}>
      <span>YAT-A-BOY</span>
      <b>{moment.reactionCount || 0}</b>
    </button>
  );
}

function MomentDetailModal({ moment, session, onClose, onCommentPosted, onReactionToggled }: { moment: Slide; session: FanSession | null; onClose: () => void; onCommentPosted: (id: string, comment: MomentComment) => void; onReactionToggled: (id: string, reacted: boolean, count: number) => void }) {
  const [draft, setDraft] = useState('');
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState('');
  const [shareLabel, setShareLabel] = useState('Share');

  async function handleShare() {
    const shareUrl = `${window.location.origin}${window.location.pathname}#moment-${moment.momentDbId || moment.id}`;
    const shareData = { title: moment.title, text: moment.caption || moment.title, url: shareUrl };

    try {
      if (navigator.share) {
        await navigator.share(shareData);
        return;
      }
      await navigator.clipboard.writeText(shareUrl);
      setShareLabel('Link copied');
      setTimeout(() => setShareLabel('Share'), 2000);
    } catch {
      // Share sheet dismissed or clipboard blocked -- not an error worth surfacing.
    }
  }

  async function submitComment() {
    const body = draft.trim();
    if (!body || !moment.momentDbId) return;

    if (!session) {
      openAccountDrawer('signin');
      return;
    }

    setPosting(true);
    setError('');
    try {
      const res = await fetch(`/api/player-moments/${moment.momentDbId}/comments`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...(await momentAuthHeaders()) },
        body: JSON.stringify({ body }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Comment failed');
      onCommentPosted(moment.id, data.comment as MomentComment);
      setDraft('');
    } catch (err: any) {
      setError(err?.message || 'Comment failed');
    } finally {
      setPosting(false);
    }
  }

  return (
    <div className="zt-modal-mask" onClick={onClose}>
      <div className="zt-modal" onClick={(event) => event.stopPropagation()}>
        <button type="button" className="zt-modal-close" onClick={onClose} aria-label="Close">
          <i className="ri-close-line" />
        </button>

        <div className="zt-modal-photo">
          <SmartImage src={moment.src} srcs={moment.srcs} alt={moment.title} />
        </div>

        <div className="zt-modal-body">
          {moment.relationship || moment.contributorName ? (
            <div className="zt-modal-kicker">{[moment.relationship, moment.contributorName].filter(Boolean).join(' · ')}</div>
          ) : null}
          <h3 className="zt-modal-title">{moment.title}</h3>
          {moment.caption ? <p className="zt-modal-caption">{moment.caption}</p> : null}

          <div className="zt-modal-reaction-row">
            <ReactionButton moment={moment} session={session} onToggled={onReactionToggled} />
            <button type="button" className="zt-share-btn" onClick={handleShare}>
              <i className="ri-share-forward-line" />
              {shareLabel}
            </button>
          </div>

          <div className="zt-modal-comments">
            {(moment.comments || []).length === 0 ? (
              <div className="zt-modal-empty">Be the first to say something about this memory.</div>
            ) : (
              (moment.comments || []).map((comment) => (
                <div className="zt-modal-comment" key={comment.id}>
                  <strong>{comment.contributor_name}</strong>
                  <span>{comment.body}</span>
                  <em>{timeAgo(comment.created_at)}</em>
                </div>
              ))
            )}
          </div>

          <div className="zt-modal-composer">
            <textarea
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder={session ? 'Write something on this memory...' : 'Sign in to comment...'}
              rows={2}
              maxLength={600}
            />
            <button type="button" onClick={submitComment} disabled={posting || !draft.trim()}>
              {posting ? 'Posting...' : 'Post'}
            </button>
          </div>
          {error ? <div className="zt-modal-error">{error}</div> : null}
        </div>
      </div>

      <style jsx>{`
        .zt-modal-mask { position:fixed; inset:0; z-index:1000; background:rgba(0,0,0,.72); display:flex; align-items:center; justify-content:center; padding:16px; }
        .zt-modal { position:relative; width:min(520px,100%); max-height:88vh; overflow-y:auto; background:#111; border:1px solid rgba(170,170,170,.28); border-radius:10px; }
        .zt-modal-close { position:absolute; top:8px; right:8px; z-index:2; width:30px; height:30px; border-radius:50%; border:0; background:rgba(0,0,0,.55); color:#fff; display:grid; place-items:center; cursor:pointer; }
        .zt-modal-photo { width:100%; aspect-ratio:4/3; background:#000; }
        .zt-modal-photo :global(img) { width:100%; height:100%; object-fit:contain; display:block; }
        .zt-modal-body { padding:16px 18px 18px; color:#fff; }
        .zt-modal-kicker { color:${TIMELINE_YELLOW}; font:700 10px/1 var(--yat-font-ui,Archivo,Arial,sans-serif); letter-spacing:.1em; text-transform:uppercase; margin-bottom:6px; }
        .zt-modal-title { margin:0 0 6px; font:800 22px/1.05 var(--yat-font-ui,Archivo,Arial,sans-serif); letter-spacing:.03em; text-transform:uppercase; }
        .zt-modal-caption { margin:0 0 12px; color:rgba(255,255,255,.78); font:400 13px/1.45 system-ui,sans-serif; }
        .zt-modal-reaction-row { display:flex; align-items:center; gap:8px; margin-bottom:14px; }
        .zt-share-btn { display:flex; align-items:center; gap:5px; height:22px; padding:0 10px; border:1px solid rgba(255,255,255,.3); border-radius:999px; background:rgba(255,255,255,.06); color:#fff; font:800 9px/1 var(--yat-font-ui,Archivo,Arial,sans-serif); letter-spacing:.05em; text-transform:uppercase; cursor:pointer; }
        .zt-modal-comments { display:flex; flex-direction:column; gap:10px; padding:12px 0; border-top:1px solid rgba(255,255,255,.12); border-bottom:1px solid rgba(255,255,255,.12); max-height:220px; overflow-y:auto; }
        .zt-modal-empty { color:rgba(255,255,255,.5); font:400 12px/1.4 system-ui,sans-serif; }
        .zt-modal-comment { display:flex; flex-direction:column; gap:2px; }
        .zt-modal-comment strong { font:700 12px/1 var(--yat-font-ui,Archivo,Arial,sans-serif); letter-spacing:.02em; color:${TIMELINE_YELLOW}; }
        .zt-modal-comment span { font:400 13px/1.4 system-ui,sans-serif; color:#fff; }
        .zt-modal-comment em { font:400 10px/1 system-ui,sans-serif; color:rgba(255,255,255,.45); font-style:normal; }
        .zt-modal-composer { display:flex; gap:8px; margin-top:12px; align-items:flex-end; }
        .zt-modal-composer textarea { flex:1; resize:none; background:rgba(255,255,255,.06); border:1px solid rgba(255,255,255,.18); border-radius:6px; color:#fff; padding:8px; font:400 13px/1.3 system-ui,sans-serif; }
        .zt-modal-composer button { flex-shrink:0; min-height:38px; padding:0 16px; border:1px solid ${TIMELINE_YELLOW}; border-radius:6px; background:rgba(170,170,170,.14); color:${TIMELINE_YELLOW}; font:800 11px/1 var(--yat-font-ui,Archivo,Arial,sans-serif); letter-spacing:.08em; text-transform:uppercase; cursor:pointer; }
        .zt-modal-composer button:disabled { opacity:.5; cursor:wait; }
        .zt-modal-error { margin-top:8px; color:#ff8080; font:400 11px/1.3 system-ui,sans-serif; }
      `}</style>
    </div>
  );
}

// A year's fan photos on its slide: the current one in the hero spot (where
// the YaTi cartoon stands), the rest lined up to its right behind the quote,
// faded way back. Every tick the line slides left - the next photo becomes
// the hero, the old hero fades out to the left and rejoins at the end.
type HeroPhoto = { web: string; cutout: string | null; source: string | null; storyId?: string | null };
type RailStory = { id: string; image: string | null; draft?: boolean };

export type CareerTimelinePreviewState = {
  revision: string;
  status: 'loading' | 'ready' | 'error';
};

export type CareerTimelinePreview = {
  year: number;
  month: number;
  photos: { id: string; url: string }[];
  activePhotoId?: string;
  revision: string;
  onStateChange?: (state: CareerTimelinePreviewState) => void;
};

type TimelineLoad = { key: string; status: 'loading' | 'ready' | 'error' };

const RAIL_MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

// Draft milestone (player_draft_picks, via /api/player-identity; fields
// keep their column names).
type DraftPick = {
  draft_year: number;
  draft_round: string | null;
  draft_round_pick: number | null;
  draft_overall_pick: number | null;
  draft_team_name: string | null;
  drafted_from: string | null;
  teamid: string | null;
};
// The draft moved from June to July in 2021; the month rail's pennant sits
// on the draft month (0-based).
function draftMonthIndex(year: number) {
  return year >= 2021 ? 6 : 5;
}
function draftLine(pick: DraftPick) {
  return [
    'Drafted',
    pick.draft_round ? `Round ${pick.draft_round}` : '',
    pick.draft_overall_pick ? `#${pick.draft_overall_pick} Overall` : '',
    pick.draft_team_name || '',
  ].filter(Boolean).join(' · ');
}
// Where the month line starts (just past the year label). Each month is an
// equal stretch of the line and its name marks the 1st: January begins
// right after the year, and December has a full stretch before the end.
const RAIL_MONTH_START = 64;

// Timeline story markers open the existing viewer in place without navigating to the feed.

// Cutouts that aren't there (yet) this page view, and ones already asked
// for - shared by every image so a missing cutout is requested once.
const missingCutouts = new Set<string>();
const requestedCutouts = new Set<string>();

// One fan photo in the hero spot. Uses the photo's cutout (background
// knocked out, cropped to the people) placed exactly like the YaTi
// cartoon - bottom pinned to the bottom of the slide, full height. Until a
// cutout exists it shows the whole photo (sitting above the rail) and asks
// the server to make one, so the next visit gets the cutout.
function StoryHeroImg({ photo, className, style, alt, readOnly = false, onOpenStory }: { photo: HeroPhoto; className: string; style?: CSSProperties; alt: string; readOnly?: boolean; onOpenStory?: (id: string) => void }) {
  // Story photos keep the entire image; approved annual hero photos use cutouts.
  const canCut = !photo.storyId && Boolean(photo.cutout && (photo.source || photo.cutout?.includes('/players/season-cutouts/')) && !missingCutouts.has(photo.source || photo.cutout || ''));
  const [cutFailed, setCutFailed] = useState(false);
  const useCut = canCut && !cutFailed;
  const onError = () => {
    if (!useCut) return;
    if (!readOnly) missingCutouts.add(photo.source || photo.cutout || '');
    setCutFailed(true);
    // Published contribution cutouts have no Story source key to regenerate.
    // Fall back to the full photo rather than showing a broken image.
    if (readOnly || !photo.source) return;
    if (!requestedCutouts.has(photo.source)) {
      requestedCutouts.add(photo.source);
      fetch('/api/stories/cutout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: photo.source }) }).catch(() => {});
    }
  };
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className={`${className}${useCut ? ' zt-story-cut' : ''}${photo.storyId ? ' zt-timeline-memory' : ' zt-annual-hero'}${photo.storyId && !readOnly ? ' zt-story-link' : ''}`}
      style={style}
      src={useCut ? photo.cutout || photo.web : photo.web || YATI_PLACEHOLDERS[0]}
      alt={alt}
      loading="eager"
      decoding="async"
      role={photo.storyId && !readOnly ? 'button' : undefined}
      tabIndex={photo.storyId && !readOnly ? 0 : undefined}
      aria-label={photo.storyId && !readOnly ? `${alt}. Open this memory` : undefined}
      onClick={photo.storyId && !readOnly ? (event) => { event.stopPropagation(); onOpenStory?.(photo.storyId!); } : undefined}
      onKeyDown={photo.storyId && !readOnly ? (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onOpenStory?.(photo.storyId!);
        }
      } : undefined}
      onError={onError}
    />
  );
}

// A year's fan photos on its slide: the current one in the hero spot (where
// the YaTi cartoon stands), the rest lined up to its right behind the quote,
// faded way back. Every tick the line slides left - the next photo becomes
// the hero, the old hero fades out to the left and rejoins at the end.
function StoryHeroStrip({ photos, tick, alt, readOnly = false, onOpenStory }: { photos: HeroPhoto[]; tick: number; alt: string; readOnly?: boolean; onOpenStory?: (id: string) => void }) {
  const n = photos.length;
  if (n === 1) {
    return <StoryHeroImg photo={photos[0]} className="zt-person zt-person-story zt-story-hero-img" alt={alt} readOnly={readOnly} onOpenStory={onOpenStory} />;
  }
  const current = tick % n;
  const previous = (current - 1 + n) % n;
  return (
    <>
      {photos.map((photo, i) => {
        const slot = (i - current + n) % n;
        // Bumps when this photo wraps from the hero spot to the end of the
        // line, so it re-enters there instead of sliding back across.
        const lap = Math.floor((tick - i + n - 1) / n);
        return (
          <StoryHeroImg
            key={`${i}-${lap}`}
            photo={photo}
            className={`zt-person zt-person-story ${slot === 0 ? 'zt-story-hero-img' : 'zt-story-queued'}${slot === n - 1 ? ' zt-story-entering' : ''}`}
            style={{ '--slot': slot } as CSSProperties}
            alt={slot === 0 ? alt : ''}
            readOnly={readOnly}
            onOpenStory={onOpenStory}
          />
        );
      })}
      {tick > 0 && (
        <StoryHeroImg key={`leaving-${tick}`} photo={photos[previous]} className="zt-person zt-person-story zt-story-leaving" alt="" readOnly={readOnly} onOpenStory={onOpenStory} />
      )}
    </>
  );
}

// Behind a year's slide when it has fan photos: all of them as a dark
// montage (one photo: that photo, enlarged and blurred).
function StoryMontage({ photos }: { photos: string[] }) {
  const tiles = photos.slice(0, 6);
  return (
    <span className={`zt-story-montage${tiles.length === 1 ? ' zt-story-montage-single' : ''}`} aria-hidden="true">
      {tiles.map((src) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={src} src={src} alt="" decoding="async" />
      ))}
    </span>
  );
}

export default function ZoomableCareerTimeline({ playerId, photoId, variant = 'combined', preview }: { playerId: string; photoId?: string; variant?: 'combined' | 'images' | 'line'; preview?: CareerTimelinePreview }) {
  // YAT key step 6: photo files are named by the YAT ID (playerPhotoId);
  // playerId stays the card id for data lookups.
  const photo = photoId || playerId;
  const isPreview = Boolean(preview);
  const nativeViewportRef = useRef<HTMLDivElement | null>(null);
  const previewScaleHostRef = useRef<HTMLDivElement | null>(null);
  const [previewScale, setPreviewScale] = useState(0);
  const [isPhone, setIsPhone] = useState(false);
  useLayoutEffect(() => {
    const viewport = nativeViewportRef.current;
    if (!viewport) return;
    // Rail mode and responsive geometry must use the same native width,
    // including a timeline narrowed by a docked drawer on a wide screen.
    const measure = () => setIsPhone(viewport.clientWidth <= 620);
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(viewport);
    return () => observer?.disconnect();
  }, [isPreview, variant]);
  useLayoutEffect(() => {
    const host = previewScaleHostRef.current;
    if (!isPreview || !host) return;
    const measure = () => {
      const width = host.clientWidth;
      if (width > 0) setPreviewScale(width / CAREER_TIMELINE_PREVIEW_WIDTH);
    };
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(host);
    return () => observer?.disconnect();
  }, [isPreview]);
  const [timelineHydrated, setTimelineHydrated] = useState(false);
  useEffect(() => setTimelineHydrated(true), []);
  const player = usePlayerProfile();
  const school = useContext(SchoolContext);
  // usePlayerProfile() reads PlayerProfileContext, which is only provided
  // around {children} in [hsid]/player/[playerId]/layout.tsx. This
  // component is rendered by SharedShell's row3 - a SIBLING of {children},
  // not a descendant of it (SharedShell renders {children} separately, in
  // row5) - so that context is never actually in scope here, and player
  // above is always null in production. Confirmed directly: the same
  // team/org/status data that renders correctly on this player's flip
  // card is present and correct in the database, so the previous "data-
  // quality gap in the identity lookup" theory was wrong - this fetches
  // its own copy instead of depending on a context that can't reach it.
  const [identityMeta, setIdentityMeta] = useState<{
    currentTeamName: string; orgConferenceName: string; levelLabel: string; statusLabel: string;
    position: string; bats: string; throws: string; height: string; weight: string;
    classOf: string; hsid?: string; hsname?: string; playedHsid?: string; playedHsname?: string; rosterYears?: string[]; draftPicks?: DraftPick[];
  } | null>(null);
  // True once the identity fetch below has settled (either way). Class Of
  // and the anchor slide wait on it so a fan never sees the estimated grad
  // year flash before the verified one arrives.
  const [identityLoad, setIdentityLoad] = useState<TimelineLoad>({ key: '', status: 'loading' });
  const identityLoaded = identityLoad.key === playerId && identityLoad.status !== 'loading';
  // SharedShell doesn't remount between two players' profiles, so this
  // effect re-fires on client-side navigation with the previous player's
  // identity still in state. Cleared first so a slow or failed fetch
  // leaves the team/org/status lines blank rather than showing the last
  // player's team as if it were this one's.
  useEffect(() => {
    setIdentityMeta(null);
    setIdentityLoad({ key: playerId, status: 'loading' });
    if (!playerId) return;
    let cancelled = false;
    fetch(`/api/player-identity?playerId=${encodeURIComponent(playerId)}`, { cache: 'no-store' })
      .then((res) => {
        if (!res.ok) throw new Error(`player-identity ${res.status} for playerId=${playerId}`);
        return res.json();
      })
      .then((data) => {
        if (cancelled) return;
        if (!data || typeof data !== 'object') throw new Error('Missing player identity');
        setIdentityMeta(data);
        setIdentityLoad({ key: playerId, status: 'ready' });
      })
      .catch((error) => {
        if (cancelled) return;
        console.error('[ZoomableCareerTimeline] identity fetch failed:', error);
        setIdentityLoad({ key: playerId, status: 'error' });
      });
    return () => { cancelled = true; };
  }, [playerId]);
  // Same resolution SchoolContextBar.tsx uses for its own breadcrumb: the
  // name can come back empty before the fetch above resolves (or if it
  // fails), so this falls back to the name embedded in the route's own
  // /player/[playerId]/[slug] segment rather than ever showing "him"/"his"
  // in its place.
  const pathname = usePathname();
  const storyOpenOwner = useMemo(() => Symbol(`story-open:${playerId}:${pathname}`), [playerId, pathname]);
  // Cancel an undelivered click when its originating timeline leaves or
  // changes player/path, including navigation through a non-player page.
  useEffect(() => {
    if (isPreview) return;
    return () => cancelPendingStoryDrawerOpen(storyOpenOwner);
  }, [storyOpenOwner, isPreview]);
  const slugDerivedName = (() => {
    const match = pathname?.match(/\/player\/([^/]+)(?:\/([^/?#]+))?/);
    return match?.[2]
      ? match[2].split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
      : '';
  })();
  const resolvedPlayerName = player?.playerName || slugDerivedName;
  // Same join logic as PlayerCardBack.tsx's posLevelStatus/btHw, applied to
  // the fetched identity fields, so this reads identically to the flip
  // card's back rather than approximating it.
  const currentTeamName = identityMeta?.currentTeamName || player?.currentTeamName || '';
  const orgConferenceName = identityMeta?.orgConferenceName || player?.orgConferenceName || '';
  // flip_card_front_stage.class_of via the fetched identity, same as the
  // flip card's CLASS OF chip. player?.classOf alone is always empty here
  // (see the usePlayerProfile() note above), which is what made every
  // profile show the estimated year instead of the verified one.
  const verifiedClassOf = String(identityMeta?.classOf || player?.classOf || '').trim();
  // The player's own high school (not necessarily this site's school):
  // its name on the grad-year slide, its crest behind that slide and
  // behind every year he was on its varsity roster (the YAT?STATS crest
  // for the other years, or when the school hasn't shared varsity years).
  const hsName = identityMeta?.hsname || school?.hsName || '';
  const hsCrestSrcs = [
    ...(identityMeta?.hsid ? [`${S3_BASE}/schools/${encodeURIComponent(identityMeta.hsid)}.png`] : []),
    ...(school?.crestUrl ? [school.crestUrl] : []),
  ];
  // A coach's grad-year slide: the crest of the school he played for.
  const playedCrestSrcs = identityMeta?.playedHsid ? [`${S3_BASE}/schools/${encodeURIComponent(identityMeta.playedHsid)}.png`] : [];
  const varsityYears = useMemo(() => new Set((identityMeta?.rosterYears || []).map(Number).filter(Boolean)), [identityMeta?.rosterYears]);
  // A coach's card (COACH in its status: head coach, assistant, retired
  // coach) is a coach profile: its timeline is his seasons with the
  // program - Year 1 (his first) through his last - not a player's life
  // years and Class Of. The tenure comes from his years on the roster
  // ("99" ... "26", or four-digit years).
  const coachTenure = useMemo(() => {
    const status = String(identityMeta?.statusLabel || player?.statusLabel || '').toUpperCase();
    if (!/(?:^|[ -])COACH(?:$|[ -])/.test(status)) return null;
    const years = (identityMeta?.rosterYears || [])
      .map((y) => { const n = Number(y); return n > 0 && n < 100 ? (n > 50 ? 1900 + n : 2000 + n) : n; })
      .filter((n) => n >= 1900);
    if (!years.length) return null;
    return { start: Math.min(...years), end: Math.max(...years), retired: /RETIRED/.test(status) };
  }, [identityMeta?.statusLabel, identityMeta?.rosterYears, player?.statusLabel]);
  // Position moved off this line and onto the end of batsThrowsHw below --
  // per direct feedback, this line is level + status only now (e.g.
  // "NCAA-D1 - ACTIVE"), not "position - level - status" like the flip
  // card's back still reads.
  const posLevelStatus = [
    identityMeta?.levelLabel || player?.levelLabel,
    identityMeta?.statusLabel || player?.statusLabel,
  ].filter(Boolean).join(' - ');
  const batsThrowsHw = [
    (identityMeta?.bats || player?.bats) && (identityMeta?.throws || player?.throws)
      ? `B/T ${identityMeta?.bats || player?.bats}/${identityMeta?.throws || player?.throws}`
      : '',
    (identityMeta?.height || player?.height) && (identityMeta?.weight || player?.weight)
      ? `${identityMeta?.height || player?.height} / ${identityMeta?.weight || player?.weight}`
      : (identityMeta?.height || player?.height || identityMeta?.weight || player?.weight || ''),
    identityMeta?.position || player?.position,
  ].filter(Boolean).join(' - ');
  const session = useFanSession(!isPreview);
  const [stats, setStats] = useState<StatRow[]>([]);
  const [uploads, setUploads] = useState<SubmittedMoment[]>([]);
  const [statsLoad, setStatsLoad] = useState<TimelineLoad>({ key: '', status: 'loading' });
  const statsLoaded = statsLoad.key === playerId && statsLoad.status !== 'loading';
  const [uploadsLoaded, setUploadsLoaded] = useState(false);
  const [localOverrides, setLocalOverrides] = useState<Record<string, { reactionCount: number; viewerReacted: boolean; extraComments: MomentComment[] }>>({});
  const [openMomentId, setOpenMomentId] = useState<string | null>(null);
  // Continuous scroll position, in slide-widths (1.35 == 35% of the way from
  // slide 1 into slide 2) -- the source of truth for both which slide reads
  // as "active" (dots/arrows) and how far each slide's hero visual has
  // dissolved in/out, instead of a plain integer index that only ever jumps.
  const [scrollProgress, setScrollProgress] = useState(0);
  const scrollProgressRef = useRef(scrollProgress);
  scrollProgressRef.current = scrollProgress;
  const requestedSlideRef = useRef<number | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ dragging: boolean; moved: boolean; startX: number; startScroll: number; pointerId: number | null }>({ dragging: false, moved: false, startX: 0, startScroll: 0, pointerId: null });
  const railRef = useRef<HTMLDivElement | null>(null);
  const railDragRef = useRef<{ dragging: boolean; pointerId: number | null }>({ dragging: false, pointerId: null });
  const scrollRafRef = useRef<number | null>(null);
  const snapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The month rail: once a slide has fully come to rest (no scrolling or
  // dragging for a moment, sitting exactly on the slide) the year rail
  // turns into that year's JAN-DEC. Any movement turns it straight back
  // into years; nothing changes mid-slide.
  const [railSettled, setRailSettled] = useState(false);
  const [railMode, setRailMode] = useState<'years' | 'months'>('years');
  const settleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const initializedRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    setStats([]);
    setStatsLoad({ key: playerId, status: 'loading' });
    fetch(`/api/player-season-stats?playerId=${encodeURIComponent(playerId)}`, { cache: 'no-store' })
      .then((res) => {
        if (!res.ok) throw new Error(`player-season-stats ${res.status} for playerId=${playerId}`);
        return res.json();
      })
      .then((data) => {
        if (cancelled) return;
        const primary = data?.primaryType === 'batting' ? data?.batting : data?.pitching;
        const fallback = [
          ...(Array.isArray(data?.pitching) ? data.pitching : []),
          ...(Array.isArray(data?.batting) ? data.batting : []),
        ];
        setStats(Array.isArray(primary) && primary.length ? primary : fallback);
        setStatsLoad({ key: playerId, status: 'ready' });
      })
      .catch((error) => {
        if (cancelled) return;
        console.error('[ZoomableCareerTimeline] season stats fetch failed:', error);
        setStats([]);
        setStatsLoad({ key: playerId, status: 'error' });
      });
    return () => { cancelled = true; };
  }, [playerId]);

  // The old fan-upload slides came from /api/player-moments, which fails
  // on every request (it tries to create its tables, and the site's
  // database login can't) - so there were never any. Fan photos come from
  // Stories now (below); the timeline no longer asks the old route or
  // waits on it.
  useEffect(() => {
    setUploads([]);
    setLocalOverrides({});
    setOpenMomentId(null);
    initializedRef.current = false;
    cancelRequestedNavigation();
    if (settleTimerRef.current != null) { clearTimeout(settleTimerRef.current); settleTimerRef.current = null; }
    setUploadsLoaded(true);
  }, [playerId]);

  useEffect(() => () => {
    if (snapTimerRef.current != null) clearTimeout(snapTimerRef.current);
    if (settleTimerRef.current != null) clearTimeout(settleTimerRef.current);
    if (scrollRafRef.current != null) cancelAnimationFrame(scrollRafRef.current);
  }, []);

  // Only APPROVED yearly anchor contributions may occupy the hero.
  // Fan/official Story photos are for MONTH rail thumbnails and full viewer,
  // never a full-size hero. This separation applies to every player.
  const [publishedPhotosByYear, setPublishedPhotosByYear] = useState<Record<number, HeroPhoto[]>>({});
  // year -> month (1-12) -> that month's stories (for the month rail).
  const [publishedStoriesByMonth, setPublishedStoriesByMonth] = useState<Record<number, Record<number, RailStory[]>>>({});
  // year -> its stories' ids (a coach year's "open the memory" button).
  const [storyIdsByYear, setStoryIdsByYear] = useState<Record<number, string[]>>({});
  const [timelineStories, setTimelineStories] = useState<Story[]>([]);
  const [timelineOpenStoryId, setTimelineOpenStoryId] = useState<string | null>(null);
  const openTimelineStory = (id: string) => {
    track('timeline_story_open', { moment_id: id });
    setTimelineOpenStoryId(id);
  };
  const [storiesLoad, setStoriesLoad] = useState<TimelineLoad>({ key: '', status: 'loading' });
  useEffect(() => {
    setPublishedPhotosByYear({});
    setPublishedStoriesByMonth({});
    setStoryIdsByYear({});
    setTimelineStories([]);
    setTimelineOpenStoryId(null);
    setStoriesLoad({ key: playerId, status: 'loading' });
    if (!playerId) return;
    let cancelled = false;
    let request = 0;
    const load = () => {
      const currentRequest = ++request;
      fetch(`/api/stories?playerId=${encodeURIComponent(playerId)}`, { cache: 'no-store' })
        .then((res) => {
          if (!res.ok) throw new Error(`stories ${res.status} for playerId=${playerId}`);
          return res.json();
        })
        .then((data) => {
          if (cancelled || currentRequest !== request) return;
          if (!Array.isArray(data?.stories)) throw new Error('Missing player stories');
          const byYear: Record<number, HeroPhoto[]> = {};
          const byMonth: Record<number, Record<number, RailStory[]>> = {};
          const idsByYear: Record<number, string[]> = {};
          type ApiPhoto = { web: string | null; full?: string | null; thumb?: string | null; cutout?: string | null; source?: string | null; logo?: boolean };
          type ApiStory = { id: string; kind?: string; year: number | null; date?: string | null; photos?: ApiPhoto[]; commentPhotos?: ApiPhoto[] };
          for (const story of data.stories as ApiStory[]) {
            if (!story.year) continue;
            (idsByYear[story.year] ||= []).push(story.id);
            const month = story.date ? Number(story.date.slice(5, 7)) : 0;
            if (month >= 1 && month <= 12) {
              // The stored square thumbnail crops people; use the aspect-preserved photo instead.
              ((byMonth[story.year] ||= {})[month] ||= []).push({ id: story.id, image: story.photos?.[0]?.web || story.photos?.[0]?.full || story.photos?.[0]?.thumb || null });
            }
            // Never promote a fan Story image (including reply photos) into
            // the hero asset list. All fan memories stay discoverable via
            // year stars, dated month thumbnails and the Stories feed.
          }
          // Exactly one approved yearly HERO image per player/year comes
          // from the photo contribution API. The server selects the current
          // active image for every year, even if old archives contain
          // duplicate approved records.
          type TimelinePhoto = { id: string; year: number; web: string | null; cutout: string | null; source: string | null };
          for (const image of (Array.isArray(data.timelinePhotos) ? data.timelinePhotos : []) as TimelinePhoto[]) {
            if (image.year && image.cutout && !byYear[image.year]?.length)
              byYear[image.year] = [{ web: image.web || '', cutout: image.cutout, source: null, storyId: null }];
          }
          setPublishedPhotosByYear(byYear);
          setPublishedStoriesByMonth(byMonth);
          setStoryIdsByYear(idsByYear);
          setTimelineStories(data.stories as Story[]);
          setStoriesLoad({ key: playerId, status: 'ready' });
        })
        .catch((error) => {
          if (cancelled || currentRequest !== request) return;
          console.error('[ZoomableCareerTimeline] stories fetch failed:', error);
          setStoriesLoad({ key: playerId, status: 'error' });
        });
    };
    load();
    if (!isPreview) {
      window.addEventListener('yat:story-posted', load);
      window.addEventListener('yat:story-comment-photos', load);
      window.addEventListener('yat:contribute-photo-published', load);
    }
    return () => {
      cancelled = true;
      window.removeEventListener('yat:story-posted', load);
      window.removeEventListener('yat:story-comment-photos', load);
      window.removeEventListener('yat:contribute-photo-published', load);
    };
  }, [playerId, isPreview]);

  // Local story previews belong to the month rail only; hero images must
  // come from the verified yearly photo-upload workflow.
  const storyPhotosByYear = publishedPhotosByYear;
  const storiesByMonth = useMemo(() => {
    if (!preview?.photos.length || preview.month < 1 || preview.month > 12) return publishedStoriesByMonth;
    return {
      ...publishedStoriesByMonth,
      [preview.year]: {
        ...publishedStoriesByMonth[preview.year],
        [preview.month]: [
          { id: 'local-story-preview', image: preview.photos[0].url, draft: true },
          ...(publishedStoriesByMonth[preview.year]?.[preview.month] || []),
        ],
      },
    };
  }, [publishedStoriesByMonth, preview?.year, preview?.month, preview?.photos]);
  const memoryYears = useMemo(() => [...new Set([
    ...Object.keys(storyIdsByYear).map(Number),
    ...Object.keys(publishedPhotosByYear).map(Number),
    ...(preview ? [preview.year] : []),
  ])], [storyIdsByYear, publishedPhotosByYear, preview?.year]);

  // A coach's seasons (record and finish), for each year's headline.
  const [teamSeasons, setTeamSeasons] = useState<Record<number, TeamSeason>>({});
  const coachHsid = coachTenure ? String(identityMeta?.hsid || '') : '';
  const [teamSeasonsLoad, setTeamSeasonsLoad] = useState<TimelineLoad>({ key: '', status: 'loading' });
  useEffect(() => {
    setTeamSeasons({});
    setTeamSeasonsLoad({ key: coachHsid, status: 'loading' });
    if (!/^\d+$/.test(coachHsid)) return;
    let cancelled = false;
    fetch(`/api/schools/${coachHsid}/seasons`)
      .then((res) => {
        if (!res.ok) throw new Error(`school seasons ${res.status}`);
        return res.json();
      })
      .then((data) => {
        if (cancelled) return;
        if (!Array.isArray(data?.seasons)) throw new Error('Missing school seasons');
        setTeamSeasons(Object.fromEntries((data.seasons as TeamSeason[]).map((x) => [Number(x.seasonYear), x])));
        setTeamSeasonsLoad({ key: coachHsid, status: 'ready' });
      })
      .catch(() => { if (!cancelled) setTeamSeasonsLoad({ key: coachHsid, status: 'error' }); });
    return () => { cancelled = true; };
  }, [coachHsid]);

  // When a year has more than one fan photo they take turns (StoryHeroStrip).
  const [heroTick, setHeroTick] = useState(0);
  const rotatingHeroes = Object.values(storyPhotosByYear).some((photos) => photos.length > 1);
  useEffect(() => {
    if (isPreview || !rotatingHeroes) return;
    const timer = window.setInterval(() => setHeroTick((n) => n + 1), 5000);
    return () => window.clearInterval(timer);
  }, [rotatingHeroes, isPreview]);

  const model = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const statYears = stats.map((row) => yearOf(row.year)).filter((year): year is number => typeof year === 'number');
    const firstStatYear = statYears.length ? Math.min(...statYears) : currentYear;
    const endYear = Math.max(currentYear, ...statYears, firstStatYear);

    // We can't count on knowing a player's real DOB, so the life-year
    // screens before high school are standardized: always exactly 18 of
    // them (17 quote-driven ones at ages 1-17, plus 1 more further back --
    // see LIFE_YEAR_COUNT/EARLY_YEAR_COUNT below), with HS always the 19th
    // screen -- rather than however many actually happened to fall before
    // a per-player derived birth year (which would make some players' HS
    // screen land at a different index depending on data quality).
    // Back to 18 -- per direct feedback, most players (including this
    // component's own sample) really are 18 the year they graduate; 17
    // was a mistake.
    const HS_GRAD_AGE = 18;
    // The 17 standardized quote-driven screens (ages 1-17, LIFE_YEAR_QUOTES'
    // own key range) stay a fixed count, independent of HS_GRAD_AGE above --
    // changing that constant only shifts hsYear itself, it doesn't shrink or
    // grow this set or touch its quotes.
    const LIFE_YEAR_COUNT = 17;
    // One more standardized screen further back than age 1, extending the
    // timeline to birth -- per direct feedback, the second one added
    // alongside it (a "before he was born" screen) wasn't wanted.
    const EARLY_YEAR_COUNT = 1;
    // hsYear used to be derived from a birth year read off real stat-row
    // age data, independent of Class Of -- which could (and, on the live
    // sample, did) land on a different year than the Class Of line right
    // above the Polaroid, making the anchor look like it was missing a
    // whole year of the timeline. Per direct feedback, the anchor's own
    // year should always be THE SAME grad year the metadata block's Class
    // Of line shows: verified (flip_card_front_stage.class_of, surfaced as
    // player.classOf by PlayerProfileContext) when a school/coach has set
    // one, otherwise the same earliest-recorded-season-minus-one estimate
    // classOf falls back to elsewhere on this page (see displayClassOf
    // below, which now just mirrors this value instead of computing its
    // own separately).
    const verifiedGradYear = Number(verifiedClassOf) || null;
    // A coach (Pete, Nov 19 2026): birth through graduation like every other
    // player. His card's Class Of is the class of the team he coaches, not
    // his own, so his grad year is the same estimate a player without a
    // Class Of gets: the year before his first season. A coach with no
    // playing seasons has no known grad year, so no life years.
    const coachGradYear = coachTenure && statYears.length ? Math.max(1900, firstStatYear - 1) : null;
    const coachLifeYears = coachGradYear !== null;
    const hsYear = coachTenure
      ? (coachGradYear ?? coachTenure.start)
      : (verifiedGradYear || Math.max(1900, firstStatYear - 1));

    const seen = new Set<string>();
    const seasons: Slide[] = [];
    let seasonIndex = 0;
    stats.forEach((row) => {
      const year = yearOf(row.year);
      const team = String(row.team || '').trim();
      if (!year || !team) return;
      const level = normalizeLevel(row.level);
      const org = String(row.org_conf || row.league || '').trim();
      const key = `${year}|${team}|${level}|${org}`;
      if (seen.has(key)) return;
      seen.add(key);
      const teamLogoSrcs = teamLogoCandidates(row);
      seasons.push({
        id: `season-${key.replace(/[^a-zA-Z0-9_-]/g, '-')}`,
        kind: 'season',
        year,
        title: team,
        caption: `${level}${org ? ` · ${org}` : ''}`,
        headline: statLineHeadline(row, team),
        teamLogoSrcs,
        seasonHeroSrcs: seasonCutoutCandidates(photo, year),
        yatiFallback: yatiPlaceholderFor(seasonIndex++),
        level,
        bigStats: buildBigStats(row),
      });
    });
    seasons.sort((a, b) => a.year - b.year
      || seasonOrderRank(a.level || '') - seasonOrderRank(b.level || '')
      || a.title.localeCompare(b.title));

    // hsYear - 17 .. hsYear - 1 are the 17 standardized life-year slots,
    // whether or not a real birth year could be derived (see above) -- a
    // fan photo dated into that range fills its year's placeholder instead
    // of clamping up to hsYear.
    const lifeYearStart = hsYear - LIFE_YEAR_COUNT;
    // One standardized screen sitting right after Today, at January 1st of
    // next year -- per direct feedback, each point on this timeline marks
    // a January 1st, and fans keep uploading moments all through the
    // current year that need somewhere to land once that next January 1st
    // has actually passed. Not tied to LIFE_YEAR_QUOTES or any real data,
    // same as the birth-year screen at the other end.
    const futureYear = endYear + 1;
    const preHsUploaded: Slide[] = [];
    const postHsUploaded: Slide[] = [];
    uploads
      .filter((item) => !isCurrentHeadshotUrl(item.image_data_url, photo))
      .forEach((item) => {
        const rawYear = item.photo_taken_year || yearOf(item.photo_taken_date) || hsYear;
        const isPreHs = rawYear >= lifeYearStart && rawYear < hsYear;
        // Upper bound raised to futureYear (was endYear) -- a moment
        // actually dated into that next year (uploaded throughout it, per
        // direct feedback) should land on the future screen itself instead
        // of getting clamped back onto Today's.
        const year = isPreHs ? rawYear : clamp(rawYear, hsYear, futureYear);
        const override = localOverrides[`upload-${item.id}`];
        const slide: Slide = {
          id: `upload-${item.id}`,
          kind: 'upload',
          year,
          title: item.title || 'Fan memory',
          caption: item.caption || '',
          src: item.image_url || item.image_data_url,
          momentDbId: item.id,
          contributorName: item.contributor_name,
          relationship: item.relationship,
          reactionCount: override ? override.reactionCount : (item.reaction_count || 0),
          viewerReacted: override ? override.viewerReacted : Boolean(item.viewer_reacted),
          comments: [...(item.comments || []), ...(override?.extraComments || [])],
        };
        (isPreHs ? preHsUploaded : postHsUploaded).push(slide);
      });
    preHsUploaded.sort((a, b) => a.year - b.year || a.id.localeCompare(b.id));
    postHsUploaded.sort((a, b) => a.year - b.year || a.id.localeCompare(b.id));

    // Always exactly 17 life-year screens (standardized -- see above),
    // ages 1 through 17, filled with a fan photo already dated to that
    // year where one exists, otherwise an empty invite screen for that
    // specific age.
    const filledLifeYears = new Set(preHsUploaded.map((s) => s.year));
    const lifeYears: Slide[] = Array.from({ length: LIFE_YEAR_COUNT }, (_, i) => lifeYearStart + i)
      .filter((year) => !filledLifeYears.has(year))
      .map((year) => ({
        id: `lifeyear-${year}`,
        kind: 'lifeyear' as const,
        year,
        age: year - lifeYearStart + 1,
        title: `Age ${year - lifeYearStart + 1}`,
        // A fan's photo for that year (Connect & Contribute: Timeline Hero
        // Image, "Age N"), else the rotating YaTi placeholder.
        seasonHeroSrcs: seasonCutoutCandidates(photo, year),
        // Same rotating YaTi placeholder mechanism season slides already
        // fall back to when there's no real photo yet -- these 17 screens
        // never have one (pre-HS), so they always show it, not just on
        // error.
        yatiFallback: yatiPlaceholderFor(year - lifeYearStart + 1),
      }));

    // One more standardized screen still further back, extending the
    // timeline all the way to birth (age 0) -- see EARLY_YEAR_COUNT above.
    // Not keyed into LIFE_YEAR_QUOTES (ages 1-17 only); .zt-title's own
    // JSX falls back to this slide's title text directly for isEarly
    // slides instead of that lookup.
    const earlyYears: Slide[] = Array.from({ length: EARLY_YEAR_COUNT }, (_, i) => {
      const year = lifeYearStart - EARLY_YEAR_COUNT + i;
      return {
        id: `lifeyear-early-${year}`,
        kind: 'lifeyear' as const,
        year,
        age: 0,
        title: 'The year it all began.',
        isEarly: true,
        seasonHeroSrcs: seasonCutoutCandidates(photo, year),
        yatiFallback: YATI_PLACEHOLDERS[0],
      };
    });

    const anchor: Slide = {
      id: 'career-path-anchor',
      kind: 'anchor',
      year: hsYear,
      title: resolvedPlayerName || 'High School',
    };
    // The grad year's own slide, just before the anchor: birth through
    // senior year, then graduation, then college/pro. Its hero is that
    // year's fan photos, else the player's high school photo.
    const hsSlide: Slide = {
      id: 'career-path-hs-year',
      kind: 'hsyear',
      year: hsYear,
      title: hsName || 'High School',
    };

    // Skipped when a real season already lands on endYear -- when a
    // player's latest recorded season IS the current calendar year (he's
    // still actively playing this year), that season slide already shows
    // "today" with real stats attached; a second, generic full-photo
    // "Today" slide for the exact same year just duplicates it. Per direct
    // feedback: "make sure the second 2026 screen gets deleted."
    const today: Slide | null = seasons.some((s) => s.year === endYear)
      ? null
      : {
          id: 'current-headshot',
          kind: 'today',
          year: endYear,
          title: 'Today',
        };

    // Only add the standing invite if a real moment hasn't already been
    // dated into futureYear -- once one has (see the raised upload clamp
    // above), that upload's own slide already serves this same spot, same
    // as how a dated pre-HS upload skips its matching lifeyear placeholder.
    const futureSlide: Slide | null = postHsUploaded.some((s) => s.year === futureYear)
      ? null
      : {
          id: 'career-path-future',
          kind: 'future',
          year: futureYear,
          title: `His story keeps going. Check back throughout ${futureYear} for new moments.`,
          yatiFallback: YATI_PLACEHOLDERS[0],
        };

    // No more force-pinning the anchor to index 0: preHsUploaded + lifeYears
    // + earlyYears always total exactly 18 screens between them, so sorted
    // by year the anchor always lands at index 18 -- the 19th screen --
    // instead of always being first. A fan can still swipe further back
    // through those 18 life years, all the way to birth.
    // Same-year slides keep this order (the sort is stable): the grad
    // year's slide and its moments, then the anchor, then anything after
    // graduation that same year.
    const gradYearUploads = postHsUploaded.filter((s) => s.year === hsYear);
    const laterUploads = postHsUploaded.filter((s) => s.year !== hsYear);

    // Draft day gets a slide of its own, always after the anchor -- a
    // player drafted out of high school is drafted after graduation, so
    // his grad year reads: senior year, graduation, then the draft. In a
    // later year it follows that year's college season and comes before
    // his first pro season.
    const draftSlides: Slide[] = (identityMeta?.draftPicks || [])
      .filter((pick) => pick?.draft_year)
      .map((pick) => ({
        id: `draft-${pick.draft_year}`,
        kind: 'draft' as const,
        year: Math.max(Number(pick.draft_year), hsYear),
        title: pick.draft_team_name ? `Drafted by the ${pick.draft_team_name}` : 'Drafted',
        draft: pick,
        teamLogoSrcs: pick.teamid ? teamLogoCandidates({ teamid: pick.teamid } as StatRow) : [],
        seasonHeroSrcs: seasonCutoutCandidates(photo, Number(pick.draft_year)),
        yatiFallback: yatiPlaceholderFor(Number(pick.draft_year)),
      }));

    // Order within one year: senior year and its moments, graduation, then
    // amateur seasons, the draft, pro seasons, later moments, Today and the
    // next-year invite.
    const orderInYear = (slide: Slide) => {
      switch (slide.kind) {
        case 'hsyear': return 1;
        case 'anchor': return 3;
        case 'season': return seasonOrderRank(slide.level || '') === 0 ? 4 : 6;
        case 'draft': return 5;
        case 'upload': return gradYearUploads.includes(slide) ? 2 : 7;
        case 'today': return 8;
        case 'future': return 9;
        default: return 0;
      }
    };
    // Every year from his first season to today gets a slide, even with no
    // stats or memories yet, so anyone can add what he did that year. A
    // year that already has its own slide (a season, Today, ...) keeps it.
    const firstSeasonYear = statYears.length ? firstStatYear : Infinity;
    const yearsToFill = (startYear: number) => [
      ...memoryYears,
      ...everyCareerYear(Math.min(startYear, firstSeasonYear), endYear),
    ];

    // A coach: his opening slide, then every season he coached (Year 1 ..
    // Year N, the last one his final season if he's retired), his own
    // playing seasons if any, and fan moments in the years they happened.
    if (coachTenure) {
      const { start, end, retired } = coachTenure;
      const coachYears: Slide[] = Array.from({ length: end - start + 1 }, (_, i) => start + i).map((year) => ({
        id: `coachyear-${year}`,
        kind: 'coachyear' as const,
        year,
        coachYear: year - start + 1,
        finalSeason: retired && year === end,
        title: `Year ${year - start + 1}`,
        yatiFallback: yatiPlaceholderFor(year - start + 1),
      }));
      const rawUploadYear = new Map(uploads.map((item) => [`upload-${item.id}`, item.photo_taken_year || yearOf(item.photo_taken_date) || start]));
      const coachUploads = coachLifeYears
        ? [...preHsUploaded, ...postHsUploaded]
        : [...preHsUploaded, ...postHsUploaded]
          .map((slide) => ({ ...slide, year: clamp(Number(rawUploadYear.get(slide.id) || start), start, futureYear) }));
      // His grad-year slide shows the school he played for, not the one he
      // coaches (identity playedHsname; blank when unknown).
      const coachHsSlide: Slide = { ...hsSlide, title: identityMeta?.playedHsname || 'High School' };
      // Pete, Nov 19 2026: his grad year looks like every player's (the
      // graduation anchor: then and back-card photos, "His hometown never
      // stopped caring"), then his playing years, then his coaching opening.
      const coachLife = coachLifeYears ? [...earlyYears, ...lifeYears, coachHsSlide, anchor] : [];
      const coachOpening: Slide = { ...anchor, id: 'career-path-coach-anchor', year: start, coachOpening: true };
      const coachOrder = (slide: Slide) => {
        switch (slide.kind) {
          case 'lifeyear': return 0;
          case 'hsyear': return 0;
          case 'anchor': return 0;
          case 'coachyear': return 1;
          case 'season': return 2;
          case 'draft': return 3;
          case 'upload': return 4;
          case 'today': return 5;
          case 'future': return 6;
          default: return 7;
        }
      };
      const coachSlides = withCareerMemoryYears(
        [...coachLife, coachOpening, ...coachYears, ...seasons, ...draftSlides, ...coachUploads, ...(today ? [today] : []), ...(futureSlide ? [futureSlide] : [])]
          .sort((a, b) => a.year - b.year || coachOrder(a) - coachOrder(b)),
        yearsToFill(coachLifeYears ? hsYear : start),
        (year): Slide => ({ id: `memoryyear-${year}`, kind: 'memoryyear', year, title: `Memories from ${year}` }),
      );
      const coachAnchor = coachSlides.findIndex((s) => s.coachOpening);
      return { startYear: coachSlides[0]?.year ?? start, endYear, hsYear: start, futureYear, slides: coachSlides, anchorIndex: coachAnchor < 0 ? 0 : coachAnchor };
    }

    const slides = withCareerMemoryYears(
      [...earlyYears, ...lifeYears, ...preHsUploaded, hsSlide, ...gradYearUploads, anchor, ...seasons, ...draftSlides, ...laterUploads, ...(today ? [today] : []), ...(futureSlide ? [futureSlide] : [])]
        .sort((a, b) => a.year - b.year || orderInYear(a) - orderInYear(b)),
      yearsToFill(hsYear),
      (year): Slide => ({ id: `memoryyear-${year}`, kind: 'memoryyear', year, title: `Memories from ${year}` }),
    );
    const anchorIndex = slides.findIndex((s) => s.kind === 'anchor');

    return { startYear: Math.min(hsYear - HS_GRAD_AGE, slides[0]?.year ?? hsYear), endYear, hsYear, futureYear, slides, anchorIndex: anchorIndex < 0 ? 0 : anchorIndex };
  }, [stats, uploads, photo, localOverrides, resolvedPlayerName, verifiedClassOf, hsName, identityMeta?.draftPicks, identityMeta?.playedHsname, coachTenure, memoryYears]);

  const storiesLoaded = storiesLoad.key === playerId && storiesLoad.status !== 'loading';
  const previewContextError = identityLoad.status === 'error' || statsLoad.status === 'error' || storiesLoad.status === 'error'
    || Boolean(coachTenure && (!/^\d+$/.test(coachHsid) || teamSeasonsLoad.status === 'error'));
  const previewContextLoaded = !coachTenure || (teamSeasonsLoad.key === coachHsid && teamSeasonsLoad.status === 'ready');
  const previewValid = !preview || (Number.isInteger(preview.year) && preview.year >= 1950 && preview.year <= new Date().getFullYear() + 1
    && Number.isInteger(preview.month) && preview.month >= 1 && preview.month <= 12 && preview.photos.length > 0);
  const ready = statsLoaded && uploadsLoaded && identityLoaded
    && (!isPreview || (storiesLoaded && previewContextLoaded && !previewContextError && previewValid));
  const previewTargetIndex = preview ? storyYearSlideIndex(model.slides, preview.year) : -1;
  const [positionedRevision, setPositionedRevision] = useState<string | null>(null);
  const previousSlidesRef = useRef<Slide[]>([]);

  // Start downloading the anchor slide's two photos right away, in
  // parallel with the stats/uploads/identity fetches, instead of only once
  // the slides render after all three finish (the page's server render
  // also preloads them). By the time the slide appears they're usually
  // already in the browser cache.
  useEffect(() => {
    if (!playerId || isPreview) return;
    for (const kind of ['then', 'back'] as const) {
      const img = new Image();
      img.src = webCutoutUrl(kind, photo);
    }
  }, [playerId, photo, isPreview]);

  // Anchor-slide entrance, once per player, per direct feedback: the HS
  // cutout always lands first (slides in from the left), and the pro
  // image only then follows it in from the right -- never the other way
  // around, however the two downloads happen to finish. After both have
  // played, later visits to the slide show the images plainly.
  const [hsSettled, setHsSettled] = useState(false);
  const [proSettled, setProSettled] = useState(false);
  const [introDone, setIntroDone] = useState(false);
  const [introFor, setIntroFor] = useState(playerId);
  if (introFor !== playerId) {
    setIntroFor(playerId);
    setHsSettled(false);
    setProSettled(false);
    setIntroDone(false);
  }
  // Safety net: a stalled HS request never keeps the pro image hidden
  // for good.
  useEffect(() => {
    if (isPreview) return;
    const timer = window.setTimeout(() => setHsSettled(true), 6000);
    return () => window.clearTimeout(timer);
  }, [playerId, isPreview]);
  useEffect(() => {
    if (isPreview || !hsSettled || !proSettled || introDone) return;
    const timer = window.setTimeout(() => setIntroDone(true), 1200);
    return () => window.clearTimeout(timer);
  }, [hsSettled, proSettled, introDone, isPreview]);
  const handleHsSettled = useCallback(() => setHsSettled(true), []);
  const handleProSettled = useCallback(() => setProSettled(true), []);

  // Layout effect, not a plain effect: the jump to the anchor slide has to
  // land before the browser paints the first ready frame. As a plain
  // effect, that first frame painted slide 0 (the earliest life year and
  // its YaTi placeholder) for an instant before snapping to the grad year.
  useLayoutEffect(() => {
    if (!ready) return;
    if (preview) {
      if (previewTargetIndex < 0) return;
      const place = () => {
        setScrollProgress(previewTargetIndex);
        scrollToIndex(previewTargetIndex, false);
        setRailSettled(true);
        setPositionedRevision(preview.revision);
      };
      place();
      const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place);
      if (trackRef.current) observer?.observe(trackRef.current);
      return () => observer?.disconnect();
    }
    const previousSlides = previousSlidesRef.current;
    previousSlidesRef.current = model.slides;
    if (initializedRef.current && previousSlides === model.slides) return;
    const previousSlide = previousSlides[requestedSlideRef.current ?? Math.round(scrollProgress)];
    const retainedIndex = initializedRef.current && previousSlide ? model.slides.findIndex((slide) => slide.id === previousSlide.id) : -1;
    const index = retainedIndex >= 0 ? retainedIndex : model.anchorIndex;
    initializedRef.current = true;
    // Opens on the HS anchor slide (now the 18th screen, not the first --
    // see model.anchorIndex above), jumped to instantly rather than
    // animated in from slide 0 since there's no slide 0-through-17 pass to
    // show on first paint.
    setScrollProgress(index);
    scrollToIndex(index, false);
  }, [ready, model.slides, model.anchorIndex, preview?.revision, previewTargetIndex, isPreview]);

  useLayoutEffect(() => {
    const track = trackRef.current;
    if (!ready || isPreview || !track || typeof ResizeObserver === 'undefined') return;
    let previousWidth = getSlideWidth();
    const observer = new ResizeObserver(() => {
      const width = getSlideWidth();
      if (Math.abs(width - previousWidth) < 0.1) return;
      previousWidth = width;
      // Scroll offsets are pixels, while the current moment is expressed
      // in slides. Keep that moment when a docked drawer or orientation
      // change resizes the frame, including the phone's doubled slides.
      const requestedSlide = requestedSlideRef.current;
      scrollToIndex(requestedSlide ?? scrollProgressRef.current, requestedSlide != null);
    });
    observer.observe(track);
    return () => observer.disconnect();
  }, [ready, isPreview, model.slides]);

  useEffect(() => {
    const maxIndex = Math.max(0, model.slides.length - 1);
    if (scrollProgress > maxIndex) setScrollProgress(maxIndex);
  }, [model.slides.length, scrollProgress]);

  const openMoment = openMomentId ? model.slides.find((slide) => slide.id === openMomentId) || null : null;
  const activeIndex = clamp(Math.round(scrollProgress), 0, Math.max(0, model.slides.length - 1));
  // The selected calendar year is available even on the opening anchor
  // and draft slides. A visible Months control must work on every slide.
  const activeSlide = model.slides[activeIndex];
  const monthRailYear = preview && ready && previewTargetIndex >= 0
    ? preview.year
    : railMode === 'months' && ready && activeSlide
      ? activeSlide.year
      : null;
  // The closing January 1st after the last screen (futureYear + 1).
  const showRailBoundary = !isPreview && !monthRailYear;
  const previewStatus: CareerTimelinePreviewState['status'] = !previewValid || previewContextError ? 'error'
    : ready && previewScale > 0 && positionedRevision === preview?.revision && activeSlide?.year === preview?.year && isCareerYearSlide(activeSlide)
      && Math.abs(scrollProgress - activeIndex) < 0.01 ? 'ready' : 'loading';
  const previewStateCallback = useRef(preview?.onStateChange);
  previewStateCallback.current = preview?.onStateChange;
  useEffect(() => {
    if (preview) previewStateCallback.current?.({ revision: preview.revision, status: previewStatus });
  }, [preview?.revision, previewStatus]);

  // Every time he was drafted: its own draft slide (see the model above),
  // a gold pennant on that slide's rail tick, and one on the draft month
  // of the month rail.
  const draftByYear = useMemo(() => {
    const byYear = new Map<number, DraftPick>();
    for (const pick of identityMeta?.draftPicks || []) if (pick?.draft_year) byYear.set(Number(pick.draft_year), pick);
    return byYear;
  }, [identityMeta?.draftPicks]);
  const monthRailDraft = monthRailYear ? draftByYear.get(monthRailYear) : undefined;

  // The first time the timeline is ready it may not scroll at all (already
  // on its opening slide), so check once whether it's at rest.
  useEffect(() => {
    if (!ready || isPreview) return;
    const timer = setTimeout(() => {
      const el = trackRef.current;
      if (!el || dragRef.current.dragging || railDragRef.current.dragging || requestedSlideRef.current != null || settleTimerRef.current != null) return;
      const progress = el.scrollLeft / getSlideWidth();
      if (Math.abs(progress - Math.round(progress)) < 0.01) setRailSettled(true);
    }, 700);
    return () => clearTimeout(timer);
  }, [ready, isPreview]);
  // Fraction of the rail the "traveled" fill covers, driven by the
  // continuous scroll position (not the rounded activeIndex) so it tracks
  // smoothly mid-drag instead of snapping slide-to-slide.
  const railProgress = model.slides.length > 1
    ? clamp(scrollProgress, 0, model.slides.length - 1) / (model.slides.length - 1)
    : 0;
  // "Class of" starts unknown for most players -- we don't ask a coach to
  // verify it until they engage with the microsite. Prefer the verified
  // year (flip_card_front_stage.class_of, set by a school/coach) and only
  // fall back to an estimate -- the same heuristic gradClassInfo() in
  // playerUtils.ts uses elsewhere: earliest recorded season minus one --
  // when nothing's been verified yet. The estimate is marked with an
  // asterisk so it reads as a best guess, not a confirmed fact. Mirrors
  // model.hsYear exactly rather than computing its own estimate
  // separately -- the two used to drift apart (this line said one grad
  // year, the anchor slide landed on a different one), which is what made
  // the timeline look like it was missing a year.
  const displayClassOf = identityLoaded ? verifiedClassOf || String(model.hsYear) : '';
  const classOfIsEstimated = !verifiedClassOf;

  function handleReactionToggled(id: string, reacted: boolean, count: number) {
    setLocalOverrides((prev) => ({
      ...prev,
      [id]: { reactionCount: count, viewerReacted: reacted, extraComments: prev[id]?.extraComments || [] },
    }));
  }

  function handleCommentPosted(id: string, comment: MomentComment) {
    setLocalOverrides((prev) => {
      const existing = prev[id];
      const fallbackMoment = model.slides.find((m) => m.id === id);
      return {
        ...prev,
        [id]: {
          reactionCount: existing ? existing.reactionCount : (fallbackMoment?.reactionCount || 0),
          viewerReacted: existing ? existing.viewerReacted : Boolean(fallbackMoment?.viewerReacted),
          extraComments: [...(existing?.extraComments || []), comment],
        },
      };
    });
  }

  // Free scroll, matching the corporate site's real timeline mechanism
  // (layered-story-strip.js): the track is a plain native horizontally
  // scrollable element with scroll-snap turned OFF, not a click-only
  // stepper -- touch/trackpad get native scrolling for free, and a
  // pointer-drag handler gives mouse users the same "grab the timeline"
  // feel (mice have no built-in click-and-drag-to-scroll). Layered on top
  // of that free scroll -- and this part isn't in the corporate source,
  // it's new -- the hero visual for each slide dissolves in/out based on
  // how close the continuous scroll position is to that slide's index,
  // instead of hard-cutting between slides.
  //
  // A "slide" is NOT always exactly one track.clientWidth: on narrow
  // screens each .zt-slide is deliberately 200% of the viewport (see the
  // 620px media query below), so it takes twice the physical scroll
  // distance to reach the next moment -- otherwise a phone-width screen
  // gave every moment barely any room of its own, with the next hero image
  // arriving almost as soon as you started swiping, per direct feedback.
  // Read the actual rendered slide width instead of assuming it equals the
  // container's width.
  function getSlideWidth() {
    const el = trackRef.current;
    if (!el) return 1;
    const first = el.firstElementChild as HTMLElement | null;
    // A preview's entire native viewport is transformed. Its bounding
    // rectangle is scaled, but scrollLeft is still measured in native CSS
    // pixels; mixing those coordinate systems selects the wrong year.
    if (isPreview) return first?.offsetWidth || el.clientWidth || CAREER_TIMELINE_PREVIEW_WIDTH;
    return first?.getBoundingClientRect().width || el.clientWidth || 1;
  }
  function scrollToIndex(index: number, smooth = true) {
    const el = trackRef.current;
    if (!el) return;
    const width = getSlideWidth();
    const target = clamp(index, 0, Math.max(0, model.slides.length - 1));
    requestedSlideRef.current = smooth && Math.abs(el.scrollLeft - target * width) > 0.5 ? target : null;
    if (snapTimerRef.current != null) { clearTimeout(snapTimerRef.current); snapTimerRef.current = null; }
    el.scrollTo({ left: target * width, behavior: smooth ? 'smooth' : 'auto' });
  }
  function cancelRequestedNavigation() {
    requestedSlideRef.current = null;
    if (snapTimerRef.current != null) { clearTimeout(snapTimerRef.current); snapTimerRef.current = null; }
  }
  function navigateToIndex(index: number) {
    if (settleTimerRef.current != null) { clearTimeout(settleTimerRef.current); settleTimerRef.current = null; }
    setRailSettled(false);
    scrollToIndex(index);
    // Clicking the already active year or a disabled boundary produces no
    // scroll event, so there is nothing else to settle in that case.
    if (requestedSlideRef.current == null) setRailSettled(true);
  }
  // Stars mean "there are memories in this year". They drill into the
  // matching slide + month rail + year-filtered feed; they do NOT open a
  // modal. The same event works for every profile/subdomain.
  function selectMemoryYear(year: number, index: number) {
    setRailMode('months');
    navigateToIndex(index);
    window.dispatchEvent(new CustomEvent('yat:timeline-memory-year', {
      detail: { playerId, year },
    }));
  }
  function clearMemoryYearFilter() {
    window.dispatchEvent(new CustomEvent('yat:timeline-memory-year', {
      detail: { playerId, year: null },
    }));
  }
  function goPrev() { navigateToIndex((requestedSlideRef.current ?? Math.round(scrollProgress)) - 1); }
  function goNext() { navigateToIndex((requestedSlideRef.current ?? Math.round(scrollProgress)) + 1); }

  // The year chip on the rail doubles as a scrubber: its position along
  // the rail IS the fraction of the whole timeline, so dragging it
  // (rather than dragging the much wider carousel itself) jumps straight
  // to wherever along the timeline it's released, the same way a video
  // scrubber works -- not a 1:1 finger-distance drag, which would need
  // an awkward, exaggerated multiplier given how much narrower the rail
  // is than the carousel it's driving.
  function updateScrollFromClientX(clientX: number) {
    const rail = railRef.current;
    const el = trackRef.current;
    if (!rail || !el) return;
    const rect = rail.getBoundingClientRect();
    const fraction = clamp(rect.width > 0 ? (clientX - rect.left) / rect.width : 0, 0, 1);
    const maxIndex = Math.max(0, model.slides.length - 1);
    const width = getSlideWidth();
    const targetProgress = fraction * maxIndex;
    el.scrollLeft = targetProgress * width;
    setScrollProgress(targetProgress);
  }
  function handleRailYearPointerDown(event: ReactPointerEvent) {
    event.stopPropagation();
    cancelRequestedNavigation();
    railDragRef.current = { dragging: true, pointerId: event.pointerId };
    markRailMoving();
    try { (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId); } catch {}
    updateScrollFromClientX(event.clientX);
  }
  function handleRailYearPointerMove(event: ReactPointerEvent) {
    if (!railDragRef.current.dragging || event.pointerId !== railDragRef.current.pointerId) return;
    updateScrollFromClientX(event.clientX);
  }
  function handleRailYearPointerUp(event: ReactPointerEvent) {
    if (!railDragRef.current.dragging) return;
    try { (event.currentTarget as HTMLElement).releasePointerCapture(event.pointerId); } catch {}
    railDragRef.current = { dragging: false, pointerId: null };
    scrollToIndex(Math.round(scrollProgress));
  }

  // Scroll-snap is deliberately off on the track itself (free drag,
  // matching the real site's mechanism), which means letting go mid-drag
  // -- or a touch scroll's momentum simply running out -- can leave the
  // carousel resting anywhere between two slides, including deep in the
  // hero-visual dissolve's dead zone (both slides' cutouts faded to 0
  // opacity by design, so only the always-on background photo/swoosh
  // shows through unobstructed) while the copy track sits at some
  // unrelated fractional position of its own linear scroll. That
  // mismatch -- not a brightness bug -- is what reads as the photo and
  // its swoosh "not syncing" with the text: the two were never
  // guaranteed to reach a settled, fully-resolved state together. This
  // schedules a snap to the nearest whole slide once scrolling has been
  // idle for a beat, so the carousel never rests in that in-between
  // state; handlePointerUp below does the same immediately on drag
  // release rather than waiting out the idle delay.
  function scheduleSnap() {
    if (snapTimerRef.current != null) clearTimeout(snapTimerRef.current);
    snapTimerRef.current = setTimeout(() => {
      snapTimerRef.current = null;
      if (dragRef.current.dragging || railDragRef.current.dragging) return;
      const el = trackRef.current;
      if (!el) return;
      const width = getSlideWidth();
      // A native smooth scroll can pause between scroll events. Keep an
      // explicitly chosen year through that pause instead of replacing
      // it with whichever intermediate slide happens to be nearest.
      scrollToIndex(requestedSlideRef.current ?? Math.round(el.scrollLeft / width));
    }, 140);
  }

  // Called on every scroll or drag: back to years now, and months again once
  // things have been still for a beat on a whole slide.
  function markRailMoving() {
    setRailSettled(false);
    if (settleTimerRef.current != null) clearTimeout(settleTimerRef.current);
    settleTimerRef.current = setTimeout(() => {
      settleTimerRef.current = null;
      if (dragRef.current.dragging || railDragRef.current.dragging || requestedSlideRef.current != null) return;
      const el = trackRef.current;
      if (!el) return;
      const progress = el.scrollLeft / getSlideWidth();
      if (Math.abs(progress - Math.round(progress)) < 0.01) setRailSettled(true);
    }, 450);
  }

  function handleScroll() {
    markRailMoving();
    if (scrollRafRef.current != null) return;
    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = null;
      const el = trackRef.current;
      if (!el) return;
      const width = getSlideWidth();
      const progress = el.scrollLeft / width;
      if (requestedSlideRef.current != null && Math.abs(el.scrollLeft - requestedSlideRef.current * width) <= 0.5) requestedSlideRef.current = null;
      scrollProgressRef.current = progress;
      setScrollProgress(progress);
    });
    scheduleSnap();
  }

  function handlePointerDown(event: ReactPointerEvent) {
    if (event.pointerType === 'touch') { cancelRequestedNavigation(); return; }
    if (event.button !== 0) return;
    cancelRequestedNavigation();
    const el = trackRef.current;
    if (!el) return;
    dragRef.current = { dragging: true, moved: false, startX: event.clientX, startScroll: el.scrollLeft, pointerId: event.pointerId };
    markRailMoving();
    try { el.setPointerCapture(event.pointerId); } catch {}
  }
  function handlePointerMove(event: ReactPointerEvent) {
    const drag = dragRef.current;
    const el = trackRef.current;
    if (!drag.dragging || !el || event.pointerId !== drag.pointerId) return;
    const dx = event.clientX - drag.startX;
    if (Math.abs(dx) > 3) drag.moved = true;
    el.scrollLeft = drag.startScroll - dx;
  }
  function handlePointerUp() {
    const drag = dragRef.current;
    if (!drag.dragging) return;
    try { if (drag.pointerId != null) trackRef.current?.releasePointerCapture(drag.pointerId); } catch {}
    dragRef.current = { ...drag, dragging: false };
    if (snapTimerRef.current != null) { clearTimeout(snapTimerRef.current); snapTimerRef.current = null; }
    scrollToIndex(Math.round(scrollProgress));
  }

  function handleSlideClick(slide: Slide) {
    if (isPreview) return;
    if (dragRef.current.moved) return;
    if (slide.kind === 'upload') setOpenMomentId(slide.id);
  }

  // Desktop mice only scroll vertically by default; redirect vertical
  // wheel delta into horizontal scroll so a plain wheel also moves the
  // timeline, matching audience-site.js's own wheel handler. A native
  // listener (not React's onWheel) is required to call preventDefault --
  // React's synthetic wheel handler is attached passively.
  useEffect(() => {
    if (isPreview) return;
    const el = trackRef.current;
    if (!el) return;
    function onWheel(event: WheelEvent) {
      cancelRequestedNavigation();
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
      event.preventDefault();
      el!.scrollLeft += event.deltaY;
    }
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [isPreview]);

  if (variant === 'line') {
    return null;
  }

  return (
    <>
      {/* A small independent strip, sized to exactly rows 1+2's combined
          height (not row3's) -- it never touches or overlaps row3's own
          box, so there's no seam or height math shared with the carousel
          below. Just the same photo, cropped on its own for this strip,
          sitting behind the now-transparent header bars. */}
      {!isPreview && <div className="zt-hero-bleed" aria-hidden="true">
        <SmartImage className="zt-hero-bleed-bg" src={HERO_BG} alt="" />
        {/* One continuous top-to-bottom darkening over the full bleed
            (rows 1+2+3 together, not per-row), darkest at the very top
            where the topbar icons and YAT?STATS logo sit against the
            photo, tapering down into row 3's own left-right gradient
            (.zt-visual-gradient) so there's no visible seam where the
            two overlays meet. */}
        <span className="zt-hero-bleed-overlay" />
      </div>}
      <div
        className={isPreview ? 'zt-timeline-host zt-preview-scale' : 'zt-timeline-host'}
        ref={isPreview ? previewScaleHostRef : undefined}
        style={isPreview ? { height: CAREER_TIMELINE_PREVIEW_HEIGHT * previewScale } : undefined}
      >
      <div
        className="zt-native-viewport"
        ref={nativeViewportRef}
        data-native-width={isPreview ? CAREER_TIMELINE_PREVIEW_WIDTH : undefined}
        data-native-height={isPreview ? CAREER_TIMELINE_PREVIEW_HEIGHT : undefined}
        data-preview-scale={isPreview ? previewScale : undefined}
        style={isPreview ? {
          width: CAREER_TIMELINE_PREVIEW_WIDTH,
          height: CAREER_TIMELINE_PREVIEW_HEIGHT,
          transform: `scale(${previewScale})`,
          transformOrigin: 'top left',
        } : undefined}
      >
      <section
        className={`zt-shell-images ${isPreview ? 'zt-story-preview' : 'yat-profile-career-strip'}`}
        id={isPreview ? undefined : 'playerCareerImages'}
        aria-label={isPreview ? `${resolvedPlayerName || 'Player'} career timeline preview` : undefined}
        data-preview-timeline={isPreview ? 'true' : undefined}
        data-active-year={ready ? activeSlide?.year : undefined}
        data-active-kind={ready ? activeSlide?.kind : undefined}
      >
      {isPreview && !ready && <div className="zt-preview-message" role={previewStatus === 'error' ? 'alert' : 'status'}>
        {previewStatus === 'error' ? 'We couldn’t load this timeline.' : 'Loading the player’s timeline…'}
      </div>}
      {/* Top-left, persistent CTA + identity block -- not inside
          .zt-hero-bleed (that div sits at z-index:-1, deliberately
          painted BEHIND this entire section's own content -- see the
          z-index note further down -- so anything placed inside it is
          hidden behind the carousel too, confirmed by direct feedback
          that it wasn't showing up at all in production) and not inside
          the per-slide visual stack either (so it's always there
          regardless of which slide is dissolved in). A plain child of
          this <section>, so it needs no :global() -- it's a normal
          descendant, not a Fragment-level sibling.
          Layout-only for now, per direct feedback -- not wired to the
          upload flow yet (that's pending a decision on the tagged-
          moment/gallery-tab architecture), so the thumbnail has no
          onClick and this block stays aria-hidden. Replaces the old
          inline "Share an image of him" pill CTA that used to sit under
          the headline on every anchor/season/lifeyear slide -- there's
          one persistent entry point here instead of one repeated on
          every slide. */}
      {/* Gated on ANY identity field being available, not resolvedPlayerName
          alone -- if the name resolver ever comes back empty for a given
          player (route slug mismatch, context not yet hydrated) but team/
          org/status/B-T-H-W are still known, this block should still show
          them instead of disappearing entirely, which is what a
          name-only gate was doing. */}
      {/* Name/metadata block only now -- no CTA line here. Its top offset
          is set (see CSS) to land .zt-persist-name on the same plane as
          .zt-kick over in the headline column, per direct feedback --
          both are the first line of their respective columns, so they
          should read as one shared top edge across the slide. */}
      {(resolvedPlayerName || currentTeamName || orgConferenceName || posLevelStatus || batsThrowsHw || displayClassOf) && (
        <div className="zt-moment-cta" aria-hidden="true">
          {/* Same fields as the flip card's BACK, reordered per direct
              feedback: name, team, org, then level/status (position moved
              off this line onto the end of the B/T-H/W line below it), then
              Class Of last -- moved up here from its old spot on the
              Polaroid's own bottom border, in gold like .zt-persist-status.
              Fetched via /api/player-identity (see the comment above
              identityMeta), not read off PlayerProfileContext, so a fan
              sees the same facts whichever of the flip card's front, its
              back, or this profile page they're looking at. */}
          <div className="zt-persist-id">
            <span className="zt-persist-name">{resolvedPlayerName}</span>
            {currentTeamName && (
              <span className="zt-persist-team">{currentTeamName}</span>
            )}
            {orgConferenceName && (
              <span className="zt-persist-org">{orgConferenceName}</span>
            )}
            {posLevelStatus && (
              <span className="zt-persist-status">{posLevelStatus}</span>
            )}
            {batsThrowsHw && (
              <span className="zt-persist-bthw">{batsThrowsHw}</span>
            )}
            {displayClassOf && (
              <span
                className="zt-persist-classof"
                title={classOfIsEstimated ? 'Estimated from earliest recorded season -- not yet confirmed' : undefined}
              >
                {coachTenure
                  ? `Coach ${coachTenure.start}${coachTenure.end > coachTenure.start ? `–${coachTenure.retired ? coachTenure.end : 'present'}` : ''}`
                  : <>Class of {displayClassOf}{classOfIsEstimated ? '*' : ''}</>}
              </span>
            )}
          </div>
        </div>
      )}
      {!isPreview && !isPhone && (
        <div className="zt-rail-mode-toggle" role="group" aria-label="Timeline scale">
          <button type="button" className={railMode === 'years' ? 'is-on' : ''} aria-pressed={railMode === 'years'} onClick={() => { setRailMode('years'); clearMemoryYearFilter(); }}>Years</button>
          <button type="button" className={railMode === 'months' ? 'is-on' : ''} aria-pressed={railMode === 'months'} onClick={() => setRailMode('months')}>Months</button>
        </div>
      )}
      {/* Hero visuals live in their own non-scrolling stack, one per slide
          -- they never move horizontally, only the copy track underneath
          does -- each opacity-driven by how close the continuous scroll
          position is to that slide's index. The falloff is steep (4x, not
          a plain 1-|d| triangle): each slide sits at full opacity across
          most of its own dwell range, then dissolves out fast in just the
          last quarter of the distance to the next slide, and the next one
          dissolves in fast over its own first quarter -- a quick in/out
          snap rather than a slow morph, with a wider fully-transparent gap
          between them (from a quarter out to three-quarters of the way
          across) so the two are never simultaneously visible even
          fractionally -- confirmed via getComputedStyle at several forced
          scroll positions. A plainer 1-|d| triangle was tried first and
          rejected: it puts two ADJACENT slides at 0.5 opacity at the same
          instant, a true double-exposure of two different logos/cutouts,
          which reads as a rendering glitch, not a dissolve. The copy track
          below is a separate, plain native horizontally-scrollable strip
          (free scroll matching the corporate site's real timeline
          mechanism, layered-story-strip.js) -- scroll-snap explicitly off,
          mouse drag via pointer events since browsers don't drag-scroll
          for mice, touch/trackpad get native scrolling for free. */}
      <div className="zt-visual-stack" aria-hidden="true">
        {ready && model.slides.map((slide, i) => {
          const opacity = clamp(1 - 4 * Math.abs(scrollProgress - i), 0, 1);
          if (opacity <= 0) return null;
          return (
            <span key={slide.id} className={`zt-visual zt-${slide.kind}`} style={{ opacity }}>
              {/* No background image here for anchor/season -- .zt-hero-bleed
                  (a single fixed layer behind rows 1-3) covers this whole
                  area too, so this is a transparent window onto that one
                  continuous image instead of a second, independently-cropped
                  copy of it. */}
              {/* Fan memories no longer replace the slide hero. Approved
                  annual cutouts alone occupy the hero; keep the normal
                  stadium/gradient atmosphere behind the text. */}
              <span className="zt-visual-gradient" aria-hidden="true" />
              {(slide.kind === 'lifeyear' || slide.kind === 'coachyear' || slide.kind === 'future') && !storyPhotosByYear[slide.year]?.length && (
                <span className="zt-logo-layer" aria-hidden="true">
                  <SmartImage srcs={slide.kind === 'coachyear' || (slide.kind === 'lifeyear' && varsityYears.has(slide.year)) ? hsCrestSrcs : []} src={YS_CREST_FALLBACK} alt="" />
                </span>
              )}
              {(slide.kind === 'season' || slide.kind === 'draft') && (
                <span className="zt-logo-layer" aria-hidden="true">
                  <SmartImage srcs={slide.teamLogoSrcs} src={YS_CREST_FALLBACK} alt="" />
                </span>
              )}
              {slide.kind === 'anchor' && (
                <span className="zt-logo-layer" aria-hidden="true">
                  <SmartImage src={YS_CREST_FALLBACK} alt="" />
                </span>
              )}
              {slide.kind === 'hsyear' && (
                <span className="zt-logo-layer" aria-hidden="true">
                  <SmartImage srcs={coachTenure ? playedCrestSrcs : hsCrestSrcs} src={YS_CREST_FALLBACK} alt="" />
                </span>
              )}
              {slide.kind === 'upload' && (
                <SmartImage className="zt-person zt-person-cover" src={slide.src} alt={slide.title} />
              )}
            </span>
          );
        })}
      </div>

      {/* The player cutout only (transparent-background PNG, anchor's HS
          silhouette or a season's YaTi placeholder), painted in its own
          layer ABOVE the headline text instead of inside .zt-visual-stack
          underneath it -- per direct feedback that the photo should read
          like a magazine cover with type running behind it (Sports
          Illustrated-style), not text laid over the image. Everything
          else that used to share .zt-visual-stack with it (the darkening
          gradient, the ghosted team logo) stays back there, still behind
          the text, since those exist to give the text contrast, not to
          compete with it. .zt-person-cover (the flat "today"/upload cover
          photos, not a cutout) also stays behind -- there's no transparent
          silhouette to read text through, so raising it would just hide
          the copy outright instead of overlaying it. */}
      <div className="zt-person-stack">
        {ready && model.slides.map((slide, i) => {
          const opacity = clamp(1 - 4 * Math.abs(scrollProgress - i), 0, 1);
          if (opacity <= 0) return null;
          if (slide.kind === 'anchor') {
            return (
              <Fragment key={slide.id}>
                {/* S3 folder renamed from players/cutouts/ to
                    players/then-cutouts/ -- the bucket's three raw-photo
                    folders are back/ (flip-card action pic), now/
                    (current headshot) and then/ (HS photo); their cutout
                    counterparts are now named to match: then-cutouts/,
                    back-cutouts/, now-cutouts/ (below) -- this one used to
                    just be "cutouts/", ambiguous once the other two cutout
                    folders existed alongside it. */}
                {/* The trimmed WebP the Build Web Cutouts job keeps on S3
                    (then-web/), falling back to /api/cutout, which does
                    the same trim on the fly -- the figure (not empty
                    canvas) fills its box either way. */}
                <SmartImage className="zt-person zt-person-then" style={{ opacity }} srcs={[apiCutoutUrl('then', photo), `${S3_BASE}/players/then/${encodeURIComponent(photo)}.jpg`]} src={`${S3_BASE}/players/then/${encodeURIComponent(photo)}.jpg`} alt={`${firstName(slide.title)} high school front-card image`} reveal={introDone ? undefined : 'left'} onSettled={handleHsSettled} />
                {/* The SMALL overlapping action photo is the actual flip-card
                    BACK, not the player's headshot. Prefer its transparent
                    cutout; if cutout processing is missing, use the same
                    back-card image as the flip card itself. Only when every
                    back-card source is absent fall back to the headshot.
                    Keep the existing CSS class for layout compatibility. */}
                {!slide.coachOpening && (
                  <SmartImage
                    className="zt-person zt-person-now"
                    style={{ opacity }}
                    srcs={[
                      apiCutoutUrl('back', photo),
                      `${S3_BASE}/players/back-card/${encodeURIComponent(photo)}.webp`,
                      `${S3_BASE}/players/back/${encodeURIComponent(photo)}.jpg`,
                      webCutoutUrl('now', photo),
                      apiCutoutUrl('now', photo),
                      `${S3_BASE}/players/now-thumb/${encodeURIComponent(photo)}.webp`,
                    ]}
                    src={`${S3_BASE}/players/now/${encodeURIComponent(photo)}.jpg`}
                    fallbackAt={3}
                    alt={`${firstName(slide.title)} back-card action photo`}
                    reveal={introDone ? undefined : 'right'}
                    hold={!hsSettled}
                    revealDelay={introDone ? 0 : 280}
                    onSettled={handleProSettled}
                  />
                )}
              </Fragment>
            );
          }
          const storyPhotos = isCareerYearSlide(slide) || slide.kind === 'draft' ? storyPhotosByYear[slide.year] : undefined;
          if (storyPhotos?.length) {
            const stem = storyPhotos[0].cutout?.split('/').pop()?.replace(/\.png$/i, '');
            return <SmartImage key={slide.id} className="zt-person zt-person-yati zt-annual-hero" style={{ opacity }} srcs={stem ? ['/api/cutout?kind=season&id='+encodeURIComponent(stem)] : []} src={slide.yatiFallback || YATI_PLACEHOLDERS[0]} alt={`${resolvedPlayerName || 'Player'} — ${slide.year}`} />;
          }
          if (slide.kind === 'hsyear') {
            return (
              <SmartImage key={slide.id} className="zt-person zt-person-yati" style={{ opacity }} srcs={[...seasonCutoutCandidates(photo, slide.year), webCutoutUrl('then', photo)]} src={apiCutoutUrl('then', photo)} alt={`${resolvedPlayerName || 'Player'} — ${slide.year}`} />
            );
          }
          if (slide.kind === 'season' || slide.kind === 'draft') {
            return (
              <SmartImage key={slide.id} className="zt-person zt-person-yati" style={{ opacity }} srcs={slide.seasonHeroSrcs || []} src={slide.yatiFallback || YATI_PLACEHOLDERS[0]} alt={`${resolvedPlayerName || 'Player'} — ${slide.kind === 'draft' ? `drafted ${slide.draft?.draft_year}` : slide.year}`} />
            );
          }
          // Today: his current headshot, as the same trimmed cutout the
          // anchor slide uses (players/now-web, ~60 KB) at the height of
          // every other slide's figure - not the original JPG (often 2 MB)
          // stretched over the whole banner.
          if (slide.kind === 'today') {
            return (
              <SmartImage key={slide.id} className="zt-person zt-person-yati" style={{ opacity }} srcs={[apiCutoutUrl('now', photo), webCutoutUrl('now', photo), `${S3_BASE}/players/now-thumb/${encodeURIComponent(photo)}.webp`]} src={`${S3_BASE}/players/now/${encodeURIComponent(photo)}.jpg`} alt={`${resolvedPlayerName || 'Player'} today`} />
            );
          }
          if (slide.kind === 'lifeyear') {
            return (
              <SmartImage key={slide.id} className="zt-person zt-person-yati" style={{ opacity }} srcs={slide.seasonHeroSrcs || []} src={slide.yatiFallback || YATI_PLACEHOLDERS[0]} alt={`Age ${slide.age}`} />
            );
          }
          if (slide.kind === 'coachyear') {
            return (
              <SmartImage key={slide.id} className="zt-person zt-person-yati" style={{ opacity }} src={slide.yatiFallback || YATI_PLACEHOLDERS[0]} alt={`${resolvedPlayerName || 'Coach'} — ${slide.year}`} />
            );
          }
          if (slide.kind === 'future') {
            return (
              <SmartImage key={slide.id} className="zt-person zt-person-yati" style={{ opacity }} src={slide.yatiFallback || YATI_PLACEHOLDERS[0]} alt={`${slide.year} — story continues`} />
            );
          }
          return null;
        })}
      </div>

      <div
        className="zt-carousel"
        ref={trackRef}
        onScroll={isPreview ? undefined : handleScroll}
        onPointerDown={isPreview ? undefined : handlePointerDown}
        onPointerMove={isPreview ? undefined : handlePointerMove}
        onPointerUp={isPreview ? undefined : handlePointerUp}
        onPointerCancel={isPreview ? undefined : handlePointerUp}
      >
        {ready && model.slides.map((slide) => (
          <div key={slide.id} className={`zt-slide zt-${slide.kind}`} onClick={isPreview ? undefined : () => handleSlideClick(slide)} title={slide.title} data-year={slide.year} data-kind={slide.kind}>
            <span className="zt-copy">
              {slide.kind === 'anchor' && coachTenure && slide.coachOpening && (
                <>
                  <span className="zt-kick">Coach {resolvedPlayerName ? lastName(resolvedPlayerName) : ''} · {coachTenure.start}{coachTenure.end > coachTenure.start ? `–${coachTenure.retired ? coachTenure.end : 'present'}` : ''}</span>
                  <span className="zt-title">Every player who came through {hsName || 'the program'} {coachTenure.retired ? 'played' : 'plays'} for him.</span>
                  <span className="zt-bodycopy">{coachTenure.end - coachTenure.start + 1} seasons. Played for Coach {resolvedPlayerName ? lastName(resolvedPlayerName) : ''}? Share your memories of each year...</span>
                </>
              )}
              {slide.kind === 'anchor' && !slide.coachOpening && (
                <>
                  <span className="zt-kick">His hometown never stopped caring</span>
                  <span className="zt-title">When a baseball player&apos;s journey doesn&apos;t end at graduation, neither should his story.</span>
                  <span className="zt-bodycopy">Connect. Contribute. Remember {resolvedPlayerName ? firstName(resolvedPlayerName) : 'this player'}</span>
                </>
              )}
              {slide.kind === 'season' && (
                <>
                  <span className="zt-kick">{slide.year} · {slide.caption}</span>
                  <span className="zt-title">{slide.title}</span>
                  {slide.bigStats && slide.bigStats.length > 0 ? (
                    <div className="zt-bigstats">
                      {slide.bigStats.map((stat) => (
                        <div className="zt-bigstat" key={stat.label}>
                          <span className="zt-bigstat-label">{stat.label}</span>
                          <span className="zt-bigstat-value">{stat.value}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <span className="zt-bodycopy">{slide.headline}</span>
                  )}
                </>
              )}
              {slide.kind === 'hsyear' && (
                <>
                  <span className="zt-kick">{slide.year} · High School</span>
                  <span className="zt-title">{slide.title}</span>
                  <span className="zt-bodycopy">Class of {slide.year}</span>
                </>
              )}
              {slide.kind === 'draft' && slide.draft && (
                <>
                  <span className="zt-kick zt-drafted">
                    <span className="zt-pennant zt-pennant-inline" aria-hidden="true" />
                    {slide.draft.draft_year} · MLB Draft
                  </span>
                  <span className="zt-title">{slide.title}</span>
                  <span className="zt-bodycopy">
                    {[
                      slide.draft.draft_round ? `Round ${slide.draft.draft_round}` : '',
                      slide.draft.draft_overall_pick ? `#${slide.draft.draft_overall_pick} Overall` : '',
                      slide.draft.drafted_from ? `from ${slide.draft.drafted_from}` : '',
                    ].filter(Boolean).join(' · ')}
                  </span>
                </>
              )}
              {slide.kind === 'today' && (
                <>
                  <span className="zt-kick">{slide.year}</span>
                  <span className="zt-title">{resolvedPlayerName || ''}</span>
                </>
              )}
              {slide.kind === 'memoryyear' && (
                <>
                  <span className="zt-kick">{slide.year}</span>
                  <span className="zt-title">{slide.title}</span>
                </>
              )}
              {slide.kind === 'lifeyear' && (
                <>
                  <span className="zt-kick">{slide.isEarly ? 'Born' : `Age ${slide.age}`}</span>
                  {/* The birth-year screen is a plain headline statement,
                      not a life-lesson quote -- no curly quotes around it. */}
                  {slide.isEarly ? (
                    <span className="zt-title">{slide.title}</span>
                  ) : (
                    <span className="zt-title">&ldquo;{LIFE_YEAR_QUOTES[slide.age ?? 0]}&rdquo;</span>
                  )}
                </>
              )}
              {slide.kind === 'coachyear' && (() => {
                // Eyebrow: which season of his tenure. Headline: the season
                // itself, from the school's record. Then its memories.
                const copy = coachSeasonCopy(slide.year, hsName, teamSeasons[slide.year]);
                const memories = [
                  ...(storyIdsByYear[slide.year] || []),
                  ...(preview?.year === slide.year ? ['local-story-preview'] : []),
                ];
                return (
                  <>
                    <span className="zt-kick">{slide.title}{slide.finalSeason ? ' · Final Season' : ''}</span>
                    <span className="zt-title">{copy.headline}</span>
                    {copy.line ? <span className="zt-bodycopy">{copy.line}</span> : null}
                    <span className="zt-bodycopy">Were you on the {slide.year} team? Share a memory from this season.</span>

                  </>
                );
              })()}
              {slide.kind === 'future' && (
                <>
                  <span className="zt-kick">{slide.year}</span>
                  <span className="zt-title">{slide.title}</span>
                </>
              )}
              {slide.kind === 'upload' && (
                <>
                  {(slide.relationship || slide.contributorName) && (
                    <span className="zt-kick">{[slide.relationship, slide.contributorName].filter(Boolean).join(' · ')}</span>
                  )}
                  <span className="zt-title">{slide.title}</span>
                  {slide.caption ? <span className="zt-bodycopy">{slide.caption}</span> : null}
                  {!isPreview && <div className="zt-upload-actions">
                    <ReactionButton moment={slide} session={session} onToggled={handleReactionToggled} />
                    <button type="button" className="zt-comment-pill" onClick={(e) => { e.stopPropagation(); setOpenMomentId(slide.id); }}>
                      <i className="ri-chat-3-line" />
                      {(slide.comments || []).length}
                    </button>
                  </div>}
                </>
              )}
            </span>
          </div>
        ))}
      </div>

      {ready && model.slides.length > 1 && (
        <>
          <button type="button" className="zt-nav zt-nav-prev" onClick={isPreview ? undefined : goPrev} tabIndex={isPreview ? -1 : undefined} aria-disabled={isPreview || undefined} disabled={activeIndex === 0} aria-label="Previous">
            <i className="ri-arrow-left-s-line" />
          </button>
          <button type="button" className="zt-nav zt-nav-next" onClick={isPreview ? undefined : goNext} tabIndex={isPreview ? -1 : undefined} aria-disabled={isPreview || undefined} disabled={activeIndex === model.slides.length - 1} aria-label="Next">
            <i className="ri-arrow-right-s-line" />
          </button>
          {/* Closing boundary for the future screen above -- per direct
              feedback, adding that one screen really means two points on
              the timeline (each point marks a January 1st: the screen
              opens on futureYear's, and the timeline should visibly run
              through the following January 1st too), but the second point
              doesn't open a screen of its own -- plain span, not a button,
              and outside .zt-rail entirely so it doesn't need to fit into
              that div's own index-based tick spacing. */}
          {showRailBoundary && (
            <span className="zt-rail-tick zt-rail-tick-boundary" aria-hidden="true">
              <span className="zt-rail-tick-year">{String(model.futureYear + 1).slice(-2)}</span>
            </span>
          )}
          {/* With the closing point showing, the rail stops one tick-step short
              of it, so that point reads as one more January 1st (e.g. 28 after
              27) instead of landing on the last tick. */}
          <div
            className={`zt-rail${monthRailYear ? ' zt-rail-months' : ''}${showRailBoundary ? ' zt-rail-has-boundary' : ''}`}
            ref={railRef}
            style={showRailBoundary ? ({ '--zt-steps': model.slides.length - 1 } as CSSProperties) : undefined}
          >
            <span className="zt-rail-track" aria-hidden="true" />
            {monthRailYear ? (
              <>
                {/* Month mode is the memory drill-down. Photos above each
                    dated month are the buttons that open StoryViewer. */}
                <span className="zt-rail-monthyear">{monthRailYear}</span>
                {RAIL_MONTHS.map((label, m) => {
                  const stories = storiesByMonth[monthRailYear]?.[m + 1] || [];
                  const selected = Boolean(preview && monthRailYear === preview.year && m + 1 === preview.month);
                  return (
                    <span key={label} className={`zt-rail-month${stories.length ? ' has-story' : ''}${selected ? ' is-preview-selected' : ''}`} style={{ left: `calc(${RAIL_MONTH_START}px + (100% - ${RAIL_MONTH_START}px) * ${m / 12})` }} data-month={m + 1} data-preview-month={selected ? 'true' : undefined} aria-current={selected ? 'date' : undefined}>
                      <span className="zt-rail-month-label" aria-hidden="true">{label}</span>
                      {monthRailDraft && m === draftMonthIndex(monthRailYear) && (
                        <span className="zt-pennant" role="img" aria-label={draftLine(monthRailDraft)} title={draftLine(monthRailDraft)} />
                      )}
                      {stories.length > 0 && (isPreview ? (
                        <span className="zt-rail-month-memory" role="img" aria-label={`${selected ? 'Your photo' : `${stories.length} ${stories.length === 1 ? 'story' : 'stories'}`} in ${label} ${monthRailYear}`}>
                          {stories[0].image ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={stories[0].image} alt="" loading="lazy" decoding="async" />
                          ) : <span className="zt-rail-star" aria-hidden="true">★</span>}
                          {stories.length > 1 && <span className="zt-rail-story-count">{stories.length}</span>}
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="zt-rail-month-memory"
                          onClick={() => openTimelineStory(stories[0].id)}
                          aria-label={`Open ${stories.length} ${stories.length === 1 ? 'story' : 'stories'} from ${label} ${monthRailYear}`}
                          title={`${label} ${monthRailYear}: open memory`}
                        >
                          {stories[0].image ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={stories[0].image} alt="" loading="lazy" decoding="async" />
                          ) : <span className="zt-rail-star" aria-hidden="true">★</span>}
                          {stories.length > 1 && <span className="zt-rail-story-count">{stories.length}</span>}
                        </button>
                      ))}
                    </span>
                  );
                })}
              </>
            ) : (
            <>
            {/* Every year-rail slide keeps the season/team logos visible.
                The rail is persistent navigation, so its visual history should
                not disappear just because the user has left the opening
                graduation slide. Blank when a season has no team logo.
                Painted before the ticks so the ticks and year chip sit on top. */}
            {model.slides.map((slide, i) => (
              slide.kind === 'season' && slide.teamLogoSrcs?.length ? (
                <span
                  key={`dash-${slide.id}`}
                  className="zt-rail-dash-logo"
                  // Keep the logo centered on its actual season tick. A rail
                  // with only a few seasons used to make this an enormous
                  // percentage-width square that covered the player photo.
                  style={{ left: `${(i / Math.max(1, model.slides.length - 1)) * 100}%`, width: `min(20px, ${100 / Math.max(1, model.slides.length - 1)}%)` }}
                  aria-hidden="true"
                >
                  <SmartImage srcs={slide.teamLogoSrcs} alt="" />
                </span>
              ) : null
            ))}
            {model.slides.map((slide, i) => (
              <button
                type="button"
                key={slide.id}
                className={`zt-rail-tick${i === activeIndex ? ' active' : ''}${storyIdsByYear[slide.year]?.length ? ' has-memory' : ''}`}
                style={{ left: `${(i / Math.max(1, model.slides.length - 1)) * 100}%` }}
                onClick={() => navigateToIndex(i)}
                aria-label={`Slide ${i + 1}: ${slide.year}${slide.draft ? ` · ${draftLine(slide.draft)}` : ''}`}
              >
                {slide.kind !== 'anchor' && <span className="zt-rail-tick-year" aria-hidden="true">{String(slide.year).slice(-2)}</span>}
                {slide.kind === 'draft' && <span className="zt-pennant" aria-hidden="true" />}
              </button>
            ))}
            {/* YEARS mode shows only discovery stars, including for
                inactive years. Stars navigate to that year in MONTHS mode
                and filter its feed; only month thumbnails open memories. */}
            {!isPreview && model.slides.map((slide, index) => {
              if (model.slides.findIndex((candidate) => candidate.year === slide.year) !== index) return null;
              const ids = storyIdsByYear[slide.year] || [];
              if (!ids.length) return null;
              return (
                <button
                  key={`memory-${slide.year}`}
                  type="button"
                  className="zt-rail-year-memory"
                  style={{ left: `clamp(14px, ${(index / Math.max(1, model.slides.length - 1)) * 100}%, calc(100% - 14px))` }}
                  onClick={() => selectMemoryYear(slide.year, index)}
                  aria-label={`Explore ${ids.length} ${ids.length === 1 ? 'story' : 'stories'} from ${slide.year}: open this year and show months`}
                  title={`${slide.year}: ${ids.length} timeline ${ids.length === 1 ? 'memory' : 'memories'} — explore months`}
                >
                  <span className="zt-rail-star" aria-hidden="true">★</span>
                  {ids.length > 1 && <span className="zt-rail-story-count">{ids.length}</span>}
                </button>
              );
            })}
            <span
              className="zt-rail-year"
              style={{ left: `${railProgress * 100}%` }}
              role="slider"
              aria-label="Scrub the timeline"
              aria-valuemin={0}
              aria-valuemax={Math.max(0, model.slides.length - 1)}
              aria-valuenow={activeIndex}
              aria-valuetext={String(model.slides[activeIndex]?.year ?? '')}
              tabIndex={0}
              onPointerDown={handleRailYearPointerDown}
              onPointerMove={handleRailYearPointerMove}
              onPointerUp={handleRailYearPointerUp}
              onPointerCancel={handleRailYearPointerUp}
            >
              {model.slides[activeIndex]?.year ?? ''}
            </span>
            </>
            )}
          </div>
        </>
      )}

      {!isPreview && timelineOpenStoryId && (() => {
        const selectedStory = timelineStories.find((story) => story.id === timelineOpenStoryId);
        return selectedStory ? (
          <StoryViewer
            key={selectedStory.id}
            story={selectedStory}
            playerId={playerId}
            onClose={() => setTimelineOpenStoryId(null)}
            onChange={(updated) => {
              setTimelineStories((stories) => stories.map((story) => story.id === updated.id ? updated : story));
              window.dispatchEvent(new Event('yat:story-comment-photos'));
            }}
            onDeleted={(id) => {
              setTimelineStories((stories) => stories.filter((story) => story.id !== id));
              setTimelineOpenStoryId(null);
              window.dispatchEvent(new Event('yat:story-posted'));
            }}
          />
        ) : null;
      })()}

      <style jsx>{`
        /* Same left edge row 1's hamburger/logo sit at (.yat-topbar:
           padding:1px 10px 0, flat, never capped at any width). A prior
           version of this matched row 2's crest instead (.yat-schoolrow:
           max-width:1400px, centered) -- that drifted noticeably rightward
           of row 1 on any screen wider than ~1400px, per direct feedback
           on a genuinely wide desktop. Row 1's own inset never grows past
           10px regardless of viewport, so this doesn't either. Declared
           once here so every left-column element below (CTA/identity
           block, Polaroid) reads off the same value instead of drifting
           independently. */
        /* --hero-copy-left/--hero-rail-left freeze the headline column and
           the rail's own left edge at their exact 1400px-wide pixel value
           (the site's general "designed width" cap used everywhere else,
           e.g. .yat-schoolrow) once the viewport grows past that point,
           instead of letting them keep drifting right as a flat percentage
           forever. Below 1400px, min() just picks the percentage -- today's
           existing behavior, unchanged. Above it, the whole hero cluster
           (cutout, headline, "now" thumbnail -- everything that reads left
           off these two variables) stays a fixed, correlated group instead
           of stretching or resizing on a wide screen; only .zt-rail, which
           reads its LEFT from --hero-rail-left but keeps its own
           already-fixed right:60px unchanged, actually grows -- its right
           edge is still tied to the true edge of the screen. Per direct
           feedback: elements shouldn't distort or drift apart on a wide
           screen, only the rail should visibly expand. */
        .zt-shell-images { position:relative; height:100%; min-height:100%; overflow:hidden; color:#fff; background:transparent; --x-logo-left:10px; --hero-copy-left:min(34%, 476px); --hero-rail-left:min(40%, 560px); }

        /* The hero visuals and the scrolling copy track are two entirely
           separate layers: the visual stack never moves horizontally, it
           only dissolves between slides (opacity set inline, from
           scrollProgress, one slide fully out before the next fades in --
           see the opacity formula above); the copy track is a plain native
           horizontally-scrollable strip underneath it, free scroll matching
           the corporate site's real timeline mechanism
           (layered-story-strip.js) -- scroll-snap explicitly off, mouse
           drag via pointer events since browsers don't drag-scroll for
           mice, touch/trackpad get native scrolling for free. */
        .zt-visual-stack { position:absolute; z-index:1; inset:0; overflow:hidden; pointer-events:none; }
        .zt-visual { position:absolute; inset:0; overflow:hidden; background:transparent; }
        .zt-visual-gradient { position:absolute; z-index:2; inset:0; pointer-events:none; background:linear-gradient(90deg,rgba(0,0,0,.05) 0%,rgba(0,0,0,.12) 20%,rgba(4,5,6,.82) 43%,rgba(4,5,6,.97) 72%,#040506 100%),linear-gradient(180deg,rgba(0,0,0,.12),transparent 55%,rgba(0,0,0,.48)); }

        /* Sits below .zt-carousel (z-index:5, the headline text) but above
           .zt-visual-stack (z-index:1) -- see the JSX comment above
           .zt-person-stack for why this is a separate layer from
           .zt-visual-stack instead of just raising that whole stack. */
        .zt-person-stack { position:absolute; z-index:4; inset:0; overflow:hidden; pointer-events:none; }
        .zt-person-stack :global(.zt-story-link) { pointer-events:auto; cursor:pointer; }

        /* z-index:5, not 2 -- .zt-copy's own z-index:6 (further down) is
           scoped INSIDE this stacking context (position:relative + z-index
           both set here create one), so it was never actually being
           compared against .zt-person-stack's z-index:4 at the outer
           level; what mattered there was this element's own z-index vs
           4, and 2 lost. That's why the mascot/cutout painted over the
           headline text despite .zt-copy's higher number -- per direct
           feedback, with a live example (the mascot's cap cutting into
           the quote text). Raised above .zt-person-stack so the headline
           wins the comparison that actually happens, at every slide kind. */
        .zt-carousel { position:relative; z-index:5; height:100%; width:100%; display:flex; overflow-x:auto; overflow-y:hidden; scroll-snap-type:none; scrollbar-width:none; cursor:grab; overscroll-behavior-x:contain; touch-action:pan-x; }
        .zt-carousel:active { cursor:grabbing; }
        .zt-carousel::-webkit-scrollbar { display:none; }
        .zt-slide { position:relative; flex:0 0 100%; width:100%; min-width:100%; height:100%; overflow:hidden; cursor:default; background:transparent; }
        .zt-slide.zt-upload { cursor:pointer; }

        /* -- team logo: its own big plain layer on the right, bleeding off
           the edge of the frame -- matching the real corporate hero, where
           the ghosted crest is only partly visible, clipped by the frame's
           right edge, not fully contained inside it. */
        .zt-logo-layer { position:absolute; z-index:3; top:4%; bottom:4%; right:-14%; width:56%; display:flex; align-items:center; justify-content:center; opacity:.20; pointer-events:none; }
        .zt-logo-layer :global(img) { width:100%; height:100%; object-fit:contain; }

        /* Moved in from the very edge, closer to the headline, so it sits
           inside the background photo's own swoosh curve instead of off
           to the side of it. */
        /* Every hero image (real cutout, YaTi placeholder, cover photo)
           shares this exact position/size -- per direct feedback, the
           player/YaTi image must land in the same spot on every slide,
           not just the anchor. .zt-person-yati carries no positional
           overrides of its own anymore; it's the same box as .zt-person. */
        /* height/bottom are deliberately balanced so ALL of the box's
           excess-over-100%-height bleeds off the BOTTOM (feet), never the
           top: box top = bottom-offset + height, and that must not exceed
           100% or the top of the image is pushed above this container's
           edge -- clipped by .zt-shell-images' overflow:hidden, which is
           exactly how "make the cutout bigger" previously turned into a
           cropped-off head (118% height with -6% bottom put the top 12%
           above the frame). 104% height with -4% bottom lands the top
           exactly at 100% (box top = -4% + 104% = 100%): a little bigger
           than a plain 100%/0 box, zero risk of cropping the head. */
        /* left is computed, not a flat percentage: box-left = (.zt-copy's
           own left, 34%) minus an 8px gap minus this box's own width, so
           the box's RIGHT edge always lands exactly 8px short of the
           headline regardless of viewport width. Flat left:8%/14% values
           (tried first) only controlled the box's LEFT edge -- since this
           photo is much narrower than its box and object-fit:contain
           scales it by height, most of each box's right portion was
           actually empty transparent margin invisible to the eye, which
           is why nudging left a few points barely moved the VISIBLE photo
           at all. object-position is right-bottom (not left-bottom) so
           the visible pixels hug this exact computed right edge directly,
           however wide or narrow any given player's cutout happens to be,
           per direct feedback that it still wasn't close enough to the
           headline. */
        .zt-person-stack :global(.zt-person) { position:absolute; left:calc(var(--hero-copy-left) - 8px - clamp(150px,18cqw,252px)); bottom:-4%; width:clamp(150px,18cqw,252px); height:104%; max-width:none; object-fit:contain; object-position:right bottom; filter:drop-shadow(0 14px 22px rgba(0,0,0,.44)); }
        /* If background removal is unavailable, SmartImage loads the original
           season JPG next. Give that full photo a frame ending just before
           the copy column, and let object-fit:contain preserve either chosen
           5x7 or 7x5 crop instead of squeezing it into the cutout box. */
        .zt-person-stack :global(.zt-person-yati[data-fallback="true"][src*="/players/season-photos/"]) { left:0; bottom:0; width:calc(var(--hero-copy-left) - 8px); height:100%; max-width:none; object-fit:contain; object-position:right bottom; filter:none; }
        /* A fan photo standing in for the YaTi cartoon: same spot, but a
           whole photo (not a cutout), so it sits above the rail instead of
           running off the bottom. Several photos crossfade (see heroTick). */
        .zt-story-hero { position:absolute; inset:0; }
        .zt-person-stack :global(.zt-person.zt-person-story) { transform-origin:left bottom; transition:transform .9s cubic-bezier(.2,.8,.2,1), opacity .9s ease, filter .9s ease; }
        /* A cutout (.zt-story-cut) keeps the plain .zt-person placement - the
           YaTi cartoon's: bottom pinned to the bottom of the slide, full
           height. A whole photo (no cutout yet) sits above the rail instead. */
        /* Keep complete published memory above gold rail (desktop rail at 20px).
           Annual hero cutouts deliberately occupy a different layer. */
        .zt-person-stack :global(.zt-person.zt-timeline-memory) {
          bottom:34px !important; height:calc(100% - 42px) !important;
          object-fit:contain; object-position:right bottom;
          filter:drop-shadow(0 3px 8px rgba(0,0,0,.5));
        }
         .zt-person-stack :global(.zt-person.zt-annual-hero) { bottom:-4% !important; height:104% !important; width:800px; left:calc(var(--hero-copy-left) - 8px - 800px); object-fit:contain; object-position:right bottom; }
        /* The line of waiting photos: each one slot further right, smaller
           and faded way back, behind the quote (this layer sits under the
           headline's). */
        .zt-person-stack :global(.zt-story-queued) { transform:translateX(calc(var(--slot) * 104%)) scale(.84); opacity:.2; filter:grayscale(.35) drop-shadow(0 10px 18px rgba(0,0,0,.4)); }
        .zt-person-stack :global(.zt-story-entering) { animation:zt-story-enter .9s ease both; }
        .zt-person-stack :global(.zt-story-leaving) { animation:zt-story-leave .9s cubic-bezier(.2,.8,.2,1) forwards; }
        @keyframes zt-story-enter { from { opacity:0; } to { opacity:.2; } }
        @keyframes zt-story-leave { from { transform:translateX(0); opacity:1; } to { transform:translateX(-60%); opacity:0; } }
        /* Behind a year with fan photos: its photos as a dark montage. */
        .zt-visual :global(.zt-story-montage) { position:absolute; z-index:0; inset:0; display:grid; grid-auto-flow:column; grid-auto-columns:1fr; overflow:hidden; pointer-events:none; }
        .zt-visual :global(.zt-story-montage img) { width:100%; height:100%; object-fit:cover; display:block; filter:brightness(.34) saturate(.8); }
        .zt-visual :global(.zt-story-montage-single img) { transform:scale(1.15); filter:blur(14px) brightness(.38) saturate(.85); }
        @media (prefers-reduced-motion: reduce) {
          .zt-person-stack :global(.zt-person.zt-person-story) { transition:none; }
          .zt-person-stack :global(.zt-story-entering), .zt-person-stack :global(.zt-story-leaving) { animation:none; }
          .zt-person-stack :global(.zt-story-leaving) { display:none; }
        }
        /* Anchor slide, per direct feedback: the HS cutout (.zt-person-
           then, below) is the big image; the pro image -- a back-cutout
           action photo, or the headshot cutout when there's no back photo
           (via SmartImage's srcs-then-src fallback) -- comes about halfway
           up it (55% of the row), a little to the right and in front of
           it (rendered after it, same z-index). Chosen by direct
           comparison of the previews: an action shot's RIGHT edge (the
           player's own right edge -- /api/cutout trims it, after fading
           out a card-back photo's left third) is pinned 34px before the
           headline column's left edge, and it grows leftward over the HS
           cutout (object-position:right bottom in a box that ends
           there). The headshot fallback's own rule below puts it flush on
           that line instead. Standardized by HEIGHT:
           the box is deliberately much wider than any image needs, so
           object-fit:contain is always height-limited and every player's
           pro image (trimmed by /api/cutout) renders the same height
           whatever its shape -- a width cap had been shrinking wide
           action shots (e.g. a diving play) to half the height of a
           chest-up one. Feet on the timeline: bottom:20px is .zt-rail's
           line (bottom:14px + half its 12px height). NOT the fan-upload
           thumbnail size -- that's a separate thing. Renders nothing (see
           SmartImage) if a player has neither cutout yet. */
        .zt-person-stack :global(.zt-person-now) { position:absolute; left:calc(var(--hero-copy-left) - 34px - 800px); width:800px; bottom:20px; height:55%; object-position:right bottom; }
        /* Only the smaller foreground BACK-card action cutout gets an
           upper-edge dissolve. Many card photos are cropped mid-head; fade
           that hard top boundary into the stadium. Don't fade clean fallback
           headshots, don't resize/move the HS/then cutout, and don't touch
           any season, story, or photo uploads. */
        .zt-person-stack :global(.zt-person-now:not([data-fallback="true"])) {
          -webkit-mask-image:linear-gradient(to bottom,transparent 0%,rgba(0,0,0,.72) 9%,#000 20%,#000 100%);
          mask-image:linear-gradient(to bottom,transparent 0%,rgba(0,0,0,.72) 9%,#000 20%,#000 100%);
        }
        /* Headshot fallback (no flip-card-back photo, so SmartImage fell
           back to the headshot cutout -- data-fallback="true"): per direct
           feedback, flush against the vertical line the headline column
           is left-justified to -- its right edge sits exactly on that
           line, never past it into the text. */
        .zt-person-stack :global(.zt-person-now[data-fallback="true"]) { left:calc(var(--hero-copy-left) - 800px); }
        /* The HS cutout's own box: wider than the shared .zt-person box
           (season slides keep that one) so a wide pitching/throwing pose
           isn't width-limited, same right edge (8px left of the headline
           column). Its image comes through /api/cutout, which trims the
           transparent border, so the figure itself -- not empty canvas --
           fills the full row height. */
        .zt-person-stack :global(.zt-person-then) { left:calc(var(--hero-copy-left) - 8px - clamp(200px,22cqw,300px)); width:clamp(200px,22cqw,300px); }
        .zt-visual :global(.zt-person-cover) { position:absolute; z-index:4; left:0; bottom:0; width:100%; height:100%; max-width:none; object-fit:cover; object-position:center top; }

        /* Top-left CTA/identity block, separate from the marketing
           kicker/headline column on the right (which never runs into it
           -- the headline sits in its own right-hand column, not
           stacked above this). Lives on .zt-hero-bleed (see the JSX
           above), not inside the per-slide visual, so it's :global() for
           the same reason the rest of that layer is: it's a sibling of
           <section>, not its descendant, so styled-jsx's scope hash
           never attaches to it. */
        /* top is nearly 0 on purpose: row 2's own 3-line text block (school
           location/name/breadcrumb) ends right where row 3 begins, no gap
           between them by page layout, so pinning this flush to row 3's
           own top edge is what makes the CTA line read as a 4th line of
           that same grouping instead of a separate block floating lower
           in the frame. */
        /* top:14px, not 2px -- matches .zt-copy's own top:0 + padding-
           top:14px exactly (both are 100%-width/height children of
           .zt-shell-images with no offset of their own, so their "top"
           values are the same coordinate), landing .zt-persist-name on
           the same plane as .zt-kick over in the headline column. */
        /* z-index:3, not 8 -- below .zt-person-stack's 4 (the hero cutout),
           on purpose. This block's own position no longer overlaps the
           cutout in the normal case (fixed in earlier passes), so this
           has no visible effect there; it only matters for the rare long
           name/team/org that now runs past its box instead of getting
           ellipsis-truncated (see .zt-persist-id below) -- in that one
           case, the hero image should win and paint over the overflow
           tail, per direct feedback, rather than the text sitting on top
           of the photo. Still above .zt-carousel (z-index:2) and
           .zt-visual-stack (z-index:1), so it stays above the background
           layers exactly as before. */
        /* top:4px, not 14px -- per direct feedback, this block should sit
           higher, closer to row 2's school name/alumni-page text right
           above it, rather than sharing .zt-copy's own top:14px plane
           (see that comment above); the two blocks are no longer meant to
           land on the same line. */
        .zt-moment-cta { position:absolute; z-index:3; left:var(--x-logo-left); top:4px; pointer-events:none; }
        /* gap:1px, not 2px -- these lines read as one dense block cut
           straight from the flip card's back, not loosely spaced. */
        /* No max-width here anymore -- per direct feedback, this block
           shouldn't clip/ellipsis a long name/team/org at all. Each line
           below keeps white-space:nowrap (never wraps to a second line)
           but drops overflow:hidden/text-overflow:ellipsis, so a line
           that's too long to fit just renders past this box's natural
           width instead of getting truncated. .zt-moment-cta's lowered
           z-index (see above) is what makes that overflow land behind the
           hero cutout instead of on top of it. */
        .zt-persist-id { display:flex; flex-direction:column; gap:1px; }
        .zt-persist-name { display:block; color:#fff; font-family:Oswald,sans-serif; font-weight:800; font-size:clamp(14px,2.4cqw,22px); line-height:1; letter-spacing:.04em; text-transform:uppercase; white-space:nowrap; }
        /* All four metadata lines at the same (lighter) weight -- team
           and status were 600 while org and B-T-H-W were already 400,
           reading as inconsistently bold; leveled to 400 throughout per
           direct feedback that the block shouldn't be this heavy. */
        .zt-persist-team { display:block; color:#f7f7f5; font-family:Oswald,sans-serif; font-weight:400; font-size:clamp(9px,1.3cqw,11.5px); line-height:1.15; letter-spacing:.02em; text-transform:uppercase; white-space:nowrap; }
        .zt-persist-org { display:block; color:#aeb2b6; font-family:Oswald,sans-serif; font-weight:400; font-size:clamp(8px,1.05cqw,9.5px); line-height:1.15; text-transform:uppercase; white-space:nowrap; }
        .zt-persist-status { display:block; color:${TIMELINE_ACCENT}; font-family:Oswald,sans-serif; font-weight:400; font-size:clamp(7.5px,1cqw,9px); line-height:1.15; letter-spacing:.06em; text-transform:uppercase; white-space:nowrap; }
        .zt-persist-bthw { display:block; color:#aeb2b6; font-family:Oswald,sans-serif; font-weight:400; font-size:clamp(7px,.95cqw,8.5px); line-height:1.15; letter-spacing:.04em; text-transform:uppercase; white-space:nowrap; }
        /* Class Of, moved here from the Polaroid's own bottom border --
           gold like .zt-persist-status, since it's now read as part of
           this identity block rather than a caption written on a photo. */
        .zt-persist-classof { display:block; color:${TIMELINE_ACCENT}; font-family:Oswald,sans-serif; font-weight:400; font-size:clamp(7px,.95cqw,8.5px); line-height:1.15; letter-spacing:.06em; text-transform:uppercase; white-space:nowrap; }
        .zt-rail-mode-toggle { position:absolute; z-index:8; left:12px; bottom:49px; display:inline-flex; align-items:center; padding:2px; border:1px solid rgba(255,255,255,.24); border-radius:4px; background:rgba(6,7,8,.62); backdrop-filter:blur(8px); box-shadow:0 5px 14px rgba(0,0,0,.22); }
        .zt-rail-mode-toggle button { appearance:none; border:0; border-radius:3px; background:transparent; color:rgba(255,255,255,.58); padding:4px 8px; font:700 8px/1 Oswald,sans-serif; letter-spacing:.08em; text-transform:uppercase; cursor:pointer; }
        .zt-rail-mode-toggle button.is-on { background:rgba(160,160,160,.18); color:#fff; box-shadow:none; }
        /* Starts past the photo, closer to the ghosted logo's left edge
           (the logo is faint enough that text stays legible over it) --
           matching the real corporate hero's proportions: kicker/headline/
           bodycopy stacked and vertically centered in the space above the
           bottom chrome bar. Font declarations are split into separate
           properties instead of the "font:" shorthand: the shorthand's
           own commas (font-family list) and slash (size/line-height)
           combined with clamp()'s internal commas was silently dropping
           the whole declaration in production, which is why this text
           was invisible there. */
        /* max-width:854px (100% - 34% - 5% at the 1400px freeze point)
           caps this column's own width alongside --hero-copy-left freezing
           its left edge -- together they keep the headline column a fixed
           block past 1400px instead of stretching wider on an ultra-wide
           screen. Below 1400px this has no effect; the existing left%/
           right% math already produces a narrower box there. */
        .zt-copy { position:absolute; z-index:6; left:var(--hero-copy-left); right:5%; max-width:854px; top:0; bottom:22px; display:flex; flex-direction:column; justify-content:flex-start; padding-top:9px; background:transparent; }
        .zt-kick, .zt-title, .zt-bodycopy { min-width:0; }
        /* font-weight:400, matching the (now-leveled) metadata block --
           was 600, reading as too blocky/heavy next to it, per direct
           feedback. */
        .zt-kick { display:block; margin:0 0 5px; color:${TIMELINE_ACCENT}; font-family:Oswald,sans-serif; font-weight:400; font-size:10px; line-height:1.2; letter-spacing:.13em; text-transform:uppercase; }
        .zt-title { display:block; width:100%; margin:0 0 4px; font-family:Oswald,sans-serif; font-weight:700; font-size:20px; line-height:1.08; letter-spacing:.005em; text-transform:uppercase; color:#f7f7f5; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
        /* .zt-season added alongside anchor/lifeyear here -- same class of
           gap as the .zt-copy positioning fix a pass ago: left out of a
           shared rule, fell back to the base .zt-title's nowrap+ellipsis
           instead. The italic + white-space:pre-line life-year used to
           carry on top of this (a separate, more specific rule) is
           removed entirely, not just moved -- per direct feedback, quotes
           should use the exact same font/treatment as the anchor's
           headline, not their own italic style, and pre-line was forcing
           a source-text line break to render literally instead of letting
           the sentence just flow and wrap naturally. */
        .zt-anchor .zt-title, .zt-hsyear .zt-title, .zt-season .zt-title, .zt-lifeyear .zt-title, .zt-coachyear .zt-title, .zt-future .zt-title, .zt-draft .zt-title, .zt-memoryyear .zt-title { white-space:normal; overflow-wrap:anywhere; }
        /* Thin black outline around every headline, per direct feedback --
           same 8-direction text-shadow technique as .zt-polaroid-caption,
           at 1px instead of 1.5px. */
        .zt-title { text-shadow:-1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000, 0 -1px 0 #000, 0 1px 0 #000, -1px 0 0 #000, 1px 0 0 #000; }
        /* text-shadow added -- the anchor's own mobile column (see its
           620px rule below) can run this line right into the "then/now"
           cutout image beside it; a dark shadow keeps it legible against
           the photo instead of just the plain background it was designed
           against. */
        .zt-bodycopy { display:block; width:100%; margin:0; color:#aeb2b6; font-family:var(--yat-font-ui,"Archivo","Helvetica Neue",Arial,sans-serif); font-weight:500; font-size:13px; line-height:1.42; letter-spacing:-.01em; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; text-shadow:0 1px 3px rgba(0,0,0,.85), 0 0 6px rgba(0,0,0,.6); }
        /* The season's 4 headline numbers, big and plain -- no card/tile
           background, border or shadow, per direct feedback ("it doesn't
           need to be a graphic"). Just enlarged label+number pairs in a
           row under the heading. */
        .zt-bigstats { display:flex; flex-wrap:wrap; column-gap:clamp(10px,2.2cqw,20px); row-gap:4px; margin-top:2px; }
        .zt-bigstat { display:flex; flex-direction:column; gap:1px; }
        .zt-bigstat-label { color:#aeb2b6; font-family:Oswald,sans-serif; font-weight:600; font-size:clamp(7px,.9cqw,8.5px); letter-spacing:.08em; text-transform:uppercase; }
        .zt-bigstat-value { color:#f7f7f5; font-family:"Bebas Neue",Oswald,sans-serif; font-weight:700; font-size:clamp(17px,3.2cqw,25px); line-height:1; }
        /* Keep the personalized anchor tagline on the SAME line and vertical
           position as the previous subtitle. Its smaller phone size and
           wider, left-shifted copy box make the full name fit. */
        .zt-anchor .zt-bodycopy { white-space:nowrap; overflow:visible; text-overflow:clip; }
        .zt-lifeyear .zt-bodycopy, .zt-coachyear .zt-bodycopy { white-space:normal; overflow-wrap:anywhere; }
        /* Life-year slides now always carry a YaTi placeholder image (see
           .zt-person-stack's 'lifeyear' case), same as a season slide with
           no real cutout yet -- so the copy column no longer needs the
           extra width a true photo-less slide used to get; it uses the
           same left/right column as every other slide kind. */

        .zt-upload-actions { display:flex; gap:6px; margin-top:6px; }
        .zt-yatzaboy { display:flex; align-items:center; gap:4px; height:24px; padding:0 9px; border:0; border-radius:6px; background:rgba(0,0,0,.35); color:${TIMELINE_YELLOW}; font:800 8px/1 Oswald,sans-serif; letter-spacing:.05em; cursor:pointer; }
        .zt-yatzaboy.active { background:#d0d0d0; color:#111; }
        .zt-yatzaboy b { font-size:9px; }
        .zt-comment-pill { display:flex; align-items:center; gap:4px; height:24px; padding:0 8px; border:1px solid rgba(255,255,255,.3); border-radius:999px; background:rgba(0,0,0,.35); color:#fff; font:700 9px/1 Oswald,sans-serif; cursor:pointer; }

        /* -- bottom chrome: a continuous progress rail plus a pair of
           square prev/next buttons at the bottom-right, matching the real
           corporate hero's bottom bar, not round dots and mid-edge
           circular arrows. .zt-visual-baseline -- a separate full-bleed
           gold glow line that used to sit right under this rail -- is
           gone entirely now, not just restyled: once the rail itself
           moved down close to the frame's own bottom edge, the two gold
           lines sat close enough together to visually compete, per direct
           feedback ("my eye wants to look at it... it needs to go").
           The rail reads as ONE continuous line rather than a row of
           separate hash marks: the whole track is gold (his career, dot
           to dot, not just a stretch of it -- see .zt-rail-track below),
           per-slide stops are thin ticks embedded in that same line
           instead of standalone bars, and the current stop is called out
           by breaking the line and setting the year directly into that
           gap -- an opaque year chip painted over both the fill and the
           track -- rather than lighting a mark up
           gold. */
        /* Arrows float midway INSIDE the career slide, separate from the
           timeline rail. Never position them on the rail in mobile CSS. */
        .zt-nav { position:absolute; z-index:7; top:50%; bottom:auto; transform:translateY(-50%); width:50px; height:52px; border:0; border-radius:0; background:transparent; color:rgba(255,255,255,.38); display:grid; place-items:center; cursor:pointer; font-size:38px; text-shadow:0 1px 5px rgba(0,0,0,.65); }
        .zt-nav:hover, .zt-nav:focus-visible { color:rgba(255,255,255,.9); }
        .zt-nav:disabled { opacity:.22; cursor:default; }
        /* Edge placement stays symmetric; navigation is no longer part
           of the bottom-year-rail control group. */
        .zt-nav-prev { left:6px; right:auto; }
        .zt-nav-next { right:6px; }
        /* bottom raised to 20px (was 4px) -- per direct feedback, moving
           the per-tick year labels to sit below each dot (see
           .zt-rail-tick-year below) meant they were landing right at, and
           getting clipped by, this frame's own bottom edge; raising the
           whole rail (ticks, labels, and all) clears that. left/right
           now clear the prev/next arrows individually (6px inset + 20px
           width + 8px gap = 34px each side) now that they sit at opposite
           ends instead of both being clustered on the right. */
        /* right:44px, not the mirrored 34px -- the extra 10px makes room
           for .zt-rail-tick-boundary (see below) to sit clearly separated
           from both the last real tick and .zt-nav-next beside it, rather
           than crowding either. bottom:14px, not flush against the frame's
           own bottom edge -- per direct feedback, a little padding below
           the tick-year labels reads better than none at all. */
        .zt-rail { position:absolute; z-index:6; left:12px; right:12px; bottom:14px; height:12px; }
        /* Solid gold the whole way now, not gray-before/gold-after-grad-
           year (that two-tone .zt-rail-fill overlay is gone) -- per direct
           feedback: "I want it all yellow except for the little red
           dots." Keeps the glow the old scroll-driven fill used to carry,
           just applied to the full-width track instead of a partial one. */
        .zt-rail-track { position:absolute; left:0; right:0; top:50%; height:2.5px; transform:translateY(-50%); border-radius:1px; background:${TIMELINE_ACCENT}; box-shadow:none; }
        /* Every tick red now, not just the birth-year one -- per direct
           feedback. */
        /* 4px, not 6px -- per direct feedback, smaller dots. */
        .zt-rail-tick { position:absolute; top:50%; width:8px; height:8px; margin-left:-4px; transform:translateY(-50%); border:0; border-radius:50%; padding:0; background:#fff; cursor:pointer; }
        .zt-rail-tick.active { background:transparent; cursor:default; }
        /* The bare memory star replaces the regular white year dot. */
        .zt-rail-tick.has-memory { background:transparent; }
        /* Sits outside .zt-rail (see its own JSX comment), so top:50%/
           margin-left from the base rule above -- both relative to
           .zt-rail's own box -- are overridden here against the outer
           frame instead: bottom matches .zt-rail's own bottom+half its
           height, right sits in the gap between the rail's own right
           edge and .zt-nav-next beside it. Not a button, so no hover/
           active state to style. z-index above the rail's own 6 (its gold
           track runs under this dot) and above the hero layers, which
           otherwise painted over both the dot and its year. */
        .zt-rail-tick-boundary { z-index:7; top:auto; bottom:18px; left:auto; right:12px; margin-left:0; transform:none; cursor:default; }
        /* The rail ends one tick-step before that closing point (k steps
           of the rail plus this one share the 24px-inset width), and the
           gold track runs on through to it. */
        .zt-rail.zt-rail-has-boundary { right:calc(12px + (100% - 24px) / (var(--zt-steps) + 1)); }
        .zt-rail.zt-rail-has-boundary .zt-rail-track { right:calc(-100% / var(--zt-steps)); }
        /* Sits just below each tick's own dot now (was above it), per
           direct feedback. Hidden on the active tick itself so it doesn't
           double up with .zt-rail-year's own bigger, bold, draggable
           label. Deliberately tiny and abbreviated to the last two
           digits -- a full "2021" at every tick, on a rail with a full
           career's worth of seasons, would run into its neighbors; "21"
           reads fine at this size and this density. Hidden altogether on
           narrow phone widths (see the 620px media query) -- no room for
           a label at every tick once the rail itself is that
           compressed. */
        /* Month rail (see monthRailYear). */
        /* The only thing on the month rail that says which year it is, so
           it's bigger than the scrubber chip. */
        .zt-rail-monthyear { position:absolute; left:0; top:50%; transform:translateY(-50%); padding:0 8px; background:#040506; border-radius:4px; color:${TIMELINE_ACCENT}; font:700 17px/24px "Bebas Neue",Oswald,sans-serif; letter-spacing:.05em; white-space:nowrap; }
        .zt-rail-months .zt-rail-track { left:${RAIL_MONTH_START}px; }
        .zt-rail-month { position:absolute; top:50%; width:8px; height:8px; margin-left:-4px; transform:translateY(-50%); border-radius:50%; background:#fff; animation:zt-rail-in .25s ease both; }
        .zt-rail-month.has-story { width:8px; height:8px; margin-left:-4px; background:#fff; box-shadow:none; }
        .zt-rail-month-label { position:absolute; top:100%; left:50%; transform:translateX(-50%); margin-top:4px; color:rgba(255,255,255,.7); font:600 8px/1 Oswald,sans-serif; letter-spacing:.04em; white-space:nowrap; pointer-events:none; }
        .zt-rail-month.has-story .zt-rail-month-label { color:${TIMELINE_ACCENT}; }
        /* MONTHS only: a real, aspect-preserved photograph above its tick.
           No yellow square or circle. Full memory opens on click. */
        .zt-rail-month-memory {
          position:absolute; z-index:9; left:50%; bottom:calc(50% + 8px);
          transform:translateX(-50%); display:flex; align-items:flex-end;
          justify-content:center; width:max-content; height:max-content;
          max-width:none; padding:1px; border:0; border-radius:2px;
          background:rgba(0,0,0,.55); color:#ffd02f; cursor:pointer;
          filter:drop-shadow(0 2px 3px #000); overflow:visible;
        }
        .zt-rail-month-memory :global(img) {
          display:block; width:auto; height:26px; max-width:none; max-height:none;
          object-fit:contain; object-position:center bottom; background:transparent;
        }
        .zt-rail-month-memory:hover { filter:drop-shadow(0 2px 4px #000) brightness(1.18); }
        .zt-rail-star { font-size:18px; line-height:1; color:#ffd02f; -webkit-text-stroke:.55px #d83328; text-shadow:0 1px 2px #000; }
        .zt-rail-story-count { position:absolute; top:-5px; right:-8px; min-width:13px; height:13px; padding:0 3px; border-radius:7px; background:${TIMELINE_ACCENT}; color:#000; font:800 8px/13px Oswald,sans-serif; text-align:center; pointer-events:none; }
        /* YEARS only: a bare yellow star, no button circle, no thumbnail.
           Visible on all years containing published memories. */
        .zt-rail-year-memory {
          position:absolute; z-index:9; top:50%; transform:translate(-50%,-50%);
          width:26px; height:28px; display:grid; place-items:center;
          padding:0; border:0; border-radius:0; background:transparent;
          color:#ffd02f; box-shadow:none; cursor:pointer; overflow:visible;
        }
        .zt-rail-year-memory:hover { transform:translate(-50%,-50%) scale(1.16); }
        @media(max-width:620px) {
          .zt-rail-month-memory { max-width:none; bottom:calc(50% + 7px); }
          .zt-rail-month-memory :global(img) { height:18px; max-width:none; max-height:none; }
          .zt-rail-year-memory { width:20px; height:24px; }
          .zt-rail-year-memory .zt-rail-star { font-size:16px; }
        }

        @keyframes zt-rail-in { from { opacity:0; } to { opacity:1; } }
        /* A season's logo belongs to its year marker, never to the width
           of an entire time interval. Cap the square so a short career (or
           a coach with a few player seasons) can't paint giant logos over
           the player cutout. For dense careers, the inline min() shrinks
           logos with the distance between ticks to avoid collisions. */
        .zt-rail-dash-logo { position:absolute; bottom:calc(50% + 3px); transform:translateX(-50%); aspect-ratio:1 / 1; max-width:20px; max-height:20px; padding:0; box-sizing:border-box; display:flex; align-items:flex-end; justify-content:center; pointer-events:none; }
        .zt-rail-dash-logo :global(img) { display:block; width:100%; height:100%; object-fit:contain; object-position:center bottom; transform:none; filter:drop-shadow(0 2px 3px rgba(0,0,0,.6)); }
        @container career-timeline (max-width:620px) {
          .zt-rail-dash-logo { max-width:13px; max-height:13px; }
        }
        /* Draft pennant: a gold flag on a short pole, standing on the rail
           (above the tick, clear of the year chip) and inline on the slide. */
        .zt-pennant { position:absolute; left:50%; bottom:calc(100% + 8px); width:1px; height:13px; margin-left:-0.5px; background:${DRAFT_GOLD}; z-index:3; pointer-events:auto; }
        .zt-pennant::after { content:''; position:absolute; top:0; left:1px; border-top:4px solid transparent; border-bottom:4px solid transparent; border-left:9px solid ${DRAFT_GOLD}; filter:drop-shadow(0 1px 2px rgba(0,0,0,.5)); }
        .zt-rail-month .zt-pennant { bottom:calc(100% + 3px); }
        .zt-rail-month.has-story .zt-pennant { left:calc(50% + 14px); }
        .zt-pennant-inline { position:relative; left:auto; bottom:auto; display:inline-block; margin:0 12px 0 0; vertical-align:-2px; }
        .zt-drafted { display:block; margin:0 0 6px; color:${DRAFT_GOLD}; font:700 10px/1.2 Oswald,sans-serif; letter-spacing:.12em; text-transform:uppercase; }
        .zt-rail-tick-year { position:absolute; top:100%; left:50%; transform:translateX(-50%); margin-top:3px; color:rgba(255,255,255,.55); font:600 8px/1 Oswald,sans-serif; letter-spacing:.02em; white-space:nowrap; pointer-events:none; }
        .zt-rail-tick.active .zt-rail-tick-year { display:none; }
        .zt-rail-year { position:absolute; top:50%; transform:translate(-50%,-50%); padding:0 6px; background:#040506; border-radius:3px; color:${TIMELINE_ACCENT}; font:700 10px/18px "Bebas Neue",Oswald,sans-serif; letter-spacing:.04em; white-space:nowrap; cursor:grab; touch-action:none; }
        .zt-rail-year:active { cursor:grabbing; }

        /* Height stays entirely local to this component's own row3/row4 --
           the same two rules this file already had before this redesign,
           just a bigger number. Deliberately NOT touching --row3-h/--row4-h
           vars or .pp-funzone-outer (that's the FunZone panel below this
           component, out of scope for this pass). */
        :global(.yat-row3-shell:has(.yat-profile-career-strip)) { min-height:${ROW_H}px !important; height:${ROW_H}px !important; overflow:hidden !important; background:transparent !important; }
        :global(.yat-row3-shell:has(.yat-profile-career-strip) ~ .yat-row4-shell) { min-height:0 !important; height:0 !important; overflow:hidden !important; border:0 !important; padding:0 !important; }
        :global(.yat-profile-career-strip) { height:${ROW_H}px !important; min-height:${ROW_H}px !important; }

        /* Rows 1 & 2 get a plain marker class from SharedShell.tsx itself
           (isPlayerProfile is already known there) rather than a
           cross-sibling :has() selector guessed from in here -- that
           guess didn't reliably match on the real deployed page last
           time. This one fixed layer now spans rows 1+2+3 combined (not
           just 1+2) and row3's own background/visual/slide-surface are
           all transparent, so row3 is a window onto the *same* image
           instead of a second, independently-cropped copy of it -- two
           separate object-fit:cover crops of the same photo at different
           container heights don't line up, which was the visible seam
           right at the row2/row3 boundary before this.
           :global() here isn't optional: this div is a sibling of
           <section>, not its descendant, at the top level of the returned
           Fragment -- styled-jsx's scope hash didn't get attached to it
           (confirmed via computed style: position was landing as "static"
           instead of "fixed" because the scoped selector's compiled hash
           class never matched this element), so a plain scoped rule here
           silently matches nothing. */
        /* z-index is negative, not just "less than row3-shell's 60": this
           div is DOM-nested inside .yat-row3-shell (a sticky+z-index
           element, so a stacking context of its own), and position:fixed
           only escapes its CONTAINING BLOCK, not its STACKING CONTEXT --
           its z-index is still compared against its local siblings inside
           row3-shell (like .zt-shell-images, z-index:auto), not against
           row1/row2 directly. A positive value here painted this layer
           ABOVE .zt-shell-images's entire contents once the two started
           spatially overlapping (once this layer grew tall enough to
           reach into row3's own area) -- hiding the whole carousel behind
           it. Negative z-index paints behind z-index:auto content in the
           same stacking context, which is what's needed here; row3-shell
           as a whole (all of it, this div included) is still compared
           against row1/row2 using row3-shell's own z-index (60 vs their
           70/65), which is unaffected by this. */
        :global(.zt-hero-bleed) { position:fixed; z-index:-1; top:0; left:0; right:0; height:calc(var(--row1-h, 36px) + var(--row2-h, 54px) + ${ROW_H}px); overflow:hidden; pointer-events:none; background:#060708; }
        /* Tried zooming this photo in (transform:scale()) to push its
           swoosh curve further from the left edge on wide desktop windows,
           where object-fit:cover's width-driven scaling otherwise parks it
           at a fixed ~7.5% of viewport width -- measured and solved for
           exactly, not eyeballed. Reverted: it also zoomed in on the
           outfield-wall stripe along the top of the frame, which at that
           magnification blew out into a wash of amber across the whole
           width instead of reading as a thin background detail -- the fix
           made the photo look worse than the problem it solved. Left at
           plain object-fit:cover for now; the player-name/copy positions
           below were nudged instead (see left offsets) to keep them off
           the true edge without touching the photo itself. */
        :global(.zt-hero-bleed .zt-hero-bleed-bg) { position:absolute; inset:0; width:100%; height:100%; max-width:none; object-fit:cover; object-position:0% 48%; filter:brightness(.78) saturate(.94); }
        /* Hard-stops at the bottom of row 2 (held at full darkness for
           icon/logo contrast through exactly var(--row1-h)+var(--row2-h),
           then fades out over the next 40px) instead of a slow taper
           that used to keep darkening well into row 3. Row 3's photo --
           including the swoosh baked into it -- is meant to be governed
           by exactly one thing, its own filter:brightness(.78) on
           .zt-hero-bleed-bg below, not a second overlay stacked on top
           of it too; a taper reaching into that area was a second,
           redundant brightness control on the same pixels. */
        :global(.zt-hero-bleed-overlay) { position:absolute; inset:0; pointer-events:none; background:linear-gradient(180deg,rgba(0,0,0,.74) 0%,rgba(0,0,0,.74) calc(var(--row1-h, 36px) + var(--row2-h, 54px)),rgba(0,0,0,0) calc(var(--row1-h, 36px) + var(--row2-h, 54px) + 40px)); }
        /* .yat-topbar and .yat-schoolrow (rendered inside these shells by
           GlobalTopbar/SchoolContextBar) carry their own separate
           background:var(--header-bg) in YatStyles.tsx -- making just the
           outer shell divs transparent does nothing while these inner
           wrappers still paint solid over the same box, which is why the
           first two attempts at this showed no visible change at all. */
        :global(.yat-row1-shell.pp-hero-row) { background:transparent !important; }
        :global(.yat-row1-shell.pp-hero-row .yat-topbar) { background:transparent !important; }
        :global(.yat-row2-shell.pp-hero-row) { background:transparent !important; border-color:transparent !important; }
        :global(.yat-row2-shell.pp-hero-row .yat-schoolrow) { background:transparent !important; }
        /* .yat-icon-btn's color and .yat-wordmark-img's filter both read
           --fg/--logo-filter, which body.light-theme flips (near-white ->
           near-black, invert(1) -> none) so they stay legible against
           every OTHER page template's --header-bg, which flips in sync
           right alongside them. This is the only template with a
           permanently-dark photo behind rows 1-2 instead of a
           theme-matched solid background, so that flip works against it
           instead of for it -- in light-theme, the icons/logo go dark
           against a background that's still dark. Re-pinning both
           variables here, on the row shells themselves, overrides what
           body.light-theme set for every descendant inside them without
           touching the variables anywhere else on the site. --muted gets
           the same treatment on row 2: .yat-schooltext .small (the
           "LAKESIDE, CA" location line) reads var(--muted), which
           light-theme also flips dark (#555) -- without this it went
           dark-on-dark against the same permanently-dark photo. */
        :global(.yat-row1-shell.pp-hero-row) { --fg: #f2f2f2; --logo-filter: invert(1); }
        :global(.yat-row2-shell.pp-hero-row) { --fg: #f2f2f2; --muted: #c4c4c4; }
        /* .yat-schooltext .big1/.big2 (the school name + "ALUMNI PROFILE
           PAGE" label) have no color property of their own in
           YatStyles.tsx -- they just inherit body's plain color, which is
           ALREADY a resolved value by the time it reaches them (dark in
           light-theme), not a live re-read of --fg at this element.
           Re-pinning --fg on the row shell above never reaches them for
           that reason -- confirmed via direct feedback ("in light mode
           it's black on a black background"). Forcing color:var(--fg)
           here, inside this template's own pp-hero-row scope, re-resolves
           --fg AT these two elements, which does pick up the re-pin.
           The WHOLE selector has to sit inside :global(...) here, not just
           its first compound -- styled-jsx appends this component's own
           scoping attribute to anything left outside the parens, and
           .big1/.big2 (rendered by SchoolContextBar.tsx, a different
           component entirely) never carry that attribute. The first
           attempt at this rule wrapped only ".yat-row2-shell.pp-hero-row"
           and left ".yat-schooltext .big1" bare, so it silently never
           matched anything in production -- confirmed still black in
           light mode after that first attempt shipped. */
        :global(.yat-row2-shell.pp-hero-row .yat-schooltext .big1),
        :global(.yat-row2-shell.pp-hero-row .yat-schooltext .big2) { color: var(--fg); }

        /* -- responsive: proportions only, same single layered frame at
           every width (never restructures into a grid or stacks into two
           boxes) -- exact scaling from layered-story-strip.js's own
           @media max-width:900px / 620px. */
        @container career-timeline (max-width:900px) {
          /* Same computed-right-edge/left-justified-to-headline treatment
             as the desktop base rule, same reasons -- just recomputed
             against .zt-copy's left:32% at this breakpoint instead of 34%. */
          .zt-person-stack :global(.zt-person) { left:calc(32% - 8px - clamp(130px,26cqw,200px)); width:clamp(130px,26cqw,200px); }
          .zt-person-stack :global(.zt-person.zt-annual-hero) { left:calc(32% - 8px - 800px); width:800px; object-position:right bottom; }
          .zt-person-stack :global(.zt-person-yati[data-fallback="true"][src*="/players/season-photos/"]) { width:calc(32% - 8px); }
          /* Pro image and HS cutout (see the desktop base rules),
             recomputed against .zt-copy's real left:32% at this
             breakpoint -- var(--hero-copy-left) is a fixed ~34%/476px and
             no longer matches .zt-copy once this 32% override takes over. */
          /* width/object-position restated here (not just left): this
             breakpoint's .zt-person rule above sets its own width and comes
             later in the stylesheet than the desktop .zt-person-now rule,
             so without these the pro image inherited that ~130-200px width
             and its box ended up entirely off the left edge of the row. */
          .zt-person-stack :global(.zt-person-now) { left:calc(32% - 34px - 800px); width:800px; object-position:right bottom; }
          .zt-person-stack :global(.zt-person-now[data-fallback="true"]) { left:calc(32% - 800px); }
          .zt-person-stack :global(.zt-person-then) { left:calc(32% - 8px - clamp(170px,30cqw,240px)); width:clamp(170px,30cqw,240px); }
          .zt-logo-layer { width:50%; right:-12%; }
          .zt-copy { left:32%; right:5%; bottom:20px; padding-top:7px; }
          .zt-title { font-size:clamp(14px,3.2cqw,20px); }
          .zt-bodycopy { font-size:clamp(10px,2cqw,13px); }
        }
        @media (max-width:620px) {
          /* Shorter box: 200px was leaving real dead space above the hero
             image/headline once type scaled down this far, per direct
             feedback. The row3-shell/row4-shell/profile-strip trio and the
             hero-bleed height calc all have to shrink together or the
             bleed photo would run past row3's now-shorter bottom edge. */
          :global(.yat-row3-shell:has(.yat-profile-career-strip)) { min-height:${ROW_H_MOBILE}px !important; height:${ROW_H_MOBILE}px !important; }
          :global(.yat-profile-career-strip) { height:${ROW_H_MOBILE}px !important; min-height:${ROW_H_MOBILE}px !important; }
          :global(.zt-hero-bleed) { height:calc(var(--row1-h, 36px) + var(--row2-h, 54px) + ${ROW_H_MOBILE}px) !important; }
          :global(.zt-hero-bleed .zt-hero-bleed-bg) { object-position:0% 50%; }
        }
        @container career-timeline (max-width:620px) {
          .zt-visual-gradient { background:linear-gradient(90deg,rgba(0,0,0,.04) 0%,rgba(3,4,5,.32) 22%,rgba(3,4,5,.90) 47%,#030405 100%),linear-gradient(180deg,rgba(0,0,0,.10),transparent 55%,rgba(0,0,0,.50)); }
          /* Reverted back to a flat left/object-position:left-bottom --
             a prior pass here tried reusing .zt-copy's own box-relative
             left (the calc()-from-headline pattern desktop and the 900px
             breakpoint use) but got it wrong: .zt-copy lives inside this
             breakpoint's doubled, 200%-wide scrolling slide box (see its
             own rule below), so its "32%" is a box-relative value that's
             real-64% on screen -- but .zt-person-stack does NOT scroll
             and was never part of that doubled box, so its own
             percentages are plain, direct percentages of the real
             viewport. Subtracting the headline's doubled 32% from this
             box's real coordinate system landed the cutout far off to the
             left, not lined up with anything. Back to the plain flat
             left:24%/object-position:left-bottom this had before that. */
          .zt-person-stack :global(.zt-person) { left:24%; width:clamp(84px,28cqw,120px); object-position:left bottom; }
          .zt-person-stack :global(.zt-person.zt-annual-hero) { left:0; width:56%; object-position:right bottom; }
          .zt-person-stack :global(.zt-person-yati[data-fallback="true"][src*="/players/season-photos/"]) { width:calc(58% - 8px); }
          /* Anchor action photo and fallback headshot track the same 53%-of-real-
             screen text boundary as the widened anchor copy. Action shots
             retain their 34px clearance from the headline; fallback headshots end
             4px short of the headline, rather than sitting under text.
             Both remain at 48% height and 8px above the rail. */
          /* width/object-position restated for the same reason as the
             900px rule: this breakpoint's .zt-person rule (left:24%, a
             ~100px width, object-position:left bottom) would otherwise win
             and put the pro image's box ~575px off the left edge. */
          .zt-person-stack :global(.zt-person-now) { left:calc(53% - 34px - 800px); width:800px; height:48%; bottom:8px; object-position:right bottom; }
          /* All headshot fallbacks, including Cade's, stop just before
             the shifted copy instead of overlapping its first letter. */
          .zt-person-stack :global(.zt-person-now[data-fallback="true"]) { left:calc(53% - 4px - 800px); }
          /* Whole timeline/story photos stand directly on the mobile
             timeline rail instead of floating above it. This path is
             shared by Story photos and Connect & Contribute yearly hero
             uploads, so both land in the same place. */
          /* Gold line is 8px from bottom on mobile; stories end 14px above it. */
           .zt-person-stack :global(.zt-person.zt-timeline-memory) {
             bottom:22px !important; height:calc(100% - 30px) !important;
             object-position:left bottom;
           }
          /* Keep the full HS pose, but align its rightmost edge 4px before
             the same 53% screen boundary as the anchor headline.
             This controls the image's visible edge, not just its box. */
          .zt-person-stack :global(.zt-person-then) { left:calc(53% - 4px - clamp(130px,40cqw,170px)); width:clamp(130px,40cqw,170px); object-position:right bottom; }
          .zt-logo-layer { width:58%; right:-14%; opacity:.19; }
          /* This whole block (name + the four metadata lines) is sized
             down a notch at this breakpoint -- smaller than the desktop
             clamp floors, not just following the same vw scaling -- so a
             typical name/team/org/status fits without needing to overflow
             at all on most phones. An unusually long one (see a live
             example: "HUDSON VALLEY RENEGADES") will still run past this
             column's natural width even at this size; that's expected and
             fine now, not a bug -- .zt-persist-id has no max-width to
             clip it, and .zt-moment-cta's z-index (see its own comment
             above) puts the hero cutout on top of that overflow instead
             of ellipsis-truncating it. Per direct feedback, no line here
             should ever show "...". */
          .zt-persist-name { font-size:clamp(11px,3.2cqw,14px); }
          .zt-persist-team { font-size:8px; }
          .zt-persist-org { font-size:7.5px; }
          .zt-persist-status { font-size:7px; }
          .zt-persist-bthw { font-size:6.5px; }
          .zt-persist-classof { font-size:6.5px; }
          /* Same element/text as desktop now (see its own comment) --
             just resized to fit this narrower column: smaller, tighter
             line-height, per direct feedback ("tightly spaced lines, it
             will fit on mobile"). max-width narrowed further from 120px --
             this row starts right where the anchor's own "then/now" cutout
             column starts too (both are pinned to fixed/percentage
             positions, not aware of each other), so the narrower this
             column stays, the less of it actually sits over that photo
             instead of the plain background. */
          /* Desktop-only merge (see the base rule above) undone here --
             mobile keeps "Timeline!" on its own line, the 5-line wrap. */
          /* Recomputed for this breakpoint's smaller metadata block (see
             the font-size overrides just above), plus the same added
             breathing room as the desktop base rule. */
          /* No room for a year label at every tick once the rail itself is
             this compressed -- per direct feedback. */
          .zt-rail-tick-year { display:none; }
          /* Nothing below the rail needs protecting at this breakpoint
             (the tick-year labels are hidden here -- rule right above),
             so it can sit right at the very bottom of the section instead
             of the desktop base rule's 8px -- per direct feedback. */
          .zt-rail { left:9px; right:9px; bottom:2px; }
          /* Phones have the year labels hidden, leaving more vertical room
             above the rail than desktop. Use that space to make the team
             marks materially easier to read without widening their year
             slots or letting them collide with neighboring seasons. */
          .zt-rail-dash-logo :global(img) { transform:none; }
          .zt-nav { top:50%; bottom:auto; width:48px; height:50px; font-size:35px; }
          .zt-rail-tick-boundary { bottom:6px; right:9px; }
          .zt-rail.zt-rail-has-boundary { right:calc(9px + (100% - 18px) / (var(--zt-steps) + 1)); }
          /* Each slide is 200% of the viewport here, not 100% -- doubling
             the physical scroll distance between moments so a phone-width
             screen still gives each one real room, matching how much
             "throw" there is between hero images on desktop, per direct
             feedback. .zt-copy's left/width (percentages of the SLIDE's
             own box) read as HALF their real on-screen percentage --
             e.g. left:26%/width:22% of a 200%-wide box lands at the real
             52%-96% of the actual viewport -- just expressed as a "right"
             edge doesn't work any more once the box is wider than the
             viewport (the box's actual right edge is now off-screen), so
             it's left+width instead of left+right. Contained to the
             right half of the real screen (not the ~32%-96% span this
             used to compute to) so the text card never sits on top of
             the person cutout in the left half of the frame, and anchored
             to the top of the box instead of vertically centered, per
             direct feedback that the resting text was covering the hero
             image. .zt-rail/.zt-nav are unaffected: they're positioned
             relative to the outer (un-doubled) frame, not to any one
             .zt-slide. */
          .zt-slide { flex:0 0 200%; width:200%; min-width:200%; }
          /* Each phone slide is 200% of the real viewport; general
             year/season slide copy stays at its approved 29%/19% spot.
             The anchor alone shifts 5% of the real screen left and gains
             that width back, keeping the right edge at 99% of viewport. */
          .zt-copy { left:29%; right:auto; width:19%; bottom:14px; justify-content:flex-start; padding-top:4px; }
          /* Return the tagline to the original, small, one-line subtitle
             treatment. Its top edge remains directly below the headline. */
          .zt-anchor .zt-bodycopy { font-size:clamp(7px,2.2cqw,8px); line-height:1.15; letter-spacing:-.02em; }
          .zt-kick { font-size:7px; margin-bottom:4px; }
          .zt-drafted { font-size:7px; margin-bottom:3px; }
          .zt-title { font-size:clamp(12px,3.8cqw,15px); margin-bottom:4px; line-height:1.04; }
          /* Real phone anchor boundary: 26.5% of a 200%-wide slide =
             53% of the viewport. 23% of the slide = 46% of the viewport;
             its right edge remains at 99%, just as before. */
          .zt-anchor .zt-copy { left:26.5%; width:23%; }
          .zt-bodycopy { font-size:clamp(9px,2.2cqw,11px); }
        }
        /* Responsive transition band: previous 620px threshold suddenly
           doubled each slide to 200% while image layers kept viewport
           coordinates, causing hero/quote overlaps around 600px.
           Between 560 and 740px use one viewport-sized frame for both;
           keep small-phone (below 560px) extended-swipe treatment. */
        @container career-timeline (min-width:560px) and (max-width:740px) {
          .zt-slide {flex:0 0 100%;width:100%;min-width:100%;}
          .zt-copy {left:51%;right:4%;width:auto;bottom:17px;padding-top:6px;}
          .zt-anchor .zt-copy {left:48%;right:4%;width:auto;}
          .zt-kick {font-size:9px;}
          .zt-title {font-size:clamp(16px,2.7cqw,20px);line-height:1.05;}
          .zt-bodycopy {font-size:clamp(10px,1.7cqw,12px);}
          .zt-anchor .zt-bodycopy {font-size:10px;}
          .zt-person-stack :global(.zt-person) {
            left:clamp(128px,22cqw,168px);width:clamp(160px,28cqw,215px);
            height:100%;bottom:0;object-position:left bottom;
          }
          .zt-person-stack :global(.zt-person-then) {
            left:calc(48% - 4px - clamp(170px,30cqw,220px));
            width:clamp(170px,30cqw,220px);object-position:right bottom;
          }
          .zt-person-stack :global(.zt-person-now) {
            left:calc(48% - 34px - 800px);width:800px;height:48%;bottom:8px;
            object-position:right bottom;
          }
          .zt-person-stack :global(.zt-person-now[data-fallback="true"]) {
            left:calc(48% - 4px - 800px);
          }
          .zt-person-stack :global(.zt-person-yati[data-fallback="true"][src*="/players/season-photos/"]) {
            left:0;width:47%;height:100%;
          }
          .zt-visual-gradient {background:linear-gradient(90deg,rgba(3,4,5,.1) 0%,rgba(3,4,5,.20) 35%,rgba(3,4,5,.86) 52%,#030405 100%);}
          .zt-logo-layer {right:-14%;width:53%;opacity:.15;}
          .zt-persist-name {font-size:clamp(11px,2cqw,15px);}
          .zt-persist-team {font-size:8.5px;}
          .zt-persist-org {font-size:8px;}
        }
        /* On small phones, anchor slides need their headline group lower
           than the default top-aligned story copy. Align the last (short,
           single-line) tagline 40px above the bottom of the 150px hero:
           14px inherited bottom + 26px padding. That positions it near
           the marked visual baseline while leaving space above the year
           rail, team marks, pennants, and memory stars. The image layers,
           school identity, non-anchor slides and tablet/desktop stay put.
           Keep a single shared template rule for every player/school. */
        @container career-timeline (max-width:559px) {
          .zt-anchor .zt-copy {
            justify-content:flex-end;
            padding-bottom:26px;
          }
        }
        /* One geometry for the full timeline and its proof. The full
           timeline's native container fills row3; the proof fixes that
           same container at384x150 and scales every layer together.
           The page's fixed header bleed stays outside this container. */
        :global(.zt-timeline-host) { width:100%; height:100%; min-width:0; }
        :global(.zt-native-viewport) { position:relative; width:100%; height:100%; container-name:career-timeline; container-type:inline-size; }
        :global(.zt-preview-scale) { overflow:hidden; background:#040506; }
        .zt-story-preview { background:#040506; }
        .zt-preview-message { position:absolute; z-index:9; inset:0; display:flex; align-items:center; justify-content:center; padding:20px; text-align:center; color:#fff; background:rgba(4,5,6,.88); font:400 13px/1.5 var(--yat-font-ui,Archivo,Arial,sans-serif); }
        .zt-story-preview .zt-carousel { overflow:hidden; touch-action:pan-y; cursor:default; }
        .zt-story-preview .zt-nav, .zt-story-preview .zt-comment-pill { pointer-events:none; }
        .zt-story-preview .zt-polaroid-stack:disabled { opacity:1; }
        .zt-story-preview .zt-person-stack :global(.zt-person.zt-person-story) { transition:none; animation:none; }
        /* The native phone rail sits at the bottom edge and normally
           shows years only. Keep that location for the proof; a selected
           month uses the same small on-rail chip treatment, so its label
           stays inside the frame without adding another strip. */
        .zt-story-preview .zt-rail-monthyear { top:auto; bottom:0; transform:none; }
        .zt-story-preview .zt-rail-month { animation:none; }
        .zt-story-preview .zt-rail-month-label { display:none; }
        .zt-story-preview .zt-rail-month.is-preview-selected { background:${TIMELINE_ACCENT}; box-shadow:0 0 0 3px rgba(170,170,170,.35); }
        .zt-story-preview .zt-rail-month.is-preview-selected .zt-rail-month-label { display:block; top:50%; margin-top:0; transform:translate(-50%,-50%); padding:0 2px; border-radius:2px; color:#fff; background:#040506; font-weight:700; line-height:12px; }
        .zt-story-preview .zt-rail-month-memory { cursor:default; }
        .zt-story-preview .zt-rail-month-memory:hover { filter:none; }
      `}</style>
    </section>
    </div>
    </div>
    {!isPreview && openMoment && (
      <MomentDetailModal
        moment={openMoment}
        session={session}
        onClose={() => setOpenMomentId(null)}
        onCommentPosted={handleCommentPosted}
        onReactionToggled={handleReactionToggled}
      />
    )}
    </>
  );
}
