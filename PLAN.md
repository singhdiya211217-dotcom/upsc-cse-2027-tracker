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

## Phase 11 — Final QA, packaging and handover (decisions D-119…D-126; awaiting go-ahead)

**Goal:** turn the project into a normal Windows program you install and open from the Start menu. It should work with no Node, no terminal and no internet, and come tested and documented.

**Where things stand:** the desktop window works, but it starts the server from the source code with the Node installed on this PC (`node --import tsx src/main.ts`). An installer built today would not run on its own.

### Scope

1. **Packaging the server:**
   - Bundle the server into one JavaScript file (esbuild), plus Prisma's engine-free client and the pg driver.
   - Ship it with a pinned `node.exe` and the embedded PostgreSQL 18 binaries as Tauri resources.
   - The Rust shell starts the bundled `node.exe` in the installed app and keeps today's `tsx` path for `npm run dev`.
2. **Installer:**
   - A Tauri NSIS installer (`.exe`) with Start-menu and optional desktop shortcuts and an uninstaller.
   - Version 1.0.0. The app shows its version in Settings → About.
3. **Data safety on install, upgrade and uninstall:**
   - Data stays in `%APPDATA%\UPSC-CSE-2027` and backups in `Documents\UPSC-Backups`.
   - Installing a newer version keeps your data. The app's migration runner takes a backup before any schema change.
   - Uninstalling never deletes your data unless you ask for it.
4. **End-to-end tests:** scripted walkthroughs of the main workflows against the sandbox, one per module, with readable results. Each walkthrough clicks through the real UI and checks the database:
   - syllabus → tick a checklist → completion
   - timer → session → hours
   - plan → carry forward
   - revision due → record → next date
   - MCQ set → accuracy and negative marking
   - Mains answer → normalised score
   - interview mock
   - readiness explanation
   - explorer view, bulk action and export
   - backup → restore
5. **Calculation and data-integrity audit:**
   - Check the spec's edge-case list (§26) against the existing 263 tests and fill any gaps: empty database, missing weights, shared topics, deleted and reorganised nodes, skipped MCQs, carried-forward tasks, insufficient data.
   - Add a database integrity check (orphan rows, broken links, checksums) that you can run from Settings → Data.
6. **Offline check:** run the installed app with the network adapter disabled (Windows "airplane mode") and confirm that every module, export and backup works. Also confirm the app makes no outbound connections: the content-security policy blocks them, and I'll check the Windows connection list.
7. **Performance check:** fill a sandbox with roughly two years of heavy use and measure start-up, page loads, explorer sorting and filtering, chart loading, export and backup times against stated targets. Fix anything that misses.
8. **Error handling:** go through failure cases and make sure each one shows a clear, recoverable message:
   - database won't start
   - port in use
   - backup folder missing or read-only
   - damaged backup file
   - disk full while exporting
   - sidecar crash
   - a second instance opened
9. **Things only the packaged app can show** (left from Phase 10): Windows notifications, the native Save dialog, printing to PDF, and dragging dashboard cards and columns to reorder them.
10. **Documentation:**
    - `docs/INSTALL.md` (install, update, uninstall, where data lives)
    - `docs/BACKUP_RESTORE.md`
    - `docs/USER_GUIDE.md` (a short how-to per module), with an in-app Help page that shows the same guide
    - `docs/DEVELOPER.md` (run, build, package, test, add a migration)
    - A final known-limitations list
11. **Handover review:** go through the Definition of Done (§27) one item at a time, with evidence for each.

### Not in scope (unless you ask)

- Automatic updates. A new version is installed by running the new installer over the old one.
- Code signing. Windows SmartScreen will warn once that the publisher is unknown.
- Mac and Linux builds.
- Choosing the visual theme. That stays your call: plain is active, and three previews are ready.

### Risks

- **Download size:** about 150–200 MB installed, mostly PostgreSQL and Node.
- **Antivirus:** some antivirus tools are suspicious of unsigned installers that start a local server.
- **Machine resources:** packaging (a Rust release build) needs a few GB of disk and time on this 8 GB PC.

### Phase 11 decisions

All answered with the recommended options: D-119 (bundled Node), D-120 (per-user installer), D-121 (uninstall keeps data), D-122 (update by re-running the installer), D-123 (Playwright on the sandbox), D-124 (two heavy years of test data), D-125 (in-app Help + Markdown), D-126 (theme stays plain).

## Phase 10 — Customisation, alerts and exports (✅ approved 2026-11-28; decisions D-110…D-118)

### Objective

Make the app yours to shape and impossible to lose. You get saved views over a powerful topic table with filters and bulk actions, global search, a dashboard you can rearrange, an alert centre that stays quiet unless something matters, and exports to Excel, CSV and PDF. Backups and restore round it off. Everything stays on this computer.

### Scope

1. **Topic explorer and saved views:** a view controls the topic explorer and a dashboard layout. Other lists keep their own simple filters (D-110).
   - One table over every topic. Columns: subject, paper, chapter, topic, status, completion, difficulty, priority, revision status, retention, resources, MCQ accuracy, Mains average, hours, last studied, weak flag.
   - Show or hide columns, drag them into order, resize, sort, group (by subject / chapter / status / paper) and filter.
   - Filters: subject, paper, chapter, topic search, completion status, difficulty, priority, revision status, resource type, date range, exam stage, weak topics and test performance.
   - **Views** save the columns, order, widths, sort, grouping, filters and a dashboard layout. You can have as many as you like.
   - Six ready-made views: Essential, Detailed analysis, Prelims focus, Mains focus, Revision focus and Weekly performance. You can edit them or restore them to their defaults.
