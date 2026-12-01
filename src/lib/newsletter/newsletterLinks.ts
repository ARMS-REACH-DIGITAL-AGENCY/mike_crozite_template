/**
 * Links in the newsletters (Pete, Nov 30 2026: "every player's name links to his profile page,
 * every school links to its homepage subdomain"; Dec 1 2026: pro and college teams open Global
 * Search on CURRENT TEAM with that team's players). "Our goal is to get them sticky on the site."
 *
 * The story writers tag each name with its identity when they write it (they hold the YAT ID, the
 * hsid and the Team ID), and the stories are stored with the tags:
 *   [[s:5004|No. 1 Hamilton (Chandler, AZ)]]   a school (hsid)
 *   [[p:YAT000123:5004|Drew Swift]]            a player (YAT ID, then his school's hsid)
 *   [[t:4432|Las Vegas Aviators]]               a real-life team (teamid_universe_mapping)
 * The layouts turn tags into links from the addresses the edition reader looked up (a school's
 * saved address in school_success, never a derived one), and the plain-text version keeps only
 * the words. A tag whose address isn't known stays plain words. Pure: no database, no network.
 */
import { toSlugFromDisplay } from '../slug';

const clean = (label: string) => String(label ?? '').replace(/\[\[|\]\]|\|/g, ' ').replace(/\s+/g, ' ').trim();
const idOk = (id: unknown) => /^[A-Za-z0-9_-]{1,40}$/.test(String(id ?? ''));

/** A school's name, tagged with its hsid (no tag without one). */
export function tagSchool(hsid: number | string | null | undefined, label: string): string {
  const id = Number(hsid);
  return Number.isInteger(id) && id > 0 && clean(label) ? `[[s:${id}|${clean(label)}]]` : label;
}
/** A player's name, tagged with his YAT ID and his school's hsid (the profile lives under it). */
export function tagPlayer(yatid: string | null | undefined, hsid: number | string | null | undefined, label: string): string {
  const id = String(yatid ?? '').trim(), school = Number(hsid);
  return /^YAT\d{6,}$/.test(id) && Number.isInteger(school) && school > 0 && clean(label) ? `[[p:${id}:${school}|${clean(label)}]]` : label;
}
/** A real-life team's name, tagged with its Team ID. */
export function tagTeam(teamid: string | number | null | undefined, label: string): string {
  return idOk(teamid) && clean(label) ? `[[t:${String(teamid)}|${clean(label)}]]` : label;
}

const TAG = /\[\[([spt]):([A-Za-z0-9_:-]{1,60})\|([^\]|]*)\]\]/g;
/** The words only (plain text, subject lines, headlines). */
export const untag = (text: string): string => String(text ?? '').replace(TAG, (_m, _k, _id, label) => label);

export type TagRef = { kind: 's' | 'p' | 't'; id: string; hsid?: number };
/** Every tag in some text: what the edition reader looks up. */
export function tagsIn(text: string): TagRef[] {
  const out: TagRef[] = [];
  for (const m of String(text ?? '').matchAll(TAG)) {
    if (m[1] === 'p') { const [yatid, hsid] = m[2].split(':'); out.push({ kind: 'p', id: yatid, hsid: Number(hsid) }); }
    else out.push({ kind: m[1] as 's' | 't', id: m[2] });
  }
  return out;
}

/** The addresses an edition's links go to, looked up by the edition reader. */
export type LinkBook = {
  /** hsid -> the school's saved address (school_success.microsite_url). */
  schools: Record<string, string>;
  /** The fan's own hub: team links open its Global Search. */
  hub?: string;
};
const withSlash = (u: string) => u.replace(/\/+$/, '') + '/';
export function schoolUrl(book: LinkBook | undefined, hsid: number | string): string | undefined {
  const u = book?.schools?.[String(hsid)];
  return u && /^https:\/\//.test(u) ? withSlash(u) : undefined;
}
/** A player's profile: his school's address, /<hsid>/player/<YAT ID>/<slug> (the site's own form). */
export function playerUrl(book: LinkBook | undefined, yatid: string, hsid: number | string, name: string): string | undefined {
  const site = schoolUrl(book, hsid);
  return site && /^YAT\d{6,}$/.test(yatid) ? `${site}${Number(hsid)}/player/${yatid}/${toSlugFromDisplay(name)}` : undefined;
}
/** A real-life team: the fan's hub with Global Search open on that team (?teamSearch=<Team ID>). */
export function teamUrl(book: LinkBook | undefined, teamid: string): string | undefined {
  if (!book?.hub || !idOk(teamid)) return undefined;
  try { const u = new URL(book.hub); u.search = ''; u.hash = ''; u.searchParams.set('teamSearch', teamid); return u.toString(); } catch { return undefined; }
}

const escAttr = (v: string) => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/**
 * Tags to links in text that is already HTML-escaped (tags survive escaping unchanged). The
 * link keeps the text's own color and weight; `style` adds to it.
 */
export function linkTags(escapedHtml: string, book: LinkBook | undefined, style = 'color:inherit;text-decoration:underline', seen?: Set<string>): string {
  return String(escapedHtml ?? '').replace(TAG, (_m, kind: string, id: string, label: string) => {
    // seen: link each name only where it first appears (the Gazette, under Gmail's 102 KB clip).
    if (seen) { const key = kind + ':' + id.split(':')[0]; if (seen.has(key)) return label; seen.add(key); }
    let url: string | undefined;
    if (kind === 's') url = schoolUrl(book, id);
    else if (kind === 'p') { const [yatid, hsid] = id.split(':'); url = playerUrl(book, yatid, hsid, label.replace(/&#39;|&amp;|&quot;/g, ' ')); }
    else url = teamUrl(book, id);
    return url ? `<a href="${escAttr(url)}" style="${style}">${label}</a>` : label;
  });
}
