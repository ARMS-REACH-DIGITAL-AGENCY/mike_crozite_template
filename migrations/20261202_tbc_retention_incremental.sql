-- P1/P2: archive replay guard and full-coverage incremental candidate preparation.
-- Requires the approved P0 primary-key migration first. Apply before enabling the new worker.
-- No rows removed. Existing verified identity/hold/publication logic is retained.
BEGIN;
-- @statement
CREATE TABLE IF NOT EXISTS public.tbc_snapshot_archive_manifest (
  source_run_id uuid PRIMARY KEY REFERENCES public.tbc_players_full_feed_audit_runs(run_id),
  archive_uri text NOT NULL,
  archive_version text NOT NULL,
  archive_sha256 text NOT NULL CHECK (archive_sha256 ~ '^[0-9a-f]{64}$'),
  source_rows bigint NOT NULL CHECK(source_rows>=208427),
  candidate_rows bigint NOT NULL CHECK(candidate_rows>=208427),
  verified_at timestamptz NOT NULL DEFAULT now(),
  purged_at timestamptz,
  manifest jsonb NOT NULL,
  CHECK(source_rows=candidate_rows)
);
-- @statement
CREATE TABLE IF NOT EXISTS public.tbc_candidate_preparation_evidence (
  source_run_id uuid PRIMARY KEY REFERENCES public.tbc_players_full_feed_audit_runs(run_id),
  base_run_id uuid REFERENCES public.tbc_players_full_feed_audit_runs(run_id),
  rule_version text NOT NULL,
  candidate_rows bigint NOT NULL CHECK(candidate_rows>=208427),
  carried_forward bigint NOT NULL CHECK(carried_forward>=0),
  reevaluated bigint NOT NULL CHECK(reevaluated>=0),
  prepared_at timestamptz NOT NULL DEFAULT now(),
  CHECK(candidate_rows=carried_forward+reevaluated),
  CHECK(base_run_id IS NOT NULL OR carried_forward=0)
);
-- @statement
ALTER TABLE public.tbc_candidate_preparation_evidence ADD COLUMN IF NOT EXISTS context_sha256 text;
-- @statement
ALTER TABLE public.tbc_player_hsid_candidates ADD COLUMN IF NOT EXISTS carried_from_run_id uuid, ADD COLUMN IF NOT EXISTS source_borndate text, ADD COLUMN IF NOT EXISTS source_place text, ADD COLUMN IF NOT EXISTS mapped_yatid text, ADD COLUMN IF NOT EXISTS observed_card_yatid text, ADD COLUMN IF NOT EXISTS observed_card_playerid text, ADD COLUMN IF NOT EXISTS observed_card_hsid text;
-- @statement
CREATE OR REPLACE FUNCTION public.assert_tbc_snapshot_publishable(p_run_id uuid)
RETURNS void LANGUAGE plpgsql AS $function$
BEGIN
  PERFORM pg_advisory_xact_lock_shared(hashtext('yatstats_tbc_retention_v1'));
  IF EXISTS (SELECT 1 FROM public.tbc_snapshot_archive_manifest WHERE source_run_id=p_run_id) THEN
    RAISE EXCEPTION 'Archived TBC snapshot is not eligible for routine publication: %',p_run_id;
  END IF;
  IF p_run_id IS DISTINCT FROM (SELECT run_id FROM public.tbc_players_full_feed_audit_runs ORDER BY captured_at DESC,run_id DESC LIMIT 1) THEN
    RAISE EXCEPTION 'Only the newest TBC capture may be published; refuse stale replay: %',p_run_id;
  END IF;
