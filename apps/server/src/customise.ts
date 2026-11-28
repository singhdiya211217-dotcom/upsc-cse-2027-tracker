/**
 * Phase 10: topic-explorer rows, saved views, bulk actions and global search
 * (DECISIONS D-110, D-117). Explorer rows use the same records as every other
 * screen; filters/grouping live in @upsc/core so exports match the table.
 */
import {
  addDaysStr,
  DEFAULT_VIEWS,
  isWeak,
  isWeakMcq,
  localDateString,
  mean,
  stagesOfPapers,
  type ExplorerRow,
  type ViewState,
} from '@upsc/core';
import type { Prisma, PrismaClient } from '@upsc/db';
import * as pl from './planner.js';
import * as res from './resources.js';
import * as rv from './revision.js';
import * as ed from './syllabusEditor.js';
import { loadSnapshot } from './syllabusData.js';

export class CustomiseError extends Error {}
const S = (d: Date) => d.toISOString().slice(0, 10);

async function profile(prisma: PrismaClient) {
  const p = await prisma.profile.findFirst();
  if (!p) throw new CustomiseError('Profile missing.');
  return p;
}

// ───────────────────────── Explorer rows ─────────────────────────

export async function explorerRows(prisma: PrismaClient, now = new Date()): Promise<ExplorerRow[]> {
  const p = await profile(prisma);
  const today = localDateString(now, p.timezone);
  const s = await loadSnapshot(prisma);
  const [tracks, checks, links, attempts, tallies, answers, sessions] = await Promise.all([
    prisma.revisionTrack.findMany({ include: { revisions: { where: { status: 'SCHEDULED' }, orderBy: { scheduledFor: 'asc' }, take: 1 } } }),
    prisma.retentionCheck.findMany({ where: { score: { not: null } }, orderBy: [{ takenOn: 'asc' }, { createdAt: 'asc' }], select: { nodeId: true, score: true } }),
    prisma.resourceTopicLink.findMany({ include: { resource: { select: { type: true, deletedAt: true } } } }),
    prisma.questionAttempt.findMany({ where: { set: { status: 'DONE' } }, select: { result: true, question: { select: { nodeId: true } } } }),
    prisma.practiceTally.findMany({ where: { nodeId: { not: null }, set: { status: 'DONE' } }, select: { nodeId: true, correct: true, incorrect: true } }),
    prisma.mainsAnswer.findMany({ where: { nodeId: { not: null } }, select: { nodeId: true, marks: true, maxMarks: true } }),
    prisma.studySession.groupBy({ by: ['nodeId'], where: { nodeId: { not: null }, state: 'STOPPED' }, _sum: { activeSeconds: true }, _max: { startedAt: true } }),
  ]);
  const ancestors = (id: string) => {
    const out: string[] = [];
    for (let cur = s.nodeById.get(id); cur; cur = cur.parentId ? s.nodeById.get(cur.parentId) : undefined) out.push(cur.id);
    return out; // self first
  };
  const trackBy = new Map(tracks.map((t) => [t.nodeId, t]));
  const scores = new Map<string, number[]>();
  for (const c of checks) (scores.get(c.nodeId) ?? scores.set(c.nodeId, []).get(c.nodeId)!).push(c.score!);
  const linksBy = new Map<string, { type: string }[]>();
  for (const l of links) if (!l.resource.deletedAt) (linksBy.get(l.nodeId) ?? linksBy.set(l.nodeId, []).get(l.nodeId)!).push({ type: l.resource.type });
  const mcq = new Map<string, { c: number; i: number }>();
  const bump = (n: string | null, c: number, i: number) => { if (!n) return; const e = mcq.get(n) ?? { c: 0, i: 0 }; e.c += c; e.i += i; mcq.set(n, e); };
  for (const a of attempts) bump(a.question.nodeId, +(a.result === 'CORRECT'), +(a.result === 'INCORRECT'));
  for (const t of tallies) bump(t.nodeId, t.correct, t.incorrect);
  const mainsBy = new Map<string, { marks: number; max: number }[]>();
  for (const a of answers) if (a.marks !== null) (mainsBy.get(a.nodeId!) ?? mainsBy.set(a.nodeId!, []).get(a.nodeId!)!).push({ marks: a.marks, max: a.maxMarks });
  const hoursBy = new Map(sessions.map((x) => [x.nodeId!, { sec: x._sum.activeSeconds ?? 0, last: x._max.startedAt }]));
  const out: ExplorerRow[] = [];
  for (const n of s.nodes) {
    if (!s.isLeaf(n.id)) continue;
    const chain = ancestors(n.id);
    const path = [...chain].reverse().map((id) => s.nodeById.get(id)!);
    const sub = s.subjects.find((x) => x.key === n.subjectKey)!;
    const chapterNode = (sub.isOptional ? path[1] ?? path[0] : path[0])!;
    const track = chain.map((id) => trackBy.get(id)).find(Boolean);
    const open = track?.revisions[0];
    let revision: ExplorerRow['revision'] = 'NONE';
    if (track) {
      if (track.state !== 'ACTIVE') revision = 'PAUSED';
      else if (open && S(open.scheduledFor) < today) revision = 'OVERDUE';
      else if (open && S(open.scheduledFor) <= addDaysStr(today, 3)) revision = 'DUE_SOON';
      else revision = 'ON_SCHEDULE';
    }
    const sc = scores.get(n.id) ?? [];
    const res_ = chain.flatMap((id) => linksBy.get(id) ?? []);
    const m = mcq.get(n.id);
    const mm = mainsBy.get(n.id) ?? [];
    const h = hoursBy.get(n.id);
    const papers = [...(s.papersByNode.get(n.id) ?? new Set<string>())];
    const mcqWeak = m ? isWeakMcq({ correct: m.c, incorrect: m.i, skipped: 0 }, p.mcqWeakThreshold, p.mcqWeakMinAttempts) : false;
    out.push({
      id: n.id,
      subjectId: sub.id,
      subject: sub.name,
      chapterId: chapterNode.id === n.id ? null : chapterNode.id,
      chapter: chapterNode.id === n.id ? '—' : chapterNode.title,
      topic: n.title,
      path: path.map((x) => x.title).join(' › '),
      papers,
      stages: [...stagesOfPapers(new Set(papers))],
      status: s.statusOf(n.id),
      completion: Math.round((s.completionOf(n.id).fraction ?? 0) * 1000) / 10,
      difficulty: n.difficulty,
      priority: n.priority,
      revision,
      nextRevision: open && track?.state === 'ACTIVE' ? S(open.scheduledFor) : null,
      retention: sc.length ? sc.at(-1)! : null,
      resources: res_.length,
      resourceTypes: [...new Set(res_.map((x) => x.type))],
      mcqAttempted: m ? m.c + m.i : 0,
      mcqAccuracy: m && m.c + m.i > 0 ? Math.round((m.c / (m.c + m.i)) * 1000) / 10 : null,
      mainsAnswers: mm.length,
      mainsAverage: mm.length ? Math.round(mean(mm.map((x) => (x.marks / x.max) * 100))! * 10) / 10 : null,
      hours: h ? Math.round((h.sec / 3600) * 10) / 10 : 0,
      lastStudied: h?.last ? localDateString(h.last, p.timezone) : null,
      weak: mcqWeak || isWeak(sc, p.poorScoreThreshold, p.weakStreak),
    });
  }
  return out;
}

