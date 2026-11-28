import { DAF_SECTION_PRESETS, DIRECTIVE_PRESETS, QUESTION_TYPE_PRESETS, UPSC_CSAT, UPSC_GS1 } from '@upsc/core';
import type { PrismaClient } from '@upsc/db';

/**
 * Structural seed: exam structure, subjects and the default checklist.
 * This is system data, marked isSystem, never user records. It is idempotent:
 * existing rows (including any the user edited) are left untouched.
 */

const CYCLE_NAME = 'CSE 2027';

const STAGES = [
  // Dates confirmed by the user (DECISIONS.md D-018); editable in Settings.
  { kind: 'PRELIMS' as const, startDate: '2027-05-23', endDate: '2027-05-23' },
  { kind: 'MAINS' as const, startDate: '2027-08-20', endDate: null },
  { kind: 'INTERVIEW' as const, startDate: null, endDate: null },
];

const PAPERS: Record<'PRELIMS' | 'MAINS', { code: string; name: string; maxMarks: number | null; isQualifying?: boolean }[]> = {
  PRELIMS: [
    { code: 'PRE_GS1', name: 'General Studies Paper I', maxMarks: 200 },
    { code: 'PRE_CSAT', name: 'General Studies Paper II (CSAT)', maxMarks: 200, isQualifying: true },
  ],
  MAINS: [
    { code: 'MAINS_ESSAY', name: 'Essay', maxMarks: 250 },
    { code: 'MAINS_GS1', name: 'General Studies I', maxMarks: 250 },
    { code: 'MAINS_GS2', name: 'General Studies II', maxMarks: 250 },
    { code: 'MAINS_GS3', name: 'General Studies III', maxMarks: 250 },
    { code: 'MAINS_GS4', name: 'General Studies IV', maxMarks: 250 },
    { code: 'MAINS_OPT1', name: 'History Optional Paper I', maxMarks: 250 },
    { code: 'MAINS_OPT2', name: 'History Optional Paper II', maxMarks: 250 },
  ],
};

// DECISIONS.md D-010
const SUBJECTS: { key: string; name: string; isOptional?: boolean }[] = [
  { key: 'history', name: 'History' },
  { key: 'indian-culture', name: 'Indian Culture' },
  { key: 'geography', name: 'Geography' },
  { key: 'indian-society', name: 'Indian Society' },
  { key: 'polity', name: 'Polity' },
  { key: 'governance-social-justice', name: 'Governance & Social Justice' },
  { key: 'international-relations', name: 'International Relations' },
  { key: 'economy', name: 'Economy' },
  { key: 'science-tech', name: 'Science & Technology' },
  { key: 'environment-ecology', name: 'Environment & Ecology' },
  { key: 'internal-security', name: 'Internal Security' },
  { key: 'disaster-management', name: 'Disaster Management' },
  { key: 'ethics', name: 'Ethics, Integrity & Aptitude' },
  { key: 'csat', name: 'CSAT' },
  { key: 'essay', name: 'Essay' },
  { key: 'history-optional', name: 'History Optional', isOptional: true },
];

// Master prompt §5 checklist with your mandatory/stage choices (DECISIONS D-044, D-045). Editable in Settings.
type Scope = 'ALL' | 'PRELIMS' | 'MAINS';
const DEFAULT_CHECKLIST: { label: string; mandatory: boolean; appliesTo: Scope }[] = [
  { label: 'Read standard book', mandatory: true, appliesTo: 'ALL' },
  { label: 'Read coaching notes', mandatory: false, appliesTo: 'ALL' },
  { label: 'Make notes', mandatory: true, appliesTo: 'ALL' },
  { label: 'Understand concept', mandatory: true, appliesTo: 'ALL' },
  { label: 'Complete PYQs', mandatory: true, appliesTo: 'ALL' },
  { label: 'Complete MCQ practice', mandatory: true, appliesTo: 'PRELIMS' },
  { label: 'Write a Mains answer', mandatory: true, appliesTo: 'MAINS' },
  { label: 'Complete first revision', mandatory: false, appliesTo: 'ALL' },
];

