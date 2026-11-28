# SPEC — UPSC CSE 2027 Tracker

The full product requirements are in the master prompt (`UPSC_CSE_2027_Desktop_App_Master_Prompt.md`, sections 2–24), which is the source of truth for features. This document records **how** they will be met: architecture, data model, calculation rules and the decisions that refine the prompt. Decisions are referenced by ID from `DECISIONS.md`.

---

## 1. Architecture

```
┌──────────────────────── Tauri v2 app (UPSC CSE 2027 Tracker.exe) ───────────────────────┐
│                                                                                         │
│  WebView2 window ── React SPA (Vite, TS)                                                │
│      │  tRPC over HTTP, 127.0.0.1:<random port>, per-launch secret token                │
│      ▼                                                                                  │
│  Node sidecar (bundled single executable)                                               │
│      ├─ API layer: tRPC (standalone HTTP), Zod validation on every input               │
│      ├─ Services: syllabus, progress, resources, sessions, planner, revision, tests…    │
│      ├─ @upsc/core: pure calculation functions (no DB, no UI) — unit tested             │
│      ├─ Prisma Client ──► embedded PostgreSQL (127.0.0.1:<random port>)                 │
│      └─ Postgres lifecycle: init, start, health-check, migrate, stop, crash recovery    │
│                                                                                         │
│  Rust (src-tauri): window/menus, single-instance lock, spawn + supervise sidecar,      │
│  pass port/token to the webview, native file dialogs (backup/restore/export paths)     │
└─────────────────────────────────────────────────────────────────────────────────────────┘
Data:    %APPDATA%\UPSC-CSE-2027\pgdata, \logs, \attachments
Backups: Documents\UPSC-Backups (configurable)
```

### Why this shape (D-001…D-004)

- Tauri was chosen as the shell. Prisma cannot run inside Tauri's Rust process, so a **Node sidecar** hosts the TypeScript backend. That keeps the spec's Prisma + TypeScript backend intact.
- The sidecar listens only on loopback and rejects requests without the per-launch token. That stops other local programs or web pages from reading the API.
- PostgreSQL binaries are bundled (via the `embedded-postgres` platform packages). The user never runs a database server by hand.
- **Startup sequence:** acquire single-instance lock → start sidecar → sidecar checks for a stale `postmaster.pid` and recovers → start Postgres → automatic pre-migration backup if migrations are pending → apply SQL migrations from `packages/db/migrations` (D-025) → idempotent structural seed → `UPSC_READY` handshake → UI loads.
- **Shutdown:** on app exit the shell closes the sidecar's stdin. The sidecar then stops Postgres with `pg_ctl stop -m fast` (D-027). If it hasn't exited after 20 s, it is killed, and the next launch recovers the stale lock.
- **Development vs packaged:** in Phase 1 the shell runs the sidecar from TypeScript sources with `node --import tsx`. Bundling Node and the server into the installer is Phase 11 work.

### Repository layout (created in Phase 1)

```
upsc-cse-2027/
  apps/desktop/          Vite React app + src-tauri/ (Rust shell)
  apps/server/           Node sidecar: API, services, Postgres lifecycle
  packages/core/         Pure TS calculation engine + tests (Vitest)
  packages/db/           Prisma schema, migrations, seed scripts
  syllabus-source/       Raw PDF extractions + extraction report
  tools/                 Extraction and maintenance scripts
  docs/                  User guide, backup/restore guide (later phases)
```

npm workspaces; strict TypeScript everywhere; ESLint + Prettier.

### Testing stack

- **Vitest:** unit tests (core formulas) and service tests against a throwaway embedded Postgres instance.
- **Playwright:** end-to-end tests against the web build, from Phase 2 onward.
- **cargo test:** minimal, for the Rust shell.

---

## 2. Data model (draft — finalised in Phase 1, extended per phase)

All primary keys are UUIDs, and every table has `createdAt`/`updatedAt`. Soft-delete (`deletedAt`) is used where history matters. Every user-facing mutation of tracked data writes an `AuditLog` row.

### Exam structure

