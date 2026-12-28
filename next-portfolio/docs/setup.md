# Phase 3 · Connect the owner account

Updated 2026-12-26

**User-confirmed** — Portfolio, Free, Mumbai (ap-south-1), project ref PROJECT_REF. Public signup and anonymous sign-in are disabled. One owner Auth user has been created. No need to create another organization, project or user. These details have not been checked against the live project.

**Next action** — Supply only SUPABASE_PUBLISHABLE_KEY. [Dynamic Studio](https://preview.example.invalid/admin/) is running Phase 3 and remains closed until configured.

## 1 · Cloud settings

1. In Supabase → Portfolio → Project Settings → API Keys, locate the **publishable** value starting with sb_publishable_. Never use a secret or service-role key.
2. In this chat’s **Edit Environment → Environment variables**, bind the name **SUPABASE_PUBLISHABLE_KEY** to that value using the private runtime settings (Vault-backed where offered). Choose **Apply to this chat**. If unavailable, report only the setting names you see. Do not put the value in chat.
3. Tell Codex “applied”. The app's manual import reads only that binding, validates the public format, and updates the protected Git-ignored Cloud configuration. It refuses other key types. Codex will restart the managed app and verify it without printing the value. On rotation repeat this process.
4. The project URL, owner UUID and PORTFOLIO_ORIGIN are already configured using Next.js native .env.local loading. The file is mode 0600 and excluded from commits and archives. The managed launcher itself remains unchanged.

**Supabase Site URL** — `https://preview.example.invalid`

**Only additional redirect URL** — `https://preview.example.invalid/admin/`

No database password, owner password, TOTP code, recovery data, personal token or administrative API key is required by the app. Keep all such values private.

## 2 · Confirm provider controls

- Stay within the designated Portfolio Free project. Stop if the reference, region or Free plan differs. No payment method or upgrades.
- In Authentication verify email/password enabled, new user signup off, anonymous sign-in off, and TOTP enrollment and verification enabled. Leave unused providers disabled. Confirm the sole user's email is verified. Dashboard account MFA protects the dashboard separately from the portfolio owner's app TOTP.
- Set Site URL to the verified dynamic origin. Allow only that origin with the exact /admin/ path for the recovery redirect. Do not use a wildcard or add production URLs now.
- Under Authentication email templates, configure Reset Password to deliver the one-time code using the Supabase template variable `{{ .Token }}`. The app expects the code typed privately on /admin/ instead of a token-bearing URL. Verify email delivery and limits before relying on recovery.

## 3 · Database operator checklist · pending

Use only the confirmed new empty project. Verify backups, no unrelated users, portfolio tables, Storage buckets or object policies. Stop on any conflict. Review scripts before applying. No script has run on hosted Supabase.

**Single transaction option** — In the designated project open SQL Editor → New query. Review [the combined script](bootstrap.txt), copy it into the editor, replace the single REPLACE_WITH_CONFIRMED_AUTH_USER_UUID placeholder with the verified owner UID and run once. This combines 001–003, checks for existing objects and rolls back on error. Stop on any discrepancy. Do not run 004 during setup. If you prefer Codex to continue, sign in within this conversation’s Cloud Browser, then report readiness instead of running SQL yourself.

**Separate script alternative only**

1. In SQL Editor review and run 001-draft.sql once, followed by 002-owner.sql. Keep portfolio and storage out of Data API exposed schemas. Use public for the narrow listing and owner check RPCs. Confirm the private bucket and policies.
2. In 003-bind-owner.sql replace the placeholder privately in SQL Editor with the verified Auth UID. Run once as operator. The singleton insert rejects a second owner. No signup hook is needed.
3. Confirm anonymous callers see only visible published fields via portfolio_listing. Check that non-owners, expired sessions and AAL1 cannot read private rows or files, write objects or access owner-only actions. Test AAL2 with the correct UUID. No direct owner content writes are enabled. Storage insert requires a matching unexpired staged object reservation. Upload workflows come later.
4. For an incident stop new access, revoke sessions, disable the runtime bindings and review 004-freeze.sql. It revokes access without deleting records. Verify denial and restore from a reviewed migration and backup. Never rerun initial setup over existing data.

## 4 · First login and recovery · pending

After configuration and migration checks, open /admin/ at the verified 3001 origin. Enter the owner email and password privately, enroll an authenticator, verify a fresh code, sign out and test a new challenge. Never share or capture the QR, seed or codes. Confirm sign-out revokes access. The static Phase 2 copy and simulated design sign-in cannot test this.

For password recovery request a code, enter it privately, complete the existing authenticator challenge and change the password. Sign back in after global sign-out. Recovery without a verified factor cannot grant private access. If the authenticator is lost, use an independently secured dashboard administrator recovery procedure. Verify identity, revoke sessions, reset the factor under supervision and repeat enrollment with a verified password. Never grant temporary AAL1 access to private data.

**Release gate** — Real Auth, MFA, recovery, RLS, Storage, session revocation and direct API tests remain pending. No hosted connection is claimed.

## Cloud evidence · 2026-12-26

The Phase 3 build passed typecheck, lint, production-mode build and 16 automated test results including parent suites. Identity and Storage tables were synthetic. The dynamic unconfigured build returned private, no-store headers and passed Chromium layout checks at 390 and 1440 px in a temporary isolated test process. The subsequent authorized managed restart succeeded. Port 3001 serves Phase 3 with private no-store headers. No hosted setup or MFA test was performed.

[Source archive](source.zip) · [Phase 3 patch](owner.patch) · [Closed mobile view](admin-390.png) · [Test summary](tests.txt)

[001 schema](db/001-draft.sql) · [002 policies](db/002-owner.sql) · [003 owner template](db/003-bind-owner.sql) · [004 emergency freeze](db/004-freeze.sql)
