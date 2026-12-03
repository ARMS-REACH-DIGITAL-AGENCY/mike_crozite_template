#!/usr/bin/env python3
"""Real full-universe rehearsal: QA branch only; never uses production host."""
import hashlib
import json
import os
import pathlib
import subprocess
import sys
import time
from uuid import uuid4
from urllib.parse import quote

import psycopg
from psycopg.conninfo import conninfo_to_dict

BRANCH="br-sparkling-night-a48bz57t"
PROJECT="round-recipe-12286668"
HOST="ep-floral-morning-a45dan80.us-east-1.aws.neon.tech"
ORIGINAL="c1d7f06b-ef51-4bab-a593-e2843f04972c"
OLDEST="c771515b-cd92-49a0-a6e8-bb045bd9d8fa"
FIRST="8a6fa6c1-2e85-4fe8-9626-040d8dbdfc90"


def require(ok,message):
    if not ok:
        raise RuntimeError(message)


def dsn():
    explicit=os.getenv("TBC_QA_DATABASE_URL")
    if explicit:
        parts=conninfo_to_dict(explicit)
        require(parts.get("host")==HOST,"Explicit QA connection is not the isolated host")
    else:
        # The QA branch was cloned from production. Try the inherited role
        # credential on the exact QA host, never connect to the source URL.
        parts=conninfo_to_dict(os.environ["TBC_SOURCE_ROLE_URL"])
    user=quote(parts["user"],safe="")
    pwd=quote(parts["password"],safe="")
    db=quote(parts.get("dbname","neondb"),safe="")
    return "postgresql://"+user+":"+pwd+"@"+HOST+":5432/"+db+"?sslmode=require"


def setup(cur):
    cur.execute("SELECT current_setting('neon.branch_id',true),current_setting('neon.project_id',true)")
    require(cur.fetchone()==(BRANCH,PROJECT),"Refusing non-QA database")
    cur.execute("SET LOCAL lock_timeout='5s'")
    cur.execute("SET LOCAL statement_timeout='90s'")


def clone(cur,src,target):
    cur.execute("""INSERT INTO public.tbc_players_full_feed_audit_runs
        (run_id,captured_at,source_rows,unique_ids,corrected_height_quotes,quarantined_rows,source_bytes,source_sha256,status)
        SELECT %s,clock_timestamp(),source_rows,unique_ids,corrected_height_quotes,quarantined_rows,source_bytes,source_sha256,status
        FROM public.tbc_players_full_feed_audit_runs WHERE run_id=%s""",(target,src))
    require(cur.rowcount==1,"Missing fixture source")
    cur.execute("""INSERT INTO public.tbc_players_full_feed_audit_rows
      (run_id,source_row,playerid,firstname,lastname,highlevel,ht,wt,bats,throws,posit,borndate,currentage,place,high_school,rejection_reason,raw_source_line)
      SELECT %s,source_row,playerid,firstname,lastname,highlevel,ht,wt,bats,throws,posit,borndate,currentage,place,high_school,rejection_reason,raw_source_line
      FROM public.tbc_players_full_feed_audit_rows WHERE run_id=%s""",(target,src))
    require(cur.rowcount>=208427,"Incomplete test copy")


def pulse(name,**values):
    print(json.dumps({"test":name,**values},default=str),flush=True)


def worker(env,run_id):
    env=dict(env,TBC_SOURCE_RUN_ID=run_id)
    start=time.monotonic()
    subprocess.run([sys.executable,"scripts/promote-verified-tbc-player-feed.py"],env=env,check=True,timeout=600)
    pulse("actual_worker_complete",run_id=run_id,elapsed_seconds=round(time.monotonic()-start,2))


def verify_equivalence(cur,run_id):
    cur.execute("""WITH full_result AS MATERIALIZED (
      SELECT to_jsonb(x)-'carried_forward' AS data
      FROM public.tbc_hsid_candidate_projection_v3(%s,NULL) x
    ), actual AS MATERIALIZED (
      SELECT to_jsonb(c)-'evaluated_at'-'carried_from_run_id' AS data
      FROM public.tbc_player_hsid_candidates c WHERE source_run_id=%s
    )
    SELECT (SELECT count(*) FROM full_result),(SELECT count(*) FROM actual),
      (SELECT count(*) FROM (SELECT * FROM full_result EXCEPT ALL SELECT * FROM actual) d),
      (SELECT count(*) FROM (SELECT * FROM actual EXCEPT ALL SELECT * FROM full_result) d)""",(run_id,run_id))
    full,actual,missing,extra=cur.fetchone()
    require(full==actual and full>=208427 and missing==extra==0,"Incremental/full projection mismatch")
    pulse("full_equivalence",run_id=run_id,full=full,incremental=actual,mismatches=missing+extra)


