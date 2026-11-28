# Implementation status

_Last updated: 2026-11-28_

| Phase | Status |
|---|---|
| 0 — Discovery & planning | ✅ Approved 2026-11-27 |
| 1 — Foundation & desktop shell | ✅ Approved 2026-11-28 |
| 2A — Syllabus ingestion & import review | ✅ Approved 2026-11-28 |
| 2B — Syllabus editor, mapping, weights, checklists, completion | ✅ Approved 2026-11-28 |
| 3 — Resources | ✅ Approved 2026-11-28 |
| 4 — Timer, activity log, planner, calendar | ✅ Approved 2026-11-28 |
| 5 — Revision & retention | ✅ Approved 2026-11-28 |
| 6 — Prelims practice & tests | ✅ Approved 2026-11-28 |
| 7 — Mains & History Optional | ✅ Approved 2026-11-28 |
| 8 — Interview preparation | ✅ Approved 2026-11-28 |
| 9 — Analytics, readiness & recommendations | ✅ Approved 2026-11-28 |
| 10 — Customisation, alerts & exports | **Delivered — awaiting your review and approval** |
| 11 — Final QA, packaging & handover | Next (plan to be presented) |

## Phase 10 checklist

- [x] Core: explorer filters / sort / group shared with exports, six default views, dashboard card ids, eight alert rules with thresholds and evidence, alert lifecycle, CSV escaping with formula-injection protection
- [x] Migration 0011: SavedView, Alert (one row per issue). Alert rules and backup settings kept as settings (D-118). New dependencies: exceljs (offline .xlsx) and the official Tauri notification plugin (Rust shell compiles)
- [x] Syllabus → Topic explorer: every topic with status, checklist %, difficulty, priority, revision state, next revision, retention, resources, MCQs, Mains, hours, last studied, weak; show / hide, drag to reorder, resize columns; sort (Shift for more); group; 13 filters; paged
- [x] Saved views: six built-in (edit, restore), save, save as new, delete custom, default view; each also carries a dashboard layout
- [x] Bulk actions: manual status, priority, difficulty, start revising, move revisions, add to planner, link resource. Counts shown and audited
- [x] Ctrl+K global search across subjects, papers, chapters / topics, resources, activities, tasks, tests, Mains answers, MCQ questions, interview questions, non-private DAF entries and notes
- [x] Dashboard: Customise mode with drag to reorder, show / hide, wide; save per view; restore default; switch view
- [x] Alerts: top-bar bell with count; centre with active / snoozed & dismissed / history; snooze 1 / 3 / 7 days, dismiss, show again; Settings → Alert rules (switches + thresholds + notifications)
- [x] Exports: Settings → Exports for 10 datasets (CSV / Excel / printable PDF) with a date range; explorer export of exactly the shown rows and columns; everything export; private DAF entries never in CSVs
- [x] Backups: automatic daily (keep 14, editable), Verify button per backup, restore preview (existing)
- [x] Tests: 263 passing (8 new core, 12 new integration)
- [x] Checked in the sandbox: explorer 2,995 topics → Revision focus (2 topics, its own columns and grouping) → Prelims focus (2,569) → weak only (1) → bulk priority on 2 rows ("Done for 2 of 2") → export to .xlsx read back (same 2 rows and columns, frozen header) → Ctrl+K search → alerts (3 active) → snooze → bell 2 → dashboard: hide a card, save, restore default → printable report without app chrome → backup verify ✓ → alert rules page
- [x] Fixed during the demo: switching views kept the old view's state; group headings showed raw codes; session dates in search were UTC instead of local; two automatic backups could be created by simultaneous requests (now serialised, with a test)

### Phase 10 known limitations

- Dashboard drag-to-reorder and column drag / resize were built but not exercised by hand in the small preview pane. Show / hide, save and restore were checked.
- Windows notifications and the native Save dialog only work in the packaged desktop app (Phase 11). In the browser sandbox a path box is used instead and notifications are skipped.
- The PDF is the printable report plus Windows' "Microsoft Print to PDF". I opened the report but not the system print dialog.
- Search returns up to 6–12 results per type.

## Phase 9 checklist

