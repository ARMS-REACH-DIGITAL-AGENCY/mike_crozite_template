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

QA execution and fixture test: not yet verified. Local runtime cannot reach iScore; branch-only CI runner requested with existing QA_DATABASE_URL secret. Never use production credentials in QA. No production writes. The real source fixture in src/lib/indyIscoreBoxScore.test.ts independently corroborates gameStatusId=3 for the Sep 13 ALPB game.