2. **Bulk actions** on selected rows: set the manual status (needs revision / weak / on hold / clear), set priority or difficulty, start or reschedule revision tracks, link a resource, and add them to a planner day as tasks ("topic assignment"). Every bulk change is audited and shows how many rows it touched.
3. **Global search:** press Ctrl+K, or use the search icon in the top bar, from anywhere (D-117). across subjects, papers, chapters, topics, subtopics, resources, activities, tasks, tests, revisions, questions, answers and notes. Private DAF entries stay out of the results unless you've revealed them.
4. **Dashboard layout:** rearrange cards by dragging, hide or show them, choose wide or normal size, save layouts with views, and restore the default.
5. **Alerts** (Alerts centre)
   - Types: overdue revisions, revisions coming up, unfinished tasks, an incomplete weekly target, too few study hours, weak subjects or topics, upcoming mock tests or papers, and approaching exam dates.
   - Each type has its own on / off switch and thresholds (e.g. "hours below 60% of target by Thursday", "exam in 30 / 7 days").
   - The centre has active, snoozed / dismissed and history tabs. Each alert links to its task, topic or test.
   - Alerts appear in a top-bar bell with a count. Windows notifications are optional, at most once a day, sent locally by the app with nothing going online, and can be switched off (D-111).
   - Each issue is **one alert** until it's resolved. It updates rather than duplicating. You can snooze it for 1 / 3 / 7 days or dismiss it, and it resolves automatically when the evidence disappears (D-112).
6. **Exports:** PDF is a printable report saved through Windows' "Microsoft Print to PDF" (D-113). Excel files are real .xlsx made with exceljs: one sheet per table, typed values and a frozen header (D-114). Each export opens a Save dialog that starts in Documents\UPSC-Exports and remembers the last folder (D-115).
   - Syllabus and subject progress, study log, weekly performance, revision history, MCQ results, mock tests, Mains evaluations, readiness report and interview prep.
   - Each export can be CSV, Excel (.xlsx) or PDF and follows the current filters. Private DAF entries are left out (D-094).
   - **Everything export:** one zip of CSVs (plus the JSON backup), so your records never depend on this app.
7. **Backup and restore:** automatic **daily** backups when the app opens, keeping the latest **14** automatic ones. Manual and pre-migration backups are never deleted automatically (D-116).
   - The existing backup and restore (Phase 1), plus automatic backups, a check that a backup reads back correctly, and restore with a preview of what it contains.
   - Backups stay plain gzipped JSON files on this computer. They are not encrypted, and the app says so.

### Data model (migration 0011)

- **SavedView:** name, columns / order / widths, sort, grouping, filters JSON, dashboard layout JSON, system flag, default flag.
- **Alert:** type, target key, title, detail, link, first seen, last seen, status (active / snoozed / dismissed / resolved), snoozed until, resolved at. One row per type + target, so nothing repeats (D-112).
- **AlertRule:** type, enabled, thresholds JSON.
- Backup settings live with the profile (frequency, how many to keep).

### Rules (`packages/core`, tested)

- Alert rules are pure functions over the same records as Phase 9. Each returns its key, evidence and link.
- An alert is resolved automatically when its evidence disappears, and it stays in history.
- Filter and grouping logic for the explorer is shared by the table and the exports, so an export always matches what you see.
- Exports escape CSV safely, including formula-injection protection for cells starting with =, +, − or @.

### Tests

- Core: each alert rule with and without evidence, thresholds, de-duplication and auto-resolve; explorer filters and grouping; CSV escaping.
- Integration: saving, applying and restoring views; bulk actions audited with exact row counts; search across types with the private DAF rule; alert lifecycle (active → snoozed → returns → resolved); each export's rows matching the screen; automatic backup and keep-N; a backup verifying and restoring.

### Exit criterion

Views, filters, alerts, exports and recovery work.

---

## Phase 9 — Analytics, readiness and recommendations (✅ approved 2026-11-28; decisions D-101…D-109)

### Objective

Turn everything recorded in Phases 2–8 into three separate, explainable readiness scores (Prelims, Mains, Interview), evidence-based weak areas and recommendations, and the charts and heatmaps from the spec. Every number opens its components, formula and records. Missing evidence shows "Insufficient data" or "Provisional", never a made-up figure. Syllabus completion is not readiness.

### Scope

1. **Three readiness scores** (Analytics → Readiness), never combined into one.
   - **Prelims:** weighted syllabus coverage (Prelims-mapped), MCQ practice, sectional / full mocks (GS-I; CSAT qualifying shown separately), retention and revision.
   - **Mains:** weighted syllabus coverage (Mains-mapped), answer writing, self-evaluation, sectional / full papers, retention and revision.
   - **Interview:** DAF completion, mock performance, knowledge preparation (questions ready, notes), communication and response evaluation.
   - Each component is 0–100 with its own formula, evidence count and minimum evidence (standard minimums, editable, D-103). Weights are editable, documented and normalised. The defaults are practice-led (D-101): Prelims coverage 30 · MCQ 30 · mocks 25 · retention 15; Mains coverage 25 · answers 25 · papers 20 · self-evaluation 15 · retention 15; Interview mocks 35 · DAF 30 · knowledge 20 · communication 15. These are my suggestion, not official UPSC weights.
   - Practice components score performance only (accuracy, average % of max). Volume is handled by the evidence minimums (D-102).
   - The score's status is one of: **Insufficient data** (less than 50% of the weight has enough evidence, so no number is shown), **Provisional** (50% or more, with the missing components listed and their weight never filled in), or **Based on enough evidence** (D-107).
   - Clicking a score shows every component, its weight, value, numerator and denominator, and its records.
2. **Score history:** one snapshot per stage per day, taken when the app opens or you refresh. Trends start from the first snapshot and nothing is back-filled (D-104). Trends for Prelims and Mains readiness, with Interview shown as a KPI until a trend exists.
3. **Weak areas** (Analytics → Weak areas)
   - Weak subjects, papers, chapters and topics from evidence signals: low MCQ accuracy (D-078), repeated mistakes, poor retention (D-070), overdue revisions, low coverage, weak Mains dimensions, low paper / mock performance, and too little practice. A subject or chapter is **weak** with 2 or more different signals and **watch** with one (D-106).
   - Each weak item lists the signals behind it, with links.
