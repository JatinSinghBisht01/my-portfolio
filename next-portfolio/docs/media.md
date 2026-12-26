# 2.4 · Media lifecycle specification

Design only. All original and derived portrait, project cover, ordered gallery, certificate and resume files belong in Supabase Storage. PostgreSQL stores references and publication decisions. The current static fixtures are independent of that future service.

## Stage and verify

1. Authenticate the owner, verify AAL2, validate the intended content slot and reserve quota. Use a stable request UUID per attempt. Bind the request to owner, target, expected revision and digest. Duplicate retries return the recorded result. Reject changed input under the same request ID. Use fresh UUIDs for changed bytes.
2. Enforce app limits of 5 MB per input image and 10 MB per resume or certificate PDF, in decimal bytes. Reject unsupported formats. Correct orientation, resize and compress in the browser to a 200–500 KB delivery target where legible. Preserve legibility of certificate text. Strip location and other metadata. Avoid provider image transformations.
3. Use an assigned, short-lived private upload path such as private/{media-uuid}/{variant-uuid}.webp. Never use user filenames as keys. Disable upsert. Allow retries against an existing matching object only after checksum verification. Track staged rows and expirations. Use separate records for any retained original and derivative. Persist transformation metadata and parent relationships in the implementation migration.
4. The server checks delivered byte count, SHA-256, detected signature and MIME, then decodes in a bounded worker. Limit pixels and frames. Reject malformed, active or unsupported files including SVG uploads. Parse PDF structure, limit pages, reject scripts, embedded actions, encryption or attachments. Quarantine pending a successful safety scan. Reject failures privately and keep the current version. Validate required alt text, ordering, cover and resume version fields.

## Publish, compensate and recover

Storage writes and PostgreSQL commits are not atomic. Upload to a unique private object first. Confirm a server read and checksum, mark validated, and link only to a draft. Expose no staging URLs publicly. On publish, lock entry and media in stable order and compare expected revision. In a single transaction validate joins, mark eligible files released, switch published_id, clear draft_id, and retire only superseded files with no other current reference. Record the operation outcome and enqueue cache invalidation in a durable outbox in the same transaction. Add the outbox and idempotent publish ledger before enabling writes. Active portrait or resume changes only on successful commit.

| Failure or change | Required behavior |
|---|---|
| Interrupted upload, invalid bytes, timeout or quota refusal | Current pointer stays unchanged. Show retry or correction. Reconcile object existence by key and checksum. |
| Object stored but DB write failed | Object stays private. Reconcile against the manifest before retrying. Queue unclaimed objects for review after expiry. |
| Stale edit, transactional error or lost commit response | Roll back on error. Read operation status before retry. Never switch twice or destroy the prior file. |
| CDN purge or delivery failure after commit | Retry the outbox with backoff, alert on delay, serve a safe unavailable state. Revalidate and republish the prior working version if necessary. |
| Hide or archive | Deny current public delivery immediately at the gateway and invalidate affected caches. Keep revisions private and recoverable. Reorder affects lists only. |
| Restore | Recheck owner, object integrity and eligibility. Republish via the same transaction with a fresh operation ID. |

Use an authorization-aware gateway in front of private objects. Allow public delivery only for an explicit release referenced by a visible, unarchived published snapshot. Keep confidential files, drafts and old versions private. Never use a permanently public bucket for revocable files. Use no-store for sensitive deliveries and private previews. Cache safe published pages and approved derivatives only, preferably behind a live eligibility check with versioned keys. Purge pages and dependent assets on hide, archive or replacement. Previously downloaded public copies cannot be made secret retroactively.

## Retention and capacity

Propose 30 days of private rollback after replacement, adjustable by the owner. Mark failed staging objects for review after 24 hours. Before deletion, review an encrypted export and a dry-run report including every reference. Expire eligible obsolete revision links only with explicit review. Keep active, hidden, archived, draft, shared, rollback and recovery references protected. Lock and recheck before deletion. Block new references during cleanup. Delete by exact object ID, verify absence, then finalize the ledger. If removal fails, preserve a retryable private record. Never bulk-delete by prefix.

Free planning snapshot supplied 2026-12-25, subject to [current pricing](https://supabase.com/pricing). Budget 500 MB PostgreSQL per project, 1 GB Storage, 5 GB egress and 5 GB cached egress tracked separately, 50 MB provider file limit and two active Free projects. A hundred 500 KB images consume about 50 MB before originals, PDFs and retained versions. About 10,000 uncached deliveries at that size could consume 5 GB. Actual traffic is unknown. Review each quota at 70%, warn the owner and constrain new uploads at 85%. Check for orphaned files and excessive transfers. Never auto-upgrade or purge protected versions.

Allow for inactivity pauses after a week and no automatic DB backups on Free. Plan manual encrypted schema, data and file exports with verified hashes outside Git and outside the served workspace. Keep keys separately. Rehearse restoring objects, policies, owner binding and database snapshots in isolation before release. No cost or availability guarantee.

References include [Storage](https://supabase.com/docs/guides/storage), [Storage policies](https://supabase.com/docs/guides/storage/security/access-control) and [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security).
