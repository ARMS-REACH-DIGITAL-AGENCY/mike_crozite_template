-- Review before production. Preserve all sponsor identities and artwork.
-- Legacy school demos (including Baxter) now occupy Active Alumni only.
BEGIN;
ALTER TABLE public.sponsor_gallery_demos
  ADD COLUMN IF NOT EXISTS gallery text NOT NULL DEFAULT 'active' CHECK (gallery IN ('active','alltime','current')),
  ADD COLUMN IF NOT EXISTS scope text NOT NULL DEFAULT 'school',
  ADD COLUMN IF NOT EXISTS card_format text NOT NULL DEFAULT 'artwork' CHECK (card_format IN ('artwork','player')),
  ADD COLUMN IF NOT EXISTS mlb_team_id integer CHECK (mlb_team_id IN (108,109,110,111,112,113,114,115,116,117,118,119,120,121,133,134,135,136,137,138,139,140,141,142,143,144,145,146,147,158)),
  ADD COLUMN IF NOT EXISTS flip_label text CHECK (length(flip_label)<=24),
  ADD COLUMN IF NOT EXISTS mascot_cutout_key text,
  ADD COLUMN IF NOT EXISTS established_year integer CHECK (established_year BETWEEN 1800 AND 2100),
  ADD COLUMN IF NOT EXISTS world_series_years integer[] NOT NULL DEFAULT '{}' CHECK (cardinality(world_series_years)<=100);
ALTER TABLE public.sponsor_gallery_demos ADD CONSTRAINT sponsor_gallery_demo_scope CHECK ((gallery='alltime' AND scope='platform') OR (gallery IN ('active','current') AND scope='school'));
CREATE UNIQUE INDEX sponsor_gallery_demos_one_school_slot ON public.sponsor_gallery_demos(hsid,gallery) WHERE active AND scope='school';
CREATE UNIQUE INDEX sponsor_gallery_demos_one_platform_slot ON public.sponsor_gallery_demos(gallery) WHERE active AND scope='platform';
-- The stricter gallery-specific indexes replace the old one-card-per-school index.
DROP INDEX public.sponsor_gallery_demos_one_active;
GRANT SELECT (gallery,scope,card_format,mlb_team_id,flip_label,mascot_cutout_key,established_year,world_series_years) ON public.sponsor_gallery_demos TO authenticator;
COMMIT;