| Entity | Key fields | Notes |
|---|---|---|
| Profile | name, timezone (Asia/Kolkata), dailyTargetMinutes (480), weekStart (Mon), restDayPolicy | Single row |
| ExamCycle | name ("CSE 2027"), isActive | Configurable; not hardcoded |
| ExamStage | cycleId, kind (PRELIMS/MAINS/INTERVIEW), startDate, endDate | Prelims 2027-05-23, Mains 2027-08-20 (D-018) |
| Paper | stageId, code (GS1, CSAT, ESSAY, GS1–GS4, OPT1, OPT2), name, maxMarks, order | Customisable |

### Syllabus (D-010)

| Entity | Key fields | Notes |
|---|---|---|
| Subject | name, order, isOptional | Top level (History, Polity, …, History Optional) |
| SyllabusNode | subjectId, parentId, kind (CHAPTER/TOPIC/SUBTOPIC/GROUP), title, originalTitle, description, notes, priority, difficulty, sortOrder, sourceKind (COMPILATION/HIST_OPT/OFFICIAL/USER), sourceFile, sourcePage, sourceRef, reviewStatus (PENDING/APPROVED/FLAGGED), deletedAt | Adjacency list + `path` materialised for fast subtree queries. Renames and moves keep the same id, so history survives. |
| TopicStageLink | nodeId, paperId, weight, notes | One topic, many papers. Progress is **not** duplicated. |
| NodeEquivalence | groupId, nodeId | Manual GS History ↔ History Optional links (D-016). Coverage counts each group once. |
| WeightConfig | scope (SUBJECT/NODE/READINESS), targetId, weight, isDefault | Normalised within each parent at calculation time |
| ChecklistTemplate / ChecklistTemplateItem | name, items (label, mandatory, order) | Default template from master spec §5 |
| TopicChecklistItem | nodeId, stageLinkId?, label, mandatory, done, doneAt | `stageLinkId` null = applies to all stages |
| TopicProgress | nodeId (unique), status, manualOverride, overrideReason, firstStudiedAt | One row per topic. The override is audited. |
| ImportBatch / ImportItem | source, page, rawText, proposedTitle, proposedParent, issues[], decision | Feeds the review screen (Phase 2A) |

### Later-phase entities (designed in Phase 1 so foreign keys exist; tables added per phase)

