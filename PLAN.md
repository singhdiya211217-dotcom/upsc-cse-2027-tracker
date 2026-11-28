# PLAN — UPSC CSE 2027 Tracker

Every phase follows this cycle: **inspect → plan → ask → recommend → show → approve → build → demonstrate → verify → review**. The next phase never starts without the user's approval.

## Roadmap

| Phase | Scope | Exit criterion |
|---|---|---|
| 0 | Discovery, PDF extraction, architecture, docs | Architecture, structure and roadmap approved |
| 1 | Tauri shell, Node sidecar, embedded Postgres, Prisma schema + migrations, navigation (top modules + contextual sidebar), Settings foundation (exam cycle/dates, targets, timezone), empty states, backup/restore foundation, dashboard shell, **theme previews** | App launches, navigation works, data persists across restart, foundation tests pass |
| 2A | PDF ingestion (both sources + official layer), source/page traceability, word-repair proposals, **import review screen**, finalise import | Every extracted entry reviewed or flagged; nothing silently dropped |
| 2B | Editable syllabus tree (add/rename/move/delete, drag-and-drop), stage mappings, manual equivalence links, weights, checklist templates, completion engine, subject pages and progress views | Syllabus editable; History Optional detailed; calculations tested |
| 3 | Resources, units (chapter/section/page), topic links, video tracker, resource dashboard | Resources created, linked, progressed, queried |
| 4 | Timer + manual sessions, daily timeline, weekly/daily planner, fixed/flexible tasks, calendar, carry-forward, planned-vs-actual | Time accurate; historical weekly metrics unchanged by carry-forward |
| 5 | Revision scheduler, intervals, retention assessments, adaptive rescheduling, overdue, revision dashboard | Lifecycle works; missed/poor revisions keep history |
| 6 | MCQs, PYQs, sectional/full mocks, CSAT, marking schemes, accuracy analytics | Marking correct; analytics drill down to records |
| 7 | Mains answers, essays, GS papers, History Optional P-I/II, self-evaluation, analytics | Answers recorded and analysed by paper/topic |
| 8 | DAF, background prep, questions/notes, mocks and evaluations | Interview prep persistent and reportable |
| 9 | Three readiness scores, weakness detection, recommendations, charts/heatmaps, drill-down | Scores explainable; insufficient data handled honestly |
| 10 | Saved views, column customisation, filters, bulk actions, global search, dashboard layouts, alerts, Excel/CSV/PDF exports, full backup/restore UI | Views, alerts, exports, recovery work |
| 11 | E2E/calculation/integrity tests, offline + performance checks, packaging, installer, user guide | Packaged, tested, documented |

---

## Phase 2A — Syllabus ingestion & import review (✅ delivered 2026-11-28 — awaiting your review)

### Objective

Turn both PDFs (plus the official UPSC wording for CSAT, Essay and GS-IV) into a **staged, fully traceable draft syllabus** that you review item by item, or in safe bulk, inside the app. Approved items then become real syllabus nodes. No entry is silently dropped or invented.

### Pipeline

```
PDFs ──► 1. Extract (position-aware) ──► 2. Parse to proposed tree ──► 3. Auto-checks (flags)
                                                                              │
         official UPSC text ──► 4. Official layer ───────────────────────────┤
                                                                              ▼
                                         5. Staging tables (ImportBatch / ImportItem)
                                                                              │
                                         6. Review screen (you) ──► 7. Finalise ──► SyllabusNode
```

0. **Intake (D-031, D-032).** `npm run syllabus:extract` reads the PDFs from Downloads and writes `syllabus-source/*.import.json`, which is committed. The app loads these files. The PDFs are copied to `%APPDATA%\UPSC-CSE-2027\sources` for the page viewer.
1. **Extract.** Re-extract both PDFs with character positions (pdf.js in Node), so a line break inside a word ("Nat ive", "Ur ban") is rejoined using glyph spacing rather than guessed. The decoded ligatures (ti, tt, ft, tti, tf) are kept. Every line keeps its source file, page and line number.
2. **Parse.**
   - **Source A:** section footer → subject (single-section subjects skip the repeated level, D-033), bullet heading → topic, item → subtopic. Comma lists stay as one item (D-035). Pages 1 and 65 are excluded (D-023), and footer labels and page numbers are stripped.
   - **Source B:** Paper → numbered unit → subtopic. Phrases are split at semicolons (D-014), and bullets ending in ":" become group headers.
3. **Auto-checks.** Each item is flagged, never silently fixed:

   | Flag | Example | Proposed action |
   |---|---|---|
   | Split word left | "Pa llavas" | Rejoin (shows the before/after diff) |
   | Continued item | "Arrival of Indo-Greeks, Shakas," + "Parthians & Kushana" | Merge with next |
   | Pseudo-heading | "Erosional Landforms:" under Geography | Make it a group / change level |
   | Empty heading | "Preamble" with no children | Keep as a leaf topic |
   | Truncated in source | p10 "…Capitalism in the" | Keep + flag; you complete it |
   | Typo corrected | "Skankaracharya" → "Shankaracharya" | Accept (original kept, D-015) |
   | Possible duplicate | "Land Reforms" in two sections | Keep both; link them in 2B |
   | Page-break item | a topic that continues onto the next page | Confirm parent |

4. **Official layer (D-034).** Download the **CSE 2026** notification once from upsc.gov.in and take **only the CSAT, Essay and GS-IV case-study** syllabus text. These become reviewable items tagged *Official (CSE 2026) – re-verify against 2027*. The full official layer, including the History Optional cross-check, waits for the CSE 2027 notification (expected Feb 2027).
5. **Staging (migration 0002).**
   - New `ImportBatch`, `ImportItem` and `OfficialSyllabusEntry` tables.
   - Each item stores: raw text, source and page, proposed title/level/parent, flags, decision (pending, approved, edited, merged, split, rejected, flagged) and who changed it when.
   - Re-running the parser never overwrites your decisions.