END;
$function$;
-- @statement
CREATE OR REPLACE FUNCTION public.tbc_hsid_candidate_projection_v3(p_run_id uuid,p_base_id uuid)
RETURNS TABLE(source_run_id uuid,playerid text,source_row integer,source_firstname text,source_lastname text,source_school text,source_row_error text,matched_hsid integer,candidate_hsids integer[],matching_school_count integer,existing_card_playerid text,existing_card_hsid text,review_reason text,source_captured_at timestamptz,source_borndate text,source_place text,mapped_yatid text,observed_card_yatid text,observed_card_playerid text,observed_card_hsid text,carried_forward boolean)
LANGUAGE sql STABLE AS $function$
WITH school_map AS MATERIALIZED (
 SELECT regexp_replace(lower(trim(s.hs_lookup_key)), '[.[:space:]]+', ' ', 'g') AS school_key,
        array_agg(DISTINCT s.hsid ORDER BY s.hsid) FILTER(WHERE s.hsid IS NOT NULL) AS hsids
 FROM public.tbc_schools_raw s WHERE s.hs_lookup_key IS NOT NULL AND trim(s.hs_lookup_key)<>'' GROUP BY 1
), inputs AS MATERIALIZED (
 SELECT a.playerid,a.source_row,a.firstname,a.lastname,a.high_school,a.rejection_reason,a.borndate,a.place,
        COALESCE(m.hsids,ARRAY[]::integer[]) hsids,COALESCE(cardinality(m.hsids),0) match_count,
        -- Resolve a source number through the registry; card identity is YAT ID.
        -- Preserve the established reason/hold behavior for a TBC crosswalk to a differently numbered card.
        CASE WHEN f.playerid=a.playerid THEN f.playerid END card_playerid,
        CASE WHEN f.playerid=a.playerid THEN f.hsid END card_hsid,
        x.yatid AS mapped_yat,f.yatid AS observed_yat,f.playerid AS observed_playerid,f.hsid AS observed_hsid,r.captured_at,
        c.playerid prior_playerid,c.matched_hsid prior_matched_hsid,c.review_reason prior_reason,
        c.source_firstname prior_first,c.source_lastname prior_last,c.source_school prior_school,c.source_row_error prior_error,
        c.source_borndate prior_birth,c.source_place prior_place,
        c.candidate_hsids prior_hsids,c.matching_school_count prior_count,c.existing_card_playerid prior_card_playerid,c.existing_card_hsid prior_card_hsid,
        c.mapped_yatid prior_map,c.observed_card_yatid prior_observed_yat,c.observed_card_playerid prior_observed_playerid,c.observed_card_hsid prior_observed_hsid
 FROM public.tbc_players_full_feed_audit_rows a
 JOIN public.tbc_players_full_feed_audit_runs r ON r.run_id=a.run_id
 LEFT JOIN school_map m ON regexp_replace(lower(trim(a.high_school)), '[.[:space:]]+', ' ', 'g')=m.school_key
 LEFT JOIN public.yat_registry_ids x ON x.source='tbc' AND x.source_id=a.playerid
 LEFT JOIN public.flip_card_front_stage f ON f.yatid=x.yatid
 LEFT JOIN public.tbc_player_hsid_candidates c ON c.source_run_id=p_base_id AND c.playerid=a.playerid
 WHERE a.run_id=p_run_id
), evaluated AS (
 SELECT i.*,(i.prior_playerid IS NOT NULL AND
 (i.firstname,i.lastname,i.high_school,i.rejection_reason,i.borndate,i.place,i.hsids,i.match_count,i.card_playerid,i.card_hsid,i.mapped_yat,i.observed_yat,i.observed_playerid,i.observed_hsid)
 IS NOT DISTINCT FROM
 (i.prior_first,i.prior_last,i.prior_school,i.prior_error,i.prior_birth,i.prior_place,i.prior_hsids,i.prior_count,i.prior_card_playerid,i.prior_card_hsid,i.prior_map,i.prior_observed_yat,i.prior_observed_playerid,i.prior_observed_hsid)) AS carry
 FROM inputs i
)
SELECT p_run_id,e.playerid,e.source_row,e.firstname,e.lastname,e.high_school,e.rejection_reason,
 CASE WHEN e.carry THEN e.prior_matched_hsid WHEN e.rejection_reason IS NULL AND e.match_count=1 THEN e.hsids[1] ELSE NULL END,
 e.hsids,e.match_count,e.card_playerid,e.card_hsid,
 CASE WHEN e.carry THEN e.prior_reason WHEN e.rejection_reason IS NOT NULL THEN 'SOURCE_QUARANTINED'
      WHEN e.match_count=0 THEN 'NO_MATCHING_SCHOOL' WHEN e.match_count>1 THEN 'AMBIGUOUS_SCHOOL'
      WHEN e.card_playerid IS NOT NULL AND (e.card_hsid IS NULL OR trim(e.card_hsid)='') THEN 'EXISTING_CARD_HSID_MISSING'
      WHEN e.card_playerid IS NOT NULL AND e.card_hsid IS DISTINCT FROM e.hsids[1]::text THEN 'EXISTING_CARD_HSID_MISMATCH'
      WHEN e.card_playerid IS NOT NULL THEN 'VERIFIED_EXISTING_CARD' ELSE 'UNIQUE_SCHOOL_NEEDS_CARD' END,
 e.captured_at,e.borndate,e.place,e.mapped_yat,e.observed_yat,e.observed_playerid,e.observed_hsid,e.carry