- [x] Core: readiness components, default weights / minimums, score with Insufficient / Provisional / enough-evidence status (missing weight never filled), weak / watch rule, coverage-lag rule, nine recommendation rules each with evidence
- [x] Migration 0010: ReadinessSnapshot (one per stage per day), RecommendationState (dismissed until / planned task). Weights and minimums kept as settings (D-109)
- [x] Analytics → Readiness: three separate scores with status and evidence share; per-stage component table (weight, value, evidence vs minimum, counts?, formula with the actual numbers, link to records); CSAT shown as qualifying only; daily trend per stage (Interview as a KPI until a trend exists)
- [x] Analytics → Weak areas & recommendations: weak / watch subjects and chapters with linked signals; recommendations with evidence, Add to Today (once), not now (7 days, returns only if evidence persists)
- [x] Analytics → Charts: all 11 charts (subject completion, weekly hours, Prelims and Mains readiness trends, planned vs actual, time by subject, MCQ accuracy, revision completion, chapter heatmap, monthly consistency, mock progression) with this week / this month / last month / all time / custom, subject, paper and stage filters; hover tooltips; table view per chart; empty ranges stay empty
- [x] Settings → Readiness: weights (with shares) and minimum evidence per component, restore defaults
- [x] Dashboard: three readiness KPIs and weak subjects replace the "Waiting for data" cards
- [x] Tests: 243 passing (10 new core, 7 new integration)
- [x] Checked in the sandbox: all three scores Insufficient with per-component evidence (e.g. MCQs 3 of 100) → minimums temporarily lowered in Settings → Prelims 24 / 100 Provisional (85% of weight; (30×0.04 + 30×33.3 + 25×40) ÷ 85) → defaults restored → Polity weak (repeated mistakes + poor retention), Preamble chapter weak → recommendation added to Today → all 11 charts render from records (only the Mains trend is empty) → Dashboard KPIs
- [x] Fixed during the demo: readiness table columns ran together on narrow panes; mock progression joined Prelims and Mains tests with one line (now points only, ● Prelims / ■ Mains)

### Phase 9 known limitations

- Readiness trends start today (by design, D-104). There is no history from before Phase 9.
- "All time" charts show the last 12 months; the consistency heatmap is capped at 400 days.
- Recommendations use fixed rules and limits (top 5 per rule). They don't learn from what you accept or dismiss.
- Weak areas look at subjects and chapters. Papers are covered through the Mains-paper recommendation and the Mains analytics.

## Phase 8 checklist

- [x] Core: DAF prepared, questions ready, staleness (14 days), mean rating, trend (last vs previous three), marks %, non-overlapping strongest / weakest mock dimensions
- [x] Migration 0009: DafSection (11 presets), DafEntry (status you set, private flag), InterviewQuestion (6 categories, DAF / note links, source), QuestionPractice (1–5), InterviewNote (issue fields / body), MockInterview (mode, scheduled / done, evaluator, marks, linked session), MockRating (8), MockQuestion, MockAction; new **Interview prep** activity type
- [x] DAF page: sections with ready counts, add / edit / delete entries, private entries blurred until revealed, linked-question ready counts, add sections; audit never stores DAF text
- [x] Questions: add with category and DAF entry, prepared points, draft / ready, link to a note, practise aloud with a 1–5 rating and note, history, stale filter, search
- [x] Notes: issues with background / viewpoints / way forward / your balanced view / sources; state, district and topic notes
- [x] Mocks: record or schedule; 8 dimensions 1–5 with comments, rated-by label, optional marks out of 275; questions asked from your bank or new (added to the bank as "from a mock") with how each went; feedback; actions with send to Today; linked notes file
- [x] Overview: days to interview (or "date not set"), DAF prepared, questions ready / stale, mocks and trend, communication, dimension table, stale questions, notes, open actions
- [x] Time counted once as Interview prep (D-099); Dashboard "Interview prep" card; Calendar 🎤 mocks; Today shows a mock due
- [x] Tests: 226 passing (7 new core, 10 new integration)
- [x] Checked in the sandbox: DAF entries added in three sections, a private entry blurred then revealed, marking one ready → prepared 33.3% (1 of 3)
- [x] Walkthrough finished in the sandbox: a DAF-linked question with prepared points, practised 4/5 and marked ready; an opinion question shown stale → issue note with structured fields → mock (coaching panel, 35 min, 5 dimensions, 165/275 = 60%, one bank question + one new question added to the bank as "from a mock", feedback, an action sent to Today) → mocks list (overall 3/5, average 3.3) → overview (DAF 33.3%, questions 1 of 3 · 2 stale, communication 3.0, "work on: Clarity, Knowledge") → Activity log 35 min Interview prep → Dashboard card, Today task, Calendar 🎤
- [x] Fixed during the walkthrough: plural in the overview notes line

