# JSB · Phase 2 Cloud foundation

Use Node 24.x with npm 11 in this directory. Run npm ci, npm run typecheck, npm run lint, npm test, npm run build, then npm start -- --hostname 0.0.0.0 --port 3001. For iteration use npm run dev -- --port 3001. Use a separate port from the design prototype. No environment file is required.

Open / and /admin/. The public route uses hand-selected public fixtures. The studio always displays a closed status page. Input syntax checks do not authenticate anyone. The status reflects the build environment. No private data, forms, OAuth, uploads or database connections are present. Do not use the example settings as credentials. Phase 3 will require separate Cloud secrets per environment and server authorization on every protected operation.

For the static Cloud review copy run npm run snapshot before the normal server build. Serve the generated out directory under /foundation/ only. This is a review convenience and cannot support private routes. Never use this export for a connected studio. npm test runs contracts and the draft SQL in a disposable in-memory PostgreSQL engine. No hosted migration is authorized.

See [decision](docs/decision.md), [schema and access](docs/schema.md), [media lifecycle](docs/media.md) and [draft DDL](db/001-draft.sql). Keep the existing CRA root unchanged. Release and provider setup require separate steps.
