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

// Master prompt §5 example checklist; mandatory flags are editable in Phase 2B.
const DEFAULT_CHECKLIST: { label: string; mandatory: boolean }[] = [
  { label: 'Read standard book', mandatory: true },
  { label: 'Read coaching notes', mandatory: false },
  { label: 'Make notes', mandatory: true },
  { label: 'Understand concept', mandatory: true },
  { label: 'Complete PYQs', mandatory: true },
  { label: 'Complete MCQ practice', mandatory: false },
  { label: 'Write a Mains answer', mandatory: false },
  { label: 'Complete first revision', mandatory: false },
];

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
  });
}
