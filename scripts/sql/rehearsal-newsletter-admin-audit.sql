-- Simulation-only first: apply to the verified QA endpoint, never production
-- until the owner approves the separately scheduled production audit.
CREATE TABLE IF NOT EXISTS public.newsletter_delivery_audit_events (
  report_date date NOT NULL,
  cadence text NOT NULL CHECK (cadence IN ('daily','weekly')),
  recipient_email text NOT NULL,
  status text NOT NULL,
  provider_http integer,
  provider_code text,
  provider_email_id text,
  provider_status text,
  provider_checked_at timestamptz,
  observed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (report_date,cadence,recipient_email)
);
CREATE TABLE IF NOT EXISTS public.newsletter_admin_audit_delivery (
  report_date date PRIMARY KEY,
  status text NOT NULL CHECK (status IN ('sending','queued','failed','unknown')),
  provider_email_id text,
  detail text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT,INSERT,UPDATE ON public.newsletter_delivery_audit_events,public.newsletter_admin_audit_delivery TO authenticator;
