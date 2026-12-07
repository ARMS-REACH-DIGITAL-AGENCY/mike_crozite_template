-- Existing SPR identity sequence remains authoritative. No table, registry, or sponsor IDs are created by this migration.
-- Apply to an isolated QA branch first; deploy manager only after review.
BEGIN;
ALTER TABLE public.sponsor_gallery_cards DROP CONSTRAINT IF EXISTS sponsor_gallery_cards_legacy_demo_id_key;
DROP INDEX IF EXISTS public.sponsor_gallery_cards_one_active_slot;
DROP INDEX IF EXISTS public.sponsor_gallery_demos_one_active;
CREATE UNIQUE INDEX IF NOT EXISTS sponsor_gallery_cards_one_active_assignment
  ON public.sponsor_gallery_cards (legacy_demo_id, COALESCE(hsid,''), gallery)
  WHERE active AND legacy_demo_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS sponsor_gallery_cards_one_active_replacement
  ON public.sponsor_gallery_cards (COALESCE(hsid,''),gallery)
  WHERE active AND COALESCE(graphics->>'placement','replace') <> 'add';
CREATE UNIQUE INDEX IF NOT EXISTS sponsor_gallery_demos_one_active_mlb
  ON public.sponsor_gallery_demos (mlb_team_id) WHERE active AND mlb_team_id IS NOT NULL;
COMMIT;