### Phase 8 known limitations

- Linked mock files are limited to documents and images (PDF, Word, text, PNG / JPG); audio and video recordings can't be opened from the app yet.
- The interview date comes from Settings → Exam cycle; it is not set until you add it.
- Private entries are blurred on screen only. Backups still contain them as plain (gzipped, not encrypted) files on this computer.

## Phase 7 checklist

- [x] Core: normalised %, average over marked answers, paper totals (sum or total; % of answered and % of paper), dimension averages excluding N/A, non-overlapping strongest / weakest, coverage counting linked topics once, time per mark
- [x] Migration 0008: MainsPaper (sectional / full / essay, scheduled / done, by answer or total, evaluator, linked session), MainsAnswer (directive, word limit, marks + evaluator, text and/or linked copy, feedback, essay section, linked session), AnswerEvaluation (9 dimensions, 1–5 or N/A, comment), ImprovementAction (done, linked task), Directive (10 presets)
- [x] Answer editor: paper, topic, source / PYQ year, question, directive (add your own), word limit, words written, max marks presets, marks + who marked, minutes, answer text, linked scan / photo / PDF (opened in its default app), nine-dimension self-evaluation with comments, feedback, improvement actions
- [x] One-click offer to tick "Write a Mains answer" when it applies (D-091); actions sent to Today as planner tasks (D-086)
- [x] Test papers: record or schedule; marks as the sum of answers or a total; answers added inside a paper take its date and paper; % of paper and % of answered
- [x] Improvement actions page (open to-dos, tick off, send to Today)
- [x] Mains analytics: average %, time per mark, strongest / weakest, dimension table with recent weeks, by paper / week / directive / subject / topic / marker, coverage by paper, test papers; filters by range and marker; every row opens its answers
- [x] History Optional Paper I / II: per-unit dashboard (topics done, resources, revision tracks and due, answers, average %, test papers)
- [x] Time counted once as Answer writing (D-087); a stand-alone answer's session carries its topic and paper
- [x] Subject card shows Mains alongside MCQs; Dashboard "Mains answers" card; Calendar ✍ papers and answers; Today shows papers due
- [x] Fixed during testing and the demo: omitted fields were cleared on update (D-092); strongest and weakest could list the same dimensions; answer sessions had no subject; the 24-unit table pushed the syllabus tree off-screen
- [x] Tests: 209 passing (9 new core, 11 new integration)
- [x] Checked in the sandbox: GS-II answer on Basic features (9/15 by coaching = 60%, self 3.0 with N/A excluded) → tick offer → ticked → action sent to Today (on the Dashboard's Today list) → GS-II sectional of two answers (5/10, 9/15 → 14 / 62.5 = 22.4% of paper, 56% of answered) → hours: Mains answer writing 52 min (40 + 12, nothing doubled) → analytics 56.7%, 1.21 min/mark, "Critically examine" drill-down → Optional Paper I unit table (24 units) → Dashboard Mains card

### Phase 7 known limitations

- Essays are recorded as answers with section A / B. There is no separate essay-topic bank or theme tagging.
- Linked copies must stay where they are on disk (as with resources). A moved file must be linked again.
- Coverage counts any answer on a topic, whatever paper it was written for.
- Coaching marks are typed in by you. The app does not import evaluated copies.

## Phase 6 checklist

- [x] Core: accuracy (skipped excluded, insufficient data), net score with exact fractional negatives, % of max, CSAT qualifying, count consistency check, result from key + answer, weak-topic rule; UPSC GS-I / CSAT constants and question-type presets
- [x] Migration 0007: MarkingScheme (UPSC GS-I and CSAT seeded), PracticeSet (practice / test, scheduled / done, stored scheme values, linked study session), PracticeTally, QuestionType (8 presets), Question (optional text / options / explanation), QuestionAttempt (mistake, confidence); Profile MCQ weak rule
- [x] Record practice or a test: counts per subject / topic, or question by question (key, your answer, auto result, mistake, confidence, difficulty, type, optional text); live preview of counts, accuracy, net and qualifying; saved result with subject-wise table
- [x] Tests: sectional, full GS-I, CSAT, custom; schedule upcoming tests (Calendar, Today, Dashboard) and record them later; "date passed" flag
- [x] Minutes taken go into study hours once as MCQ practice / Mock test (D-079), unless timed with the timer; editing keeps a single session
- [x] Question bank: search, ever-wrong, wrong 2+ times, attempt history dots, re-attempt (answer shown afterwards), links back to sets
- [x] Analytics: accuracy, C/I/S split, average net, weak topics; by subject, topic, difficulty, source, PYQ year, confidence, mistake type, week; test score progression; repeated and recurring mistakes; filters (range, kind, source, difficulty); every row opens its records with the arithmetic
- [x] Retention offer (D-080): tracked topics in a saved set can be saved as MCQ retention checks in one click (marked saved afterwards)
- [x] Settings → Prelims: schemes (edit keeps exact values, add your coaching scheme, delete non-UPSC), weak rule, question types
- [x] Subject page "MCQ accuracy" card and Dashboard "Mock tests" card are live; Calendar shows ✎ tests and practice
- [x] Fixed during the demo: the set editor kept the previous set's form when opening "new"; fast row edits could overwrite each other
- [x] Tests: 189 passing (11 new core, 14 new integration)
- [x] Checked in the sandbox: GS-I mock as counts (50/30/20 → 62.5%, net 80/200, Polity 17.33) → 120 min in hours → PYQ 2023 set question by question (correct / concept-confusion guess / skipped, text on Q7) → retention offer saved → bank re-attempt wrong again → "wrong ×2" → analytics 51/32/21 = 61.4%, Polity 11/17 = 64.7% drill-down lists the 5 records → scheduled Mock 2 on 5 Dec shows on Calendar and Dashboard → subject card 64.7%

### Phase 6 known limitations

- There is no per-question time (by your choice). Time is kept per set.
- Question text is typed or pasted. There is no import from PDFs or answer keys yet.
- Mixed-subject mocks entered as counts add one study session with no subject, so subject hours don't include them.
- Weak topics use direct topic results. A parent's results don't roll up from its sub-topics in this view.

## Phase 5 checklist

- [x] Core: rating → score, MCQ (skipped excluded) and flashcard scores, step validation, repeat-last-gap, first revision, next proposal (advance / repeat, from the actual date), due state with grace period, missed replacement, bring-forward, weak rule, trend
- [x] Migration 0006: IntervalSet (default "Standard" 1-3-7-15-30-60 seeded), RevisionTrack (any node, active / paused / stopped), Revision (original date kept, proposed flag, reason, replaces), RetentionCheck; StudySession.revisionId; Subject.intervalSetId; Profile grace days / poor threshold / weak streak
- [x] Revision → Due & overdue: needs your decision, overdue, due today, upcoming (7 / 30 days), last 14 days, ready to start (D-065) — start timer, record result, move, mark missed, accept or re-date proposals
- [x] Record dialog: minutes if no time logged, four methods, live "next revision" proposal with reason, choose another date, first-revision checklist suggestion (one click)
- [x] Stopping a revision timer opens the record dialog straight away
- [x] Revision → Subject status: totals, per-subject tracks / topics under revision / on schedule / overdue / average retention / done / missed / weak, 12-week trend, repeatedly weak topics
- [x] Revision → Retention: stand-alone checks (topic search now shows the parent), list with method filter, delete stand-alone only, bring-forward proposal with one-click move
- [x] Topic revision page: start / pause / resume / stop / delete track, per-track interval set, full table (scheduled, first-set date, status, time, result, why this date), retention history; topic panel "Revision" section with start suggestion
- [x] Settings → Revision: interval sets (add / edit / default / delete), set per subject, grace period (or never), poor threshold, weak streak
- [x] Today shows revisions due; Calendar shows ↻ scheduled and done revisions; Dashboard "Due revisions" card is live
- [x] Fixed in passing: the subject page's Study hours card still said "arrive in Phase 4" — it now shows this week and the last 30 days; a Targets hint still mentioned Phase 4
- [x] Tests: 164 passing (14 new core, 13 new integration using an injected clock)
- [x] Checked in the sandbox: tick two items → suggestion → start track (R1 = 29 Nov) → record with 25 min + 4/5 → next 1 Dec (3-day step) → second topic: timer → stop → dialog auto-opens (25 s logged) → MCQ 2/6/3 = 25% → repeat 1-day step → tick "Complete first revision" → poor stand-alone check proposes 29 Nov → moved → status 13% average, week average 33% → calendar and dashboard match

### Phase 5 known limitations

- The missed → proposal flow and weak flagging need days to pass; they are covered by integration tests with a simulated clock, not seen live in the sandbox.
- Retention MCQ checks are entered as counts; linking them to individual questions comes with Prelims practice (Phase 6).
- Flashcards are entered as recalled / reviewed counts; there is no card-by-card review inside the app.
- Missed revisions are detected when a revision screen or the dashboard loads (no background job while the app is closed).

## Phase 4 checklist

- [x] Core: active seconds (pauses excluded), split by IST day at local midnight, Monday–Sunday weeks, overlap detection, capped time achievement (extra shown separately), task completion by original week, streaks (threshold, rest days skipped, today ignored until it qualifies), long-session check
- [x] Migration 0005: StudySession + StudySegment (timer / manual, untimed), WeeklyPlan (locked after Sunday), WeeklyTarget (subject / paper), DailyPlan (target, rest day), StudyTask (original date kept, carry count); Profile.streakMinutes / longSessionMinutes
- [x] Timer in the top bar and Study Tracker → Timer: start, pause, resume, stop, links (activity, subject, paper, topic, resource, chapter, task); survives restarts; sessions over 3 h or left running while the app was closed must be kept, trimmed or discarded (D-059)
- [x] Activity log: day timeline, totals by subject / activity / paper, manual and back-dated entries (start–end or duration only), overlaps flagged, edit (audited, never copied) and delete
- [x] Hours: this / last week, this / last month, custom; actual vs planned per day, average, streak, consistency, splits, drill-down to sessions
- [x] Study Planner → Today: fixed blocks then flexible tasks, estimate vs actual, start timer from a task, done / carry to next day / drop / edit / delete, day target and rest day, next-day review of yesterday's unfinished tasks (D-062)
- [x] Study Planner → This week: hour and task targets (D-060), time achievement and task completion, per-day bars and rest days, subject and paper targets; past weeks locked
- [x] Calendar: month and week views with tasks, hours, rest days, weekly totals and exam dates; drag a task to another day (reschedule before its day passes, carry after — D-063)
- [x] Dashboard: Today's tasks (with overdue count), study hours vs target, weekly targets; Settings → Study targets: streak threshold and long-session limit
- [x] Tests: 137 passing (11 new core, 16 new integration using an injected clock)
- [x] Checked in the sandbox: add task → start timer from it → stop (12 s logged against the task) → manual 09:00–10:45 Polity entry → timeline and splits → Hours (3.1% of 56 h) → This week (Sat 22%), Polity target 1h 45m / 10h → calendar drag moved the task to Sunday → dashboard cards match

### Phase 4 known limitations

- The long-session dialog and the next-day review are covered by integration tests with a simulated clock; in real use they only appear after 3 h of timing or on the following day.
- The timer lives in the app's top bar; there is no Windows tray or taskbar indicator.
- Weeks before the first planned week show hours but no target (no plan existed then).
- Time per resource is stored through session links; a per-resource time report arrives with Analytics (Phase 9).

## Phase 3 checklist

- [x] Core: page-range union (overlaps counted once), per-unit-kind progress (never mixed), video minutes, headline from the chosen primary unit (D-055), table-of-contents paste parser with per-line errors, topic coverage by resources
- [x] Migration 0004: Resource, ResourceSubject, ResourceUnit (chapter→section, lecture, issue), ResourcePageRange, ResourceTopicLink; Profile.coachingInstitute
- [x] Library: all 12 types, filters (type, subject, status, search), soft delete + restore, coaching-institute default (Settings → Coaching, D-052)
- [x] Resource page: progress per unit, status (auto between Not started / In progress / Completed; Paused / Dropped never touched), primary unit, paste a table of contents, add / numbered / edit / reorder / delete units, tick done (chapters with pages log those pages), page log, file linked on disk + open in default app (documents only, D-051), details
- [x] Video lectures (courses with lectures, minutes watched) and periodical issues (daily / monthly, no duplicates, D-054)
- [x] Syllabus links at resource or chapter level; topic panel “Resources” section with the one-click checklist suggestion (D-053) — nothing ticked automatically
- [x] Resources overview: totals, average completion, pending chapters and pages (separately), topic coverage by subject with “uncovered topics” lists
- [x] Tests: 110 passing (11 new core, 13 new resource integration); a parallel-query driver warning inside transactions found and removed
- [x] Checked in the sandbox: add book → paste ToC → link chapter → tick → suggestion → one-click tick; overview counts 16 topics covered by one chapter link

### Phase 3 known limitations

- Files are linked, not stored: a moved or renamed file must be re-linked (by design, D-051).
- Reading time per resource arrives with the study timer (Phase 4).
- Flashcard decks are tracked as resources with chapters/units only; retention and reviews come in Phase 5.

## Phase 2B checklist

- [x] Completion engine in packages/core: leaf completion from applicable mandatory items or an audited override; partial progress separate; manual status on top; empty scopes = no data
- [x] Weighted coverage: hierarchical weights normalised within each parent, default = every topic equal (D-046); scopes for subject, chapter (root), paper and stage; linked topics counted once, complete when either is (D-047)
- [x] Inherited stage mapping with add/exclude overrides at any level (D-043); subject defaults per D-012; History Optional Paper I/II → Optional I/II
- [x] Migration 0003 + one-time seed steps: checklist mandatory/stage rules (D-044, D-045) and subject paper defaults, applied to existing databases without overwriting later edits
- [x] Syllabus tree editor: drag-and-drop reorder/nest, add, rename, delete to Trash and restore (progress kept), filter, “flagged on import” filter; ids never change; every edit audited
- [x] Topic panel: checklist ticks, per-topic items and hiding, manual status, completion override with required reason, paper overrides with origin shown, linking, weight, priority, difficulty, description, notes, source
- [x] Stage mapping matrix, Weights page (shares shown), Checklists template editor (mandatory, stage scope, order, retire)
- [x] Subjects page (overall/Prelims/Mains + per subject), subject detail with status counts, chapter accordions and sortable TanStack Table, “How is this calculated?” drill-down everywhere, dashboard coverage card, History Optional pages with progress
- [x] Start-up recovery for orphaned database workers after a hard crash (D-048) — found and fixed during testing
- [x] Tests: 86 passing (29 core incl. 13 new coverage/completion, 15 new editor integration, plus 2A and foundation)
- [x] Checked on real data in the sandbox: 2,995 topics; overview 0.12 s, subject tree 0.06 s, full drill-down 0.6 s

### Phase 2B known limitations

- Hours, MCQ accuracy and Mains columns on subject pages say which phase fills them (4, 6, 7) — no numbers yet.
- Tree drag-and-drop works within a subject; moving to another subject is in the API but not yet a button.
- Weights for chapters/topics are set in the topic panel (subjects on the Weights page).
- Your real syllabus is still unreviewed in Import review; coverage shows real numbers only for finalised subjects.

## Phase 2A checklist

- [x] Position-aware extraction with pdf.js; exact ligature decoding; band-aware two-column reading (D-037)
- [x] Compilation parser: 3,104 rows across 13 subjects; 218 flagged (7%); zero source lines lost (tested)
- [x] History Optional parser: Paper I 24 units, Paper II 27 units, 336 rows, 11 typo corrections with printed wording kept
- [x] Official layer from the CSE 2026 notice: CSAT (7), Essay (1), GS-IV case studies (1) — re-verify in 2027 (D-034)
- [x] Committed import files + line files in `syllabus-source/import/` (D-031); `npm run syllabus:extract` regenerates them
- [x] Migration 0002: ImportBatch, ImportItem, SyllabusNode.sourceText
- [x] Review API: load/re-load (keeps decisions), approve, bulk-approve clean rows (flagged skipped, D-036), flag with note, rename, reject (with children), merge with next, split, change level, undo, finalise check, finalise (backup first, one transaction)
- [x] Import review screen: source cards with progress, subject list, review tree with filters and keyboard shortcuts, detail panel, **real PDF page with the row highlighted**, extracted-text panel, finalise bar
- [x] Source PDFs copied to `%APPDATA%\UPSC-CSE-2027\sources` (D-032) + “Copy PDFs from Downloads” button
- [x] History Optional Paper I / II pages and Syllabus → Subjects show the finalised tree with source details on every topic
- [x] Tests: 56 passing (19 parser/tree, 12 import against a real database, 25 foundation)
- [ ] **Your review of the real syllabus** — nothing has been loaded or decided in your real database; that is yours to do in the app

### Phase 2A known limitations

- The official-layer rows (from the notice) show the notice page but no line highlight, because only the two syllabus PDFs have line files.
- When the "Label: a; b" rule groups phrases, a few groups may not match your reading (e.g. P-I Unit 5 "Expansions of Aryans in India"). Those groups are flagged so you check them, and **← Level up** fixes them.
- Pages open fresh data only through this screen. If the database is changed some other way, reload the page.
- Packaged installer still Phase 11 (run with `npm run dev`).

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