FROM evaluated e
$function$;
-- @statement
CREATE OR REPLACE FUNCTION public.tbc_hsid_rule_version() RETURNS text LANGUAGE sql STABLE AS $function$
SELECT 'school-hsid-v3:'||encode(sha256(convert_to(pg_get_functiondef('public.tbc_hsid_candidate_projection_v3(uuid,uuid)'::regprocedure),'UTF8')),'hex')
$function$;
-- @statement
CREATE OR REPLACE FUNCTION public.tbc_hsid_identity_context() RETURNS text LANGUAGE sql STABLE AS $function$
SELECT encode(sha256(convert_to(
 public.tbc_hsid_rule_version()||':'||
 COALESCE((SELECT encode(sha256(convert_to(string_agg(jsonb_build_array(s.hsid,s.hs_lookup_key)::text,E'\n' ORDER BY s.hsid,s.hs_lookup_key),'UTF8')),'hex') FROM public.tbc_schools_raw s),'')||':'||
 COALESCE((SELECT encode(sha256(convert_to(string_agg(jsonb_build_array(x.source_id,x.yatid)::text,E'\n' ORDER BY x.source_id),'UTF8')),'hex') FROM public.yat_registry_ids x WHERE x.source='tbc'),'')||':'||
 COALESCE((SELECT encode(sha256(convert_to(string_agg(jsonb_build_array(f.yatid,f.playerid,f.hsid)::text,E'\n' ORDER BY f.yatid),'UTF8')),'hex') FROM public.flip_card_front_stage f),'')
 ,'UTF8')),'hex')
$function$;
-- @statement
CREATE OR REPLACE FUNCTION public.prepare_tbc_player_hsid_candidates(p_run_id uuid)
RETURNS TABLE(candidate_rows bigint,unique_school_rows bigint,review_rows bigint)
LANGUAGE plpgsql AS $function$
DECLARE
  v_source public.tbc_players_full_feed_audit_runs%ROWTYPE;
  v_base uuid;
  v_count bigint;
  v_unique bigint;
  v_inserted bigint;
  v_carried bigint;
  v_version text;
  v_context text;
BEGIN
  PERFORM public.assert_tbc_snapshot_publishable(p_run_id);
  PERFORM pg_advisory_xact_lock(hashtext('yatstats_tbc_hsid_candidates'));
  -- Refuse a mixed snapshot of mutable school/card inputs.
  IF current_setting('transaction_isolation') NOT IN ('repeatable read','serializable') THEN
    RAISE EXCEPTION 'Candidate preparation requires REPEATABLE READ or SERIALIZABLE';
  END IF;
  SELECT * INTO v_source FROM public.tbc_players_full_feed_audit_runs WHERE run_id=p_run_id AND status IN ('complete','partial');
  IF v_source.run_id IS NULL OR v_source.source_rows<208427 OR v_source.source_rows<>v_source.unique_ids THEN
    RAISE EXCEPTION 'Unverified TBC source';
  END IF;
  SELECT count(*),count(DISTINCT playerid) INTO v_count,v_unique FROM public.tbc_players_full_feed_audit_rows WHERE run_id=p_run_id;
  IF (v_count,v_unique) IS DISTINCT FROM (v_source.source_rows::bigint,v_source.unique_ids::bigint) THEN
    RAISE EXCEPTION 'Incomplete captured TBC source';
  END IF;
  IF EXISTS(SELECT 1 FROM public.tbc_player_hsid_candidates WHERE source_run_id=p_run_id) THEN
    RAISE EXCEPTION 'Run already prepared; candidate snapshot immutable';
  END IF;
  -- Fail closed if an existing numeric card no longer has its own canonical TBC mapping.
  IF EXISTS(SELECT 1 FROM public.flip_card_front_stage f WHERE f.playerid ~ '^[0-9]+$' AND NOT EXISTS(
    SELECT 1 FROM public.yat_registry_ids x WHERE x.yatid=f.yatid AND x.source='tbc' AND x.source_id=f.playerid)) THEN
    RAISE EXCEPTION 'Numeric card source identity is not backed by its YAT Registry mapping';
  END IF;
  v_version:=public.tbc_hsid_rule_version();
  v_context:=public.tbc_hsid_identity_context();
  SELECT a.run_id INTO v_base FROM public.tbc_players_full_feed_audit_runs a
    JOIN public.tbc_candidate_preparation_evidence e ON e.source_run_id=a.run_id AND e.rule_version=v_version
    JOIN public.tbc_player_raw_promotion_progress r ON r.source_run_id=a.run_id AND r.completed
    JOIN public.tbc_flip_card_publication_progress f ON f.source_run_id=a.run_id AND f.completed
    WHERE a.captured_at<v_source.captured_at AND e.candidate_rows=a.source_rows
      AND NOT EXISTS(SELECT 1 FROM public.tbc_snapshot_archive_manifest m WHERE m.source_run_id=a.run_id)
      AND (SELECT count(*) FROM public.tbc_player_hsid_candidates c WHERE c.source_run_id=a.run_id)=a.source_rows
    ORDER BY a.captured_at DESC,a.run_id DESC LIMIT 1;
  WITH inserted AS (
    INSERT INTO public.tbc_player_hsid_candidates (
      source_run_id,playerid,source_row,source_firstname,source_lastname,source_school,source_row_error,
      matched_hsid,candidate_hsids,matching_school_count,existing_card_playerid,existing_card_hsid,
      review_reason,source_captured_at,source_borndate,source_place,mapped_yatid,observed_card_yatid,
      observed_card_playerid,observed_card_hsid,carried_from_run_id
    )
    SELECT x.source_run_id,x.playerid,x.source_row,x.source_firstname,x.source_lastname,x.source_school,x.source_row_error,
      x.matched_hsid,x.candidate_hsids,x.matching_school_count,x.existing_card_playerid,x.existing_card_hsid,
      x.review_reason,x.source_captured_at,x.source_borndate,x.source_place,x.mapped_yatid,x.observed_card_yatid,
      x.observed_card_playerid,x.observed_card_hsid,CASE WHEN x.carried_forward THEN v_base ELSE NULL END
    FROM public.tbc_hsid_candidate_projection_v3(p_run_id,v_base) x RETURNING carried_from_run_id
  ) SELECT count(*),count(*) FILTER(WHERE carried_from_run_id IS NOT NULL) INTO v_inserted,v_carried FROM inserted;
  IF v_inserted<>v_source.source_rows THEN RAISE EXCEPTION 'Incremental candidate coverage mismatch'; END IF;
  INSERT INTO public.tbc_candidate_preparation_evidence(source_run_id,base_run_id,rule_version,candidate_rows,carried_forward,reevaluated,context_sha256)
  VALUES(p_run_id,v_base,v_version,v_inserted,v_carried,v_inserted-v_carried,v_context);
  RETURN QUERY SELECT count(*)::bigint,count(*) FILTER(WHERE review_reason IN ('VERIFIED_EXISTING_CARD','UNIQUE_SCHOOL_NEEDS_CARD'))::bigint,
    count(*) FILTER(WHERE review_reason NOT IN ('VERIFIED_EXISTING_CARD','UNIQUE_SCHOOL_NEEDS_CARD'))::bigint
    FROM public.tbc_player_hsid_candidates WHERE source_run_id=p_run_id;
