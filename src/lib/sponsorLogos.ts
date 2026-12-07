// Sponsor logos (Pete, Dec 8 2026). A sponsor's logo files live in S3 under
// sponsor-logos/<SPR ID>/, one new file per upload, so a replacement never
// overwrites (or gets cached as) the old one. The splash finds a school's logo
// through sponsor_brands, linked to the sponsor by external_partner_id = SPR ID.
export const SPONSOR_LOGO_TAG = 'splash-sponsor';
export const SPONSOR_LOGO_MAX_SIDE = 1600;

export const sprId = (value: string) => /^SPR\d{6}$/.test(value) ? value : '';

/** sponsor-logos/SPR000034/logo-20261208T153000Z-1a2b3c4d.png */
export function sponsorLogoKey(spr: string, at: Date, nonce: string): string {
  if (!sprId(spr)) throw new Error('Invalid sponsor ID');
  if (!/^[a-f0-9]{8}$/.test(nonce)) throw new Error('Invalid nonce');
  const stamp = at.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  return `sponsor-logos/${spr}/logo-${stamp}-${nonce}.png`;
}

export const isSponsorLogoKey = (key: string) =>
  /^sponsor-logos\/SPR\d{6}\/logo-\d{8}T\d{6}Z-[a-f0-9]{8}\.png$/.test(key);

/** Never enlarge a logo; only bring a very large one down to the max side. */
export function logoSize(width: number, height: number, max = SPONSOR_LOGO_MAX_SIDE) {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}
