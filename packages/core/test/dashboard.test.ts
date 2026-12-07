import { describe, expect, it } from 'vitest';
import { examPhase, QUOTES, quoteAt } from '../src/dashboard';

describe('dashboard helpers', () => {
  it('shows every quote, with one of mine every fourth turn', () => {
    const loop = Array.from({ length: 40 }, (_, i) => quoteAt(i));
    expect(loop.filter((q) => q.by === 'Nishchay Chaudhary')).toHaveLength(10);
    expect(loop[3]!.by).toBe('Nishchay Chaudhary');
    for (const q of QUOTES) expect(loop).toContain(q);
  });

  it('names the phase after the next exam ahead', () => {
    const c = (p: number | null, m: number | null) => [{ kind: 'PRELIMS' as const, daysLeft: p }, { kind: 'MAINS' as const, daysLeft: m }];
    expect(examPhase(c(10, 100))).toBe('Prelims Focus');
    expect(examPhase(c(-1, 90))).toBe('Mains Focus');
    expect(examPhase(c(null, null))).toBeNull();
  });
});
