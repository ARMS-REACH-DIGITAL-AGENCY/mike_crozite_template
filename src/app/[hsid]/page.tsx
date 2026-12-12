// src/app/[hsid]/page.tsx
// YAT?STATS — Dynamic school microsite — Gallery Page (Row 5 content only)
// The shared shell (Rows 1-4, drawers, styles, scripts) is provided by [hsid]/layout.tsx.
// This page ONLY renders the gallery content that goes inside {children}.

import type { Metadata } from "next";
import { permanentRedirect, redirect, notFound } from "next/navigation";
import { linkedTeamSearchId } from '@/lib/touchDrawerReset';
import { headers } from "next/headers";
import {
  getSchoolByHsid,
  getActiveRosterByHsid,
  getAllTimeRosterByHsid,
  getSchoolByUrl,
  isSchoolAliasHost,
  getBatchDesignatedPlayerImages,
  getFlipCardFrontStageByHsid,
  getPlayerChapterSources,
  getVerifiedTbcCanonicalPlayerIds,
  getPlayerById,
  getActiveAlumniCountByHsid,
} from "@/lib/db";
import { getSchoolCrestUrl } from "@/lib/schoolAssets";
import { getCanonicalBaseUrl } from "@/lib/canonicalUrl";
import { getSchoolCanonicalUrl } from "@/lib/schoolCanonical";
import { jsonLdScript } from "@/lib/playerJourneySeo";
import { toPlayerSlug } from "@/lib/slug";
import { query } from "@/lib/db";
import { parseNewsVideo, publicNewsHeadline } from "@/lib/newsVideo";
import { fetchInstagramPostPreview } from "@/lib/instagramPostPreview";
import { isNeverASchoolSegment } from "@/lib/schoolSegment";
import { formatSchoolName, isRetiredAtHighSchoolLevel, sortActivePlayers, sortAllTimePlayers } from "@/lib/playerUtils";
import { cleanSchoolLabel, getSharedFantasyGame } from "@/lib/bracket/shareGame";
import { parseTeamYear, teamYearCardOrder } from "@/lib/teamYearShare";
import { teamYearShareMeta } from "@/lib/teamYearShareMeta";
import { getBatchPlayerHeadshots } from "@/lib/playerHeadshots";
import { buildPlayerChapters, chapterCardFields, defaultChapterIndex, type PlayerChapterSource } from "@/lib/playerChapters";
import { ACTIVE_GALLERY_STATUSES, GALLERY_STATUS_OPTIONS } from "@/lib/galleryStatuses";

import PlayerCard from "@/components/yatstats/PlayerCard";
import AllTimeOnDemandNavigation from "@/components/yatstats/AllTimeOnDemandNavigation";
import NewsGallery from "@/components/yatstats/NewsGallery";
import SchoolBracket from "@/components/bracket/SchoolBracket";
import PartnerProgramPage from "@/components/yatstats/PartnerProgramPage";
import SponsorFlipCard from "@/components/yatstats/SponsorFlipCard";
import SponsorCardPlacer from "@/components/yatstats/SponsorCardPlacer";
import { sponsorCardsFor, sponsorSlot, type SponsorFlipCard as SponsorCardData, type SponsorSection } from "@/lib/sponsorFlipCards";
import { LEVEL_RANK, resolvedLevel } from "@/lib/playerUtils";
import { getSponsorDemoForSchool, getSponsorGalleryAssignments } from "@/lib/sponsorDemoServer";

export const runtime = "nodejs";

type Row = Record<string, unknown>;
type ImageMap = Map<string, { image_url?: string | null }>;

type TributeStatOverride = {
  targetHsid: string;
  targetPlayerId: string;
  sourceHsid: string;
  sourcePlayerId: string;
  note: string;
};

const TRIBUTE_STAT_OVERRIDES: TributeStatOverride[] = [
  {
    targetHsid: "12720",
    targetPlayerId: "YAT210000",
    sourceHsid: "5004",
    sourcePlayerId: "317316",
    note: "Tribute stat override: Nate Rogalski card displays Roch Cholowsky 2026 stats in honor of Nate.",
  },
];

const PRESERVE_TARGET_FIELDS = [
  "playerid",
  "hsid",
  "display_name",
  "firstname",
  "lastname",
  "first_name",
  "last_name",
  "slug",
  "class_of",
  "roster_years",
  "status_label",
  "display_status_label",
  "level_label",
  "display_level_label",
  "current_team_name",
  "current_org_or_conference_name",
  "current_teamid",
  "current_level_label",
  "current_team_level",
  "position",
  "height",
  "weight",
  "bats",
  "throws",
  "birthdate",
  "born_date",
  "birthplace",
  "place",
  "high_school",
];

function asRows(value: unknown): Row[] {
  return Array.isArray(value) ? (value as Row[]) : [];
}