4. **Recommendations:** one click adds a recommendation to Today; "not now" hides it for 7 days, and it returns only if the evidence is still there (D-105).
   - Each one comes from a named rule with its evidence: revise a topic (overdue or weak retention), practise MCQs on a weak topic, revisit a resource linked to a weak topic, write another answer for a weak dimension or paper, schedule a retention check, or give more time to a subject below its share of hours.
   - No recommendation is shown without its evidence.
5. **Charts** (Analytics → Charts; the Dashboard adds the three readiness KPIs and weak subjects, D-108)
   - Subject-wise completion bars, weekly study-hours trend, Prelims and Mains readiness trends, planned versus actual hours, time by subject, MCQ accuracy trend, revision completion trend, a chapter-wise progress heatmap, a monthly consistency heatmap, and mock-test score progression.
   - Filters: this week, this month, last month, all time, custom range, subject, paper and stage.
   - Charts read the database only. Empty data shows an empty state, not a fake curve.
6. **Traceability:** every chart point, KPI and score opens the records behind it (sessions, attempts, answers, revisions, topics), reusing the drill-downs from Phases 2B–8.

### Data model (migration 0010)

- **ReadinessWeights** (per stage, per component; defaults D-101) and **EvidenceRules** (minimums, D-103).
- **ReadinessSnapshot** (date, stage, score, status, components JSON; one per stage per day, D-104).
- **RecommendationState** (rule + target key, dismissed until / added to plan), so dismissals and actions persist.

### Calculation rules (`packages/core`, tested)

- Component values (0–100):
  - Coverage = the existing weighted completion for the stage (shared topics counted once).
  - MCQ = accuracy over the window.
  - Mocks / papers = average % of max.
  - Answer writing = average normalised %.
  - Self-evaluation = mean dimension rating ÷ 5 × 100.
  - Retention = mean latest retention of tracked topics, combined with revisions done on time (60-day window).
  - DAF = prepared %.
  - Interview mocks = mean overall ÷ 5 × 100 (or marks %).
  - Knowledge = questions ready %.
  - Communication = communication / clarity / structure ÷ 5 × 100.
- Score = Σ(weight × value) ÷ Σ(weight of components with enough evidence). The status and the missing weight are shown alongside.
- Weak-subject and recommendation rules are pure functions over the same inputs, each returning its evidence.

### Tests

- Core: each component with no data, below minimum and enough data; normalised weights; status transitions; weak-subject rule; every recommendation rule, with and without evidence.
- Integration: scores built from a realistic sandbox history; drill-down returning exactly the component inputs; snapshots and trend; a dismissed recommendation staying dismissed; chart endpoints returning only recorded data.

### Exit criterion

Scores are explainable, insufficient data is handled honestly, and metrics trace to records.

---

## Phase 8 — Interview preparation (✅ approved 2026-11-28; decisions D-093…D-100)

### Objective

Prepare for the personality test from your own DAF outward: every DAF entry, the questions it can lead to, your notes on issues, your home state and district, and mock interviews evaluated over time. Everything stays on this computer, and the app never writes answers or feedback for you.

### Scope

1. **DAF tracker** (Interview → DAF)
   - Entries grouped by section (D-093): personal background, education, home state, district, work experience, hobbies and interests, achievements, extra-curricular activities, service preferences, optional subject, and others you add.
   - Each entry has its details, a preparation status (not started / in progress / ready, which you set yourself, D-097) and its linked questions, with a count of how many of them are ready.
   - Entries can be marked **private**: they are blurred on screen until you click to reveal them, and will be left out of exports (Phase 10). Backups still include them (D-094).
2. **Question bank** (Interview → Questions)
   - Each question has a category (DAF entry, current affairs, state / district, opinion / situational, subject knowledge, personal), your prepared points, status (draft / ready) and links to a DAF entry or note.
   - Each practice attempt is logged with a 1–5 self-rating and an optional note (D-096). The bank shows when you last practised and how often.
3. **Notes** (Interview → Notes)
   - Current affairs issues, state and district research, and topic notes.
   - Issues use structured fields (D-098): background, different viewpoints, way forward, your balanced view, and sources and date.
4. **Mock interviews** (Interview → Mock interviews)
   - Each mock has its date, panel or institute, mode (in person / online / self-recorded), duration, the questions asked (linked to or added to your bank), a recording linked on disk, feedback notes and improvement actions as to-dos that can be sent to Today (D-100).
   - It is evaluated on the eight dimensions from the spec: knowledge, communication, clarity, confidence, structured responses, balanced opinions, composure and overall. Each is rated 1–5, with optional marks (e.g. 160 / 275) normalised to %. Every rating is labelled with who gave it (D-095).
   - Progress shows each dimension across mocks, the overall trend, and your strongest and weakest areas.
5. **Interview overview** (Interview → Overview)
   - Days to the interview, DAF completion, questions ready, notes, mock trend, open improvement actions, and questions not practised recently.
   - These are the readiness inputs Phase 9 will combine, each shown with its formula.
6. **Connections**
   - A new **Interview prep** activity is added to the timer and Activity log, and a mock's duration is added to study hours automatically, unless you timed it with the timer (D-099).
   - Improvement actions can be sent to Today. Mocks appear on the Calendar, and the Dashboard's interview card becomes live.

### Data model (migration 0009)

- **DafSection** (presets, editable); **DafEntry**: section, title, details, status, private flag, order.
- **InterviewQuestion**: category, question, prepared points, status, DAF entry / note links, source (own / mock / coaching).
- **QuestionPractice**: question, date, self-rating, notes.
- **InterviewNote**: kind (issue / state / district / topic), title, background, viewpoints, way forward, your view, body, sources, updated date.
- **MockInterview**: date, panel, mode, minutes, recording path, evaluator, optional marks / max, feedback, linked session, status (scheduled / done).
- **MockRating** (8 dimensions); **MockQuestion** (mock ↔ question, with how it went); **MockAction** (to-do, done, linked task).
- Every edit is audited. The DAF stays on this computer. Backups include it like all other data, and backups are ordinary (gzipped, not encrypted) files in your backup folder. Nothing is sent anywhere.

