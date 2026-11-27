# Decision log

Approved decisions are not re-asked. To change one, add a new entry that supersedes it.

| ID | Date | Decision | Notes |
|---|---|---|---|
| D-001 | 2026-11-27 | Desktop shell: **Tauri v2** | Chosen by user over Electron. Needs Rust + MSVC Build Tools; WebView2 ships with Windows 11. |
| D-002 | 2026-11-27 | Frontend: **Vite + React + TypeScript SPA** (not Next.js) | Tailwind, shadcn/ui, TanStack Table/Query/Router, Recharts, React Hook Form, Zod, dnd-kit. |
| D-003 | 2026-11-27 | Database: **embedded PostgreSQL**, managed by the app | Bound to 127.0.0.1 only; started/stopped automatically. |
| D-004 | 2026-11-27 | Data layer: **Node.js sidecar running Prisma** (TypeScript backend) | Tauri's Rust side stays thin: window, sidecar lifecycle, OS dialogs. |
| D-005 | 2026-11-27 | Node.js LTS, Git, Rust and VS C++ Build Tools installed via winget | User approved. |
| D-006 | 2026-11-27 | Project folder `C:\claude\upsc-cse-2027`; app data in `%APPDATA%\UPSC-CSE-2027` | Code and data kept apart. |
| D-007 | 2026-11-27 | Backups default to `Documents\UPSC-Backups` | Changeable in Settings. |
| D-008 | 2026-11-27 | Local Git only; no remote | |
| D-009 | 2026-11-27 | Working title **"UPSC CSE 2027 Tracker"** | Renamable. |
| D-010 | 2026-11-27 | Syllabus organised **by subject**: Subject → Chapter → Topic → Subtopic (deeper nesting allowed). GS papers are mappings, not tree levels. | Subjects: History (Ancient, Medieval, Modern, Post-Independence, World), Indian Culture, Geography, Indian Society, Polity, Governance & Social Justice, International Relations, Economy, Science & Tech, Environment & Ecology, Internal Security, Disaster Management, Ethics, CSAT, Essay. **History Optional is a separate subject.** |
| D-011 | 2026-11-27 | Phase 2 split into **2A** (ingestion + review) and **2B** (editor + completion engine) | **Proposed — awaiting your approval** with the Phase 0 roadmap. |
| D-012 | 2026-11-27 | Default stage mapping. Mains: History, Culture, Geography, Society → GS-I; Polity, Governance & SJ, IR → GS-II; Economy, S&T, Environment, Internal Security, Disaster Mgmt → GS-III; Ethics → GS-IV. **Prelims GS-I: everything except Ethics.** | All mappings remain editable. |
| D-013 | 2026-11-27 | CSAT, Essay and GS-IV case-study structure added from **official UPSC wording**, tagged *Official – pending verification* | |
| D-014 | 2026-11-27 | History Optional run-on lines **split at semicolons** into subtopics; the original line is kept as the source reference | |
| D-015 | 2026-11-27 | Source typos corrected for display; **original wording stored** for traceability | |
| D-016 | 2026-11-27 | GS History ↔ History Optional overlaps are **linked manually by the user**; no automatic suggestions | Linked topics are counted once in overall coverage. |
| D-017 | 2026-11-27 | The official UPSC syllabus is downloaded once in Phase 2A as a separate "Official" source layer | One-time internet use. |
| D-018 | 2026-11-27 | Exam dates: **Prelims 23 May 2027, Mains starts 20 Aug 2027**; interview window TBD | Stored as editable settings, not hardcoded. |
| D-019 | 2026-11-27 | Default daily target **8 hours**; **no fixed rest day** (7-day week, rest days marked ad hoc) | Week runs Monday–Sunday. |
| D-020 | 2026-11-27 | Starting fresh. User will **enter past progress manually**; no spreadsheet import needed | Manual entry must allow back-dated records. |
| D-021 | 2026-11-27 | Visual direction: **"very Indian-centric, beautiful, cute illustrations, vibrant and minimal"** | Concrete palette, type and illustration style will be proposed as previews for approval (Phase 1). No theme is locked until approved. |
| D-022 | 2026-11-27 | Timezone `Asia/Kolkata` | From the master spec. |
| D-023 | 2026-11-27 | Cover (p1) and advertisement (p65) of Source A excluded from import | |
