# Phase 5 · Protected Preview handoff

The root application is the existing Create React App site. This branch adds an isolated Next.js workspace. Review only. Keep main, live project settings and domains unchanged.

1. Before pushing, inspect the connected Vercel project's Git branch rules, production branch, root, domains, plan and Deployment Protection. Stop if a push could release to production or start an unintended root build.
2. Use a protected Preview target for this branch with Next.js, Node 24 and next-portfolio as the app directory. Keep any separate review project isolated from the live domain. Avoid automatic first production deploys. Verify the target and protection before connecting data. Do not use a production deploy command.
3. Scope SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, PORTFOLIO_OWNER_UUID and PORTFOLIO_ORIGIN to the trusted Preview branch via private project settings. Use the exact stable HTTPS branch origin without a path or trailing slash. Keep system environment variables enabled. Never import credentials from the live project or provide database or service-role secrets.
4. Check platform protection first. At the exact branch origin use /admin/ and the existing owner account with TOTP. Verify non-owner and missing MFA denial. Never share credentials or session captures. The direct browser experiment relies on single-process state. The final lifecycle runner requires a Cloud log and loopback. Both remain Cloud-only.
5. Hosted private replacement checks passed for projects, portrait, résumé and certificate. Migration 009 is already applied. Compare remaining media and object references read-only before any separately confirmed cleanup. No test publication against personal entries. Hosted public delivery and rollback still require controlled evidence. A platform login response cannot establish application-level anonymous denial or delivery.

Vercel Functions request/response limits may reject large transfers before application validation. Use small synthetic fixtures for Preview checks. Validate real limits separately before release. Never disable protection for a test.