### Calculation rules (`packages/core`, tested)

- DAF completion = entries marked ready ÷ all entries (D-097). No entries → "Insufficient data".
- Questions ready = ready ÷ all. "Not practised recently" = no practice in the last N days (default 14).
- Mock dimension average = mean of ratings given. Trend = the last mock compared with the average of the previous three.
- Marks, when entered, are normalised to % of the maximum (e.g. of 275).

### Tests

- Core: DAF completion with no entries, dimension averages and trend, staleness.
- Integration: DAF entries and questions, practice history, a mock with ratings, questions and actions, a scheduled mock becoming done, time counted once in hours, the overview figures, and a drill-down from each figure to its records.

### Exit criterion

Interview preparation and mock history are persistent and reportable.

---

## Phase 7 — Mains answer writing and History Optional (✅ approved 2026-11-28; decisions D-083…D-092)

### Objective

Record every Mains answer, essay and test paper you write: GS I–IV, Essay, and History Optional Papers I and II. Evaluate each against the nine dimensions, track your improvement actions, and see marks, time and dimension trends by paper and topic. Give History Optional its own area per unit. Evaluation is your own, or marks you received and typed in; the app never invents feedback.

### Scope

1. **Answers** (Mains Answer Writing → Answers)
   - Each answer has its date, paper, subject, topic, the question, directive word and word limit (presets, D-090), max marks, marks obtained, time taken, source (coaching, PYQ year, self-practice), the answer as text and/or a linked scan / photo / PDF (D-085), feedback notes and improvement actions as to-dos that can be sent to Today (D-086).
   - Answers are normalised to % of max marks before any comparison.
2. **Self-evaluation** on the nine dimensions: content quality, structure and presentation, introduction and conclusion, examples and case studies, factual accuracy, relevance to the question, time management, diagrams and flowcharts, multi-dimensional analysis.
   - Each gets a 1–5 rating (D-083) and an optional comment. "Not applicable" is allowed, e.g. diagrams in an essay.
   - Marks can come from you or be typed in from an evaluator, and are always labelled with who gave them: self, coaching, mentor or peer (D-084).
3. **Essays:** essay papers with two essays, word count and the same dimensions. Each essay is linked to its paper and section.
4. **Test papers** (Mains Answer Writing → Test papers)
   - Sectional and full-length papers for any Mains paper: name, date, paper, questions attempted of total, time allowed and taken, and marks.
   - Marks are the sum of the answers when entered one by one, or a total only (D-089).
   - Upcoming papers can be scheduled; they show on the Calendar, Today and the Dashboard.
5. **History Optional area** (History Optional → Paper I / Paper II)
   - The existing syllabus pages gain a full per-unit dashboard (D-088): topic progress, linked resources, revision status, answers written (count and average %), and test performance.
   - Overlapping GS topics stay linked without double counting (D-047).
6. **Analytics** (Mains Answer Writing → Analytics)
   - Average marks and normalised %, paper-wise performance, topic-wise answer coverage (topics with at least one answer ÷ topics mapped to that paper), and average time per mark.
   - Dimension trends by week, your strongest and weakest dimensions, and improvement over time.
   - Every number opens the answers behind it.
7. **Connections**
   - Time taken goes into study hours as an Answer writing session automatically. Answers inside a paper count once, through the paper (D-087).
   - Recording an answer on a topic offers to tick its mandatory checklist item "Write a Mains answer" (D-044) with one click (D-091).
   - Improvement actions can be sent to Today as tasks.
   - The subject page card shows Mains performance; the Dashboard gets a Mains card.

### Data model (migration 0008)

- **MainsPaper** (a test sitting): kind (sectional / full / essay), name, date, paper, status (scheduled / done), questions total / attempted, minutes allowed / taken, total marks (if entered as a total), max marks, evaluator, linked study session, notes.
- **MainsAnswer**: optional paper sitting, date, exam paper, subject, topic, question text, directive, word limit, words written, max marks, marks, evaluator, minutes, source / PYQ year, answer text, attachment path, feedback notes, essay section (essays only).
- **AnswerEvaluation**: answer, dimension, rating (or not applicable), comment.
- **ImprovementAction**: answer, text, done at, linked task.
- Every edit is audited. Attachments are linked on disk, not copied (like D-051).

### Calculation rules (`packages/core`, tested)

- Normalised % = marks ÷ max × 100. Averages use normalised %, never raw marks.
- Paper total = Σ answer marks ÷ Σ answer max (sum method), or the total you entered. % of the paper's maximum is shown separately when only some questions were attempted.
- Dimension average = mean of the ratings given, excluding "not applicable". No ratings → "Insufficient data".
- Topic coverage = topics with ≥1 answer ÷ topics mapped to the paper (shared topics counted once).
- Time per mark = minutes ÷ max marks, averaged per paper.

### Tests

- Core: normalisation across 10 / 15 / 20 / 125 / 250-mark answers, averaging excluding "not applicable", paper totals by sum versus total entry, coverage counting shared topics once.
- Integration: an answer with evaluation and actions; a paper made of answers; editing marks re-normalises; time counted once in hours; the checklist suggestion; Optional per-unit figures; drill-down returning exactly the answers behind a number.

### Exit criterion

Answers and evaluations can be recorded and analysed by paper and topic.

---

## Phase 6 — Prelims practice and tests (✅ approved 2026-11-28; decisions D-074…D-082)

### Objective

Record every MCQ practice session, PYQ and mock test you actually take, from your coaching material and UPSC papers. Score each test with its own marking scheme. See accuracy, net score and weak topics, and drill down from any number to the questions and attempts behind it. The app never invents questions or results.

### Scope