/** Default subject → paper mapping (DECISIONS D-012). History Optional maps per paper node instead. */
export const SUBJECT_PAPERS: Record<string, string[]> = {
  history: ['PRE_GS1', 'MAINS_GS1'],
  'indian-culture': ['PRE_GS1', 'MAINS_GS1'],
  geography: ['PRE_GS1', 'MAINS_GS1'],
  'indian-society': ['PRE_GS1', 'MAINS_GS1'],
  polity: ['PRE_GS1', 'MAINS_GS2'],
  'governance-social-justice': ['PRE_GS1', 'MAINS_GS2'],
  'international-relations': ['PRE_GS1', 'MAINS_GS2'],
  economy: ['PRE_GS1', 'MAINS_GS3'],
  'science-tech': ['PRE_GS1', 'MAINS_GS3'],
  'environment-ecology': ['PRE_GS1', 'MAINS_GS3'],
  'internal-security': ['PRE_GS1', 'MAINS_GS3'],
  'disaster-management': ['PRE_GS1', 'MAINS_GS3'],
  ethics: ['MAINS_GS4'],
  csat: ['PRE_CSAT'],
  essay: ['MAINS_ESSAY'],
};

/**
 * One-time seed steps for databases created before a decision existed. Each
 * step runs once (tracked in AppSetting "seed.steps") and never overwrites a
 * later change you made.
 */
async function runSeedSteps(prisma: PrismaClient) {
  const key = 'seed.steps';
  const row = await prisma.appSetting.findUnique({ where: { key } });
  const done = new Set<string>(Array.isArray(row?.value) ? (row!.value as string[]) : []);
  const mark = async (step: string) => {
    done.add(step);
    await prisma.appSetting.upsert({ where: { key }, update: { value: [...done] }, create: { key, value: [...done] } });
  };

  if (!done.has('checklist-v2')) {
    const tpl = await prisma.checklistTemplate.findUnique({ where: { name: 'Default topic checklist' }, include: { items: true } });
    if (tpl) {
      for (const d of DEFAULT_CHECKLIST) {
        const item = tpl.items.find((i) => i.label === d.label);
        if (item) await prisma.checklistTemplateItem.update({ where: { id: item.id }, data: { mandatory: d.mandatory, appliesTo: d.appliesTo } });
      }
    }
    await mark('checklist-v2');
  }

  if (!done.has('mapping-v1')) {
    const papers = await prisma.paper.findMany({ where: { stage: { cycle: { isActive: true } } } });
    const paperId = new Map(papers.map((p) => [p.code, p.id]));
    for (const [subjectKey, codes] of Object.entries(SUBJECT_PAPERS)) {
      const subject = await prisma.subject.findUnique({ where: { key: subjectKey }, include: { paperLinks: true } });
      if (!subject || subject.paperLinks.length) continue;
      for (const c of codes) {
        const pid = paperId.get(c);
        if (pid) await prisma.subjectPaperLink.create({ data: { subjectId: subject.id, paperId: pid } });
      }
    }
    await mark('mapping-v1');
  }
}

/** History Optional Paper I/II nodes map to Optional Paper I/II (D-012). Safe to call repeatedly. */
export async function ensureOptionalPaperLinks(prisma: PrismaClient) {
  const subject = await prisma.subject.findUnique({ where: { key: 'history-optional' } });
  if (!subject) return;
  const papers = await prisma.paper.findMany({ where: { code: { in: ['MAINS_OPT1', 'MAINS_OPT2'] }, stage: { cycle: { isActive: true } } } });
  const byCode = new Map(papers.map((p) => [p.code, p.id]));
  for (const [title, code] of [['Paper I', 'MAINS_OPT1'], ['Paper II', 'MAINS_OPT2']] as const) {
    const node = await prisma.syllabusNode.findFirst({ where: { subjectId: subject.id, parentId: null, title, deletedAt: null }, include: { stageLinks: true } });
    const pid = byCode.get(code);
    if (node && pid && node.stageLinks.length === 0) await prisma.topicStageLink.create({ data: { nodeId: node.id, paperId: pid } });
  }
}

