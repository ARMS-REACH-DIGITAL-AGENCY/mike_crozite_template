# 2026 iScore raw game-line backfill

Scope: six existing 2026 season UUIDs; raw schedule payload, game, box and batting/pitching overall lines only. No registry updates, matching, bracket/newsletter changes or cron schedule/limit changes.

## QA baseline (read-only, Nov 30 2026)
Neon project round-recipe-12286668, branch br-falling-wind-a4ew8f1p:
ALPB 639 games (630 stored source payloads gameStatusId=3 / Final, 9 gameStatusId=1 / Scheduled), no box scores, no lines. AAPB, FL, CPL, DBL and SFCBL each have zero stored games/boxes/lines; source totals not yet verified. Registry source iscore: 2,010 IDs, 1,929 distinct YAT IDs.

## Execution
Install locked repo dependencies using the repository's normal setup. From repository root:
```sh
node scripts/test-indy-iscore-backfill.cjs
DATABASE_URL="$QA_DATABASE_URL" node scripts/indy-iscore-backfill.cjs --qa
```
The QA hostname is checked against the named branch's Neon compute. The script emits per-league counts, failure IDs and unmatched source IDs (names when an existing map supplies them) in indy-iscore-backfill-report.json. Never commit database credentials or the report without review.

Rerun the same command to resume. Existing box scores are never downloaded or modified; missing expected player lines in an existing checkpoint are reported and produce a nonzero exit. New games save atomically. A final list status alone is insufficient: box must confirm the game ID, status 3 and at least one overall line. Counts exclude other season UUIDs. New game date retains the provider's scheduled date prefix unless a stored schedule supplies its authoritative date; local dates for other leagues are not yet verified. Abbreviations are retained from the stored schedule or the source, never invented.

**Production command (only after completed QA and Pete's explicit approval; production writer hostname independently verified from Neon default branch and docs/handoff-2026-11-25.md):**
```sh
DATABASE_URL="$APPROVED_PRODUCTION_DATABASE_URL" ISCORE_BACKFILL_PRODUCTION_HOST=ep-tiny-bird-a44r67gp.us-east-1.aws.neon.tech node scripts/indy-iscore-backfill.cjs --production --confirm-production
```

The real source fixture in src/lib/indyIscoreBoxScore.test.ts independently corroborates gameStatusId=3 for the Sep 13 ALPB game.

## QA execution results (Nov 30 2026)

[Run 46395013460 and report artifact](https://github.com/ARMS-REACH-DIGITAL-AGENCY/mike_crozite_template/actions/runs/46395013460). Host guard, shared persistence regression test, and TypeScript compilation passed. Backfill exited nonzero with the following exceptions. Saved counts and identity coverage independently checked in QA Neon.

| League | Found | Final | Fetched | Saved games | Lines | Matched | Unmatched | Failures |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| ALPB |657|633|633|629|17198|12477|4721|4|
| AAPB |0|0|0|0|0|0|0|1 season discovery|
| FL |927|913|913|913|24584|18904|5680|0|
| CPL |355|352|352|351|10026|7082|2944|1|
| DBL |135|135|135|132|3364|1494|1870|3|
| SFCBL |375|307|307|305|8822|3570|5252|2|
| Total |2449|2340|2340|2330|63994|43527|20467|11|

Ten final boxes did not yield overall player lines; AAPB season discovery returned no matching games. Unmatched IDs and failure IDs are in the run artifact. Full coverage, other league local game dates and a second-run idempotency check remain unverified. Pete directed the code merge after being informed of the exceptions. This is not authorization to execute the production backfill. The temporary branch-only QA workflow is removed from the proposed production change; rerun using the documented QA command. No player links were changed.
