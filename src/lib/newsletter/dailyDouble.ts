/**
 * The Daily Digest's Daily Double (Pete, Nov 30 2026; his dd-phone design): two cards side by
 * side under the THE DAILY DOUBLE / DID YOU KNOW...? starburst.
 * - Left: the school's news, as a flyer (only schools with one; Hamilton today).
 * - Right: the founding partner's card, the same sponsor card every gallery page shows
 *   (src/lib/sponsorFlipCards.ts, payroll-impact-2026), linked to its funnel.
 * Each card is a flip card's face (Pete, Nov 30 2026): 5:7, with the site's light-theme card shadow
 * drawn into the picture (email apps drop CSS shadows). The flyer sits on a blurred copy of itself
 * to fill the card. Pictures live in public/img/newsletter and are served by the school's own site.
 */
export type DailyDoubleCard = { path: string; alt: string; url: string };

export const DAILY_DOUBLE_LOGO = 'img/newsletter/daily-double-logo.png';

export const FOUNDING_PARTNER: DailyDoubleCard & { name: string } = {
  name: 'Payroll Impact',
  path: 'img/newsletter/daily-double-payroll-impact.jpg',
  alt: 'Business owners, stop leaving runners on base. Learn how your employees can score and you win too. Learn more.',
  // The funnel, as Pete sent it (Nov 30 2026).
  url: 'https://www.armsreachdigital.agency/pcmp',
};

// The school's news, by hsid.
const IN_THE_NEWS: Record<number, DailyDoubleCard> = {
  // Pete's flyer (Nov 30 2026): Saturday, December 12, 2026, the dedication of Coach Mike Woods
  // Field at 1:00 PM, then the Hamilton Baseball Alumni Game after the dedication.
  5004: {
    path: 'img/newsletter/daily-double-hamilton-woods-field-2026.jpg',
    alt: 'Hamilton Baseball Field Dedication & Alumni Game, Saturday, December 12th: Dedication of Coach Mike Woods Field 1:00 PM; Hamilton Baseball Alumni Game, game begins after the dedication.',
    // The card opens the school's ACTIVE ALUMNI NEWS (Pete, Dec 2 2026), like the default card.
    url: 'https://hamilton.az.yatstats.com/?utm_source=daily_digest&utm_medium=email&utm_campaign=hamilton_alumni_2026#sec-news',
  },
};

// Pete's arch design (Nov 30 2026): the starburst arches over the cards, and a red badge in the
// logo's yellow lettering sits under each card (PROGRAM ANNOUNCEMENT, SPONSOR ANNOUNCEMENT).
// Email apps can't overlap pieces, so it is drawn as one picture (public/img/newsletter/daily-double,
// drawn by scripts/newsletter-daily-double-art.cjs) and cut into slices: the top band, then one
// slice per card, each linked to its card.
// - wide: the two cards side by side under the wide burst. 1200 px, shown at 600 (computers).
// - stack: one card wide, the cards one above the other under a burst as wide as the card (Pete,
//   Nov 30 2026: "when they're stacked, the daily double becomes the same width as the one card").
//   700 px, shown at 350 (phones).
// The burst and the sponsor's card are the same for every school. The left card is the school's
// own announcement (Hamilton's flyer), or else its default card (Pete, Nov 30 2026: "We need a
// default program announcement for EVERY SCHOOL"), drawn once per school with its masthead
// (newsletterImages.dailyDoubleDefaultPictures): `default` marks that slice.
export type DailyDoubleSlices = { top: string; cells: { path: string; width: number; link?: 'news' | 'partner'; default?: 'left' | 'stack' }[] };
export type DailyDoubleArt = { wide?: DailyDoubleSlices; stack: DailyDoubleSlices };
const ART = 'img/newsletter/daily-double/';
const PARTNER_WIDE = { path: `${ART}pair-partner.jpg`, width: 300, link: 'partner' as const };
const PARTNER_STACK = { path: `${ART}stack-partner.jpg`, width: 350, link: 'partner' as const };
const ART_BY_SCHOOL: Record<number, DailyDoubleArt> = {
  5004: {
    wide: { top: `${ART}pair-top.jpg`, cells: [{ path: `${ART}5004-left.jpg`, width: 300, link: 'news' }, PARTNER_WIDE] },
    stack: { top: `${ART}stack-top.jpg`, cells: [{ path: `${ART}5004-stack-1.jpg`, width: 350, link: 'news' }, PARTNER_STACK] },
  },
};
const ART_DEFAULT: DailyDoubleArt = {
  wide: { top: `${ART}pair-top.jpg`, cells: [{ path: '', width: 300, link: 'news', default: 'left' }, PARTNER_WIDE] },
  stack: { top: `${ART}stack-top.jpg`, cells: [{ path: '', width: 350, link: 'news', default: 'stack' }, PARTNER_STACK] },
};

export function dailyDouble(hsid: number): { news?: DailyDoubleCard; partner: typeof FOUNDING_PARTNER; art: DailyDoubleArt } {
  return { news: IN_THE_NEWS[hsid], partner: FOUNDING_PARTNER, art: IN_THE_NEWS[hsid] && ART_BY_SCHOOL[hsid] ? ART_BY_SCHOOL[hsid] : ART_DEFAULT };
}