END;
$function$;
-- @statement
CREATE OR REPLACE FUNCTION public.prepare_tbc_verified_school_links(p_run_id uuid)
 RETURNS TABLE(source_candidates bigint, valid_school_links bigint, school_conflicts bigint)
 LANGUAGE plpgsql
AS $function$
DECLARE v_source bigint; v_candidates bigint; v_conflicts bigint;
        v_eligible bigint; v_matching bigint;
BEGIN
  PERFORM public.assert_tbc_snapshot_publishable(p_run_id);
  SELECT source_rows INTO v_source
    FROM public.tbc_players_full_feed_audit_runs
   WHERE run_id=p_run_id AND status IN ('complete','partial') AND source_rows>=208427;
  IF v_source IS NULL THEN RAISE EXCEPTION 'Unverified source run'; END IF;
  SELECT count(*) INTO v_candidates FROM public.tbc_player_hsid_candidates
   WHERE source_run_id=p_run_id;
  IF v_candidates<>v_source THEN RAISE EXCEPTION 'Candidate snapshot incomplete'; END IF;

  SELECT count(*) INTO v_conflicts
    FROM public.tbc_player_hsid_candidates c
    JOIN public.tbc_player_verified_school_links l USING(playerid)
   WHERE c.source_run_id=p_run_id AND c.matched_hsid IS NOT NULL
     AND c.review_reason IN ('VERIFIED_EXISTING_CARD','UNIQUE_SCHOOL_NEEDS_CARD')
     AND l.hsid<>c.matched_hsid;
  INSERT INTO public.tbc_player_verified_school_links
    (playerid,hsid,source_run_id,source_row,source_school)
  SELECT c.playerid,c.matched_hsid,p_run_id,c.source_row,c.source_school
    FROM public.tbc_player_hsid_candidates c
   WHERE c.source_run_id=p_run_id AND c.matched_hsid IS NOT NULL
     AND c.review_reason IN ('VERIFIED_EXISTING_CARD','UNIQUE_SCHOOL_NEEDS_CARD')
  ON CONFLICT(playerid) DO NOTHING;

  -- Validate the current immutable snapshot exactly once, during preparation.
  -- Historical source_run_id values on unchanged player-school links are
  -- provenance, not evidence that the current snapshot is missing its links.
  IF v_conflicts=0 THEN
    SELECT count(*)::bigint,
           count(*) FILTER (WHERE l.hsid=c.matched_hsid)::bigint
      INTO v_eligible,v_matching
      FROM public.tbc_player_hsid_candidates c
      LEFT JOIN public.tbc_player_verified_school_links l USING(playerid)
     WHERE c.source_run_id=p_run_id AND c.matched_hsid IS NOT NULL
       AND c.review_reason IN ('VERIFIED_EXISTING_CARD','UNIQUE_SCHOOL_NEEDS_CARD');

    IF v_eligible=0 OR v_matching<>v_eligible THEN
      RAISE EXCEPTION 'Verified HSID preparation mismatch for run %: eligible %, matching %',
        p_run_id,v_eligible,v_matching;
    END IF;

    INSERT INTO public.tbc_verified_school_link_preparation_runs
      (source_run_id,eligible_links,matching_links,validated_at)
    VALUES (p_run_id,v_eligible,v_matching,now())
    ON CONFLICT(source_run_id) DO UPDATE
      SET eligible_links=excluded.eligible_links,
          matching_links=excluded.matching_links,
          validated_at=excluded.validated_at;
  END IF;

  RETURN QUERY SELECT v_candidates,
    (SELECT count(*)::bigint FROM public.tbc_player_verified_school_links),
    v_conflicts;
