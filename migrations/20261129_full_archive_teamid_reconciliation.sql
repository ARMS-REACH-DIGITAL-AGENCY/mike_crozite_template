-- Preserve historical queue entries; refresh all IDs from complete source views.
-- The return counts refer only to the current refresh, never stale queue records.
BEGIN;
CREATE OR REPLACE FUNCTION public.refresh_tbc_teamid_reconciliation_queue()
RETURNS TABLE (unmapped integer,incomplete integer,invalid_id integer,resolved integer,queue_rows integer)
LANGUAGE plpgsql SECURITY INVOKER
SET search_path = public,pg_temp
AS $reconcile$
BEGIN
  -- The complete source views preserve the archive, live overlay and newly
  -- imported official college records before identity holds/reassignments.
  -- The previous legacy raw tables contain only a subset of the archive.
  RETURN QUERY
  WITH feed AS MATERIALIZED (
    SELECT NULLIF(BTRIM(teamid),'') AS teamid,year,
      CASE WHEN year='2026' THEN 'current_batting_2026' ELSE 'historical_batting' END::text AS source
      FROM public.v_tbc_batting_all_seasons_source
    UNION ALL SELECT NULLIF(BTRIM(teamid),''),year,
      CASE WHEN year='2026' THEN 'current_pitching_2026' ELSE 'historical_pitching' END::text
      FROM public.v_tbc_pitching_all_seasons_source
  ), per_source AS MATERIALIZED (
    SELECT COALESCE(teamid,'') AS teamid,source,
           COUNT(*)::bigint AS stat_rows,MIN(year) AS first_season,
           MAX(year) AS last_season
    FROM feed GROUP BY COALESCE(teamid,''),source
  ), consolidated AS MATERIALIZED (
    SELECT teamid,SUM(stat_rows)::bigint AS total_stat_rows,
           MIN(first_season) AS first_season,MAX(last_season) AS last_season,
           jsonb_object_agg(source,stat_rows) AS evidence
    FROM per_source GROUP BY teamid
  ), labeled AS MATERIALIZED (
    SELECT a.*,
      CASE WHEN a.teamid IN('','0') THEN 'INVALID_ID'
           WHEN c.teamid IS NULL THEN 'UNMAPPED'
           WHEN NULLIF(BTRIM(c.current_team_name),'') IS NULL
             OR NULLIF(BTRIM(c.current_org_or_conference_name),'') IS NULL
             OR c.level_label IS NULL OR c.level_label NOT IN (
              'MLB','TRIPLE-A','DOUBLE-A','HIGH-A','SINGLE-A','ROOKIE',
              'INDY','INTERNATIONAL','NCAA-D1','NCAA-D2','NCAA-D3',
              'NAIA','NJCAA','CCCAA','NWAC','HIGH SCHOOL') THEN 'INCOMPLETE'
           ELSE 'RESOLVED'
      END AS resolution_status,
      c.current_team_name,c.level_label,c.current_org_or_conference_name
    FROM consolidated a LEFT JOIN public.teamid_universe_mapping c ON c.teamid=a.teamid
  ), refreshed AS (
  INSERT INTO public.tbc_teamid_reconciliation_queue AS q (
   teamid,resolution_status,source_evidence,total_stat_rows,first_season,last_season,
   canonical_team_name,canonical_level,canonical_org,last_seen_at,last_resolved_at,updated_at)
  SELECT teamid,resolution_status,evidence,total_stat_rows,first_season,last_season,
    current_team_name,level_label,current_org_or_conference_name,clock_timestamp(),
    CASE WHEN resolution_status='RESOLVED' THEN clock_timestamp() ELSE NULL END,clock_timestamp()
  FROM labeled
  ON CONFLICT(teamid) DO UPDATE SET
   resolution_status=EXCLUDED.resolution_status,
   source_evidence=EXCLUDED.source_evidence,
   total_stat_rows=EXCLUDED.total_stat_rows,
   first_season=EXCLUDED.first_season,last_season=EXCLUDED.last_season,
   canonical_team_name=EXCLUDED.canonical_team_name,
   canonical_level=EXCLUDED.canonical_level,canonical_org=EXCLUDED.canonical_org,
   last_seen_at=clock_timestamp(),
   last_resolved_at=CASE WHEN EXCLUDED.resolution_status='RESOLVED'
      THEN COALESCE(q.last_resolved_at,clock_timestamp()) ELSE NULL END,
   updated_at=clock_timestamp()
  RETURNING q.resolution_status
  )
  SELECT
   COUNT(*) FILTER(WHERE resolution_status='UNMAPPED')::int,
   COUNT(*) FILTER(WHERE resolution_status='INCOMPLETE')::int,
   COUNT(*) FILTER(WHERE resolution_status='INVALID_ID')::int,
   COUNT(*) FILTER(WHERE resolution_status='RESOLVED')::int,
   COUNT(*)::int
  FROM refreshed;
END;
$reconcile$;
COMMIT;
