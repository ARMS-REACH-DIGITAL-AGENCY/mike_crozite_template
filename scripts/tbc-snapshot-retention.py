#!/usr/bin/env python3
"""TBC verified snapshot archive. Never purge in a scheduled job.

Only the raw audit and candidate rows can be removed by explicit prune.
Run metadata, registry, school links, source provenance, exceptions, progress,
and preparation evidence are retained. Archives contain licensed data: no
public bucket, no public CI artifact, no row data in logs.
"""
import argparse
import contextlib
import hashlib
import json
import os
import pathlib
import re
import shutil
import sys
import tarfile
import tempfile
from uuid import UUID

import boto3
import psycopg
from botocore.exceptions import ClientError
from psycopg import sql

QA_BRANCH = "br-sparkling-night-a48bz57t"
PROD_BRANCH = "br-polished-lab-a4i35u5j"
PROJECT = "round-recipe-12286668"
LOCK = "yatstats_tbc_retention_v1"
DATASETS = (
    ("source", "tbc_players_full_feed_audit_rows", "run_id", "source_row"),
    ("candidates", "tbc_player_hsid_candidates", "source_run_id", "source_row,playerid"),
)
PLAN = """
WITH recent AS (
 SELECT a.run_id,a.captured_at,a.source_rows,a.quarantined_rows,
        COALESCE(r.completed,false) raw_done,COALESCE(f.completed,false) cards_done,
        COALESCE(r.processed_valid_rows,0) processed_valid_rows,
        m.source_run_id IS NOT NULL archived,m.purged_at
 FROM public.tbc_players_full_feed_audit_runs a
 LEFT JOIN public.tbc_player_raw_promotion_progress r ON r.source_run_id=a.run_id
 LEFT JOIN public.tbc_flip_card_publication_progress f ON f.source_run_id=a.run_id
 LEFT JOIN public.tbc_snapshot_archive_manifest m ON m.source_run_id=a.run_id
), good AS (
 SELECT run_id,captured_at,row_number() OVER(ORDER BY captured_at DESC,run_id DESC) rank
 FROM recent WHERE raw_done AND cards_done AND processed_valid_rows=source_rows-quarantined_rows
)
SELECT a.run_id::text,a.source_rows,a.archived,a.purged_at,
 CASE WHEN a.run_id=(SELECT run_id FROM recent ORDER BY captured_at DESC,run_id DESC LIMIT 1)
        THEN 'retain_newest'
      WHEN g.rank<=2 THEN 'retain_successful'
      WHEN g.rank>2 THEN 'archive_completed'
      WHEN EXISTS(SELECT 1 FROM good newer WHERE (newer.captured_at,newer.run_id)>(a.captured_at,a.run_id))
        THEN 'archive_superseded_if_approved'
      ELSE 'retain_unresolved' END disposition
FROM recent a LEFT JOIN good g USING(run_id) ORDER BY a.captured_at,a.run_id
"""


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def digest(path):
    with open(path, "rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def settings(cur, branch, exclusive=False):
    cur.execute("SELECT current_setting('neon.branch_id',true),current_setting('neon.project_id',true)")
    actual = cur.fetchone()
    require(actual == (branch, PROJECT), "Wrong database branch/project")
    cur.execute("SET LOCAL statement_timeout='180s'")
    cur.execute("SET LOCAL lock_timeout='5s'")
    cur.execute("SET LOCAL timezone='UTC'")
    if exclusive:
        cur.execute("SELECT pg_advisory_xact_lock(hashtext(%s))", (LOCK,))


def plan(cur):
    cur.execute(PLAN)
    return [dict(zip(("run_id","source_rows","archived","purged_at","disposition"),row))
            for row in cur.fetchall()]


def eligible(cur, run_id, allow_superseded):
    row = next((r for r in plan(cur) if r["run_id"] == run_id), None)
    require(row is not None, "Unknown snapshot")
    require(row["disposition"] == "archive_completed" or
            (allow_superseded and row["disposition"] == "archive_superseded_if_approved"),
            "Snapshot is retained or requires explicit superseded-run approval")
    return row


def table_query(name, key, order, run_id):
    return sql.SQL("COPY (SELECT to_jsonb(t)::text FROM public.{} t WHERE {}={} ORDER BY {}) TO STDOUT WITH (FORMAT CSV, ENCODING 'UTF8')").format(
        sql.Identifier(name),sql.Identifier(key),sql.Literal(UUID(run_id)),
        sql.SQL(",").join(sql.Identifier(c) for c in order.split(",")))


def archive_metadata(cur, run_id):
    cur.execute("SELECT to_jsonb(a) FROM public.tbc_players_full_feed_audit_runs a WHERE run_id=%s",(run_id,))
    source = cur.fetchone()[0]
    meta = {"format": 1,"source":source,"tables":{}}
    for name in ("tbc_player_raw_promotion_progress","tbc_flip_card_publication_progress",
                 "tbc_verified_school_link_preparation_runs","tbc_candidate_preparation_evidence",
                 "tbc_flip_card_publication_holds"):
        cur.execute(sql.SQL("SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text),'[]'::jsonb) FROM public.{} t WHERE source_run_id=%s").format(sql.Identifier(name)),(run_id,))
        meta[name] = cur.fetchone()[0]
    return meta


def export_archive(conn, branch, run_id, directory, allow_superseded=False):
    with conn.transaction():
        with conn.cursor() as cur:
            cur.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY")
            settings(cur,branch)
            row = eligible(cur,run_id,allow_superseded)
            require(not row["purged_at"],"Snapshot already purged")
            metadata = archive_metadata(cur,run_id)
            require(metadata["source"]["source_rows"] >= 208427 and
                    metadata["source"]["source_rows"] == metadata["source"]["unique_ids"],
                    "Incomplete source metadata")
            for dataset,table,key,order in DATASETS:
                cur.execute(sql.SQL("SELECT count(*),count(DISTINCT playerid) FROM public.{} WHERE {}=%s").format(sql.Identifier(table),sql.Identifier(key)),(run_id,))
                count,unique = cur.fetchone()
                require(count == unique == row["source_rows"],"Incomplete snapshot; refuse archive")
                target=directory/(dataset+".csv")
                with open(target,"wb") as out,cur.copy(table_query(table,key,order,run_id)) as copy:
                    for part in copy:
                        out.write(part)
                metadata["tables"][dataset]={"rows":count,"sha256":digest(target),"bytes":target.stat().st_size}
            cur.execute("SELECT count(*) FROM public.tbc_players_full_feed_audit_rows WHERE run_id=%s AND rejection_reason IS NOT NULL",(run_id,))
            require(cur.fetchone()[0] == metadata["source"]["quarantined_rows"],"Quarantine count mismatch")
    (directory/"manifest.json").write_text(json.dumps(metadata,sort_keys=True,separators=(",",":"),default=str),encoding="utf-8")
    archive=directory/"snapshot.tar.gz"
    with tarfile.open(archive,"w:gz",compresslevel=6) as tar:
        for name in ("manifest.json","source.csv","candidates.csv"):
            tar.add(directory/name,arcname=name,recursive=False)
    return archive,metadata


def unpack(archive,directory):
    allowed={"manifest.json","source.csv","candidates.csv"}
    directory.mkdir(parents=True,exist_ok=True)
    with tarfile.open(archive,"r:gz") as tar:
        members=tar.getmembers()
        require(len(members)==3 and {m.name for m in members}==allowed and
                all(m.isfile() and 0<=m.size<=2_000_000_000 for m in members),"Unexpected archive contents")
        for member in members:
            with tar.extractfile(member) as src,open(directory/member.name,"wb") as dst:
                shutil.copyfileobj(src,dst,1024*1024)
    meta=json.loads((directory/"manifest.json").read_text(encoding="utf-8"))
    require(meta["format"]==1 and set(meta["tables"])=={"source","candidates"},"Unsupported archive format")
    for dataset in ("source","candidates"):
        path=directory/(dataset+".csv")
        require(digest(path)==meta["tables"][dataset]["sha256"] and
                path.stat().st_size==meta["tables"][dataset]["bytes"],"Archive dataset checksum mismatch")
    return meta


def verify_rows(cur,run_id,directory,meta,compare_live=True):
    require(str(meta["source"]["run_id"])==run_id,"Archive run ID mismatch")
    cur.execute("SELECT to_jsonb(a) FROM public.tbc_players_full_feed_audit_runs a WHERE run_id=%s",(run_id,))
    require(cur.fetchone()[0]==meta["source"],"Permanent source metadata mismatch")
    for dataset,table,key,_ in DATASETS:
        tmp="restore_"+dataset
        cur.execute(sql.SQL("CREATE TEMP TABLE {} (payload jsonb NOT NULL) ON COMMIT DROP").format(sql.Identifier(tmp)))
        with open(directory/(dataset+".csv"),"rb") as src,cur.copy(
                sql.SQL("COPY {}(payload) FROM STDIN WITH (FORMAT CSV, ENCODING 'UTF8')").format(sql.Identifier(tmp))) as copy:
            for part in iter(lambda:src.read(1024*1024),b""):
                copy.write(part)
        cur.execute(sql.SQL("SELECT count(*),count(DISTINCT payload->>'playerid'),count(*) FILTER(WHERE payload->>%s IS DISTINCT FROM %s) FROM {}").format(sql.Identifier(tmp)),(key,run_id))
        count,unique,wrong_run=cur.fetchone()
        require(count==unique==meta["tables"][dataset]["rows"]==meta["source"]["source_rows"] and not wrong_run,"Restore count/ID mismatch")
        # Index the restored IDs before provenance verification. The oldest
        # capture supports more than 206,000 school links.
        cur.execute(sql.SQL("CREATE UNIQUE INDEX ON {} ((payload->>'playerid'))").format(sql.Identifier(tmp)))
        cur.execute(sql.SQL("ANALYZE {}").format(sql.Identifier(tmp)))
        # Reconstruct typed table rows; compare all archived fields, preserving
        # NULLs and exact historical values even after later nullable columns.
        cur.execute(sql.SQL("""SELECT count(*) FROM {} a
          CROSS JOIN LATERAL jsonb_populate_record(NULL::public.{},a.payload) restored
          WHERE (SELECT jsonb_object_agg(k.key,to_jsonb(restored)->k.key) FROM jsonb_object_keys(a.payload) AS k(key)) IS DISTINCT FROM a.payload""").format(sql.Identifier(tmp),sql.Identifier(table)))
        require(cur.fetchone()[0]==0,"Typed restore differs from archived fields")
        if compare_live:
            cur.execute(sql.SQL("""WITH live AS MATERIALIZED (
                 SELECT to_jsonb(t) payload FROM public.{} t WHERE {}=%s
               ), archived AS MATERIALIZED (SELECT payload FROM {})
               SELECT (SELECT count(*) FROM (SELECT * FROM live EXCEPT ALL SELECT * FROM archived) d),
                      (SELECT count(*) FROM (SELECT * FROM archived EXCEPT ALL SELECT * FROM live) d)""").format(
                      sql.Identifier(table),sql.Identifier(key),sql.Identifier(tmp)),(run_id,))
            require(cur.fetchone()==(0,0),"Restored rows differ from current snapshot")
    cur.execute("""SELECT count(*) FROM public.tbc_player_verified_school_links l
        LEFT JOIN restore_source s ON s.payload->>'playerid'=l.playerid
        LEFT JOIN restore_candidates c ON c.payload->>'playerid'=l.playerid
        WHERE l.source_run_id=%s AND
          (s.payload IS NULL OR c.payload IS NULL OR
           (s.payload->>'source_row')::int IS DISTINCT FROM l.source_row OR
           s.payload->>'high_school' IS DISTINCT FROM l.source_school)""",(run_id,))
    require(cur.fetchone()[0]==0,"School-link provenance missing from archive")
    # A current verified assignment may legitimately supersede a historical
    # matched HSID. Preserve both; never 'repair' a verified assignment here.
    cur.execute("""SELECT count(*),
           count(*) FILTER(WHERE (c.payload->>'matched_hsid')::int IS DISTINCT FROM l.hsid)
         FROM public.tbc_player_verified_school_links l
         JOIN restore_candidates c ON c.payload->>'playerid'=l.playerid
         WHERE l.source_run_id=%s""",(run_id,))
    links,corrected=cur.fetchone()
    return {"source_rows":meta["tables"]["source"]["rows"],
            "candidate_rows":meta["tables"]["candidates"]["rows"],
            "provenance_links":links,"historical_hsid_differences":corrected,"exact_restore":True}


def private_bucket(client,bucket):
    require(bucket and bucket!="yatstats-assets","Dedicated private archive bucket required")
    require(client.get_bucket_versioning(Bucket=bucket).get("Status")=="Enabled","Bucket must have versioning")
    cfg=client.get_public_access_block(Bucket=bucket)["PublicAccessBlockConfiguration"]
    require(all(cfg.get(k) for k in ("BlockPublicAcls","IgnorePublicAcls","BlockPublicPolicy","RestrictPublicBuckets")),
            "All public access blocks are required")
    try:
        require(not client.get_bucket_policy_status(Bucket=bucket)["PolicyStatus"]["IsPublic"],"Public bucket policy")
    except ClientError as exc:
        if exc.response["Error"]["Code"]!="NoSuchBucketPolicy":
            raise


def qa_bucket(client,branch):
    require(branch==QA_BRANCH,"QA bucket provisioning forbidden outside QA")
    account=boto3.client("sts").get_caller_identity()["Account"]
    require(re.fullmatch(r"\d{12}",account),"Unknown AWS account")
    region=client.meta.region_name or "us-west-2"
    bucket="yatstats-tbc-qa-a48bz57t-"+account
    try:
        client.head_bucket(Bucket=bucket)
    except ClientError as exc:
        if exc.response["Error"]["Code"] not in ("404","NoSuchBucket","NotFound"):
            raise
        args={"Bucket":bucket}
        if region!="us-east-1":
            args["CreateBucketConfiguration"]={"LocationConstraint":region}
        client.create_bucket(**args)
    client.put_public_access_block(Bucket=bucket,PublicAccessBlockConfiguration={
        "BlockPublicAcls":True,"IgnorePublicAcls":True,"BlockPublicPolicy":True,"RestrictPublicBuckets":True})
    client.put_bucket_versioning(Bucket=bucket,VersioningConfiguration={"Status":"Enabled"})
    private_bucket(client,bucket)
    return bucket


def upload(client,bucket,archive,run_id):
    checksum=digest(archive)
    key="tbc-snapshot-archives/v1/"+run_id+"/"+checksum+".tar.gz"
    try:
        with open(archive,"rb") as body:
            result=client.put_object(Bucket=bucket,Key=key,Body=body,ContentType="application/gzip",
                                     ServerSideEncryption="AES256",IfNoneMatch="*",
                                     Metadata={"sha256":checksum})
    except ClientError as exc:
        if exc.response["Error"]["Code"] not in ("PreconditionFailed","412"):
            raise
        result=client.head_object(Bucket=bucket,Key=key)
    version=result.get("VersionId")
    require(version and version!="null","Versioned upload required")
    return key,version,checksum


def download(client,bucket,key,version,path,checksum):
    with open(path,"wb") as stream:
        client.download_fileobj(bucket,key,stream,ExtraArgs={"VersionId":version})
    require(digest(path)==checksum,"Downloaded archive checksum mismatch")


def stored(cur,run_id):
    cur.execute("SELECT archive_uri,archive_version,archive_sha256,purged_at,manifest FROM public.tbc_snapshot_archive_manifest WHERE source_run_id=%s",(run_id,))
    return cur.fetchone()


def verify_stored(conn,client,bucket,branch,run_id,prune_sha=None,allow_superseded=False):
    with conn.transaction(),conn.cursor() as cur:
        settings(cur,branch)
        row=stored(cur,run_id)
        require(row is not None,"No verified archive manifest")
    uri,version,checksum,purged,manifest=row
    require(uri.startswith("s3://"+bucket+"/tbc-snapshot-archives/v1/"+run_id+"/"),"Unexpected archive storage URI")
    key=uri.removeprefix("s3://"+bucket+"/")
    if prune_sha:
        require(prune_sha==checksum and not purged,"Explicit checksum confirmation required; not already purged")
    with tempfile.TemporaryDirectory(prefix="tbc-verify-") as root:
        root=pathlib.Path(root)
        download(client,bucket,key,version,root/"archive.tar.gz",checksum)
        meta=unpack(root/"archive.tar.gz",root/"restore")
        require(meta==manifest,"Manifest differs from recorded evidence")
        with conn.transaction(),conn.cursor() as cur:
            settings(cur,branch,exclusive=bool(prune_sha))
            require(stored(cur,run_id)==row,"Archive state changed during verification")
            result=verify_rows(cur,run_id,root/"restore",meta,compare_live=not bool(purged))
            if prune_sha:
                eligible(cur,run_id,allow_superseded)
                # The only destructive operation in this tool. Explicit run ID,
                # exact pinned object checksum and owner approval are required.
                for dataset,table,column,_ in DATASETS:
                    cur.execute(sql.SQL("DELETE FROM public.{} WHERE {}=%s").format(sql.Identifier(table),sql.Identifier(column)),(run_id,))
                    require(cur.rowcount==meta["tables"][dataset]["rows"],"Prune row count mismatch; rollback")
                cur.execute("UPDATE public.tbc_snapshot_archive_manifest SET purged_at=now() WHERE source_run_id=%s AND purged_at IS NULL",(run_id,))
                require(cur.rowcount==1,"Prune state mismatch")
                result["pruned"]=True
        return result


def archive_one(conn,client,bucket,branch,run_id,allow_superseded=False):
    with conn.transaction(),conn.cursor() as cur:
        settings(cur,branch)
        row=eligible(cur,run_id,allow_superseded)
        already=stored(cur,run_id)
    if already:
        return verify_stored(conn,client,bucket,branch,run_id)
    with tempfile.TemporaryDirectory(prefix="tbc-archive-") as root:
        root=pathlib.Path(root)
        archive,meta=export_archive(conn,branch,run_id,root,allow_superseded)
        key,version,checksum=upload(client,bucket,archive,run_id)
        download(client,bucket,key,version,root/"download.tar.gz",checksum)
        restored=unpack(root/"download.tar.gz",root/"restore")
        require(restored==meta,"Downloaded manifest mismatch")
        with conn.transaction(),conn.cursor() as cur:
            settings(cur,branch,exclusive=True)
            eligible(cur,run_id,allow_superseded)
            require(stored(cur,run_id) is None,"Another archive already registered; retry verify")
            result=verify_rows(cur,run_id,root/"restore",meta)
            cur.execute("""INSERT INTO public.tbc_snapshot_archive_manifest
                (source_run_id,archive_uri,archive_version,archive_sha256,source_rows,candidate_rows,manifest)
                VALUES(%s,%s,%s,%s,%s,%s,%s::jsonb)""",(run_id,"s3://"+bucket+"/"+key,version,checksum,
                result["source_rows"],result["candidate_rows"],json.dumps(meta)))
        result.update({"archive_sha256":checksum,"archive_bytes":archive.stat().st_size,"version_pinned":True})
        return result


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("mode",choices=["plan","archive","verify","prune"])
    parser.add_argument("--expected-branch",required=True,choices=[QA_BRANCH,PROD_BRANCH])
    parser.add_argument("--run-id",type=lambda x:str(UUID(x)))
    parser.add_argument("--bucket",default=os.getenv("TBC_ARCHIVE_BUCKET"))
    parser.add_argument("--create-qa-bucket",action="store_true")
    parser.add_argument("--allow-superseded",action="store_true")
    parser.add_argument("--confirm-sha")
    args=parser.parse_args()
    with psycopg.connect(os.environ["DATABASE_URL"],autocommit=True,connect_timeout=30) as db:
        with db.transaction(),db.cursor() as cur:
            settings(cur,args.expected_branch)
            if args.mode=="plan":
                print(json.dumps(plan(cur),default=str),flush=True)
                return
        require(args.run_id is not None,"Explicit run ID required")
        if args.mode=="prune":
            require(args.confirm_sha and re.fullmatch(r"[a-f0-9]{64}",args.confirm_sha),
                    "Prune requires the exact independently verified archive SHA256")
        client=boto3.client("s3",region_name=os.getenv("AWS_DEFAULT_REGION") or "us-west-2")
        bucket=args.bucket
        if args.create_qa_bucket:
            require(args.mode=="archive" and args.expected_branch==QA_BRANCH,"QA archive only")
            bucket=qa_bucket(client,args.expected_branch)
        private_bucket(client,bucket)
        if args.mode=="archive":
            result=archive_one(db,client,bucket,args.expected_branch,args.run_id,args.allow_superseded)
        else:
            result=verify_stored(db,client,bucket,args.expected_branch,args.run_id,
                                 args.confirm_sha if args.mode=="prune" else None,args.allow_superseded)
        print(json.dumps({"operation":args.mode,"run_id":args.run_id,**result}),flush=True)


if __name__=="__main__":
    try:
        main()
    except Exception as error:
        # SQL exceptions may include licensed source rows. Never dump them to
        # the public Actions log. RuntimeError messages above are aggregate.
        print("ARCHIVE_FAILED",type(error).__name__,str(error) if isinstance(error,RuntimeError) else "see private diagnostic",file=sys.stderr)
        sys.exit(1)