END;
$function$;
-- @statement
CREATE OR REPLACE FUNCTION public.promote_verified_tbc_player_raw_batch(p_run_id uuid, p_batch_size integer DEFAULT 2000)
 RETURNS TABLE(processed_in_batch integer, processed_total bigint, last_row integer, finished boolean)
 LANGUAGE plpgsql
AS $function$
DECLARE
  v_rows integer;
  v_unique integer;
  v_candidates bigint;
  v_cursor integer;
  v_current integer;
  v_batch_count integer;
  v_last integer;
  v_processed bigint;
  v_done boolean;
BEGIN
  PERFORM public.assert_tbc_snapshot_publishable(p_run_id);
  IF p_batch_size < 1 OR p_batch_size > 5000 THEN
    RAISE EXCEPTION 'Batch size must be 1..5000';
  END IF;
  -- Prevent overlapping workers from moving one source cursor simultaneously.
  PERFORM pg_advisory_xact_lock(hashtext('yatstats_tbc_raw_promotion'), hashtext(p_run_id::text));

  SELECT source_rows, unique_ids INTO v_rows, v_unique
    FROM public.tbc_players_full_feed_audit_runs
   WHERE run_id=p_run_id AND status IN ('complete','partial');
  IF v_rows IS NULL OR v_rows < 208427 OR v_rows <> v_unique THEN
    RAISE EXCEPTION 'TBC source snapshot is not verified and complete';
  END IF;
  SELECT count(*) INTO v_candidates
    FROM public.tbc_player_hsid_candidates WHERE source_run_id=p_run_id;
  IF v_candidates <> v_rows THEN
    RAISE EXCEPTION 'Full HSID candidate evaluation is required: % of %',v_candidates,v_rows;
  END IF;

  INSERT INTO public.tbc_player_raw_promotion_progress(source_run_id)
  VALUES(p_run_id) ON CONFLICT(source_run_id) DO NOTHING;

  SELECT last_source_row,processed_valid_rows,completed
  INTO v_cursor,v_processed,v_done
  FROM public.tbc_player_raw_promotion_progress WHERE source_run_id=p_run_id FOR UPDATE;

  IF v_done THEN
    RETURN QUERY SELECT 0::integer,v_processed,v_cursor,true;
    RETURN;
  END IF;

  WITH batch AS MATERIALIZED (
    SELECT a.source_row,a.playerid,a.firstname,a.lastname,a.highlevel,a.ht,a.wt,
           a.bats,a.throws,a.posit,a.borndate,a.currentage,a.place,a.high_school
    FROM public.tbc_players_full_feed_audit_rows a
    WHERE a.run_id=p_run_id
      AND a.source_row>v_cursor
      AND a.rejection_reason IS NULL
      AND (SELECT c.review_reason FROM public.tbc_player_hsid_candidates c
           WHERE c.source_run_id=a.run_id AND c.playerid=a.playerid) <> 'SOURCE_QUARANTINED'
    ORDER BY a.source_row
    LIMIT p_batch_size
  ),
  upserted AS (
    INSERT INTO public.tbc_players_raw AS t
       (playerid,firstname,lastname,highlevel,ht,wt,bats,throws,posit,
        borndate,currentage,place,high_school)
    SELECT playerid,firstname,lastname,highlevel,ht,wt,bats,throws,posit,
           borndate,currentage,place,high_school
    FROM batch
    ON CONFLICT(playerid) DO UPDATE SET
      firstname=coalesce(nullif(excluded.firstname,''),t.firstname),
      lastname=coalesce(nullif(excluded.lastname,''),t.lastname),
      highlevel=coalesce(nullif(excluded.highlevel,''),t.highlevel),
      ht=coalesce(nullif(excluded.ht,''),t.ht),
      wt=coalesce(nullif(excluded.wt,''),t.wt),
      bats=coalesce(nullif(excluded.bats,''),t.bats),
      throws=coalesce(nullif(excluded.throws,''),t.throws),
      posit=coalesce(nullif(excluded.posit,''),t.posit),
      borndate=coalesce(nullif(excluded.borndate,''),t.borndate),
      currentage=coalesce(nullif(excluded.currentage,''),t.currentage),
      place=coalesce(nullif(excluded.place,''),t.place),
      high_school=coalesce(nullif(excluded.high_school,''),t.high_school)
    WHERE (t.firstname,t.lastname,t.highlevel,t.ht,t.wt,t.bats,t.throws,
           t.posit,t.borndate,t.currentage,t.place,t.high_school)
      IS DISTINCT FROM
          (coalesce(nullif(excluded.firstname,''),t.firstname),
           coalesce(nullif(excluded.lastname,''),t.lastname),
           coalesce(nullif(excluded.highlevel,''),t.highlevel),
           coalesce(nullif(excluded.ht,''),t.ht),
           coalesce(nullif(excluded.wt,''),t.wt),
           coalesce(nullif(excluded.bats,''),t.bats),
           coalesce(nullif(excluded.throws,''),t.throws),
           coalesce(nullif(excluded.posit,''),t.posit),
           coalesce(nullif(excluded.borndate,''),t.borndate),
           coalesce(nullif(excluded.currentage,''),t.currentage),
           coalesce(nullif(excluded.place,''),t.place),
           coalesce(nullif(excluded.high_school,''),t.high_school))
    RETURNING 1
  )
  SELECT (SELECT count(*)::integer FROM batch),
         (SELECT max(source_row) FROM batch)
  INTO v_batch_count,v_last;

  IF v_batch_count=0 THEN
    UPDATE public.tbc_player_raw_promotion_progress
       SET completed=true,updated_at=now()
     WHERE source_run_id=p_run_id;
    RETURN QUERY SELECT 0::integer,v_processed,v_cursor,true;
    RETURN;
  END IF;

  -- Checkpoint advances only when the batch's upsert committed successfully.
  UPDATE public.tbc_player_raw_promotion_progress
     SET last_source_row=v_last,
         processed_valid_rows=processed_valid_rows+v_batch_count,
         updated_at=now()
   WHERE source_run_id=p_run_id
   RETURNING processed_valid_rows INTO v_processed;

  SELECT NOT EXISTS (
    SELECT 1 FROM public.tbc_players_full_feed_audit_rows
    WHERE run_id=p_run_id AND source_row>v_last AND rejection_reason IS NULL
  ) INTO v_done;
  IF v_done THEN
    UPDATE public.tbc_player_raw_promotion_progress
       SET completed=true,updated_at=now()
     WHERE source_run_id=p_run_id;
  END IF;
  RETURN QUERY SELECT v_batch_count,v_processed,v_last,v_done;