// ───────────────────────── Views (D-110) ─────────────────────────

async function seedViews(prisma: PrismaClient) {
  if ((await prisma.savedView.count({ where: { isSystem: true } })) > 0) return;
  for (const [i, v] of DEFAULT_VIEWS.entries()) {
    await prisma.savedView.upsert({ where: { name: v.name }, update: {}, create: { name: v.name, state: v.state as unknown as Prisma.InputJsonValue, dashboard: v.dashboard as unknown as Prisma.InputJsonValue, isSystem: true, isDefault: !!v.isDefault, sortOrder: i } });
  }
}

export async function views(prisma: PrismaClient) {
  await seedViews(prisma);
  const rows = await prisma.savedView.findMany({ orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] });
  return rows.map((v) => ({ id: v.id, name: v.name, state: v.state as unknown as ViewState, dashboard: v.dashboard as unknown as { cards: { id: string; visible: boolean; wide: boolean }[] }, isSystem: v.isSystem, isDefault: v.isDefault }));
}

export async function saveView(prisma: PrismaClient, id: string | null, input: { name: string; state?: ViewState; dashboard?: { cards: { id: string; visible: boolean; wide: boolean }[] } }) {
  const name = input.name.trim();
  if (!name) throw new CustomiseError('Give the view a name.');
  const clash = await prisma.savedView.findFirst({ where: { name, ...(id ? { NOT: { id } } : {}) } });
  if (clash) throw new CustomiseError('A view with that name already exists.');
  return prisma.$transaction(async (t) => {
    let vid = id;
    if (id) {
      if (!(await t.savedView.findUnique({ where: { id } }))) throw new CustomiseError('View not found.');
      await t.savedView.update({ where: { id }, data: { name, ...(input.state ? { state: input.state as unknown as Prisma.InputJsonValue } : {}), ...(input.dashboard ? { dashboard: input.dashboard as unknown as Prisma.InputJsonValue } : {}) } });
    } else {
      const max = await t.savedView.aggregate({ _max: { sortOrder: true } });
      vid = (await t.savedView.create({ data: { name, state: (input.state ?? DEFAULT_VIEWS[0]!.state) as unknown as Prisma.InputJsonValue, dashboard: (input.dashboard ?? { cards: [] }) as unknown as Prisma.InputJsonValue, sortOrder: (max._max.sortOrder ?? 0) + 1 } })).id;
    }
    await t.auditLog.create({ data: { entityType: 'SavedView', entityId: vid!, action: id ? 'view-edit' : 'view-create', changes: { name } } });
    return { id: vid! };
  });
}