// School schema pilot: reuse only records visible in the first-paint
// Active Alumni gallery. No extra database queries or legacy player URLs.
function schoolHubJsonLd(schoolName: string, schoolLocation: string, base: string, roster: Row[]) {
  const root = base.replace(/\/+$/, "");
  const schoolId = root + "/#school";
  const alumniId = root + "/#active-alumni";
  const [city, ...regionParts] = schoolLocation.split(",").map(part => part.trim());
  const region = regionParts.join(", ");
  const seen = new Set<string>();
  const items = roster.flatMap(row => {
    const status = String(row.status_label || row.status || "").trim().toUpperCase();
    if (!ACTIVE_GALLERY_STATUSES.includes(status)) return [];
    const id = String(row.yatid || "").trim();
    if (!/^YAT[0-9]+$/.test(id) || seen.has(id)) return [];
    const first = String(row.first_name || row.firstname || "").trim();
    const last = String(row.last_name || row.lastname || "").trim();
    const name = [first, last].filter(Boolean).join(" ");
    if (!name) return [];
    seen.add(id);
    return [{
      "@type": "ListItem",
      position: seen.size,
      item: {
        "@type": "Person",
        name,
        url: root + "/player/" + encodeURIComponent(id) + "/" + toPlayerSlug(first, last),
        alumniOf: { "@id": schoolId },
      },
    }];
  });
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "HighSchool",
        "@id": schoolId,
        name: schoolName,
        ...(city || region ? { address: { "@type": "PostalAddress", ...(city ? { addressLocality: city } : {}), ...(region ? { addressRegion: region } : {}) } } : {}),
      },
      { "@type": "SportsTeam", "@id": root + "/#baseball-team", name: schoolName + " Baseball", sport: "Baseball" },
      { "@type": "CollectionPage", "@id": root + "/#webpage", url: root + "/", name: schoolName + " Baseball Alumni", about: [{ "@id": schoolId }, { "@id": root + "/#baseball-team" }], mainEntity: { "@id": alumniId } },
      { "@type": "ItemList", "@id": alumniId, name: "Active Alumni", numberOfItems: items.length, itemListElement: items },
    ],
  };
}

function emptyImageMap(): ImageMap {
  return new Map<string, { image_url?: string | null }>();
}

function hasReal2026Stats(p: Row): boolean {
  const statKeys = [
    "avg", "obp", "slg", "ops", "hr", "rbi", "h", "ab", "r", "sb", "bb",
    "era", "whip", "ip", "w", "l", "ko", "so9", "so_bb", "h9", "bb9", "saves", "pg",
  ];

  return statKeys.some((key) => {
    const value = p[key];
    if (value === null || value === undefined) return false;
    const text = String(value).trim();
    return text !== "" && text !== "--";
  });
}

// No high school level card is on the alumni grids (All-Time, Active) except
// a retired coach (RETIRED - COACH), listed at the high school level because
// he was on the school's staff. A current coach (COACH) is on the high
// school team only.
function isCoachCard(p: Row | undefined): boolean {
  return String(p?.status_label ?? p?.status ?? "").trim().toUpperCase().includes("COACH");
}

function isRetiredCoachCard(p: Row | undefined): boolean {
  const status = String(p?.status_label ?? p?.status ?? "").trim().toUpperCase();
  return status.includes("RETIRED") && status.includes("COACH");
}

function isHighSchoolPlayer(p: Row | undefined): boolean {
  if (!p) return false;

  const candidates = [
    p.level_label,
    p.display_level_label,
    p.level,
    p.highlevel,
    p.current_level,
    p.current_level_label,
  ];

  return candidates.some((value) => {
    const label = String(value || "").trim().toUpperCase();
    return label === "HIGH SCHOOL" || label === "HS";
  });
}

function getTributeOverride(resolvedHsid: string, playerId: string): TributeStatOverride | null {
  return TRIBUTE_STAT_OVERRIDES.find(
    (override) => override.targetHsid === resolvedHsid && override.targetPlayerId === playerId
  ) || null;
}

function applyTributeStatOverride(targetPlayer: Row, sourceStats: Row, override: TributeStatOverride): Row {
  const preserved = new Map<string, unknown>();
  for (const key of PRESERVE_TARGET_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(targetPlayer, key)) preserved.set(key, targetPlayer[key]);
  }

  const merged: Row = {
    ...targetPlayer,
    ...sourceStats,
    has_2026_stats: true,
    tribute_stats_source_playerid: override.sourcePlayerId,
    tribute_stats_source_hsid: override.sourceHsid,
    tribute_stats_note: override.note,
  };

  for (const [key, value] of preserved.entries()) merged[key] = value;

  merged.playerid = targetPlayer.playerid;
  merged.hsid = targetPlayer.hsid;
  merged.has_2026_stats = true;
  return merged;
}

function addQueryValue(qs: URLSearchParams, key: string, value: unknown) {
  if (value === null || value === undefined) return;
  const text = String(value).trim();
  if (!text) return;
  qs.set(key, text);
}

function buildSchoolNotLiveHref(school: Row, resolvedHsid: string, schoolState: "potential" | "inactive") {
  const qs = new URLSearchParams();
  const location = String(school.hslocation || "").trim();
  const parts = location.split(",").map((part) => part.trim()).filter(Boolean);
  const city = parts.length > 1 ? parts.slice(0, -1).join(", ") : parts[0] || "";
  const state = parts.length > 1 ? parts[parts.length - 1] : "";
  const draftedHs = school.drafted_hs;
  const drafted = school.drafted;

  addQueryValue(qs, "school", school.hsname);
  addQueryValue(qs, "city", city);
  addQueryValue(qs, "state", state);
  addQueryValue(qs, "reason", schoolState);
  addQueryValue(qs, "hsid", school.hsid || resolvedHsid);
  addQueryValue(qs, "active", school.current_aa);
  addQueryValue(qs, "mlb", school.mlb);
  addQueryValue(qs, "natRank", school.yatstats_national_rank);
  addQueryValue(qs, "stateRank", school.yatstats_state_rank);
  addQueryValue(qs, "allTime", school.atnla);

  if ((draftedHs !== null && draftedHs !== undefined) || (drafted !== null && drafted !== undefined)) {
    qs.set("draftedRatio", `${draftedHs ?? 0}/${drafted ?? 0}`);
  }

  return `/school-not-live?${qs.toString()}`;
}

