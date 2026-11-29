-- The send switch (alumni_newsletter_control.approved_layout_version) lists each
-- approved layout by name, separated by commas (Pete, Nov 25 2026: one Digest
-- layout and one Gazette layout, e.g. 'daily-digest-phone8-v2,gazette-test3-v1').
-- The database claim gate compared the whole list to one layout name, so once the
-- list held two names it silently suppressed every Daily Digest claim (found in
-- the Nov 29 2026 simulation: 30 of 30 fans blocked). Now a Digest is claimed only
-- when its own Digest layout is in the list, and a Gazette only when its own
-- Gazette layout is. The trigger and the list itself are unchanged.
BEGIN;
CREATE OR REPLACE FUNCTION public.enforce_alumni_newsletter_approval()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog'
AS $function$
BEGIN
  IF NEW.status = 'sending' AND NOT EXISTS (
    SELECT 1 FROM public.alumni_newsletter_control c
    CROSS JOIN LATERAL unnest(string_to_array(coalesce(c.approved_layout_version, ''), ',')) AS a(layout)
    WHERE c.singleton = true AND c.enabled = true
      AND btrim(a.layout) = NEW.template_version
      AND CASE TG_TABLE_NAME
            WHEN 'alumni_daily_email_delivery' THEN NEW.template_version LIKE 'daily-digest-%'
            WHEN 'alumni_weekly_email_delivery' THEN NEW.template_version LIKE 'gazette-%'
            ELSE false END
  ) THEN
    -- Legacy code sends only after INSERT ... RETURNING yields a claim.
    -- Returning NULL suppresses that claim without inventing delivery records.
    RETURN NULL;
  END IF;
  RETURN NEW;
END;
$function$;
COMMIT;
