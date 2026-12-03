# TBC P1/P2 controlled retention and incremental verification

## Release sequence
1. Review P0 migration PR #960 first; its exact definition guard deliberately rejects later revisions. Apply P0 before this migration.
2. Apply migrations/20261202_tbc_retention_incremental.sql to the isolated branch and run TBC P1 P2 isolated integration. The script hard-checks Neon branch and project before any write. It may try the inherited role credential against the explicit QA host if a dedicated TBC_QA_DATABASE_URL secret is absent. It never connects to the production host.
3. Independent review of full pipeline output, source equivalence, archive upload/download and restore. Production migration/merge requires owner release approval. The migration changes existing functions and must be coordinated with the worker upgrade.
4. The archival workflow defaults disabled on schedule. Configure a dedicated private versioned S3 bucket with all public access blocked, and enable only after approval. Never use the public media bucket. Confirm source licence permits private archive.
5. Production deletion is a separate explicit owner decision. The script's prune mode is deliberately not exposed in the scheduled or manual GitHub workflow. Use the exact run ID, expected production branch, independently verified pinned archive SHA, approved bucket and allow-superseded flag if applicable. It repeats download and exact restore verification inside the protected operation before deleting only the two snapshot detail sets. Run metadata, checkpoints, hold rows, preparation evidence, school links, registry and historical stats remain. Never delete archive versions.
6. After approved pruning, plan physical space reclamation separately (ordinary DELETE is not immediate table shrink; VACUUM/repack and Neon branch/history retention affect storage). Measure actual bytes and cost.

## Replay and incremental rules
Only the newest capture may publish. Archive manifests permanently disqualify routine replay, even before pruning. Existing completed snapshots can be reused only when source hash, complete captured rows, candidate counts, dependency context and rule fingerprint match. Changed school lookups, source identity fields, registry mappings or card identities invalidate the affected evaluations. Full candidate coverage remains mandatory. Each reused evaluation points to its prior successfully published run. New code resolves existing cards by canonical YAT ID through the source registry; existing mismatch/hold semantics are preserved.

## Evidence
P0: run 46838450038 attempt 2, canonical publication successful. P1 QA prototype: oldest run restored 208427 source and 208427 candidate records, zero differences; 206846 historical school links preserved. A pre-existing corrected school link for TBC player 15472 differs from the historical candidate HSID; retain both.
P2 prototype: 208910 reused and 22 reevaluated out of 208932 with zero result differences. These counts are prototype evidence, not a measured production speedup. The real QA workflow records new results, including unchanged-source school lookup invalidation. No licensed player data in repository or public CI artifacts.
