-- Additive only: school gallery demos are not players, sponsors' paid orders or splash/footer campaigns.
CREATE TABLE IF NOT EXISTS public.sponsor_gallery_demos (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  hsid text NOT NULL CHECK (hsid ~ '^[0-9]{1,10}$'),
  sponsor_name text NOT NULL CHECK (length(btrim(sponsor_name)) BETWEEN 1 AND 80),
  message text NOT NULL DEFAULT '' CHECK (length(message) <= 140),
  destination_url text CHECK (destination_url IS NULL OR destination_url ~ '^https://'),
  front_key text,
  back_key text,
  active boolean NOT NULL DEFAULT true,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  retired_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS sponsor_gallery_demos_one_active
  ON public.sponsor_gallery_demos(hsid) WHERE active;
REVOKE ALL ON public.sponsor_gallery_demos FROM PUBLIC, authenticated, authenticator;
GRANT SELECT (id, hsid, sponsor_name, message, destination_url, front_key, back_key, active)
  ON public.sponsor_gallery_demos TO authenticator;