1. **Practice sets** (Prelims Practice → MCQs & PYQs)
   - A practice set is one sitting: a date, a source (coaching, PYQ year, book, other), its time and the topics it covered.
   - Each set can be recorded either way (D-074):
     - **Summary:** correct, incorrect and skipped counts per topic.
     - **Question by question:** each question with subject, paper, topic, source, difficulty, type, correct answer, your answer, result (Correct / Incorrect / Skipped), mistake type and confidence (D-077). Time is kept per set, not per question.
   - PYQs carry their year and paper. Practising one again records a new attempt, and earlier attempts are kept.
2. **Question records** (D-075: text, options and explanation are optional — paste them for mistakes you want to re-attempt)
   - Kept in a personal question bank, linked to syllabus topics, with every attempt over time.
   - Repeated mistakes: the same question answered wrong more than once, or the same mistake type recurring in a topic.
3. **Tests and mocks** (Prelims Practice → Tests & mocks)
   - Types: sectional, full-length GS-I, CSAT and custom.
   - Each test stores its name, date, source, marking scheme, maximum marks, question count, time allowed and taken, correct / incorrect / skipped, and marks.
   - Subject-wise performance is entered as counts per subject, or derived from questions when you enter them one by one.
   - Upcoming tests can be scheduled. They appear on the Calendar, in Today and on the Dashboard ("Upcoming mock tests"), and become a result once you record them.
4. **Marking schemes** (D-076: UPSC GS-I +2 / −2⁄3 / 0 over 100 Qs = 200; CSAT +2.5 / −5⁄6 / 0 over 80 Qs = 200, qualifying at 33%)
   - Named schemes: marks for a correct answer, negative marks for a wrong one, marks for unanswered.
   - Every test picks its scheme and can override it. Changing a scheme later never rescores old tests silently: each test stores the values it was scored with.
   - Net score = correct × plus − incorrect × minus + unanswered × blank. Accuracy ignores negative marking and skipped questions.
   - CSAT also shows its qualifying status against your threshold.
5. **Analytics** (Prelims Practice → Analytics)
   - Accuracy, net score and the correct / incorrect / skipped ratio.
   - Accuracy by subject, topic, difficulty, source and PYQ year, plus trends by week and by test. Repeated mistakes and weak topics (below 50% with at least 10 attempts, both editable, D-078).
   - Every number opens the list of attempts behind it.
   - Difficulty is a filter only; it never changes a score.
6. **Connections**
   - Time spent can go into your study hours as an MCQ practice or Mock test session, added automatically when you record a set with minutes, unless you timed it with the timer (D-079).
   - Topic-level MCQ results are **offered** as retention checks for topics that have a revision track: one click, never automatic (D-080).
   - The subject page's "MCQ accuracy" card and the Dashboard's "Upcoming mock tests" card become live.

### Data model (migration 0007)

- **MarkingScheme**: name, plus, minus, blank, default flag.
- **PracticeSet**: kind (practice / test), test type, name, date, source, PYQ year, paper, scheme snapshot (plus / minus / blank), max marks, question count, minutes allowed / taken, status (scheduled / done), linked study session, notes.
- **PracticeTally**: set, subject or topic, correct / incorrect / skipped. Used for summary entry and subject-wise results.
- **Question**: subject, paper, topic, source, PYQ year, difficulty, type, correct option, optional text, options and explanation (D-075), question type from UPSC-style presets you can extend (D-081), notes.
- **QuestionAttempt**: question, set, your answer, result, seconds, attempted on, mistake type and confidence (D-077).
- Every edit is audited. Deleting a set keeps nothing hidden: its attempts go with it, after a confirm.

### Calculation rules (`packages/core`, tested)

- Accuracy = correct ÷ (correct + incorrect) × 100. Skipped questions are excluded, and 0 attempted shows "Insufficient data".
- Net score = Σ by the test's stored scheme. % of max = net ÷ max × 100 (can be negative).
- Results come from questions when entered one by one, otherwise from tallies. Counts must add up to the question count, and anything else is flagged, never guessed.
- Weak topic = accuracy below the threshold with at least the minimum number of attempts (D-078).
- Trends use Monday–Sunday weeks in IST.

### Tests

- Core: accuracy (skipped excluded, no data), net score with fractional negatives (e.g. −0.66), the count consistency check, the weak rule, aggregation from questions versus tallies.
- Integration: question-by-question and summary sets, a scheme change not rescoring old tests, a PYQ re-attempt keeping history, a scheduled test becoming done, time counted once in hours, and drill-down returning exactly the attempts behind a number.

### Exit criterion

Attempts and tests persist, marking is correct, and analytics drill down to the records.

---

## Phase 5 — Revision and retention (✅ approved 2026-11-28; decisions D-064…D-073)

### Objective

Make sure what you have studied stays with you. Each topic gets a schedule of revisions that you set up. A revision only counts as done when you actually study it and log the time. Retention checks are recorded and kept. Missed or weak revisions are never erased: the app proposes a new date, and you decide.

### Scope

1. **Revision tracks** (one per topic or syllabus node you choose to revise)
   - First study date, then Revision 1, 2, 3, 4 and onwards. Each revision has its scheduled date, actual date, duration, performance, retention score and notes.
   - When a topic's mandatory items "Read standard book" and "Understand concept" are both ticked, the app **suggests** starting its track. First study date = the later tick (D-065). You can always start, pause or stop a track by hand, on a leaf topic or a whole unit (D-071).
2. **Intervals**
   - Named interval sets that you can edit. The default is **1 → 3 → 7 → 15 → 30 → 60 days** (D-064). One set is the default; any subject or track can use a different set.
   - After the last step, the last gap repeats until you stop the track.
   - You can schedule any single revision by hand to a date of your choice.
3. **Doing a revision**
   - From the due list: start the timer (activity "Revision", linked to the topic) or log a duration by hand. The time lands in your study hours once, exactly as in Phase 4.
   - Then rate it. Without logged time, a revision cannot be marked done. A scheduled date arriving never completes anything.
4. **Overdue and missed**
   - A revision past its date shows as overdue, with how many days.
   - After **3 overdue days** (editable, D-069) it is marked **missed**. The missed record stays in the history. A new revision is proposed for you to accept or change.
