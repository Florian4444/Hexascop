import { describe, it, expect } from 'vitest';
import { rangsExAequo } from '../src/classements';

describe('rangsExAequo', () => {
  it('donne le même rang aux valeurs identiques à l’affichage et saute les rangs suivants', () => {
    expect(rangsExAequo(['900 €', '850 €', '850 €', '800 €'])).toEqual([
      { rang: 1, exaequo: false }, { rang: 2, exaequo: true }, { rang: 2, exaequo: true }, { rang: 4, exaequo: false },
    ]);
  });
  it('gère une égalité en tête et en fin de liste', () => {
    expect(rangsExAequo(['1', '1', '2', '3', '3', '3'])).toEqual([
      { rang: 1, exaequo: true }, { rang: 1, exaequo: true }, { rang: 3, exaequo: false },
      { rang: 4, exaequo: true }, { rang: 4, exaequo: true }, { rang: 4, exaequo: true },
    ]);
  });
  it('sans égalité, les rangs suivent l’ordre', () => {
    expect(rangsExAequo(['c', 'b', 'a']).map((r) => r.rang)).toEqual([1, 2, 3]);
    expect(rangsExAequo([])).toEqual([]);
  });
});
