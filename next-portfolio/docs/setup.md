# Phase 3 · Connect the owner account

Updated 2026-12-26

**User-confirmed** — Portfolio, Free, Mumbai (ap-south-1), project ref PROJECT_REF. Public signup and anonymous sign-in are disabled. One owner Auth user has been created. No need to create another organization, project or user. These details have not been checked against the live project.

**Next action** — Enable a private HTTP preview for port 3001 and prepare these four runtime settings. The server currently running there is still Phase 2. Do not enter login details until Phase 3 is running and the host and policies have been verified.

## 1 · Cloud settings

1. In this Codex chat, open **Edit Environment → HTTP Previews**, keep 3000, add 3001 and choose **Apply to this chat** if available. Copy the exact HTTPS origin assigned to 3001. Do not guess it or use the 3000 design URL.
2. In the running environment settings, use Vault-backed runtime variable bindings if offered. Create or select a Vault entry for each value and bind it to the exact server environment name below. Apply to this chat. Never put these values in a tracked file, terminal command, chat or review artifact as a way to configure the app.
3. This task exposed no existing runtime bindings or Vault creation tool. The available settings tool can reference existing Vault entries only. If the running chat has no secure binding control, stop and report which settings are available without showing values. Do not paste values into chat.
4. The managed preview launcher uses an explicit environment allowlist and does not forward these four shell variables. Runtime bindings alone do not prove the app receives them. A supported server-side injection path and an authorized restart are still needed. Verify presence without printing values. Do not modify the platform launcher, forward the whole environment or save a secret dump.

| Server variable | Value to supply privately |
|---|---|
| SUPABASE_URL | https://PROJECT_REF.supabase.co after checking the project URL |
| SUPABASE_PUBLISHABLE_KEY | Project Settings → API Keys → Publishable key, beginning with sb_publishable_. Never use a secret or service-role key. |
| PORTFOLIO_OWNER_UUID | Authentication → Users → sole verified owner → User UID. Check it against the intended account. |
| PORTFOLIO_ORIGIN | Exact private HTTPS origin for the dynamic server on 3001, without path, query or trailing slash. |

No database password, owner password, TOTP code, recovery data, personal token or administrative API key is required by the app. Keep all such values private.

## 2 · Confirm provider controls

- Stay within the designated Portfolio Free project. Stop if the reference, region or Free plan differs. No payment method or upgrades.
- In Authentication verify email/password enabled, new user signup off, anonymous sign-in off, and TOTP enrollment and verification enabled. Leave unused providers disabled. Confirm the sole user's email is verified. Dashboard account MFA protects the dashboard separately from the portfolio owner's app TOTP.
- Set Site URL to the verified dynamic origin. Allow only that origin with the exact /admin/ path for the recovery redirect. Do not use a wildcard or add production URLs now.
- Under Authentication email templates, configure Reset Password to deliver the one-time code using the Supabase template variable `{{ .Token }}`. The app expects the code typed privately on /admin/ instead of a token-bearing URL. Verify email delivery and limits before relying on recovery.

## 3 · Database operator checklist · pending

Use only the confirmed new empty project. Verify backups, no unrelated users, portfolio tables, Storage buckets or object policies. Stop on any conflict. Review scripts before applying. No script has run on hosted Supabase.

1. In SQL Editor review and run 001-draft.sql once, followed by 002-owner.sql. Keep portfolio and storage out of Data API exposed schemas. Use public for the narrow listing and owner check RPCs. Confirm the private bucket and policies.
2. In 003-bind-owner.sql replace the placeholder privately in SQL Editor with the verified Auth UID. Run once as operator. The singleton insert rejects a second owner. No signup hook is needed.
3. Confirm anonymous callers see only visible published fields via portfolio_listing. Check that non-owners, expired sessions and AAL1 cannot read private rows or files, write objects or access owner-only actions. Test AAL2 with the correct UUID. No direct owner content writes are enabled. Storage insert requires a matching unexpired staged object reservation. Upload workflows come later.
4. For an incident stop new access, revoke sessions, disable the runtime bindings and review 004-freeze.sql. It revokes access without deleting records. Verify denial and restore from a reviewed migration and backup. Never rerun initial setup over existing data.

## 4 · First login and recovery · pending

After deployment of the private dynamic build and configuration checks, open /admin/ at the verified 3001 origin. Enter the owner email and password privately, enroll an authenticator, verify a fresh code, sign out and test a new challenge. Never share or capture the QR, seed or codes. Confirm sign-out revokes access. The static Phase 2 copy and simulated design sign-in cannot test this.

For password recovery request a code, enter it privately, complete the existing authenticator challenge and change the password. Sign back in after global sign-out. Recovery without a verified factor cannot grant private access. If the authenticator is lost, use an independently secured dashboard administrator recovery procedure. Verify identity, revoke sessions, reset the factor under supervision and repeat enrollment with a verified password. Never grant temporary AAL1 access to private data.

**Release gate** — Real Auth, MFA, recovery, RLS, Storage, session revocation and direct API tests remain pending. No hosted connection is claimed.