export async function deleteView(prisma: PrismaClient, id: string) {
  const v = await prisma.savedView.findUnique({ where: { id } });
  if (!v) throw new CustomiseError('View not found.');
  if (v.isSystem) throw new CustomiseError('Built-in views cannot be deleted — restore them to their defaults instead.');
  await prisma.savedView.delete({ where: { id } });
  return { ok: true };
}

export async function resetView(prisma: PrismaClient, id: string) {
  const v = await prisma.savedView.findUnique({ where: { id } });
  const d = DEFAULT_VIEWS.find((x) => x.name === v?.name);
  if (!v || !v.isSystem || !d) throw new CustomiseError('Only built-in views can be restored.');
  await prisma.savedView.update({ where: { id }, data: { state: d.state as unknown as Prisma.InputJsonValue, dashboard: d.dashboard as unknown as Prisma.InputJsonValue } });
  return { ok: true };
}

export async function setDefaultView(prisma: PrismaClient, id: string) {
  await prisma.$transaction([prisma.savedView.updateMany({ data: { isDefault: false } }), prisma.savedView.update({ where: { id }, data: { isDefault: true } })]);
  return { ok: true };
}

// ───────────────────────── Bulk actions ─────────────────────────

export type BulkAction =
  | { kind: 'manualStatus'; status: 'NEEDS_REVISION' | 'WEAK' | 'ON_HOLD' | null }
  | { kind: 'priority'; priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' | null }
  | { kind: 'difficulty'; difficulty: number | null }
  | { kind: 'startRevision' }
  | { kind: 'rescheduleRevision'; date: string }
  | { kind: 'linkResource'; resourceId: string }
  | { kind: 'addToPlanner'; date: string };

/** Applies one action to many topics; every change goes through the normal (audited) path. */
export async function bulk(prisma: PrismaClient, ids: string[], action: BulkAction, now = new Date()) {
  if (!ids.length) throw new CustomiseError('Select at least one topic.');
  if (ids.length > 1000) throw new CustomiseError('At most 1000 topics at once.');
  let done = 0;
  const skipped: string[] = [];
  const err = (id: string, e: unknown) => skipped.push(`${id}: ${(e as Error).message}`);
  if (action.kind === 'linkResource') {
    await res.link(prisma, { resourceId: action.resourceId, unitId: null, nodeIds: ids });
    done = ids.length;
  } else {
    for (const id of ids) {
      try {
        switch (action.kind) {
          case 'manualStatus': await ed.setManualStatus(prisma, id, action.status); break;
          case 'priority': await ed.updateNode(prisma, { id, priority: action.priority }); break;
          case 'difficulty': await ed.updateNode(prisma, { id, difficulty: action.difficulty }); break;
          case 'startRevision': {
            if (await prisma.revisionTrack.findUnique({ where: { nodeId: id } })) { skipped.push(`${id}: already has a track`); continue; }
            await rv.startTrack(prisma, { nodeId: id }, now);
            break;
          }
          case 'rescheduleRevision': {
            const open = await prisma.revision.findFirst({ where: { track: { nodeId: id }, status: 'SCHEDULED' } });
            if (!open) { skipped.push(`${id}: no scheduled revision`); continue; }
            await rv.reschedule(prisma, open.id, action.date, 'Moved in bulk from the topic explorer', now);
            break;
          }
          case 'addToPlanner': {
            const n = await prisma.syllabusNode.findUnique({ where: { id } });
            if (!n) { skipped.push(`${id}: topic not found`); continue; }
            await pl.createTask(prisma, { title: n.title, date: action.date, nodeId: id }, now);
            break;
          }
        }
        done++;
      } catch (e) {
        err(id, e);
      }
    }
  }
  await prisma.auditLog.create({ data: { entityType: 'Bulk', entityId: action.kind, action: `bulk-${action.kind}`, changes: { selected: ids.length, done, skipped: skipped.length } as Prisma.InputJsonValue } });
  return { selected: ids.length, done, skipped };
}

// ───────────────────────── Global search (D-117) ─────────────────────────

export async function search(prisma: PrismaClient, q: string) {
  const term = q.trim();
  if (term.length < 2) return [];
  const like = { contains: term, mode: 'insensitive' as const };
  const take = 6;
  const [subjects, papers, nodes, resources, sessions, tasks, sets, mainsAnswers, mainsPapers, iq, notes, daf, questions] = await Promise.all([
    prisma.subject.findMany({ where: { deletedAt: null, name: like }, take }),
    prisma.paper.findMany({ where: { name: like }, take }),
    prisma.syllabusNode.findMany({ where: { deletedAt: null, title: like }, take: 12, include: { subject: true, parent: { select: { title: true } }, revisionTrack: { select: { id: true } } } }),
    prisma.resource.findMany({ where: { deletedAt: null, name: like }, take }),
    prisma.studySession.findMany({ where: { OR: [{ description: like }, { notes: like }] }, take, orderBy: { startedAt: 'desc' } }),
    prisma.studyTask.findMany({ where: { title: like }, take, orderBy: { plannedDate: 'desc' } }),
    prisma.practiceSet.findMany({ where: { name: like }, take, orderBy: { date: 'desc' } }),
    prisma.mainsAnswer.findMany({ where: { question: like }, take, orderBy: { date: 'desc' } }),
    prisma.mainsPaper.findMany({ where: { name: like }, take, orderBy: { date: 'desc' } }),
    prisma.interviewQuestion.findMany({ where: { question: like }, take }),
    prisma.interviewNote.findMany({ where: { OR: [{ title: like }, { body: like }, { background: like }] }, take }),
    prisma.dafEntry.findMany({ where: { isPrivate: false, title: like }, take, include: { section: true } }),
    prisma.question.findMany({ where: { OR: [{ text: like }, { ref: like }] }, take }),
  ]);
  // Timestamps show as local dates; date-only columns are already local.
  const tz = (await profile(prisma)).timezone;
  const local = (x: Date) => localDateString(x, tz);
  const d = (x: Date) => S(x);
  const groups = [
    { type: 'Subjects', items: subjects.map((x) => ({ id: x.id, title: x.name, detail: 'Subject', link: `/syllabus/subject/${x.key}` })) },
    { type: 'Papers', items: papers.map((x) => ({ id: x.id, title: x.name, detail: x.code, link: '/syllabus/mapping' })) },
    { type: 'Chapters & topics', items: nodes.map((x) => ({ id: x.id, title: x.title, detail: `${x.subject.name}${x.parent ? ` › ${x.parent.title}` : ''}`, link: x.revisionTrack ? `/revision/topic/${x.id}` : `/syllabus/subject/${x.subject.key}` })) },
    { type: 'Resources', items: resources.map((x) => ({ id: x.id, title: x.name, detail: x.type.replace(/_/g, ' ').toLowerCase(), link: `/resources/r/${x.id}` })) },
    { type: 'Activities', items: sessions.map((x) => ({ id: x.id, title: x.description ?? 'Study session', detail: local(x.startedAt), link: '/tracker/log' })) },
    { type: 'Tasks', items: tasks.map((x) => ({ id: x.id, title: x.title, detail: d(x.plannedDate), link: `/planner?date=${d(x.plannedDate)}` })) },
    { type: 'Tests & practice', items: [...sets.map((x) => ({ id: x.id, title: x.name, detail: `${x.kind === 'TEST' ? 'Prelims test' : 'Practice'} · ${d(x.date)}`, link: `/prelims/set/${x.id}` })), ...mainsPapers.map((x) => ({ id: x.id, title: x.name, detail: `Mains paper · ${d(x.date)}`, link: `/mains/paper/${x.id}` }))] },
    { type: 'Mains answers', items: mainsAnswers.map((x) => ({ id: x.id, title: x.question.slice(0, 90), detail: d(x.date), link: `/mains/answer/${x.id}` })) },
    { type: 'MCQ questions', items: questions.map((x) => ({ id: x.id, title: x.ref ?? (x.text ?? '').slice(0, 80), detail: (x.text ?? '').slice(0, 60), link: '/prelims/bank' })) },
    { type: 'Interview', items: [...iq.map((x) => ({ id: x.id, title: x.question, detail: 'Interview question', link: '/interview/questions' })), ...daf.map((x) => ({ id: x.id, title: x.title, detail: `DAF · ${x.section.name}`, link: '/interview/daf' }))] },
    { type: 'Notes', items: notes.map((x) => ({ id: x.id, title: x.title, detail: `Interview note · ${x.kind.toLowerCase()}`, link: '/interview/notes' })) },
  ];
  return groups.filter((g) => g.items.length);
}
