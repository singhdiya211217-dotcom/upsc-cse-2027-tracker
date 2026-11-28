# UPSC CSE 2027 Tracker

Personal, offline desktop app for UPSC CSE 2027 preparation. See `PLAN.md` (roadmap), `SPEC.md` (architecture), `DECISIONS.md` and `IMPLEMENTATION_STATUS.md`.

**Status:** Phases 0–10 are complete. Phase 11 (packaging, final QA and handover) is in progress. Build the Windows installer with `npm run package`. Guides are in [`docs/`](docs/): [user guide](docs/USER_GUIDE.md), [install](docs/INSTALL.md), [backup & restore](docs/BACKUP_RESTORE.md), [developer notes](docs/DEVELOPER.md).

## Prerequisites (already installed on this PC)

Node.js LTS, Git, Rust (rustup), Visual Studio 2022 C++ Build Tools. WebView2 ships with Windows 11.

## Everyday commands (run from this folder)

| Command | What it does |
|---|---|
| `npm install` | Install dependencies (also generates the Prisma client) |
| `npm run dev` | **Run the desktop app** (Tauri window + local server + database) |
| `npm test` | Run all automated tests (core formulas + real-database integration tests) |
| `npm run typecheck` | Strict TypeScript check of every package |
| `npm run dev:server` + `npm run dev:web` | Run the UI in a normal browser at http://localhost:5173 (development only) |
| `npm run dev:sandbox` + `npm run dev:web` | Same as above but on a throwaway database in `.sandbox/` (for testing) |
| `npm run syllabus:extract` | Re-generate the syllabus import files from the PDFs in Downloads (add `-- --official <notice.pdf>` for the official layer) |
| `npm run db:new-migration -- <name>` | After editing `packages/db/prisma/schema.prisma`, create the next SQL migration |

Don't run `npm run dev` and `npm run dev:server` at the same time. They share one database folder, and the second one to start shuts down the first one's database.

## Where your data lives

| What | Where |
|---|---|
| Database | `%APPDATA%\UPSC-CSE-2027\pgdata` |
| Logs (no personal content) | `%APPDATA%\UPSC-CSE-2027\logs\server.log` |
| Backups | `Documents\UPSC-Backups` (changeable in Settings → Backup & restore) |

## Backup & restore

- **Settings → Backup & restore → Back up now** writes a `.upscbak.json.gz` file: every record, the schema version and a checksum.
- The app also backs up automatically before every database structure update.
- **Restore** checks the file and takes a safety backup of your current data. It then replaces everything in a single transaction. If anything fails, nothing changes.
- A backup is plain gzip-compressed JSON, so your data stays readable without this app.