5. **Retention checks** (Revision → Retention)
   - Four methods: active recall (rate how much you remembered), MCQ (correct out of total, skipped excluded), flashcards (cards recalled out of reviewed) and manual assessment.
   - Each check is stored with its date, method, score and notes. It can be attached to a revision or stand alone.
   - MCQ checks link to the Prelims practice records once Phase 6 adds them.
6. **Adaptive rescheduling** (rules you can edit, never hidden)
   - Good performance moves to the next interval. Poor performance (below 60%) proposes **repeating the same step** (D-067).
   - Inputs: the last performance, latest retention, revision count, the topic's difficulty, and how overdue it was.
   - Each proposal shows **why**, for example: "Score 40% below 60% → repeat the 7-day step". You accept or pick another date. The original schedule and every attempt stay in the history.
7. **Revision dashboard** (Revision → Due & overdue)
   - Sections: due today, overdue, upcoming (7 / 30 days), and recently completed.
   - Performance and retention trends.
   - Subject status: topics with a track, on schedule, overdue, and average retention.
   - **Repeatedly weak topics**: two poor results in a row (below 60%; both numbers editable, D-070).
   - Each topic's full history, also visible in its topic panel in Syllabus.
8. **Connections**
   - Today (Study Planner) shows the revisions due today, with one click to start each.
   - The Calendar shows revisions due on each day.
   - The Dashboard's "Due revisions" card becomes live.
   - Completing Revision 1 **suggests** ticking the optional checklist item "Complete first revision". Nothing is ticked automatically (same rule as D-053).

### Data model (migration 0006)

- **IntervalSet**: name, steps (days), default flag. **Profile** gains the default set, the grace period, the poor-score threshold and the weak-streak count.
- **RevisionTrack**: syllabus node (leaf or parent; a parent track covers its sub-topics), interval set, first study date, state (active / paused / stopped), difficulty (easy / medium / hard, optional).
- **Revision**: track, sequence number, scheduled date, original scheduled date, status (scheduled / done / missed / skipped), completed at, linked study session (gives the duration), performance, notes, reason when rescheduled.
- **RetentionCheck**: node, revision (optional), method, correct / total or a 0–100 score, date, notes.
- Every change is recorded in the audit log. Nothing is overwritten.

### Calculation rules (`packages/core`, tested)

- Next date = completion date + the next step's gap, adjusted by the rescheduling rule. A late revision counts its next gap **from the actual date** (D-068).
- Performance score (0–100): MCQ and flashcards use correct ÷ attempted × 100. Recall and manual assessment use a **1–5 rating** stored as 0 / 25 / 50 / 75 / 100% (D-066).
- Topic retention = latest check; the trend uses the last 5 checks. "Insufficient data" is shown when there are none.
- Overdue days = today − scheduled date (IST); missed once overdue days > grace period.
- Weak = the last N completed revisions or checks scored below the threshold.

### Tests

- Core: interval stepping, the repeat-last-gap rule, each poor-performance rule, the late-completion basis, the missed transition, retention trend and the weak rule.
- Integration: the full lifecycle (schedule → overdue → missed → rescheduled → done). A revision cannot be done without logged time. Revision time is counted once in hours. History survives every change. A paused track creates no due items. Tests use the injected clock.

### Exit criterion

The revision lifecycle works end to end, and missed or poorly performed revisions keep their full history.

---

## Phase 4 — Timer, activity log, planner, calendar (✅ approved 2026-11-28; decisions D-059…D-063)

### Objective

Record study time accurately: a timer, or manual and back-dated entries. Plan your days and weeks. Compare planned with actual time without ever rewriting the past. Fill the dashboard's hours, targets and timeline with real numbers.

### Scope

1. **Timer** (always visible in the top bar, plus Study Tracker → Timer)
   - Start, pause, resume and stop.
   - Link a session to an activity type, subject, paper, topic, resource or chapter, and a task. Add a description.
   - Elapsed time comes from stored timestamps, so it survives refreshes, restarts and crashes. Only active time counts; pauses are stored as gaps.
   - It keeps running across app closes and sleep; sessions over 3 h or spanning an app close are confirmed or trimmed before saving (D-059).
2. **Manual entry and back-dating** (D-020)
   - Date, start/end **or** duration, activity type, links and notes.
   - Overlapping sessions on the same day are flagged, never silently merged.
3. **Activity types:** Reading, Note-making, Video lecture, MCQ practice, Mains answer writing, Revision, Mock test, Current affairs, Flashcards, Other.
4. **Editing without double counting**
   - A session is one record. Editing changes that record (audited); it never adds a copy.
   - Timer sessions keep their original timestamps in the change history.
5. **Daily timeline** (Study Tracker → Activity log)
   - Your day as blocks, coloured by subject, with totals by subject, activity and paper.
   - Filters by date range, subject, paper and activity.
6. **Weekly plan** (Study Planner → This week, Monday to Sunday)
   - Hour target (defaults to your 8 h × study days) and task target.
   - Subject and paper hour targets, priorities, and rest days marked ad hoc (D-019).
7. **Daily plan** (Study Planner → Today)
   - Daily hour target. Tasks have a title, links (subject, topic, resource, chapter), priority, estimate, optional time slot, **fixed or flexible**, and a status.
   - Start the timer from a task, or mark it done by hand. Estimate vs actual is shown per task, with actual time coming from the sessions linked to it.
8. **Carry-forward** (manual button + next-day review, D-062)
   - A task keeps its **original planned date**. Carried tasks are shown separately.
   - Weekly history is never rewritten and carried tasks are never counted twice.
   - Dragging a task to another day **before** its day has passed is a reschedule. **After** its day has passed, it's a carry.
9. **Calendar** (Calendar module)
   - Day, week and month views showing planned tasks, completed sessions, rest days, weekly targets and exam dates.
   - **Drag-and-drop** to move tasks.
   - Revisions and mock tests appear here once Phases 5 and 6 add them.