def main():
    env=dict(os.environ,DATABASE_URL=dsn())
    # Never echo the derived URI or copy it into a repository file.
    env.pop("TBC_SOURCE_ROLE_URL",None)
    env.pop("TBC_QA_DATABASE_URL",None)
    with psycopg.connect(env["DATABASE_URL"],autocommit=True,connect_timeout=30) as db:
        with db.transaction(),db.cursor() as cur:
            setup(cur)
            cur.execute("SELECT run_id::text FROM public.tbc_players_full_feed_audit_runs ORDER BY captured_at DESC,run_id DESC LIMIT 1")
            latest=cur.fetchone()[0]
            cur.execute("SELECT EXISTS(SELECT 1 FROM public.tbc_candidate_preparation_evidence WHERE source_run_id=%s AND rule_version=public.tbc_hsid_rule_version() AND context_sha256=public.tbc_hsid_identity_context())",(latest,))
            ready=cur.fetchone()[0]
            if not ready:
                latest=str(uuid4())
                clone(cur,ORIGINAL,latest)
        worker(env,latest)
        second=str(uuid4())
        with db.transaction(),db.cursor() as cur:
            cur.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ")
            setup(cur)
            clone(cur,ORIGINAL,second)
            start=time.monotonic()
            cur.execute("SELECT * FROM public.prepare_tbc_player_hsid_candidates(%s)",(second,))
            coverage=cur.fetchone()[0]
            cur.execute("SELECT carried_forward,reevaluated,base_run_id::text FROM public.tbc_candidate_preparation_evidence WHERE source_run_id=%s",(second,))
            carried,reevaluated,base=cur.fetchone()
            require(coverage==carried+reevaluated and base==latest and carried>0,"Full coverage or reuse failed")
            pulse("incremental_preparation",coverage=coverage,carried=carried,reevaluated=reevaluated,seconds=round(time.monotonic()-start,2))
            verify_equivalence(cur,second)
        # School lookup change without source-file change; roll back every test
        # write, including any trigger effects. No production credentials used.
        with db.transaction(force_rollback=True),db.cursor() as cur:
            cur.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ")
            setup(cur)
            cur.execute("""SELECT s.hsid,s.hs_lookup_key,count(*) FROM public.tbc_schools_raw s
                JOIN public.tbc_player_hsid_candidates c ON c.source_run_id=%s AND c.matched_hsid=s.hsid
                WHERE c.matching_school_count=1 AND c.source_row_error IS NULL
                  AND s.hs_lookup_key IS NOT NULL AND s.hsid IS NOT NULL
                GROUP BY s.hsid,s.hs_lookup_key HAVING count(*) BETWEEN 5 AND 30
                ORDER BY count(*) DESC,s.hsid LIMIT 1""",(second,))
            selected=cur.fetchone()
            require(selected is not None,"No school fixture")
            school,key,count=selected
            cur.execute("SELECT public.tbc_hsid_identity_context()")
            old_context=cur.fetchone()[0]
            cur.execute("UPDATE public.tbc_schools_raw SET hs_lookup_key=%s WHERE hsid=%s",("__QA_ONLY_"+str(school),school))
            require(cur.rowcount==1,"School fixture not unique")
            cur.execute("SELECT public.tbc_hsid_identity_context()")
            require(cur.fetchone()[0]!=old_context,"Same-SHA school change not detected")
            cur.execute("""SELECT count(*) FILTER(WHERE NOT carried_forward),count(*) FILTER(WHERE carried_forward)
                 FROM public.tbc_hsid_candidate_projection_v3(%s,%s)""",(second,second))
            reevaluated,carried=cur.fetchone()
            require(reevaluated>=count and carried>0,"School change failed invalidation")
            pulse("school_change_same_source",affected=reevaluated,unaffected=carried)
        worker(env,second)
        # Oldest snapshot must never be selected for routine publication.
        with db.transaction(force_rollback=True),db.cursor() as cur:
            setup(cur)
            cur.execute("""DO $test$ BEGIN
                BEGIN PERFORM public.assert_tbc_snapshot_publishable('c771515b-cd92-49a0-a6e8-bb045bd9d8fa');
                  RAISE EXCEPTION 'stale replay was accepted' USING ERRCODE='XX000';
                EXCEPTION WHEN raise_exception THEN NULL; END;
              END $test$""")
            pulse("stale_replay_rejected",run_id=OLDEST)
        # Real private, versioned object transfer and exact restoration.
        # No prune is executed, even on QA, by this workflow.
        subprocess.run([sys.executable,"scripts/tbc-snapshot-retention.py","archive","--expected-branch",BRANCH,
                        "--run-id",OLDEST,"--create-qa-bucket"],env=env,check=True,timeout=600)
        with db.transaction(force_rollback=True),db.cursor() as cur:
            setup(cur)
            cur.execute("SELECT source_rows,candidate_rows,archive_sha256 FROM public.tbc_snapshot_archive_manifest WHERE source_run_id=%s",(OLDEST,))
            manifest=cur.fetchone()
            require(manifest is not None and manifest[:2]==(208427,208427),"Oldest snapshot archive manifest missing or incomplete")
            cur.execute("""DO $test$ BEGIN
                BEGIN PERFORM public.assert_tbc_snapshot_publishable('c771515b-cd92-49a0-a6e8-bb045bd9d8fa');
                  RAISE EXCEPTION 'archived replay was accepted' USING ERRCODE='XX000';
                EXCEPTION WHEN raise_exception THEN NULL; END;
              END $test$""")
            pulse("archived_replay_rejected",run_id=OLDEST,archive_sha256=manifest[2])
        pulse("P1_P2_QA_ACCEPTANCE_COMPLETE")


if __name__=="__main__":
    try:
        main()
    except Exception as error:
        print("QA_FAILED",type(error).__name__,str(error) if isinstance(error,RuntimeError) else "see aggregate failure above",file=sys.stderr)
        sys.exit(1)
