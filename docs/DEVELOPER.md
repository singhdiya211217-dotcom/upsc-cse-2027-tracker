# Developer notes

## Layout

| Folder | What |
|---|---|
| `packages/core` | Pure calculation rules (completion, weights, revision, scoring, readiness, alerts, explorer, CSV). No I/O, fully unit-tested. |
| `packages/db` | Prisma schema, generated client, SQL migrations (`migrations/NNNN_name/migration.sql`). |
| `packages/syllabus` | PDF extraction tooling (development only; the app reads the extracted JSON). |
| `apps/server` | Node sidecar: embedded PostgreSQL lifecycle, migrations, backups, services, tRPC API over loopback with a per-launch token. |
| `apps/desktop` | Vite + React UI and the Tauri v2 shell (`src-tauri`). |
| `syllabus-source/import` | Extracted syllabus JSON shipped with the app. |
| `scripts/package-server.mjs` | Builds the self-contained server for the installer. |

## Prerequisites (development only)

- Node.js 24 or later (this machine has 26.13.1; the installer ships the same `node.exe`)
- Rust stable with the MSVC toolchain (for the Tauri shell)
- `npm install` at the repo root (also generates the Prisma client)

## Run

```powershell
npm run dev            # desktop app (Tauri window + sidecar from source) on your REAL data
npm run dev:sandbox    # API only, on a throwaway database in .sandbox/ (port 47821, token dev-token)
npm run dev:web        # UI in a browser at http://localhost:5173 (use with dev:sandbox)
```

Test with `dev:sandbox`, never on your real data. Don't run `dev` and `dev:server` at the same time (they share the data folder).

## Test

```powershell
npm run typecheck
npm test                       # all unit + integration tests (embedded Postgres, ~3 min)
npx playwright test            # end-to-end tests: starts its own sandbox (see e2e/)
```

## Package

```powershell
npm run package
```

This runs `vite build`, then `scripts/package-server.mjs`, then `tauri build`. The package script:

- bundles the server into `resources/server/server.mjs` with esbuild;
- copies the migrations, the syllabus import JSON and the PostgreSQL binaries;
- copies the running `node.exe` into `apps/desktop/src-tauri/resources/`.

The installer is written to `apps/desktop/src-tauri/target/release/bundle/nsis/`.

In a release build the shell starts `resources/node/node.exe resources/server/server.mjs`, with:

- `UPSC_MIGRATIONS_DIR` and `UPSC_IMPORT_DIR` pointing into the resources;
- `NODE_ENV=production`, which hides stack traces in API errors.

Debug builds run the TypeScript sources with tsx.

## Add a migration

1. Edit `packages/db/prisma/schema.prisma`.
2. `npm run db:new-migration -- <suffix>`. The number prefix is added for you.
3. `npm run db:generate`.

Migrations are applied by the app's own runner at start-up, after a "Before update" backup. They're checksummed, and an applied migration must never be edited.

## Conventions

- Services take `now` explicitly; tests time-travel with fixed dates in Asia/Kolkata.
- Each service has its own error class, mapped to `BAD_REQUEST` in `router.ts`. File-system errors are turned into friendly messages by `apps/server/src/errors.ts`.
- Every change to user records writes an audit entry. Note, answer and DAF text is never logged.
- Decisions are recorded in `DECISIONS.md`. Don't re-open one without a reason.