10. **Hours analytics** (Study Tracker → Hours)
    - Daily, weekly and monthly actual vs planned.
    - Splits by subject, paper and activity.
    - Average daily time, consistency (study days ÷ days), and current and longest streak (D-061).
11. **Dashboard:** today's tasks, overdue tasks, today's and this week's hours vs target, and the weekly time and task achievement cards. Every number opens the underlying sessions or tasks.

### Data model (migration 0005)

- `StudySession`
  - Fields: startedAt, endedAt, activeSeconds, source (TIMER / MANUAL), state (RUNNING / PAUSED / STOPPED), activityType, links (subject, paper, node, resource, unit, task), description, notes, flags.
  - `StudySegment`: one active stretch of time; pauses are the gaps between segments.
  - The master spec's ActivityLog is this timeline plus the audit log.
- `WeeklyPlan` (weekStart unique, targetMinutes, taskTarget, notes, locked after the week ends) plus `WeeklyTarget` (subject or paper → minutes).
- `DailyPlan` (date unique, targetMinutes, isRestDay, notes).
- `StudyTask` (title, plannedDate, **originalDate**, timeSlot, estimateMin, fixed, priority, status PLANNED / DONE / SKIPPED, completedAt, links, carriedFrom, carryCount, sortOrder).
- `Profile` additions: streak threshold minutes (D-061) and long-session threshold (D-059).

### Calculation rules (`packages/core`, tested)

| Metric | Rule |
|---|---|
| Active time | Σ (segment end − start). Pauses excluded. A running segment counts up to now. |
| Day / week / month actual | Sessions split at midnight in Asia/Kolkata, so a late-night session counts on the right day |
| Weekly time achievement | actual active seconds ÷ planned seconds × 100. Display capped at 100 %, overachievement shown separately. Planned = the week's hour target (D-060). |
| Weekly task completion | tasks whose **original date** is in the week and that were completed **by the end of that week** ÷ tasks originally planned in that week. Carried tasks never count twice. |
| Estimate vs actual | task estimate vs Σ active time of sessions linked to the task |
| Streak / consistency | a study day has ≥ 60 active minutes (editable, D-061). Rest days neither break nor extend a streak. |

### Tests

- Core: segments with pauses, midnight split in IST, overlapping-session detection, weekly metrics with carried tasks across weeks, capped achievement, streaks across rest days, empty weeks ("No plan" / "No data", never 0 %).
- Server: timer lifecycle (start, pause, resume, stop, and a restart while running), manual and back-dated entries, edits without duplicates, carry and reschedule rules, week locking, audit.
- UI checks in the sandbox: timer from a task, a manual entry, the timeline, dragging a task in the calendar, and dashboard numbers matching their drill-downs.

### Exit criterion

Time is recorded accurately (timer and manual), tasks and plans persist, and historical weekly metrics stay correct after carry-forward and edits.

---

## Phase 3 — Resources and learning material (✅ approved 2026-11-28)

### Objective

Track every book, PDF, coaching note set, newspaper, magazine, practice book, video course and deck you study from: what each covers in the syllabus, and how far through it you are. Pages, sections and chapters are never mixed in one percentage.

### Scope

1. **Resource library** (Resources → Library)
   - All 12 types from the master spec: standard book, PDF, coaching notes, newspaper, current-affairs magazine, MCQ material, Mains answer-writing material, revision material, mock tests, flashcards, self-made notes, video lectures.
   - Fields: name, type, author/publisher, coaching institute, edition/year, subjects, status (Not started / In progress / Completed / Paused / Dropped), start and completion dates, notes.
   - Filters (type, subject, status) and search.
2. **Structure you enter yourself** (no invented chapter lists)
   - Chapters, then optional sections, then page ranges.
   - Bulk entry by pasting a chapter list (one per line, optional page ranges like `Ch 3 Parliament | 120-158`), or "N chapters / N pages" when you only know the size.
   - Edit, reorder and delete.
3. **Progress, one denominator per unit type**
   - Chapters: done ÷ total chapters. Sections: done ÷ total sections.
   - Pages: pages read ÷ total pages. Pages are logged as ranges and overlaps are counted once.
   - Videos: lectures done ÷ total, plus minutes watched ÷ total minutes.
   - Each resource shows every applicable metric separately. Its headline % uses the **primary unit** you pick (D-055).
4. **Video lecture tracker** (Resources → Video lectures): a course is a list of lectures, each with title, topic, duration, completed and date.
5. **Periodicals** (newspaper, magazines): issues as units, by date or month, marked read. See Q4.
6. **Resource ↔ syllabus links**
   - A resource can link to many topics, or a single chapter/section can link to specific topics.
   - The **topic panel** gains a "Resources" section: linked resources, their progress, and quick links.
   - "Which topics have no resource yet?" view per subject.
7. **Checklist connection** (D-053): when every linked unit for a topic is done, the topic panel suggests ticking "Read standard book" or "Read coaching notes".
8. **Resource dashboard** (Resources → Overview)
   - Totals by status and type. Pending chapters and pages.
   - Average completion. Topic coverage by resources (topics with at least one linked resource ÷ all topics), with drill-down.
9. **Coaching institute:** one institute in Settings, used as the default for coaching-type resources. Its content is entered by you, never invented.

### Data model (migration 0004)

- `Resource`: type, name, author, publisher, institute, edition, status, start/completion dates, primary unit, notes, file path linked on disk (D-051).
- `ResourceSubject`: resource × subject.
- `ResourceUnit` (tree): kind (CHAPTER / SECTION / LECTURE / ISSUE), title, pageStart, pageEnd, durationMin, issueDate, doneAt, sortOrder.
- `ResourcePageRange`: from, to, readOn. Pages are counted as the union of ranges.
- `ResourceTopicLink`: resource or unit × syllabus node.
- `Profile.coachingInstitute`.
- Every change is audited, and resources are included in backups automatically.