async function resolveSchool(hsid: string, host: string): Promise<Row | null> {
  try {
    const isNumericHsid = /^\d+$/.test(hsid);
    const requestedSchool = isNumericHsid ? await getSchoolByHsid(hsid) : null;
    // The Edge middleware has already validated and rewritten named school
    // domains to their HSID. Avoid repeating the expensive hostname lookup.
    // Retain host resolution for non-rewritten paths and cross-hub URLs.
    const headersList = await headers();
    const isValidatedRewrite = headersList.get('x-yat-internal-school-rewrite') === '1'
      && headersList.get('x-yat-resolved-host-hsid') === hsid;
    if (isValidatedRewrite && requestedSchool) return requestedSchool as Row;
    const hostSchool = host ? await getSchoolByUrl(`https://${host}`) : null;

    // A numeric school ID in the URL is an explicit cross-hub navigation.
    // If it resolves to a different school than the current subdomain, the
    // requested school must win so the canonical microsite redirect below can
    // send the visitor to that school's hub instead of bouncing them back here.
    if (
      requestedSchool &&
      (!hostSchool || String(requestedSchool.hsid) !== String(hostSchool.hsid))
    ) {
      return requestedSchool as Row;
    }

    if (hostSchool) return hostSchool as Row;
    if (requestedSchool) return requestedSchool as Row;
    return (await getSchoolByHsid(hsid)) as Row | null;
  } catch (error) {
    console.error("school lookup failed", { hsid, host, error });
    return null;
  }
}

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ hsid: string }>;
  searchParams: Promise<{ player?: string; story?: string; news?: string; fantasyGame?: string; scoreInnings?: string; week?: string; homeId?: string; awayId?: string; snapshot?: string; homeName?: string; awayName?: string; scoreStatus?: string; sharedAt?: string; played?: string; weekStart?: string; round?: string; gameNo?: string; team?: string; share?: string }>;
}): Promise<Metadata> {
  const { hsid } = await params;
  if (isNeverASchoolSegment(hsid)) notFound();
  const qp = await searchParams;
  const headersList = await headers();
  const host = headersList.get("host") || "";
  const school = await resolveSchool(hsid, host);

  const name = String(school?.hsname || "Your School");
  const loc = String(school?.hslocation || "");
  const locParts = loc.split(",").map((s) => s.trim());
  const schoolHsid = String(school?.hsid || hsid);
  const crestUrl = getSchoolCrestUrl(schoolHsid);
  const canonicalUrl = await getSchoolCanonicalUrl(school, schoolHsid);
  // Shared News links use the school route so named school subdomains do not
  // resolve /n/:uuid as an unknown school. Supply article-specific previews.
  if (qp.story && /^[A-Za-z0-9_:-]{1,120}$/.test(qp.story)) {
    try {
      const { rows } = await query<{title:string;snippet:string|null;url:string;image_url:string|null;display_image_url:string|null}>(
        "SELECT title,snippet,url,image_url,display_image_url FROM news_articles WHERE uuid=$1 AND hsid=$2 LIMIT 1",
        [qp.story,schoolHsid]
      );
      const article=rows[0];
      if (article) {
        const title=publicNewsHeadline(article.title, article.url) || "Alumni News | YAT?STATS";
        const description=(article.snippet || "Alumni News from YAT?STATS").slice(0,250);
        // Same-origin card guarantees a 1200x630 PNG, even when source media
        // is missing or inaccessible to public social-preview crawlers.
        const shareBase = host ? `https://${host}` : canonicalUrl;
        const image = `${shareBase}/api/og/news?hsid=${encodeURIComponent(schoolHsid)}&story=${encodeURIComponent(qp.story)}`;
        const shareUrl=shareBase+`/?news=1&story=${encodeURIComponent(qp.story)}#sec-news`;
        return {title,description,alternates:{canonical:shareUrl},
          openGraph:{type:"article",title,description,url:shareUrl,images:[{url:image,width:1200,height:630,type:"image/png"}]},
          twitter:{card:"summary_large_image",title,description,images:[image]}};
      }
    } catch (error) { console.error("news share metadata failed",error); }
  }
  const fantasyGameId = Number(String(qp?.fantasyGame || "").trim() || 0);
  if (fantasyGameId && qp.snapshot === '1' && qp.homeName && qp.awayName && qp.scoreInnings && /^(?:\d{1,3},){17}\d{1,3}$/.test(qp.scoreInnings)) {
    const home = cleanSchoolLabel(qp.homeName.slice(0,120));
    const visitor = cleanSchoolLabel(qp.awayName.slice(0,120));
    const hostBase = host ? `https://${host}` : canonicalUrl;
    const qs = new URLSearchParams({gameId:String(fantasyGameId),snapshot:'1',homeName:home,awayName:visitor,scoreInnings:qp.scoreInnings,scoreStatus:qp.scoreStatus || 'LIVE',week:qp.week || '1',sharedAt:qp.sharedAt || '',played:qp.played || '',weekStart:qp.weekStart || '',round:qp.round || '',gameNo:qp.gameNo || ''});
    const ogImageUrl = `${hostBase}/api/og/fantasy-game?${qs.toString()}`;
    const title = `${visitor} vs ${home} | YAT?STATS Fantasy Game`;
    return {title,description:`Scoreboard snapshot: ${visitor} vs ${home}.`,openGraph:{title,images:[{url:ogImageUrl,width:1200,height:630}]},twitter:{card:'summary_large_image',title,images:[ogImageUrl]}};
  }
  if (fantasyGameId) {
    try {
      const game = getSharedFantasyGame(fantasyGameId, Number(qp.week) || undefined, Number(qp.homeId) || undefined, Number(qp.awayId) || undefined);
      if (game) {
        const visitor = cleanSchoolLabel(game.awayName);
        const home = cleanSchoolLabel(game.homeName);
        const description = `Follow the YAT?STATS High School Alumni Fantasy Game between ${visitor} and ${home}.`;
        const hostBase = host ? `https://${host}` : canonicalUrl;
        const shareUrl = `${hostBase}/${schoolHsid}?fantasyGame=${game.id}#sec-fantasy`;
        const scoreInnings = typeof qp?.scoreInnings === 'string' && /^(?:\d{1,3},){17,}\d{1,3}$/.test(qp.scoreInnings) && qp.scoreInnings.split(',').length % 2 === 0 && qp.scoreInnings.split(',').length <= 30 ? qp.scoreInnings : '';
        const ogImageUrl = `${hostBase}/api/og/fantasy-game?gameId=${game.id}&week=${game.week}&homeId=${game.home}&awayId=${game.away}${scoreInnings ? `&scoreInnings=${encodeURIComponent(scoreInnings)}` : ''}`;
        return {
          title: `${visitor} vs ${home} | YAT?STATS Fantasy Game`,
          description,
          alternates: { canonical: shareUrl },
          openGraph: {
            title: `${visitor} vs ${home} | YAT?STATS`,
            description,
            url: shareUrl,
            images: [{ url: ogImageUrl, width: 1200, height: 630 }],
          },
          twitter: {
            card: "summary_large_image",
            title: `${visitor} vs ${home} | YAT?STATS`,
            description,
            images: [ogImageUrl],
          },
        };
      }
    } catch {
      // fall through to player/school metadata
    }
  }

  // A shared high school team (?team=2017): the All-Time list opens on that
  // season, and the link preview names the team and asks where they're at.
  const teamYear = parseTeamYear(qp?.team);
  if (teamYear) {
    try {
      const hostBase = host ? `https://${host}` : canonicalUrl;
      const { title, description, image: ogImageUrl } = await teamYearShareMeta(schoolHsid, name, teamYear, hostBase);
      return {
        title,
        description,
        openGraph: { title, description, images: [{ url: ogImageUrl, width: 1200, height: 630 }] },
        twitter: { card: "summary_large_image", title, description, images: [ogImageUrl] },
      };
    } catch {
      // fall through to the school's own metadata
    }
  }

  // A share link from the Social tab lands here with "?player={id}" so the
  // page can scroll to and highlight that one card (see
  // YatInteractivity.tsx's revealRequestedPlayerCard) - link-preview
  // crawlers (Facebook, iMessage, Slack, etc.) hit this same URL server-side
  // and never run that client-side script, so without a player-specific
  // og:image/title here every shared card would preview identically as
  // just "the school page" instead of the player being shared.
  const playerId = String(qp?.player || "").trim();
  if (playerId) {
    try {
      const player = await getPlayerById(playerId);
      const playerName = player
        ? `${player.firstname || player.first_name || ""} ${player.lastname || player.last_name || ""}`.trim()
        : "";

      if (playerName) {
        const shareUrl = `${canonicalUrl}/?player=${encodeURIComponent(playerId)}`;
        const ogImageUrl = `${canonicalUrl}/api/og/player-card?playerId=${encodeURIComponent(playerId)}`;
        const description = `Check out ${playerName}'s YAT?STATS player card! Where They #YAT and What's Their #STATS!`;

        return {
          title: `${playerName.toUpperCase()} | ${name.toUpperCase()} Alumni | YAT?STATS`,
          description,
          alternates: { canonical: shareUrl },
          openGraph: {
            title: `${playerName} | YAT?STATS`,
            description,
            url: shareUrl,
            images: [{ url: ogImageUrl, width: 1200, height: 630 }],
          },
          twitter: {
            card: "summary_large_image",
            title: `${playerName} | YAT?STATS`,
            description,
            images: [ogImageUrl],
          },
          icons: {
            icon: [{ url: `/api/icon/school?hsid=${encodeURIComponent(schoolHsid)}&size=192&purpose=any`, type: "image/png", sizes: "192x192" }],
            apple: `/api/icon/school?hsid=${encodeURIComponent(schoolHsid)}&size=192&purpose=any`,
          },
        };
      }
    } catch {
      // fall through to the school-level metadata below
    }
  }

  // Unlike URL fragments, the share parameter is visible to link-preview
  // crawlers and gives the whole All-Time list a dedicated preview card.
  const allTimeShare = qp?.share === 'alltime';
  const schoolShareImage = `${host ? `https://${host}` : canonicalUrl}/api/og/school?hsid=${encodeURIComponent(schoolHsid)}${allTimeShare ? '&section=alltime' : ''}`;
  // Search titles and descriptions use the words fans search for ("<school>
  // baseball alumni", city, state) and the school's own Active Alumni count,
  // so 17,000 school pages read as distinct pages, not one template.
  const cityState = locParts.filter(Boolean).join(", ");
  const activeCount = allTimeShare ? 0 : await getActiveAlumniCountByHsid(schoolHsid).catch(() => 0);
  const schoolShareTitle = allTimeShare
    ? `${name.toUpperCase()} | ALL-TIME NEXT-LEVEL ALUMNI | YAT?STATS`
    : `${name} Baseball Alumni${cityState ? ` - ${cityState}` : ""} | YAT?STATS`;
  const schoolShareDescription = allTimeShare
    ? `Explore all-time next-level baseball alumni from ${name} (${loc}). Connect. Contribute. Remember.`
    : activeCount > 0
      ? `Where ${name}${cityState ? ` (${cityState})` : ""} baseball alumni play now: ${activeCount} active in college and pro baseball, with live stats, news and career timelines.`
      : `Where ${name}${cityState ? ` (${cityState})` : ""} baseball alumni went: college and pro careers, stats, news and timelines.`;
  const schoolShareUrl = allTimeShare ? `${canonicalUrl}/?share=alltime#sec-alltime` : canonicalUrl;
  return {
    title: { absolute: schoolShareTitle },
    description: schoolShareDescription,
    alternates: { canonical: schoolShareUrl },
    openGraph: {
      title: schoolShareTitle,
      description: schoolShareDescription,
      url: schoolShareUrl,
      images: [{ url: schoolShareImage, width: 1200, height: 630, type: "image/png" }],
    },
    twitter: {
      card: "summary_large_image",
      title: schoolShareTitle,
      description: schoolShareDescription,
      images: [schoolShareImage],
    },
    icons: {
      icon: [{ url: `/api/icon/school?hsid=${encodeURIComponent(schoolHsid)}&size=192&purpose=any`, type: "image/png", sizes: "192x192" }],
      apple: `/api/icon/school?hsid=${encodeURIComponent(schoolHsid)}&size=192&purpose=any`,
    },
  };
}

