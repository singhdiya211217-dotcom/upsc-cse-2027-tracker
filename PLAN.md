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

## Phase 1 — Foundation and desktop shell (proposed; awaiting approval)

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