END;
$function$;
-- @statement
CREATE OR REPLACE FUNCTION public.publish_verified_tbc_flip_cards_batch(p_run_id uuid, p_batch_size integer DEFAULT 500)
 RETURNS TABLE(processed_batch integer, created_batch integer, held_batch integer, processed_total bigint, created_total bigint, finished boolean)
 LANGUAGE plpgsql
AS $function$
DECLARE
  v_raw_cursor integer; v_raw_done boolean; v_cursor integer;
  v_processed bigint;v_created bigint;v_held bigint;v_finished boolean;
  v_taken integer;v_added integer;v_holds integer;v_last integer;
  v_source_count bigint;v_candidate_count bigint;
BEGIN
  PERFORM public.assert_tbc_snapshot_publishable(p_run_id);
  IF p_batch_size<1 OR p_batch_size>2000 THEN
    RAISE EXCEPTION 'Batch size must be 1..2000';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('yatstats_tbc_stage_publish'),hashtext(p_run_id::text));
  SELECT source_rows INTO v_source_count FROM public.tbc_players_full_feed_audit_runs
    WHERE run_id=p_run_id AND status IN ('complete','partial') AND source_rows>=208427;
  SELECT count(*) INTO v_candidate_count FROM public.tbc_player_hsid_candidates
    WHERE source_run_id=p_run_id;
  IF v_source_count IS NULL OR v_candidate_count<>v_source_count THEN
    RAISE EXCEPTION 'Verified complete source/candidates required';
  END IF;
  SELECT last_source_row,completed INTO v_raw_cursor,v_raw_done
    FROM public.tbc_player_raw_promotion_progress WHERE source_run_id=p_run_id;
  IF v_raw_cursor IS NULL THEN
    RAISE EXCEPTION 'Raw Players master promotion must run first';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tbc_verified_2026_participation LIMIT 1) THEN
    RAISE EXCEPTION 'Prepare complete 2026 participation first';
  END IF;
  -- PK lookup on one per-run validation row, not a repeated unindexed
  -- provenance scan through hundreds of thousands of verified school links.
  IF NOT EXISTS (
    SELECT 1 FROM public.tbc_verified_school_link_preparation_runs
     WHERE source_run_id=p_run_id AND eligible_links=matching_links
       AND eligible_links>0
  ) THEN
    RAISE EXCEPTION 'Validate verified HSID school links for this source first';
  END IF;
  INSERT INTO public.tbc_flip_card_publication_progress(source_run_id)
  VALUES(p_run_id) ON CONFLICT DO NOTHING;
  SELECT last_source_row,processed_source_rows,newly_created_cards,identity_holds,completed
    INTO v_cursor,v_processed,v_created,v_held,v_finished
    FROM public.tbc_flip_card_publication_progress
   WHERE source_run_id=p_run_id FOR UPDATE;
  IF v_finished THEN
    RETURN QUERY SELECT 0,0,0,v_processed,v_created,true;
    RETURN;
  END IF;

  WITH batch AS MATERIALIZED (
    SELECT c.source_row,c.playerid,c.matched_hsid,
           a.firstname,a.lastname,a.highlevel,a.posit,
           e.playerid IS NOT NULL AS played_2026,
           CASE UPPER(BTRIM(COALESCE(a.highlevel,'')))
             WHEN 'MLB' THEN 'MLB'
             WHEN 'AAA' THEN 'TRIPLE-A'
             WHEN 'AA' THEN 'DOUBLE-A'
             WHEN 'A+' THEN 'HIGH-A'
             WHEN 'A' THEN 'SINGLE-A'
             WHEN 'A-' THEN 'SINGLE-A'
             WHEN 'RK' THEN 'ROOKIE'
             WHEN 'INDY' THEN 'INDY'
             WHEN 'INTL' THEN 'INTERNATIONAL'
             WHEN 'NAIA' THEN 'NAIA'
             WHEN 'JRCOLLEGE' THEN 'NJCAA'
             ELSE NULL END AS highest_known_level,
           (EXISTS(SELECT 1 FROM public.tbc_complete_batting_history bh
                     WHERE bh.playerid=c.playerid LIMIT 1)
             OR EXISTS(SELECT 1 FROM public.tbc_complete_pitching_history ph
                       WHERE ph.playerid=c.playerid LIMIT 1)) AS has_history
      FROM public.tbc_player_hsid_candidates c
      JOIN public.tbc_players_full_feed_audit_rows a
        ON a.run_id=c.source_run_id AND a.playerid=c.playerid
      JOIN public.tbc_players_raw r ON r.playerid=c.playerid
      JOIN public.tbc_player_verified_school_links l
        ON l.playerid=c.playerid AND l.hsid=c.matched_hsid
      LEFT JOIN public.tbc_verified_2026_participation e ON e.playerid=c.playerid
     WHERE c.source_run_id=p_run_id
       AND c.review_reason='UNIQUE_SCHOOL_NEEDS_CARD'
       AND c.source_row>v_cursor AND c.source_row<=v_raw_cursor
     ORDER BY c.source_row LIMIT p_batch_size
  ),
  checked AS MATERIALIZED (
    SELECT b.*,
      CASE
        WHEN EXISTS (
          SELECT 1 FROM public.player_source_map m
          WHERE m.source='tbc' AND m.source_player_id=b.playerid
            AND m.playerid<>b.playerid
            AND m.is_verified IS TRUE
            AND m.match_method IS DISTINCT FROM 'rejected_bad_identity_match'
        ) THEN 'verified_crosswalk_to_other_player'
        WHEN EXISTS (
          SELECT 1 FROM public.flip_card_front_stage f
          WHERE f.hsid=b.matched_hsid::text
            AND f.playerid<>b.playerid
            AND f.playerid LIKE 'YAT%'
            AND regexp_replace(lower(coalesce(f.first_name,'')),'[^a-z]','','g')
              = regexp_replace(lower(coalesce(b.firstname,'')),'[^a-z]','','g')
            AND regexp_replace(lower(coalesce(f.last_name,'')),'[^a-z]','','g')
              = regexp_replace(lower(coalesce(b.lastname,'')),'[^a-z]','','g')
            AND nullif(btrim(coalesce(b.lastname,'')),'') IS NOT NULL
            AND NOT EXISTS(
              SELECT 1 FROM public.player_source_map m
              WHERE m.source='tbc' AND m.source_player_id=b.playerid
                AND m.playerid=f.playerid
                AND m.match_method='rejected_bad_identity_match'
            )
        ) THEN 'same_name_as_contributed_YAT_player'
        ELSE NULL
      END AS hold_reason
    FROM batch b
  ),
  held AS (
    INSERT INTO public.tbc_flip_card_publication_holds
      (source_run_id,playerid,source_row,hsid,reason)
    SELECT p_run_id,c.playerid,c.source_row,c.matched_hsid,c.hold_reason
      FROM checked c WHERE c.hold_reason IS NOT NULL
    ON CONFLICT(source_run_id,playerid) DO NOTHING
    RETURNING playerid
  ),
  inserted AS (
    INSERT INTO public.flip_card_front_stage
      (playerid,hsid,display_name,first_name,last_name,position,
       status_label,display_status_label,level_label,display_level_label,
       highest_level_label,highest_level_checked_at,source_summary)
    SELECT c.playerid,c.matched_hsid::text,
           BTRIM(regexp_replace(coalesce(c.firstname,'')||' '||coalesce(c.lastname,''),
                                '[[:space:]]+', ' ', 'g')),
           BTRIM(regexp_replace(coalesce(c.firstname,''), '[[:space:]]+', ' ', 'g')),
           BTRIM(regexp_replace(coalesce(c.lastname,''), '[[:space:]]+', ' ', 'g')),c.posit,
           CASE WHEN c.played_2026 THEN 'ACTIVE'
                WHEN c.has_history THEN 'RETIRED' ELSE 'UNKNOWN' END,
           CASE WHEN c.played_2026 THEN 'ACTIVE'
                WHEN c.has_history THEN 'RETIRED' ELSE 'UNKNOWN' END,
           CASE WHEN NOT c.played_2026 THEN c.highest_known_level ELSE NULL END,
           CASE WHEN NOT c.played_2026 THEN c.highest_known_level ELSE NULL END,
           c.highest_known_level,
           CASE WHEN c.highest_known_level IS NOT NULL THEN now() ELSE NULL END,
           jsonb_build_object(
             'source','tbc_player_feed',
             'source_run_id',p_run_id::text,
             'verified_hsid',c.matched_hsid,
             'status_classification',jsonb_build_object(
               'source',CASE WHEN c.played_2026 THEN 'tbc_complete_history_2026'
                             WHEN c.has_history THEN 'tbc_historical_cutoff'
                             ELSE 'pending_stat_evidence' END,
               'evidence',CASE WHEN c.played_2026 THEN 'documented_2026_participation'
                               WHEN c.has_history THEN 'no_2026_participation'
                               ELSE 'no_verified_stat_rows' END))
      FROM checked c WHERE c.hold_reason IS NULL
    ON CONFLICT(playerid) DO NOTHING
    RETURNING playerid
  )
  SELECT (SELECT count(*)::integer FROM batch),
         (SELECT count(*)::integer FROM inserted),
         (SELECT count(*)::integer FROM held),
         (SELECT max(source_row) FROM batch)
    INTO v_taken,v_added,v_holds,v_last;

  IF v_taken=0 THEN
    v_last=v_raw_cursor;
  END IF;
  UPDATE public.tbc_flip_card_publication_progress t SET
    last_source_row=greatest(t.last_source_row,v_last),
    processed_source_rows=t.processed_source_rows+v_taken,
    newly_created_cards=t.newly_created_cards+v_added,
    identity_holds=t.identity_holds+v_holds,
    completed=COALESCE(v_raw_done,false) AND NOT EXISTS(
      SELECT 1 FROM public.tbc_player_hsid_candidates c
      WHERE c.source_run_id=p_run_id
        AND c.review_reason='UNIQUE_SCHOOL_NEEDS_CARD'
        AND c.source_row>v_last
    ),
    updated_at=now()
  WHERE t.source_run_id=p_run_id
  RETURNING t.processed_source_rows,t.newly_created_cards,t.identity_holds,t.completed
  INTO v_processed,v_created,v_held,v_finished;

  RETURN QUERY SELECT v_taken,v_added,v_holds,v_processed,v_created,v_finished;
END;
$function$;
-- @statement
COMMIT;