const asDate = (d: string | null) => (d ? new Date(`${d}T00:00:00Z`) : null);

export async function seedStructure(prisma: PrismaClient): Promise<void> {
  await prisma.$transaction(async (tx) => {
    if ((await tx.profile.count()) === 0) {
      await tx.profile.create({ data: {} });
    }

    let cycle = await tx.examCycle.findUnique({ where: { name: CYCLE_NAME } });
    if (!cycle) {
      const anyActive = await tx.examCycle.count({ where: { isActive: true } });
      cycle = await tx.examCycle.create({ data: { name: CYCLE_NAME, isActive: anyActive === 0 } });
    }

    for (const s of STAGES) {
      let stage = await tx.examStage.findUnique({ where: { cycleId_kind: { cycleId: cycle.id, kind: s.kind } } });
      if (!stage) {
        stage = await tx.examStage.create({
          data: { cycleId: cycle.id, kind: s.kind, startDate: asDate(s.startDate), endDate: asDate(s.endDate) },
        });
      }
      const papers = s.kind === 'INTERVIEW' ? [] : PAPERS[s.kind];
      for (const [i, p] of papers.entries()) {
        await tx.paper.upsert({
          where: { stageId_code: { stageId: stage.id, code: p.code } },
          update: {},
          create: { stageId: stage.id, code: p.code, name: p.name, maxMarks: p.maxMarks, isQualifying: p.isQualifying ?? false, sortOrder: i, isSystem: true },
        });
      }
    }

    for (const [i, s] of SUBJECTS.entries()) {
      await tx.subject.upsert({
        where: { key: s.key },
        update: {},
        create: { key: s.key, name: s.name, isOptional: s.isOptional ?? false, sortOrder: i, isSystem: true },
      });
    }

    const existing = await tx.checklistTemplate.findUnique({ where: { name: 'Default topic checklist' } });
    if (!existing) {
      await tx.checklistTemplate.create({
        data: {
          name: 'Default topic checklist',
          isDefault: true,
          isSystem: true,
          items: { create: DEFAULT_CHECKLIST.map((it, i) => ({ ...it, sortOrder: i })) },
        },
      });
    }

    // Default revision intervals (D-064); only when no set exists yet.
    if ((await tx.intervalSet.count()) === 0) {
      await tx.intervalSet.create({ data: { name: 'Standard', steps: [1, 3, 7, 15, 30, 60], isDefault: true } });
    }

    // UPSC marking schemes (D-076) and question-type presets (D-081); never overwrite edits.
    for (const m of [UPSC_GS1, UPSC_CSAT]) {
      if (!(await tx.markingScheme.findUnique({ where: { name: m.name } }))) {
        await tx.markingScheme.create({ data: { name: m.name, plus: m.plus, minus: m.minus, blank: m.blank, questionCount: m.questionCount, maxMarks: m.maxMarks, qualifyingPercent: m.qualifyingPercent, isSystem: true } });
      }
    }
    if ((await tx.questionType.count()) === 0) {
      await tx.questionType.createMany({ data: QUESTION_TYPE_PRESETS.map((name, i) => ({ name, isSystem: true, sortOrder: i })) });
    }
    if ((await tx.directive.count()) === 0) {
      await tx.directive.createMany({ data: DIRECTIVE_PRESETS.map((name, i) => ({ name, isSystem: true, sortOrder: i })) });
    }
    if ((await tx.dafSection.count()) === 0) {
      await tx.dafSection.createMany({ data: DAF_SECTION_PRESETS.map((name, i) => ({ name, isSystem: true, sortOrder: i })) });
    }
  });
  await runSeedSteps(prisma);
  await ensureOptionalPaperLinks(prisma);
}
