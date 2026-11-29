-- Additive evidence capture; no writes to canonical player or team assignments.
BEGIN;
CREATE TABLE IF NOT EXISTS public.independent_roster_feed_snapshots (
 provider text NOT NULL CHECK(provider IN ('iscore','mlb_api')),
 league_code text NOT NULL,
 season_year integer NOT NULL,
 source_season_id text NOT NULL,
 source_team_id text NOT NULL,
 source_team_name text NOT NULL,
 source_url text NOT NULL,
 observed_on date NOT NULL,
 observed_at timestamptz NOT NULL DEFAULT now(),
 payload_hash text NOT NULL,
 members jsonb NOT NULL CHECK(jsonb_typeof(members)='array' AND jsonb_array_length(members)>0),
 PRIMARY KEY(provider,league_code,source_season_id,source_team_id,observed_on,payload_hash)
);
CREATE INDEX IF NOT EXISTS independent_roster_feed_snapshot_latest ON public.independent_roster_feed_snapshots(provider,league_code,source_season_id,source_team_id,observed_at DESC);
CREATE TABLE IF NOT EXISTS public.independent_roster_feed_transactions (
 provider text NOT NULL,
 source_transaction_id text NOT NULL,
 source_player_id text NOT NULL,
 effective_date date NOT NULL,
 source_url text NOT NULL,
 payload jsonb NOT NULL,
 fetched_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(provider,source_transaction_id)
);
CREATE TABLE IF NOT EXISTS public.independent_roster_feed_runs (
 id bigserial PRIMARY KEY,
 observed_at timestamptz NOT NULL DEFAULT now(),
 provider text NOT NULL,
 league_code text NOT NULL,
 source_season_id text NOT NULL,
 expected_teams integer NOT NULL,
 fetched_teams integer NOT NULL,
 member_rows integer NOT NULL,
 errors jsonb NOT NULL DEFAULT '[]'
);
CREATE OR REPLACE VIEW public.v_independent_roster_feed_memberships AS
WITH latest AS (
 SELECT DISTINCT ON (provider,league_code,source_season_id,source_team_id) *
 FROM public.independent_roster_feed_snapshots
 ORDER BY provider,league_code,source_season_id,source_team_id,observed_at DESC,payload_hash
)
SELECT s.provider,s.league_code,s.season_year,s.source_season_id,s.source_team_id,s.source_team_name,s.source_url,s.observed_on,s.observed_at,
 m->>'id' AS source_player_id,m->>'name' AS source_player_name,m->>'dob' AS birth_date,
 m->>'status' AS source_roster_status, m->>'active' AS provider_active
FROM latest s CROSS JOIN LATERAL jsonb_array_elements(s.members) m;
COMMENT ON VIEW public.v_independent_roster_feed_memberships IS 'Evidence only: provider active flags can be stale and never alone prove current assignment. Preserve last successful snapshot; no implicit release on failed/empty feed.';

COMMIT;
