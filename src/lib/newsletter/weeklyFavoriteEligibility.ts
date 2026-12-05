import { ACTIVE_GALLERY_STATUSES } from '../galleryStatuses';
import { OFFICIAL_LEVELS } from '../officialLevels';

// Only the Gazette stats table is filtered. The fan's saved favorites, the
// transactions list, and the tournament's frozen player/stat ledgers are untouched.
const statuses = new Set(ACTIVE_GALLERY_STATUSES);
const levels = new Set<string>(OFFICIAL_LEVELS.filter(l => l !== 'HIGH SCHOOL'));
const normalize = (v: unknown) => String(v ?? '').trim().toUpperCase();
export type WeeklyFavoriteCard = { yatid: string; status_label?: unknown; display_status_label?: unknown; level_label?: unknown; display_level_label?: unknown; highest_level_label?: unknown };
export function isWeeklyStatsFavorite(card: WeeklyFavoriteCard): boolean {
  const status = normalize(card.status_label) || normalize(card.display_status_label);
  const level = normalize(card.level_label), display = normalize(card.display_level_label);
  if (!statuses.has(status) || ['HS','HIGH SCHOOL'].includes(level) || ['HS','HIGH SCHOOL'].includes(display)) return false;
  return levels.has(level) || levels.has(display) || (status === 'FREE AGENT' && levels.has(normalize(card.highest_level_label)));
}
const list=(values: Iterable<string>)=>[...values].map(v=>"'"+v.replace(/'/g,"''")+"'").join(', ');
// Same eligibility condition for new zero rows, using the latest official
// card chosen by the publisher. No lookup against a different database.
export function weeklyFavoriteCardSql(alias: 'f' | 'c' = 'f'): string {
  const status="upper(btrim(coalesce(nullif(btrim("+alias+".status_label),''),"+alias+".display_status_label,'')))";
  const field=(name: string)=>"upper(btrim(coalesce("+alias+"."+name+",'')))";
  const current=field('level_label'), display=field('display_level_label'), high=field('highest_level_label');
  return "("+status+" IN ("+list(statuses)+") AND "+current+" NOT IN ('HS','HIGH SCHOOL') AND "+display+" NOT IN ('HS','HIGH SCHOOL') AND ("+current+" IN ("+list(levels)+") OR "+display+" IN ("+list(levels)+") OR ("+status+"='FREE AGENT' AND "+high+" IN ("+list(levels)+"))))";
}
export async function readWeeklyStatsFavoriteIds(db:{query(sql:string,values?:any[]):Promise<{rows:Record<string,any>[]}>},ids:string[]):Promise<string[]> {
  if (!ids.length) return [];
  const {rows}=await db.query(`SELECT DISTINCT ON (f.yatid) f.yatid,f.status_label,f.display_status_label,f.level_label,f.display_level_label,f.highest_level_label
    FROM public.flip_card_front_stage f WHERE f.yatid=ANY($1::text[])
    ORDER BY f.yatid,f.stage_updated_at DESC NULLS LAST,f.hsid`,[ids]);
  const eligible=new Set(rows.filter(r=>isWeeklyStatsFavorite(r as WeeklyFavoriteCard)).map(r=>String(r.yatid)));
  return ids.filter(id=>eligible.has(id));
}
