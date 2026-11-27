# Implementation status

_Last updated: 2026-11-28_

| Phase | Status |
|---|---|
| 0 — Discovery & planning | ✅ Approved 2026-11-27 |
| 1 — Foundation & desktop shell | **Delivered — awaiting review and approval** |
| 2A — Syllabus ingestion & import review | Next (plan to be presented) |
| 2B–11 | Not started |

## Phase 1 checklist

- [x] npm-workspaces monorepo: `packages/core`, `packages/db`, `apps/server`, `apps/desktop`; strict TypeScript 7
- [x] Embedded PostgreSQL 18 managed by the sidecar: init, start on a free loopback port, stale-lock/orphan recovery, graceful `pg_ctl` stop
- [x] Prisma 7.10.1 schema v1 (15 tables) + generated client with the pg driver adapter
- [x] Own migration runner with checksum ledger; offline migration generator (`npm run db:new-migration`)
- [x] Automatic backup before migrations when data exists
- [x] Idempotent structural seed: CSE 2027 cycle (Prelims 23 May 2027, Mains 20 Aug 2027, Interview TBD), 9 papers, 16 subjects, default checklist template
- [x] tRPC API over loopback with per-launch token + origin allow-list; Zod validation on every input
- [x] Settings (working, persisted, audited): exam dates, daily/weekly targets, fixed rest days, timezone, backup folder, theme
- [x] Change history page (audit log with before → after)
- [x] Backup now / list / inspect / restore (atomic, checksum-verified, safety backup first)
- [x] Navigation: 13 top-level modules + contextual sidebars; unbuilt pages are honest "Phase N" screens with no controls
- [x] Dashboard shell: real countdowns, targets, subject/topic counts, last backup; empty-state cards name the phase that fills them
- [x] Theme tokens + 3 Indian-centric theme previews (Rangoli, Madhubani, Monsoon Peacock) with 7 illustrations, offline fonts; "plain" is active until you choose
- [x] Tauri v2 shell: single instance, starts the sidecar with a per-launch token, start-up splash, failure screen, graceful shutdown via stdin
- [x] Tauri app launched on this PC with `npm run dev`. The sidecar recovered a stale lock and was ready in about 2 s, and the window fetched data over the tokened API.
- [x] Graceful shutdown verified: closing the sidecar's stdin stops PostgreSQL cleanly with no lock left. A bug found here (pg_ctl path blocked by the package's exports) was fixed, and a regression test was added.
- [ ] Window-close → graceful stop not yet observed through the real window. Check the log after you close the app: the last line should be "Database stopped gracefully".
- [x] Tests: 25 passing (core formulas, dates in IST, boot/migrate/seed, idempotent seed, settings validation + audit, backup/restore round trip + undo, tampered/non-backup files rejected, restart persistence, HTTP token/origin gate)

## Known limitations

- **Packaged installer:** the Tauri build currently runs the sidecar from source (`node --import tsx`). Bundling Node and the server into an installer is Phase 11. Use `npm run dev` to run the app.
- **First start is slow:** creating the database cluster takes about 30–70 s on this PC. Later starts take about 5 s.
- The browser-only dev mode (`dev:server` + `dev:web`) shows text fields instead of native folder/file pickers.
- Phase 2 syllabus tools (topics, weights, checklists) are not built yet, so syllabus coverage cannot be shown.
- The theme has not been chosen yet. The previews are ready in Settings → Appearance.
