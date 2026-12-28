# 2.3 · Draft schema and access review

[001-draft.sql](../db/001-draft.sql) is unapplied. It requires an isolated empty portfolio schema, auth.users, auth.uid(), auth.jwt(), anon and authenticated. In Phase 2 only, PGlite runs PostgreSQL in memory with synthetic identity functions and roles. Storage, API routing, real JWTs and Supabase infrastructure were not tested or provisioned.

## Entity relationship diagram

~~~text
auth.users 1 ─── 0..1 owner_identity     (one protected owner slot)
entry      1 ─── * revision             (unique version per entry)
  ├─ draft_id     ──→ revision of this entry or null
  └─ published_id ──→ different revision of this entry or null

revision 1 ─── 0..1 typed payload per kind
  ├─ profile ─── portrait → media
  ├─ experience ──< experience_skill >── skill
  ├─ project ─────< project_skill >───── skill
  │          └────< project_image >───── media
  ├─ skill
  ├─ certificate ─ evidence → media
  ├─ education
  └─ resume ────── pdf → media

live_entries + referenced_files + released media → released_files
~~~

Each entry has a UUID, created/updated timestamps and a kind. An entry can have both a public revision and an unpublished edit. Revisions are append-only by application contract. No client has write privileges. A future narrowly privileged writer must create the revision, payload and joins together and never edit a published snapshot in place. Never expose joined skill drafts. Require referenced skill versions to be the published visible versions before rendering associations. Preserve partial dates as separately confirmed precision in migration mapping. Do not fabricate missing month/day values. Extend the draft with precision columns before importing year-only records.

A partial index supports visible lists ordered by display_order and UUID as deterministic tie-breaker. Reorder with a transaction locking the affected entries. Hide only changes is_visible. Archive sets archived_at, leaving ordering, visibility and revisions intact. Restoring clears that timestamp. Neither operation implies deletion. Re-evaluate cache and eligibility on every visibility change.

One profile and one resume entry contain the active pointers. Publishing changes published_id and clears draft_id together. A composite FK prevents cross-entry pointers. The trigger requires the matching typed payload and checks linked media state and kind. The cover index allows at most one cover. Enforce one required cover, full content validation, MIME inspection, canonical skill deduplication and optimistic concurrency in future write procedures. The current released state alone grants no file access.

## Proposed authorization matrix

| Caller | Server and database | Supabase Storage |
|---|---|---|
| Visitor | Only filtered IDs and ordering via live_entries. Future public handler returns allowlisted fields from current visible snapshots only. | No direct bucket reads or lists. Only current released_files via checked handler. |
| Other authenticated user or owner without MFA | Same public reads. RLS filters private rows. No mutation. | No private reads, signing, listing or writes. |
| Owner UUID with AAL2 | Server verifies session, UUID and MFA on every sensitive action. RLS allows private reads. No direct client writes. | Future policy allows reading own private staging objects and inserting into assigned unique paths only. |
| Restricted server worker | Future audited transactional procedures after owner checks, with fixed search paths and narrow grants. | Validate, promote and revoke delivery. Cleanup role removes reviewed expired objects only. |
| Operator | Provision immutable UUID mapping once, handle audited recovery and migrations. | Manage private bucket policy and encrypted recovery exports. |

Keep portfolio outside exposed schemas until audited. The two security-barrier views intentionally use schema-owner privileges to project only eligible IDs and ordering. Do not grant arbitrary access to the underlying tables or referenced_files. RLS protects direct reads. Revoke default grants for new objects and review security-definer functions before exposure. No policy on storage.objects is installed by this draft. In Phase 3 use a private bucket, default denial and owner predicates on bucket ID, assigned upload key and verified UUID/AAL2. No client overwrite, rename or delete. Re-test direct URLs and Storage API behavior with real sessions.

Explicitly provision the owner in a user-owned Supabase project. Disable public registration and anonymous login. No paid hook is required. Propose email/password and TOTP with offline recovery codes, audited identity recovery, MFA reset and session revocation. Allowlist exact preview and production redirects. Keep project settings and credentials only in Cloud/Vercel secret managers. Never use service-role credentials in browser code. A privileged server can bypass RLS, so require independent server checks.

## Migration and rollback gates

Review DDL, provider grants and backups before applying anywhere hosted. Rehearse on disposable staging. Apply versioned migrations transactionally, seed owner separately through an operator, test denied cases before enabling read-only traffic, then introduce audited writes. The test harness never executes against a network database. For failure before commit, roll back the transaction. For an empty failed staging install, discard the disposable database. After real writes, stop mutations and restore a tested encrypted export to an isolated replacement or forward-fix and reconcile revisions. Do not drop a populated schema. Keep object manifests paired with DB recovery points.
