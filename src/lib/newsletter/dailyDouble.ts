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
    url: 'https://hamilton.az.yatstats.com/?utm_source=daily_digest&utm_medium=email&utm_campaign=hamilton_alumni_2026',
  },
};

export function dailyDouble(hsid: number): { news?: DailyDoubleCard; partner: typeof FOUNDING_PARTNER } {
  return { news: IN_THE_NEWS[hsid], partner: FOUNDING_PARTNER };
}