(Phase 1 schema has: Profile, AppSetting, ExamCycle, ExamStage, Paper, Subject, SyllabusNode, TopicStageLink, NodeEquivalence, WeightConfig, ChecklistTemplate, ChecklistTemplateItem, TopicChecklistItem, TopicProgress, AuditLog. BackupRecord was dropped: backups are listed from the backup folder, so restoring can't erase the backup history.)

Resource, ResourceUnit (unitType: CHAPTER/SECTION/PAGE/VIDEO, one denominator per type), ResourceTopicLink · WeeklyPlan, DailyPlan, StudyTask (originalPlannedDate, carriedFromTaskId) · StudySession (startedAt, endedAt, pausedIntervals, activeSeconds, source TIMER/MANUAL, editedFromSessionId) · ActivityLog · Revision (seq, scheduledFor, completedAt, durationSec, performance, status MISSED/DONE/RESCHEDULED) · RetentionAssessment, RetentionResult · Question, QuestionAttempt, Test, TestAttempt, MarkingScheme · MainsAnswer, AnswerEvaluation (9 dimensions) · DafEntry, InterviewMock, InterviewEvaluation · SavedView, ViewColumn, ViewFilter, DashboardLayout · Alert · AuditLog · AppSetting · BackupRecord.

---

## 3. Calculation rules (`packages/core`, all unit-tested)

| Metric | Formula | Edge-case rules |
|---|---|---|
| Checklist completion | done items / total items × 100 | No items → "No checklist" (not 0 %). Binary complete = all **mandatory** items done (or an audited manual override). |
| Syllabus completion (primary) | Σ(w × binaryComplete) / Σw × 100 over leaf topics | Weights normalised within each parent; missing weight = equal share. Equivalence groups counted once. Deleted nodes excluded. Study time never completes a topic. |
| Syllabus partial progress | Same formula with checklist fraction instead of binary | Shown separately from the primary metric |
| Stage coverage | Same formula restricted to topics linked to that paper/stage | A shared topic counts once per stage and once overall |
| Resource completion | completed units / total units × 100, **per unit type** | Pages, sections and chapters are never mixed |
| Weekly time achievement | actual active seconds / planned seconds × 100 | Display capped at 100 %; overachievement shown separately; planned = 0 → "No plan" |
| Weekly task completion | completed planned tasks / total planned tasks × 100 | A carried task counts in its **original** week only |
| MCQ accuracy | correct / (correct + incorrect) × 100 | Skipped excluded; 0 attempts → "Insufficient data" |
| Net test score | Σ per marking scheme (correct, negative, unanswered) | Scheme stored per test |
| Mains % | marks / max marks × 100 | Averages use normalised % |
| Readiness (×3) | Σ(componentWeight × componentScore) over components with sufficient data | Each component has a minimum-evidence threshold. Below it, the component shows "Insufficient data" and the overall score shows "Provisional" (or "Insufficient data" if too few components qualify). |

**Syllabus completion as implemented in Phase 2B** (`packages/core/src/completion.ts`, `packages/core/src/coverage.ts`):

- **Completion unit:** a leaf topic, meaning a live node with no live children.
- **Leaf complete:** every applicable mandatory item is ticked, or a manual override is set (with a required reason, audited).
  - Items scoped to Prelims or Mains apply only if the leaf maps to that stage (D-044, D-045).
  - A checklist with no applicable mandatory items cannot complete a topic on its own.
- **Effective leaf share:** subject weight ÷ Σ subject weights, multiplied by node weight ÷ Σ sibling weights at each level down the path.
  - A missing weight defaults to the number of in-scope leaves under the node, so with no custom weights every leaf counts equally (D-046).
  - Shares sum to 1.
- **Coverage:** Σ(share × complete) ÷ Σ share × 100. Partial progress uses the checklist fraction instead (a complete topic counts 1).
- **Scopes:** subject, subtree (rootId), paper and stage, re-normalised within the scope. An empty scope returns "no data".
- **Linked topics** (D-047, D-050): within a scope, one representative per group is kept (the GS topic before History Optional), complete if any member is.
- **Papers** (D-043): subject defaults, then each node's adds and excludes applied down the tree.

**Customisation, alerts and exports as implemented in Phase 10** (`packages/core/src/explorer.ts`, `packages/core/src/alerts.ts`):

- **Explorer rows:** one per leaf topic.
  - Revision state comes from the topic's own track or its nearest ancestor's: overdue = next revision before today; due soon = within 3 days; paused = track not active.
  - Retention = latest check on the topic; resources = links on the topic or any ancestor; MCQs = question attempts + topic tallies; Mains = mean normalised % of marked answers; hours = stopped sessions linked to the topic.
  - Weak = the D-078 MCQ rule or the D-070 retention rule.
- **Filters, sorting and grouping** are shared by the table and the exports, so an export has exactly the rows on screen. Nulls sort last.
- **Views** store columns (visible, order, width), sort (up to 5), grouping, filters and a dashboard layout. Six are built in; they can be edited and restored, but not deleted.
- **Bulk actions** go through the normal services, so every change is audited individually, plus one bulk audit entry with selected / done / skipped counts.
- **Alerts:** one per issue key (type + target).
  - Lifecycle: new → active; snoozed until a date, then active again; dismissed until the evidence goes away; resolved when the evidence disappears; a resolved alert that recurs becomes active again.
  - Windows notifications: at most one a day, listing active alerts not yet notified.
- **CSV:** UTF-8 with BOM and RFC 4180 quoting. Text starting with =, +, -, @, tab or CR is prefixed with an apostrophe; numbers are left as numbers.
- **Excel:** one sheet per table, header row frozen, YYYY-MM-DD values written as real dates.
- **Everything export:** a dated folder of CSVs for every dataset, a full backup and a README (D-118).
- **Automatic backups:** one per local day, serialised so concurrent calls can't create two. Only automatic backups are pruned, keeping the newest 14. Verify = checksum + row counts.

**Readiness, weak areas and recommendations as implemented in Phase 9** (`packages/core/src/readiness.ts`, `apps/server/src/analytics.ts`):

- **Score** = Σ(weight × value) ÷ Σ(weight) over components with enough evidence (value known and evidence ≥ minimum). Missing weight is never filled in.
  - Status: **Insufficient data** (< 50% of the weight counted, no number shown), **Provisional** (≥ 50%, missing components listed), **Based on enough evidence** (all components count).
  - Weights (D-101) and minimums (D-103) are editable in Settings → Readiness and stored as settings (D-109).
- **Prelims components:**
  - Coverage = weighted Prelims completion (shared topics once); evidence = topics in scope.
  - MCQ = practice-set accuracy, last 90 days (tests excluded, so mocks aren't counted twice); evidence = attempted.
  - Mocks = mean net % of max over GS-I tests in 90 days (clamped to 0–100); CSAT is shown as qualifies / doesn't, never scored.
  - Retention = mean of (average latest retention of tracked Prelims topics) and (revisions done within the grace period ÷ revisions due in the last 60 days); evidence = tracked topics.
- **Mains components:**
  - Coverage, as for Prelims but Mains-mapped.
  - Answers = mean normalised % of marked answers in 90 days.
  - Papers = mean % of paper (or % of answered) in 90 days.
  - Self-evaluation = (mean rating − 1) ÷ 4 × 100.
  - Retention, as for Prelims but Mains topics.
- **Interview components:**
  - Mocks = (mean Overall, or average, − 1) ÷ 4 × 100.
  - DAF = prepared %.
  - Knowledge = questions ready %.
  - Communication = (mean of communication / clarity / structure − 1) ÷ 4 × 100.
- **Snapshots:** one per stage per day, today's refreshed until midnight. Trends never back-fill.
- **Weak areas:** a subject or chapter is weak with 2+ different signal kinds, watch with one.
  - Subject signals: MCQ accuracy below the D-078 rule; questions wrong 2+ times; average retention below the poor threshold; overdue revisions; coverage ≥ 15 points behind overall (once overall ≥ 15%); Mains average < 40% with ≥ 3 marked; complete topics but no MCQs or answers in 90 days.
  - Chapter signals: MCQ-weak topics, retention-weak topics, overdue revisions and repeated mistakes under the chapter.
- **Recommendation rules** (each returns its evidence):
  - Overdue revision (top 5).
  - MCQ-weak topic and retention-weak topic (top 5 each).
  - Resource linked to a weak topic.
  - Weakest Mains dimension below 3/5 (≥ 5 ratings), and a Mains paper below 40% (≥ 3 marked).
  - Weak subject getting under half its syllabus share of the last 4 weeks' hours.
  - 5+ stale interview questions, and DAF entries not ready.
  - "Not now" hides one for 7 days. "Add to Today" creates a planner task once.

**Interview preparation as implemented in Phase 8** (`packages/core/src/interview.ts`):

- **DAF prepared** = entries you marked ready ÷ all entries (D-097). None → "Insufficient data".
- **Questions ready** = ready ÷ all questions. **Stale** = never practised, or last practised more than 14 days ago.
- **Mock average** = mean of the 1–5 ratings given on the seven dimensions; Overall is shown separately and not averaged in.
- **Trend** = the last mock's Overall (or its average if Overall is not rated) − the mean of up to three mocks before it.
- **Communication** = mean of the communication, clarity and structured-responses ratings across mocks.
- **Marks** (optional) = marks ÷ max × 100 (e.g. of 275).
- **Hours:** a mock's minutes become one Interview prep session unless timed with the timer.
- **Privacy:** audit entries for DAF never store the entry text, only status and the private flag.

**Mains answer writing as implemented in Phase 7** (`packages/core/src/mains.ts`):

- **Normalised %** = marks ÷ max × 100. Every average uses normalised %, never raw marks. Unmarked answers are left out ("Not marked").
- **Paper total:** the sum of answer marks (% of answered = Σ marks ÷ Σ answer max; % of paper = Σ marks ÷ paper max), or the total you entered (% of paper only).
- **Dimensions:** the nine from §12, rated 1–5 or "not applicable". Average = mean of the ratings given; none → "Insufficient data". Strongest and weakest never overlap (top half / bottom half, at most 3 each).
- **Coverage per paper:** leaf topics with at least one answer ÷ leaf topics mapped to the paper. An answer on a chapter covers its topics, and linked topics count once.
- **Time per mark** = minutes ÷ max marks, averaged over answers with time recorded.
- **Hours:** a stand-alone answer's minutes or a paper's minutes become one Answer writing session (linked to the answer's topic and paper). Answers inside a paper never add their own.
- **Marks** always carry who gave them (self / coaching / mentor / peer). The self-evaluation is always yours.

**Prelims practice as implemented in Phase 6** (`packages/core/src/practice.ts`):

- **Records:** a set is entered either as counts (tallies per subject or topic) or as question attempts, never both. Analytics read the tallies or the attempts behind every number, and so does the drill-down.
- **Accuracy:** correct ÷ (correct + incorrect) × 100. Skipped questions are excluded. 0 attempted → "Insufficient data".
- **Net score:** correct × plus − incorrect × minus + skipped × blank, using the values stored on the set (D-076). Editing a scheme never rescores a set. % of max = net ÷ max × 100 (can be negative). Qualifying = net ≥ max × qualifying % (CSAT 33%).
- **Defaults:** GS-I +2 / −2⁄3 / 0 (100 Qs, 200 marks); CSAT +2.5 / −5⁄6 / 0 (80 Qs, 200 marks). Negatives are stored exactly and shown rounded to 2 dp.
- **Consistency:** when a question count is set, counts must add up to it. A mismatch is flagged and never filled in.
- **Result of a question:** derived from the key and your answer when both are known. A blank answer is skipped. Without a key you mark the result yourself.
- **Weak topic** (D-078): accuracy < threshold (50%) with attempted ≥ minimum (10).
- **Repeated mistake:** a question answered wrong 2 or more times (all time), or the same mistake type 2 or more times in a topic within the current view.
- **Difficulty** is a filter only. It exists only on questions entered one by one and never changes a score.

**Revision and retention as implemented in Phase 5** (`packages/core/src/revision.ts`):

- **Result score (0–100):** a 1–5 rating gives 0 / 25 / 50 / 75 / 100 (recall, manual). MCQs give correct ÷ (correct + incorrect) × 100, with skipped excluded. Flashcards give recalled ÷ reviewed × 100. Nothing attempted means no score (never 0 %).
- **Intervals:** a track uses its own set, else its subject's, else the default. Revision 1 = first study date + step 1. After the last step, the last gap repeats.
- **Next revision:** score ≥ threshold → next step; below → same step again (D-067). The gap counts from the actual completion date (D-068). You can choose another date, and the proposal is kept in the reason.
- **Due state:** overdue days = today − scheduled date (IST). Missed once overdue days exceed the grace period; the missed record stays and the same step is proposed for today (D-069). Paused or stopped tracks are never swept.
- **Completion needs time:** linked study sessions must add up to more than 0 seconds (D-072).
- **Retention:** a topic's latest score. The trend uses the last 5 scores (a change of less than 5 points is flat). Weak = the last N scores all below the threshold (D-070).
- **Bring forward:** a stand-alone check below the threshold proposes moving a later open revision to tomorrow (D-073). It is never applied automatically.

---

## 4. Security & privacy

- No telemetry. The only network use is the one-time official syllabus download in Phase 2A (D-017).
- API restricted to loopback with a token. Tauri CSP blocks remote content.
- Logs never contain note text, answers or personal DAF data.
- Backups are app-level logical snapshots (D-026): all tables as JSON, the migration list and a SHA-256 checksum, gzip-compressed. Restore always takes a safety backup first and runs in one transaction. Attachments are added to backups when attachments exist (Phase 7).

## 5. Design system (D-021)

Direction: **Indian-centric, beautiful, cute illustrations, vibrant yet minimal.** All colour, type, radius and shadow choices live in `apps/desktop/src/theme/tokens.css` (D-029). Components use only token-backed Tailwind classes. Illustrations (`src/components/illustrations.tsx`) are recoloured by `--c-illus-*` tokens. Three directions (Rangoli, Madhubani, Monsoon Peacock) can be previewed in Settings → Appearance. "Plain" stays active until the user picks one.