function Placeholder({ icon, title, body }: { icon: string; title: string; body: React.ReactNode }) {
  return (
    <div className="yat-placeholder">
      <div className="yat-placeholder-icon">{icon}</div>
      <div className="yat-placeholder-title">{title}</div>
      <div className="yat-placeholder-body">{body}</div>
    </div>
  );
}

// Sponsor flip cards (src/lib/sponsorFlipCards.ts) go into a gallery's card
// list at their slot; SponsorCardPlacer keeps them there after client sorts.
function withSponsors(nodes: React.ReactNode[], at: number, cards: SponsorCardData[], section: SponsorSection) {
  if (!cards.length) return nodes;
  const sponsors = cards.map((card) => (
    <SponsorFlipCard key={`sponsor-${section}-${card.id}`} sponsor={card} section={section} eager={Boolean(card.mlb) || at < 4} />
  ));
  return [...nodes.slice(0, at), ...sponsors, ...nodes.slice(at)];
}

function EmptyGrid({ icon, title, sub }: { icon: string; title: string; sub: React.ReactNode }) {
  return (
    <div className="yat-empty">
      <div className="yat-empty-icon">{icon}</div>
      <div className="yat-empty-title">{title}</div>
      <div className="yat-empty-sub">{sub}</div>
    </div>
  );
}

