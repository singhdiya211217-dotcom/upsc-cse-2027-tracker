/**
 * Phase 2B against a real embedded Postgres: seed steps (D-012, D-044),
 * tree editing keeps progress, inherited mapping (D-043), checklist-driven
 * completion (D-044/D-045), equal-leaf weights (D-046), linked topics counted
 * once (D-047), overrides need a reason, and drill-down numbers add up.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bootApp, shutdownApp, type AppContext } from '../src/app.js';
import { resolvePaths } from '../src/config.js';
import { appRouter } from '../src/router.js';

const root = mkdtempSync(join(tmpdir(), 'upsc-editor-'));
process.env.UPSC_BACKUP_DIR = join(root, 'backups');
const paths = resolvePaths(join(root, 'data'));
let app: AppContext;
const api = () => appRouter.createCaller({ app }).editor;

beforeAll(async () => {
  app = await bootApp(paths);
});
afterAll(async () => {
  if (app) await shutdownApp(app);
  rmSync(root, { recursive: true, force: true });
});

const ids = {} as Record<'fr' | 'dpsp' | 'art14' | 'art19' | 'dp1' | 'opt', string>;
const tickAll = async (nodeId: string, labels: string[]) => {
  const t = await api().topic({ id: nodeId });
  for (const l of labels) {
    const item = t.checklist.find((c) => c.label === l)!;
    await api().tick({ nodeId, itemId: item.id, done: true });
  }
};
const CORE = ['Read standard book', 'Make notes', 'Understand concept', 'Complete PYQs'];
const pct = (m: { kind: string; value?: number }) => (m.kind === 'value' ? Math.round(m.value! * 100) / 100 : null);

describe('seed steps', () => {
  it('maps subjects to papers by default (D-012)', async () => {
    const o = await api().overview();
    const pol = o.subjects.find((s) => s.key === 'polity')!;
    expect(pol.papers.sort()).toEqual(['MAINS_GS2', 'PRE_GS1']);
    expect(o.subjects.find((s) => s.key === 'ethics')!.papers).toEqual(['MAINS_GS4']);
    expect(o.subjects.find((s) => s.key === 'history-optional')!.papers).toEqual([]);
  });

  it('uses your mandatory and stage rules for the checklist (D-044, D-045)', async () => {
    const items = await api().checklistTemplate();
    const by = Object.fromEntries(items.map((i) => [i.label, i]));
    for (const l of CORE) expect(by[l]).toMatchObject({ mandatory: true, appliesTo: 'ALL' });
    expect(by['Complete MCQ practice']).toMatchObject({ mandatory: true, appliesTo: 'PRELIMS' });
    expect(by['Write a Mains answer']).toMatchObject({ mandatory: true, appliesTo: 'MAINS' });
    expect(by['Read coaching notes']!.mandatory).toBe(false);
  });

  it('empty syllabus reports no data, not 0 %', async () => {
    expect((await api().overview()).overall.completion.kind).toBe('no-data');
  });
});

describe('tree editing', () => {
  it('creates, orders and moves topics', async () => {
    ids.fr = (await api().create({ subjectKey: 'polity', parentId: null, title: 'Fundamental Rights' })).id;
    ids.dpsp = (await api().create({ subjectKey: 'polity', parentId: null, title: 'DPSP' })).id;
    ids.art14 = (await api().create({ subjectKey: 'polity', parentId: ids.fr, title: 'Article 14' })).id;
    ids.art19 = (await api().create({ subjectKey: 'polity', parentId: ids.fr, title: 'Article 19' })).id;
    ids.dp1 = (await api().create({ subjectKey: 'polity', parentId: ids.dpsp, title: 'Gandhian principles' })).id;
    await api().move({ id: ids.art19, parentId: ids.fr, index: 0 });
    let tree = await api().subjectTree({ subjectKey: 'polity' });
    expect(tree.nodes.filter((n) => n.parentId === ids.fr).map((n) => n.title)).toEqual(['Article 19', 'Article 14']);
    expect(tree.nodes.find((n) => n.id === ids.art14)!.kind).toBe('TOPIC');
    await expect(api().move({ id: ids.fr, parentId: ids.art14, index: 0 })).rejects.toThrow(/inside itself/);
    // Move a topic to top level: kind follows depth.
    await api().move({ id: ids.art14, parentId: null, index: 5 });
    tree = await api().subjectTree({ subjectKey: 'polity' });
    expect(tree.nodes.find((n) => n.id === ids.art14)!.kind).toBe('CHAPTER');
    await api().move({ id: ids.art14, parentId: ids.fr, index: 1 });
  });

  it('renaming an imported title keeps the original; edits are audited', async () => {
    await api().update({ id: ids.dp1, title: 'Gandhian Principles (Art. 40, 43, 46, 47, 48)', priority: 'HIGH', difficulty: 2 });
    const t = await api().topic({ id: ids.dp1 });
    expect(t.title).toMatch(/Art\. 40/);
    expect(t.priority).toBe('HIGH');
    const audit = await appRouter.createCaller({ app }).audit.recent({ limit: 5 });
    expect(audit.some((a) => a.action === 'node-update')).toBe(true);
  });

  it('delete is recoverable and keeps progress', async () => {
    await tickAll(ids.dp1, ['Read standard book']);
    await api().delete({ id: ids.dpsp });
    expect((await api().trash()).map((x) => x.title)).toContain('DPSP');
    expect((await api().subjectTree({ subjectKey: 'polity' })).nodes.find((n) => n.id === ids.dp1)).toBeUndefined();
    await api().restore({ id: ids.dpsp });
    const t = await api().topic({ id: ids.dp1 });
    expect(t.checklist.find((c) => c.label === 'Read standard book')!.done).toBe(true);
  });
});

describe('mapping and completion', () => {
  it('inherits subject papers and honours exclude/add overrides (D-043)', async () => {
    let t = await api().topic({ id: ids.art14 });
    expect(t.papers.filter((p) => p.effective).map((p) => p.code).sort()).toEqual(['MAINS_GS2', 'PRE_GS1']);
    expect(t.papers.find((p) => p.code === 'PRE_GS1')!.origin).toBe('subject');
    await api().setNodePaper({ id: ids.fr, paper: 'PRE_GS1', mode: 'exclude' });
    t = await api().topic({ id: ids.art14 });
    expect(t.papers.filter((p) => p.effective).map((p) => p.code)).toEqual(['MAINS_GS2']);
    expect(t.checklist.find((c) => c.label === 'Complete MCQ practice')!.applies).toBe(false);
    await api().setNodePaper({ id: ids.art14, paper: 'MAINS_ESSAY', mode: 'add' });
    t = await api().topic({ id: ids.art14 });
    expect(t.papers.find((p) => p.code === 'MAINS_ESSAY')).toMatchObject({ effective: true, override: 'add', origin: 'here' });
    await api().setNodePaper({ id: ids.fr, paper: 'PRE_GS1', mode: 'inherit' });
  });

  it('a topic completes only when every applicable mandatory item is ticked', async () => {
    await tickAll(ids.art14, CORE);
    let t = await api().topic({ id: ids.art14 });
    expect(t.completion!.complete).toBe(false); // MCQ (Prelims) and Mains answer still open
    expect(t.status).toBe('IN_PROGRESS');
    await tickAll(ids.art14, ['Complete MCQ practice', 'Write a Mains answer']);
    t = await api().topic({ id: ids.art14 });
    expect(t.completion!.complete).toBe(true);
    expect(t.status).toBe('COMPLETED');
    expect(t.firstStudiedAt).toBeTruthy();
  });

  it('every leaf counts equally by default; numbers add up in the drill-down (D-046)', async () => {
    const o = await api().overview();
    const pol = o.subjects.find((s) => s.key === 'polity')!;
    expect(pol.leafCount).toBe(3); // Article 19, Article 14, Gandhian principles
    expect(pct(pol.completion)).toBeCloseTo(33.33, 1);
    const d = await api().coverage({ subjectKey: 'polity' });
    expect(d.rows.reduce((a, r) => a + r.sharePct, 0)).toBeCloseTo(100, 6);
    expect(d.rows.filter((r) => r.complete).map((r) => r.title)).toEqual(['Article 14']);
    const tree = await api().subjectTree({ subjectKey: 'polity' });
    expect(tree.nodes.find((n) => n.id === ids.fr)!.completion).toBeCloseTo(50);
  });

  it('custom weights change the result and can be reset', async () => {
    await api().setWeight({ target: 'node', id: ids.fr, weight: 3 });
    await api().setWeight({ target: 'node', id: ids.dpsp, weight: 1 });
    // FR has 3/4 of polity; Article 14 is 1 of 2 leaves in FR → 37.5 %
    expect(pct((await api().overview()).subjects.find((s) => s.key === 'polity')!.completion)).toBeCloseTo(37.5, 1);
    await api().setWeight({ target: 'node', id: ids.fr, weight: null });
    await api().setWeight({ target: 'node', id: ids.dpsp, weight: null });
    expect(pct((await api().overview()).subjects.find((s) => s.key === 'polity')!.completion)).toBeCloseTo(33.33, 1);
  });

  it('stage and paper coverage only include mapped topics', async () => {
    const o = await api().overview();
    expect(o.stages.PRELIMS.leafCount).toBe(3);
    expect(o.papers.find((p) => p.code === 'MAINS_ESSAY')!.leafCount).toBe(1);
    expect(pct(o.papers.find((p) => p.code === 'MAINS_ESSAY')!.completion)).toBe(100);
  });

  it('manual override needs a reason and is labelled', async () => {
    await expect(api().setOverride({ nodeId: ids.art19, complete: true, reason: null })).rejects.toThrow(/reason/);
    await api().setOverride({ nodeId: ids.art19, complete: true, reason: 'Covered in coaching test series' });
    const t = await api().topic({ id: ids.art19 });
    expect(t.completion).toMatchObject({ complete: true, basis: 'override' });
    expect(t.overrideReason).toBe('Covered in coaching test series');
    await api().setOverride({ nodeId: ids.art19, complete: null, reason: null });
    expect((await api().topic({ id: ids.art19 })).completion!.complete).toBe(false);
  });

  it('manual status shows on top of the derived one', async () => {
    await api().setManualStatus({ nodeId: ids.art14, status: 'NEEDS_REVISION' });
    expect((await api().topic({ id: ids.art14 })).status).toBe('NEEDS_REVISION');
    expect((await api().topic({ id: ids.art14 })).completion!.complete).toBe(true);
    await api().setManualStatus({ nodeId: ids.art14, status: null });
  });

  it('template changes apply to every topic; per-topic items and hiding work', async () => {
    const items = await api().checklistTemplate();
    const coaching = items.find((i) => i.label === 'Read coaching notes')!;
    await api().upsertTemplateItem({ id: coaching.id, label: coaching.label, mandatory: true, appliesTo: 'ALL' });
    expect((await api().topic({ id: ids.art14 })).completion!.complete).toBe(false);
    await api().setTopicItemHidden({ nodeId: ids.art14, itemId: coaching.id, hidden: true });
    expect((await api().topic({ id: ids.art14 })).completion!.complete).toBe(true);
    await api().upsertTemplateItem({ id: coaching.id, label: coaching.label, mandatory: false, appliesTo: 'ALL' });
    const added = await api().addTopicItem({ nodeId: ids.art19, label: 'Read Laxmikanth ch. 7', mandatory: false, appliesTo: 'ALL' });
    expect((await api().topic({ id: ids.art19 })).checklist.some((c) => c.id === added.id && c.custom)).toBe(true);
  });
});

describe('linked topics (D-047)', () => {
  it('count once overall and are complete when either is complete', async () => {
    ids.opt = (await api().create({ subjectKey: 'history-optional', parentId: null, title: 'Constitutional developments' })).id;
    const before = (await api().overview()).overall.leafCount;
    await api().link({ ids: [ids.art19, ids.opt] });
    const o = await api().overview();
    expect(o.overall.leafCount).toBe(before - 1);
    expect(o.subjects.find((s) => s.key === 'history-optional')!.leafCount).toBe(1); // still counted in its own subject
    await tickAll(ids.opt, CORE); // Optional topic is unmapped → only core items apply
    expect((await api().topic({ id: ids.opt })).completion!.complete).toBe(true);
    const d = await api().coverage({});
    const rep = d.rows.find((r) => r.title === 'Article 19')!;
    expect(rep.complete).toBe(true);
    expect(rep.linked).toEqual(['Constitutional developments']);
    expect((await api().topic({ id: ids.art19 })).completion!.complete).toBe(false); // separate progress
    await api().unlink({ id: ids.opt });
    expect((await api().overview()).overall.leafCount).toBe(before);
  });
});