### Calculation rules (`packages/core`, tested)

| Metric | Rule |
|---|---|
| Chapter / section / lecture / issue completion | done ÷ total of **that unit kind only** |
| Page completion | \|union of read ranges ∩ [1, totalPages]\| ÷ totalPages |
| Video time | Σ duration of done lectures ÷ Σ duration |
| Resource headline % | the primary unit's completion. No units means "No structure yet", never 0 %. |
| Topic resource coverage | topics with ≥ 1 linked resource ÷ all leaf topics, per subject and overall |

### Tests

- Core: page-range union, mixed units never combined, empty structures, video minutes.
- Server: create/edit/delete resources and units, bulk paste parsing, links and unlinks, topic panel resources, audit, backups include resources.
- UI checks in the sandbox: add a book with pasted chapters, log pages, link chapters to topics, see the suggestion in the topic panel.

### Exit criterion

Resources can be created, structured, linked to topics, progressed by chapter, section, page or lecture, and queried from both the resource and the topic side.

---

## Phase 2B — Syllabus editor, mapping, weights, checklists, completion (✅ approved 2026-11-28)

### Objective

Make the finalised syllabus a living, editable structure, and make **coverage numbers real and explainable**. Every percentage can be opened to show the topics, weights, numerator and denominator behind it.

### Scope

1. **Syllabus tree editor** (Syllabus → Syllabus tree)
   - Add, rename, edit description/notes/priority/difficulty, and delete. Delete is soft and goes to a recoverable Trash; progress is kept.
   - Drag-and-drop (dnd-kit) to reorder and to move under another parent within the subject. "Move to…" for other subjects.
   - Expand/collapse and search. A filter for "flagged on import" so the leftovers from 2A can be cleaned up.
   - Ids never change on rename or move, so history and progress stay attached. Every change is audited.
2. **Stage mapping** (Syllabus → Stage mapping)
   - Links from a node to papers (Prelims GS-I, CSAT, Essay, GS I–IV, Optional I/II).
   - The default rule D-012 is applied on first use; you can override it at any level (see Q1).
   - The view shows each node's effective papers, where they come from (inherited or set here), and bulk change for a selection.
   - **One topic, one progress record**, however many papers it maps to.
3. **Equivalence links:** link a GS topic and a History Optional topic as "the same topic" (D-016), and unlink them. Linked topics keep separate progress; overall coverage counts the pair once, complete when either is complete (D-047).
4. **Weights** (Syllabus → Weights)
   - Weights can be set at subject, chapter and topic level, and are normalised within each parent.
   - Default: every leaf topic counts equally (D-046). You can edit or reset them; no official UPSC importance is invented.
5. **Checklists** (Syllabus → Checklists)
   - Edit the template: items, mandatory flags, order, and which stage an item applies to. Mandatory: Read standard book, Make notes, Understand concept, Complete PYQs; plus Write a Mains answer (Mains-mapped) and Complete MCQ practice (Prelims-mapped) (D-044, D-045).
   - Per-topic additions and removals. Ticking items with dates.
   - Partial progress (all items) is shown separately from binary completion (mandatory items).
6. **Completion engine** (`packages/core`, pure and unit-tested):
   - topic completion, from mandatory items or an audited manual override
   - checklist fraction
   - weighted syllabus completion: overall, per subject, per paper and per stage
   - shared-topic de-duplication
   - empty-data handling ("No topics yet", never 0 %)
7. **Topic status**
   - Not Started, In Progress and Completed are derived from the checklist.
   - Needs Revision, Weak and On Hold are set manually and show on top of the derived status.
   - Manual "mark complete / not complete" needs a short reason and is audited.
   - Study time never completes a topic.
8. **Subject pages** (Syllabus → Subjects → a subject)
   - Totals and the completed / in-progress / not-started split. Weighted completion with a **"how is this calculated?"** drill-down. Partial checklist progress.
   - An expandable, filterable, sortable chapter/topic table (TanStack Table).
   - Hours, MCQ and Mains columns say which phase fills them (4, 6, 7). No fake numbers.
9. **Dashboard:** the Syllabus card shows real overall coverage with its drill-down.
10. **History Optional pages:** the same progress and checklists per unit and subtopic.

### Data model changes (migration 0003)

- `SyllabusNode`: `weight` (nullable = use default) and `path` (for fast subtree queries).
- `TopicStageLink`: `inherited` vs `explicit` semantics, plus an `excluded` flag so a child can opt out of an inherited paper.
- `TopicChecklistItem`: created lazily, only when you tick or customise. The template applies to every leaf topic without writing about 25k rows.
- `ChecklistTemplateItem`: `appliesTo` (all / prelims / mains).
- `NodeEquivalence`: unchanged (separate progress, counted once — D-047).

### Calculation rules (to be documented in SPEC.md and tested)

| Metric | Rule |
|---|---|
| Completion unit | Leaf topics: nodes without children. Groups and chapters derive from their leaves. |
| Leaf complete | All mandatory checklist items that apply to the leaf's stages are ticked, **or** a manual override says so |
| Syllabus completion | Σ(effective leaf weight × complete) / Σ(effective leaf weight). The effective weight is the product of normalised weights down the path. |
| Partial progress | The same formula with the checklist fraction instead of 0/1 |
| Stage / paper coverage | The same formula restricted to leaves mapped to that stage/paper |
| Shared topics | An equivalence group counts once overall, complete when any member is complete (D-047) |

### Tests

- Core formulas: weights normalisation, missing weights, empty subjects, overrides, shared topics, stage filters, deleted and moved nodes.
- Server integration: move/reorder/delete/restore keep progress; inheritance and overrides; checklist ticks; audit entries.
- UI checks in the sandbox: drag-and-drop, drill-down numbers match the records.

### Exit criterion

The syllabus is editable, mapping and weights work, checklists drive completion, and every coverage number opens to its underlying topics and formula.

---

## Phase 2A — Syllabus ingestion & import review (✅ approved 2026-11-28)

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
