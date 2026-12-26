# JSB · Phase 3 Cloud preparation

Node 24.x and npm 11. In this directory use npm ci, npm run typecheck, npm run lint, npm test and npm run build. For a separately authorized Cloud launch use npm start -- --hostname 0.0.0.0 --port 3001. Do not overwrite an existing listener. No static export supports the server actions.

The public route uses Phase 2 fixtures. The dynamic /admin/ route stays closed without all four settings in .env.example. Use only provider-managed secret bindings and the exact HTTPS origin. The managed launcher strips shell settings. Use the single public-key importer and native protected configuration as described in docs/setup.md. Do not persist real credentials here.

See [Phase 3 guide](docs/setup.md) for the owner steps. Run no SQL until target and review gates are met. The scripts under db are unapplied. The earlier Phase 2 documents in docs are historical. 002 supersedes the earlier grants. Auth and Storage verification requires a separate hosted rehearsal. npm test uses stubs and in-memory PostgreSQL. For the unconfigured layout checks use Python Playwright with Chromium and tests/layout.py, supplying the server base URL and an existing evidence folder. Never capture real sessions, enrollment or credentials.
