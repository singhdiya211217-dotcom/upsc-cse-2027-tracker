/**
 * Topic completion (DECISIONS D-044, D-045). Pure functions — no database.
 *
 * A leaf topic is complete when every applicable MANDATORY checklist item is
 * done, or when an audited manual override says so. Study time never completes
 * a topic. Items scoped to a stage apply only if the topic maps to that stage.
 */
export type ItemScope = 'ALL' | 'PRELIMS' | 'MAINS';
export type Stage = 'PRELIMS' | 'MAINS';

export interface ChecklistEntry {
  mandatory: boolean;
  appliesTo: ItemScope;
  done: boolean;
}

export type DerivedStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';
export type ManualStatus = 'NEEDS_REVISION' | 'WEAK' | 'ON_HOLD';

export interface TopicCompletion {
  /** Binary completion used by the primary coverage metric */
  complete: boolean;
  /** Why: checklist, override, or no mandatory items apply */
  basis: 'checklist' | 'override' | 'no-mandatory-items';
  /** mandatory done / mandatory applicable (all items when none are mandatory); null when no items apply */
  fraction: number | null;
  applicable: number;
  done: number;
  mandatoryApplicable: number;
  mandatoryDone: number;
  derivedStatus: DerivedStatus;
}

export function applies(entry: Pick<ChecklistEntry, 'appliesTo'>, stages: ReadonlySet<Stage>): boolean {
  return entry.appliesTo === 'ALL' || stages.has(entry.appliesTo);
}

export function topicCompletion(entries: ChecklistEntry[], stages: ReadonlySet<Stage>, manualComplete: boolean | null): TopicCompletion {
  const app = entries.filter((e) => applies(e, stages));
  const done = app.filter((e) => e.done).length;
  const mand = app.filter((e) => e.mandatory);
  const mandDone = mand.filter((e) => e.done).length;
  const fromChecklist = mand.length > 0 && mandDone === mand.length;
  const complete = manualComplete ?? fromChecklist;
  const basis = manualComplete !== null ? 'override' : mand.length === 0 ? 'no-mandatory-items' : 'checklist';
  const fraction = manualComplete ? 1 : mand.length ? mandDone / mand.length : app.length ? done / app.length : null;
  const derivedStatus: DerivedStatus = complete ? 'COMPLETED' : done > 0 ? 'IN_PROGRESS' : 'NOT_STARTED';
  return { complete, basis, fraction, applicable: app.length, done, mandatoryApplicable: mand.length, mandatoryDone: mandDone, derivedStatus };
}

/** Manual statuses (Needs revision / Weak / On hold) are shown on top of the derived one. */
export function displayStatus(derived: DerivedStatus, manual: ManualStatus | null): DerivedStatus | ManualStatus {
  return manual ?? derived;
}

/** Paper codes → stages. PRE_* is Prelims, MAINS_* is Mains. */
export function stagesOfPapers(paperCodes: Iterable<string>): Set<Stage> {
  const s = new Set<Stage>();
  for (const c of paperCodes) {
    if (c.startsWith('PRE_')) s.add('PRELIMS');
    else if (c.startsWith('MAINS_')) s.add('MAINS');
  }
  return s;
}