6. **Review screen** (Syllabus → Import review):
   - **Left:** sources → sections/units, with pending and flagged counts and overall progress.
   - **Centre:** the proposed tree for that section. Each row can be renamed inline, indented or outdented (change level), merged with the next row or split, approved, rejected with a reason, or flagged for later.
   - **Right:** the source panel shows the extracted lines with this row highlighted, and the **actual PDF page** rendered next to them, so every entry can be checked against the original.
   - **Filters** by flag type. **"Approve all unflagged in this section"** handles the clean bulk, so you only look closely at flagged rows.
   - **Keyboard shortcuts** (A = approve, F = flag, E = edit, ↑↓ = move), because there are about 3,100 rows.
7. **Finalise** (per source, transactional, audited, backup first):
   - Approved and edited items become `SyllabusNode`s, with `sourceKind`, `sourceFile`, `sourcePage`, `originalTitle` and `sourceRef`.
   - Flagged items are imported marked FLAGGED, so they stay visible.
   - Rejected items stay in staging with their reason; nothing is deleted.
8. **History Optional module:** the Paper I and Paper II pages (currently placeholders) show the finalised unit/subtopic tree, read-only until the 2B editor.

### Explicitly not in 2A (→ 2B)

Tree editing after finalisation, drag-and-drop, stage mapping (the D-012 default rule is applied in 2B), equivalence links, weights, checklists, completion and coverage numbers.

### Expected sizes (from Phase 0 extraction)

| Source | Raw rows | Notes |
|---|---|---|
| Compilation | ~425 headings + ~2,650 topics | 44 repeated titles. Most are legitimate repeats under different parents (e.g. "Production pattern" under each crop). |
| History Optional | 51 units, roughly 400–450 subtopics after semicolon splitting | Exact count reported after parsing |
| Official layer | to be measured | Depends on the notification PDF |

### Tests

- Extractor regression on known lines (ligatures, split words, page footers).
- Parser structure: unit counts 24 + 27, Source A section → subject mapping, no lost rows (raw count = staged count).
- Decision actions: merge, split, level change, reject, undo.
- Finalise is atomic and idempotent, and items reach the tree with full source traceability.
- Re-parse keeps decisions.

### Exit criterion

Every extracted entry from both PDFs is approved, edited, merged, split, rejected with a reason, or flagged. The finalised tree shows source and page on every node. History Optional Paper I and II are complete in the app.

---

## Phase 1 — Foundation and desktop shell (✅ delivered 2026-11-28)

### Objective

A real, installable-in-dev desktop app that starts its own database, remembers settings across restarts, has the full navigation skeleton, can back up and restore, and has an approved visual theme.

### Build steps

1. **Monorepo scaffold:** npm workspaces, strict TypeScript, ESLint/Prettier, Vitest.
2. **Tauri v2 shell:** window, app menu, single-instance lock, sidecar spawn/supervise, loopback port + token handoff.
3. **Node sidecar:**
   - Embedded Postgres lifecycle (init, start, stale-lock recovery, graceful stop).
   - Prisma migrate on startup.
   - Fastify + tRPC with Zod validation.
   - Structured logs without personal content.
4. **Prisma schema v1:** Profile, ExamCycle, ExamStage, Paper, Subject, SyllabusNode, TopicStageLink, NodeEquivalence, WeightConfig, ChecklistTemplate(+Item), TopicChecklistItem, TopicProgress, AppSetting, AuditLog, BackupRecord. Later-phase tables are added in their own phases via migrations.
5. **Structural seed** (clearly marked as system data, not user records):
   - Exam cycle CSE 2027 with Prelims 2027-05-23 and Mains 2027-08-20.
   - Papers: GS-I, CSAT, Essay, GS-I–IV, Optional P-I and P-II.
   - The 16 subjects from D-010.
   - The default checklist template.
6. **Navigation:** top bar with the 13 primary modules and a contextual sidebar per module. Modules not built yet show an honest "Arrives in Phase N" empty state, with no fake controls.
7. **Settings (working):** exam cycle and dates, timezone, daily/weekly targets, rest-day policy, backup folder.
8. **Dashboard shell:** card grid with real empty states ("No study sessions yet"), plus days-to-Prelims/Mains countdown computed from settings.
9. **Backup/restore foundation:**
   - Manual "Back up now".
   - Automatic backup before migrations.
   - Restore from file with a safety backup first.
   - Backup history list.
10. **Theme previews (D-021):** 2–3 concrete Indian-centric directions as clickable previews. Example directions:
    - Rangoli/festive palette with soft illustrated motifs.
    - Madhubani-inspired line illustrations on a calm base.
    - Indian-truck-art-inspired vibrant accents with minimal layout.

    You pick one (or mix), then it is applied through tokens only.
11. **Tests:** Postgres lifecycle, migration, settings persistence, backup → restore round trip, core formula scaffolding.
12. **Demo:** run the app with `npm run dev`, walk through navigation, change settings, restart and show they persisted, back up and restore.

### Phase 1 questions (to ask when Phase 1 planning is presented)

- Theme preview selection (after the previews are shown).
- Interview window dates, if known.
- Weekly target hours: derive from daily × 7, or set separately?

### Deferred (recorded, not asked yet)

- Coaching institute name and material (Phase 3).
- MCQ marking schemes per test source (Phase 6).
- Revision interval defaults (Phase 5).
- DAF details (Phase 8).
- Readiness component weights (Phase 9).