export default async function SchoolPage({
  params,
  searchParams,
}: {
  params: Promise<{ hsid: string }>;
  searchParams: Promise<{ schoolState?: string; team?: string; view?: string; player?: string }>;
}) {
  const { hsid } = await params;
  if (isNeverASchoolSegment(hsid)) notFound();
  const qp = await searchParams;
  const headersList = await headers();
  const host = headersList.get("host") || "";

  const school = await resolveSchool(hsid, host);
  if (!school) notFound();

  const micrositeUrl = school.microsite_url as string | undefined;
  const isNumericHsid = /^\d+$/.test(hsid);
  const isPreview = host.includes("vercel.app") || host.includes("localhost");
  const isHostRewrite = headersList.get('x-yat-internal-school-rewrite') === '1';
  const requestHostOnly = host.toLowerCase().split(':')[0];
  let micrositeHostOnly = '';
  try { micrositeHostOnly = micrositeUrl ? new URL(micrositeUrl).hostname.toLowerCase() : ''; } catch { /* keep serving */ }
  // Never redirect a visitor to the address they are already on: that loops.
  if (micrositeUrl && isNumericHsid && !isPreview && !isHostRewrite && micrositeHostOnly !== requestHostOnly) {
    const linkedTeam = linkedTeamSearchId(headersList.get('x-search') || '');
    permanentRedirect(micrositeUrl.replace(/\/$/, "") + (linkedTeam ? '/?teamSearch='+encodeURIComponent(linkedTeam) : ''));
  }
  // A school's previous address forwards to its current one (Pete, Nov 2026:
  // schools that share a name in their state moved to school-city.state).
  if (micrositeUrl && !isPreview && host) {
    const requestHost = host.toLowerCase().split(':')[0];
    let currentHost = '';
    try { currentHost = new URL(micrositeUrl).hostname.toLowerCase(); } catch { /* keep serving */ }
    if (currentHost && requestHost !== currentHost && await isSchoolAliasHost(requestHost)) {
      permanentRedirect(micrositeUrl.replace(/\/$/, ""));
    }
  }

  const resolvedHsid = String(school.hsid ?? hsid);
  const schoolName = formatSchoolName(String(school.hsname || ""));
  // Real canonical subdomain (e.g. "https://hamilton.az.yatstats.com") - a
  // bare "yatstats.com/{hsid}" URL 404s in production, so this is what
  // FunZone's Social tab share links need, not resolvedHsid alone.
  const shareBaseUrl = getCanonicalBaseUrl(school, resolvedHsid);
  // Raw (not upper-cased, no "HIGH SCHOOL" suffix) name + location, for the
  // Social tab's share message specifically - formatSchoolName's ALL-CAPS
  // "EL CAPITAN HIGH SCHOOL" form (used elsewhere on this page) would read
  // as shouting and duplicate "High School" in that message's own wording.
  const shareSchoolName = String(school.hsname || "");
  const shareSchoolLocation = String(school.hslocation || "");
  const schoolState =
    qp.schoolState === "inactive"
      ? "inactive"
      : qp.schoolState === "potential"
        ? "potential"
        : null;
  const isFallbackSchoolState = schoolState === "potential" || schoolState === "inactive";

  if (isFallbackSchoolState) {
    redirect(buildSchoolNotLiveHref(school, resolvedHsid, schoolState));
  }

  // Only the active gallery is needed on a normal school landing. Preserve
  // first-paint All-Time records for explicit team-year deep links.
  const teamYear = parseTeamYear(qp.team);
  const loadAllTime = Boolean(teamYear) || qp.view === "alltime" || Boolean(qp.player);

  const tributeSourceHsids = Array.from(new Set(
    TRIBUTE_STAT_OVERRIDES
      .filter((override) => loadAllTime && override.targetHsid === resolvedHsid)
      .map((override) => override.sourceHsid)
  ));

  // Load sponsor assignments with the roster so the first server render is complete.
  const sponsorSelection = Promise.all([
    getSponsorDemoForSchool(String(resolvedHsid)).catch(error => { console.error('MLB sponsor lookup failed', { resolvedHsid, error }); return null; }),
    getSponsorGalleryAssignments(String(resolvedHsid)).catch(error => { console.error('Gallery sponsor lookup failed', { resolvedHsid, error }); return []; }),
  ]);
  const [activeRosterResult, allTimeRosterResult, flipFrontStageResult, tributeSourceRosterResults] = await Promise.all([
    getActiveRosterByHsid(resolvedHsid).catch((error) => {
      console.error("getActiveRosterByHsid failed", { resolvedHsid, error });
      return [];
    }),
    loadAllTime
      ? getAllTimeRosterByHsid(resolvedHsid).catch((error) => {
          console.error("getAllTimeRosterByHsid failed", { resolvedHsid, error });
          return [];
        })
      : Promise.resolve([]),
    getFlipCardFrontStageByHsid(resolvedHsid).catch((error) => {
      console.error("getFlipCardFrontStageByHsid failed", { resolvedHsid, error });
      return [];
    }),
    Promise.all(
      tributeSourceHsids.map((sourceHsid) =>
        getActiveRosterByHsid(sourceHsid).catch((error) => {
          console.error("getActiveRosterByHsid failed for tribute source", { sourceHsid, error });
          return [];
        })
      )
    ),
  ]);

  const activeRosterRows = asRows(activeRosterResult);
  const allTimeRosterRows = asRows(allTimeRosterResult);
  const stageRows = asRows(flipFrontStageResult).filter((p) => !isRetiredAtHighSchoolLevel(p));
  const tributeSourceRows = tributeSourceRosterResults.flatMap((rows) => asRows(rows));

  // The coach leads the high school team, ahead of every player; the rest
  // keep the gallery's usual order.
  const currentTeamRoster = sortActivePlayers(stageRows.filter((p) => isHighSchoolPlayer(p) && !isRetiredCoachCard(p)).map((p) => ({ ...p })))
    .sort((a, b) => Number(isCoachCard(b)) - Number(isCoachCard(a)));
  const stageMap = new Map(stageRows.map((p) => [String(p.playerid), p]));
  // An alumnus may later coach at another school: keep one permanent YAT ID
  // for both cards, while each school still controls roster membership.
  const canonicalTbcIds = loadAllTime
    ? await getVerifiedTbcCanonicalPlayerIds(allTimeRosterRows.map((p) => String(p.playerid)))
        .catch((error) => {
          console.warn('getVerifiedTbcCanonicalPlayerIds failed; preserving original school cards', { resolvedHsid, error });
          return new Map<string, string>();
        })
    : new Map<string, string>();

  // Active membership is the owner-approved status preset. Season stats
  // enrich those cards when present; they do not decide whether a player is
  // Active. This keeps cards, filters, Row 3 and the footer tally identical.
  const activeStatsById = new Map(activeRosterRows.map((p) => [String(p.playerid), p]));
  // Active Alumni is not a second All-Time gallery. The server must
  // never create retired cards in this section, even hidden cards exposed
  // later by the filter drawer. This follows the current staged status:
  // ACTIVE <-> RETIRED <-> FREE AGENT moves players automatically as status
  // data refreshes. Retired coaches remain available in All-Time.
  const activeMerged: Row[] = stageRows
    .filter((p) => GALLERY_STATUS_OPTIONS.includes(String(p.status_label || p.status || '').trim().toUpperCase() as (typeof GALLERY_STATUS_OPTIONS)[number]))
    .filter((p) => !String(p.status_label || p.status || '').trim().toUpperCase().startsWith('RETIRED'))
    .filter((p) => !isHighSchoolPlayer(p))
    .map((stageRow) => {
      const id = String(stageRow.playerid);
      const statsRow = activeStatsById.get(id);
      return statsRow
        ? { ...stageRow, ...statsRow, highest_level_label: stageRow.highest_level_label, status_label: stageRow.status_label, display_status_label: stageRow.display_status_label, has_2026_stats: true }
        : { ...stageRow, has_2026_stats: false, season_stats_pending: true };
    });

  const allTimeSeenIds = new Set<string>();
  const allTimeMerged: Row[] = [];
  if (loadAllTime) {
    for (const p of allTimeRosterRows) {
    const sourceId = String(p.playerid);
    const id = canonicalTbcIds.get(sourceId) || sourceId;
    const stageRow = stageMap.get(sourceId);
    const mergedRow: Row = { ...(stageRow || {}), ...p, playerid: id };
    // The school affiliation determines WHERE the card appears. The shared
    // identity determines WHO it represents. Do not overwrite a Dobson
    // alumnus's playing history with his current Hamilton coaching role.
    if (isHighSchoolPlayer(mergedRow) && !isRetiredCoachCard(mergedRow)) continue;
    if (canonicalTbcIds.has(sourceId)) {
      mergedRow.level_label = mergedRow.level_label || mergedRow.career_highlevel;
    }
    if (allTimeSeenIds.has(id)) continue;
    allTimeMerged.push(mergedRow);
    allTimeSeenIds.add(id);
  }

  for (const p of stageRows) {
    const sourceId = String(p.playerid);
    const id = canonicalTbcIds.get(sourceId) || sourceId;
    // Dobson's historical TBC row can have an older staged copy. Do not
    // re-introduce it as a second card after the alumni row used the YAT ID.
    if (!allTimeSeenIds.has(id) && (!isHighSchoolPlayer(p) || isRetiredCoachCard(p))) {
      allTimeMerged.push({ ...p, playerid: id });
      allTimeSeenIds.add(id);
    }
  }
  }

  // A person with two schools: one card, one chapter per school (CLAUDE.md;
  // src/lib/playerChapters.ts). On this school's page his card shows this
  // school's chapter (status, level, team); the card back's toggle shows the
  // others. People with one school are not touched.
  const chapterRows = [...activeMerged, ...allTimeMerged, ...currentTeamRoster];
  const chapterSources = chapterRows.length
    ? await getPlayerChapterSources(chapterRows.flatMap((p) => [String(p.yatid || ''), String(p.playerid || '')]))
        .catch((error) => {
          console.error('getPlayerChapterSources failed; cards keep their own fields', { resolvedHsid, error });
          return new Map<string, PlayerChapterSource>();
        })
    : new Map<string, PlayerChapterSource>();
  for (const row of chapterRows) {
    const source = chapterSources.get(String(row.yatid || '')) || chapterSources.get(String(row.playerid || ''));
    if (!source) continue;
    const chapters = buildPlayerChapters(source);
    if (chapters.length < 2) continue;
    const here = chapters[defaultChapterIndex(chapters, resolvedHsid)];
    Object.assign(row, chapterCardFields(here), { chapters });
  }

  // Coaches first, then A-Z - the same order the gallery's filter script
  // keeps, so the first frame already shows it (no reshuffle on load).
  const isCoachRow = (p: Record<string, unknown>) => /(?:^|[ -])COACH(?:$|[ -])/.test(String(p.status_label || '').trim().toUpperCase());
  const allTimeSorted = sortAllTimePlayers(allTimeMerged);
  const activeStatsMap = new Map(
    [...activeMerged, ...tributeSourceRows]
      .filter(hasReal2026Stats)
      .map((p) => [String(p.playerid), p])
  );

  // Keep the established tribute on its historical card. Borrowed statistics
  // do not make the tribute player's own ID an Active 2026 participant.
  const allTimeFrontRoster = [...allTimeSorted.filter(isCoachRow), ...allTimeSorted.filter((p) => !isCoachRow(p))].map((p) => {
    const id = String(p.playerid);
    const tributeOverride = getTributeOverride(resolvedHsid, id);
    const tributeStatsRow = tributeOverride ? activeStatsMap.get(tributeOverride.sourcePlayerId) : null;

    if (tributeOverride && tributeStatsRow) {
      return applyTributeStatOverride(p, tributeStatsRow, tributeOverride);
    }

    return p;
  });

  const activeSortedRoster = sortActivePlayers(activeMerged);
  const levelRankOf = (row: Record<string, unknown>) => LEVEL_RANK[resolvedLevel(row)] ?? 99;
  const statusOf = (row: Record<string, unknown>) => row.status_label || row.status;
  const [schoolSponsorDemo, galleryAssignments] = await sponsorSelection;
  const withDemo = (section: SponsorSection) => {
    const eligible = galleryAssignments.filter(card => card.sections.includes(section));
    const local = eligible.filter(card => card.schoolIds !== '*');
    const global = eligible.filter(card => card.schoolIds === '*');
    const replacement = local.find(card => card.placement !== 'add');
    const defaultCard = global.find(card => card.placement !== 'add') ||
      (section === 'active' ? (schoolSponsorDemo?.mlb ? schoolSponsorDemo : null) : sponsorCardsFor(String(resolvedHsid), section)[0]);
    const selected = [replacement || defaultCard, ...local.filter(card => card.placement === 'add')].filter(Boolean);
    return Array.from(new Map(selected.flatMap(card => card ? [[card.id, card] as const] : [])).values());
  };
  const activeSponsors = withDemo("active");
  const currentSponsors = withDemo("current");
  const allTimeSponsors = withDemo("alltime");
  const activeSponsorAt = sponsorSlot("active", activeSortedRoster, levelRankOf, statusOf);
  const allRosterIds = Array.from(new Set([
    ...activeMerged.map((p) => String(p.playerid)),
    ...allTimeMerged.map((p) => String(p.playerid)),
    ...currentTeamRoster.map((p) => String(p.playerid)),
  ])).filter(Boolean);

  const [frontImageMap, headshotMap] = await Promise.all([
    allRosterIds.length
      ? getBatchDesignatedPlayerImages(allRosterIds, "YATSTATS_FRONT").catch((error) => {
          console.error("getBatchDesignatedPlayerImages failed", { resolvedHsid, imageType: "YATSTATS_FRONT", error });
          return emptyImageMap();
        })
      : Promise.resolve(emptyImageMap()),
    allRosterIds.length
      ? getBatchPlayerHeadshots(allRosterIds).catch((error) => {
          console.error("getBatchPlayerHeadshots failed", { resolvedHsid, error });
          return emptyImageMap();
        })
      : Promise.resolve(emptyImageMap()),
  ]);

  // A shared team link (?team=2017): the page arrives already on the
  // All-Time list, filtered and ordered for that team (the other cards are
  // there, hidden), so nothing switches or reshuffles once it loads.
  const allTimeCards = teamYear
    ? teamYearCardOrder(allTimeFrontRoster, teamYear)
    : allTimeFrontRoster.map((player) => ({ player, onTeam: true }));

  // Hamilton-only canary. Include the ordinary home gallery in previews;
  // never change the canonical school URL or label alternate share views.
  const hubSchema = resolvedHsid === "5004" && shareBaseUrl === "https://hamilton.az.yatstats.com" && !teamYear && !qp.player && !qp.view && !(headersList.get("x-search") || "")
    ? schoolHubJsonLd(schoolName, shareSchoolLocation, shareBaseUrl, activeSortedRoster)
    : null;

  return (
    <>
      {hubSchema ? <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(hubSchema) }} /> : null}
      <SponsorCardPlacer />
      <section id="sec-active" className={`yat-section${teamYear ? '' : ' visible'}`}>
        <div className="yat-grid" id="active-grid">
          {activeSortedRoster.length === 0 ? (
            <>
              <EmptyGrid icon="⚾" title="No active alumni found" sub={<a href="#sec-alltime">View historical alumni in All-Time</a>} />
              {withSponsors([], 0, activeSponsors, "active")}
            </>
          ) : (
            withSponsors(activeSortedRoster.map((p, i) => {
              const playerId = String(p.playerid);

              return (
                <div
                  key={`active-wrap-${playerId}`}
                  data-player-card-wrap="true"
                  data-playerid={playerId}
                  style={{
                    display: ACTIVE_GALLERY_STATUSES.includes(String(p.status_label || p.status || '').trim().toUpperCase())
                      ? undefined
                      : 'none',
                  }}
                >
                  <PlayerCard deferScheduleSnapshot
                    key={`active-${playerId}`}
                    player={p}
                    resolvedHsid={resolvedHsid}
                    frontImageUrl={frontImageMap.get(playerId)?.image_url ?? null}
                    headshotUrl={headshotMap.get(playerId)?.image_url ?? null}
                    shareBaseUrl={shareBaseUrl}
                    schoolName={shareSchoolName}
                    schoolLocation={shareSchoolLocation}
                    eager={i < 4}
                  />
                </div>
              );
            }), activeSponsorAt, activeSponsors, "active")
          )}
        </div>
        <div className="yat-gallery-end-runway" aria-hidden="true" style={{height:'clamp(96px, 16dvh, 180px)',pointerEvents:'none'}} />
      </section>

      <section
        id="sec-alltime"
        className={`yat-section${teamYear ? ' visible' : ''}`}
        data-alltime-team-year-filter={teamYear || undefined}
      >
        <AllTimeOnDemandNavigation loaded={loadAllTime} />
        <div className="yat-grid" id="alltime-grid">
          {!loadAllTime ? (
            <div className="yat-gallery-loading" role="status" aria-live="polite">Loading All-Time alumni…</div>
          ) : allTimeFrontRoster.length === 0 ? (
            <>
              <EmptyGrid icon="⚾" title="No alumni found" sub="Check back as we continue building the database" />
              {withSponsors([], 0, allTimeSponsors, "alltime")}
            </>
          ) : (
            withSponsors(allTimeCards.map(({ player: p, onTeam }, i) => {
              const playerId = String(p.playerid);
              const card = (
                <PlayerCard deferScheduleSnapshot
                  key={`alltime-${playerId}`}
                  player={p}
                  resolvedHsid={resolvedHsid}
                  frontImageUrl={frontImageMap.get(playerId)?.image_url ?? null}
                  headshotUrl={headshotMap.get(playerId)?.image_url ?? null}
                  shareBaseUrl={shareBaseUrl}
                  schoolName={shareSchoolName}
                  schoolLocation={shareSchoolLocation}
                  isAllTime
                  eager={onTeam && i < 4}
                />
              );
              // Team links wrap each card (like the Active list) so the
              // other years can start hidden; the filter shows them again
              // when the team is cleared.
              return teamYear ? (
                <div
                  key={`alltime-wrap-${playerId}`}
                  data-player-card-wrap="true"
                  data-playerid={playerId}
                  style={{ display: onTeam ? undefined : 'none' }}
                >
                  {card}
                </div>
              ) : card;
            }), sponsorSlot("alltime", allTimeCards.map(({ player }) => player), levelRankOf, statusOf), allTimeSponsors, "alltime")
          )}
        </div>
        <div className="yat-gallery-end-runway" aria-hidden="true" style={{height:'clamp(96px, 16dvh, 180px)',pointerEvents:'none'}} />
      </section>

      <section id="sec-news" className="yat-section">
        <div className="yat-news-wrap">
          <div className="yat-news-header"><div /></div>
          <NewsGallery hsid={resolvedHsid} />
        </div>
      </section>

      <section id="sec-current" className="yat-section">
        <div className="yat-grid" id="current-grid">
          {currentTeamRoster.length === 0 ? (
            <>
              <EmptyGrid icon="🏟️" title="Current Team Roster" sub={`The current ${schoolName} varsity roster will appear here once the season begins.`} />
              {withSponsors([], 0, currentSponsors, "current")}
            </>
          ) : (
            withSponsors(currentTeamRoster.map((p) => {
              const playerId = String(p.playerid);
              return (
                <PlayerCard deferScheduleSnapshot
                  key={`current-${playerId}`}
                  player={p}
                  resolvedHsid={resolvedHsid}
                  frontImageUrl={frontImageMap.get(playerId)?.image_url ?? null}
                  headshotUrl={headshotMap.get(playerId)?.image_url ?? null}
                  shareBaseUrl={shareBaseUrl}
                  schoolName={shareSchoolName}
                  schoolLocation={shareSchoolLocation}
                />
              );
            }), sponsorSlot("current", currentTeamRoster, levelRankOf, statusOf), currentSponsors, "current")
          )}
        </div>
        <div className="yat-gallery-end-runway" aria-hidden="true" style={{height:'clamp(96px, 16dvh, 180px)',pointerEvents:'none'}} />
      </section>

      <section id="sec-fantasy" className="yat-section">
        <SchoolBracket hsid={resolvedHsid} />
      </section>

      <section id="sec-mentor" className="yat-section">
        <Placeholder icon="🤝" title="CONNECT & CONTRIBUTE PORTAL" body={`Share photos, memories and news tips about ${schoolName} alumni, request a personalized message from a player, and support a player or the school. Coming soon.`} />
      </section>

      <section id="sec-partner" className="yat-section">
        <PartnerProgramPage />
      </section>
    </>
  );
}
