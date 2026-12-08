// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { QUESTIONS } from '../src/catalogue';
import { INDICATEURS } from '../src/indicateurs';

describe('catalogue des cartes', () => {
  it('présente chaque carte une seule fois, avec une phrase', () => {
    const ids = QUESTIONS.flatMap((q) => q.cartes.map(([id]) => id));
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort()).toEqual(Object.keys(INDICATEURS).sort());
    for (const q of QUESTIONS) for (const [, phrase] of q.cartes) expect(phrase).toMatch(/^[A-ZÀ-Ý].{20,}\.$/);
  });
});
