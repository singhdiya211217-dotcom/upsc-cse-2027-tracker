# Implementation status

_Last updated: 2026-11-27_

| Phase | Status |
|---|---|
| 0 — Discovery & planning | **Delivered — awaiting approval** |
| 1 — Foundation & desktop shell | Planned (see PLAN.md), not started |
| 2A–11 | Not started |

## Phase 0 checklist

- [x] Inspected environment (Windows 11, ~8 GB RAM; no Node, Git, Rust or Postgres initially)
- [x] Read History Optional PDF in full (3 pp; Paper I 24 units, Paper II 27 units)
- [x] Read compilation PDF in full (65 pp; ~425 headings, ~2,650 topic lines) using a custom extractor
- [x] Saved raw extractions + `syllabus-source/EXTRACTION_REPORT.md`
- [x] Architecture recommendation and trade-offs presented; user chose Tauri + Node sidecar + Prisma + embedded Postgres
- [x] First question batch asked and answered (DECISIONS.md D-001…D-023)
- [x] Installed Node.js 26.13.1 LTS and Git 2.56.1
- [ ] Rust (rustup) + VS 2022 C++ Build Tools: install started; verify before Phase 1
- [x] Created project folder, initialised local Git repository
- [x] PLAN.md, SPEC.md, IMPLEMENTATION_STATUS.md, DECISIONS.md written

## Known limitations / open items

- Source A extraction has word-split artifacts and shallow depth. These are handled in the Phase 2A review screen, not fixed by hand now.
- `embedded-postgres` bundling inside a Tauri sidecar on Windows is unproven on this machine. It is the first spike in Phase 1. Fallback: ship the official PostgreSQL Windows zip binaries directly.
- The machine has ~8 GB RAM. Development (Rust compile + Vite + Postgres) will be heavy; production use is light.
