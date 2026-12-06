import { describe, expect, it } from 'vitest';
import { centile } from '../src/rangs';
import { courbe } from '../src/fiche';

describe('position nationale', () => {
  const col = [10, 20, null, 30, 40];
  it('compte la part des communes dont la valeur est plus basse', () => {
    expect(centile(col, 10)).toBe(12.5); // égalité avec soi-même : moitié
    expect(centile(col, 40)).toBe(87.5);
    expect(centile(col, 25)).toBe(50);
  });
  it('compte les égalités pour moitié', () => {
    expect(centile([5, 5, 5, 5], 5)).toBe(50);
  });
  it('ne donne rien sans valeur', () => {
    expect(centile(col, null)).toBeNull();
    expect(centile([null, 3], 3)).toBeNull();
  });
});

describe('petite courbe des prix', () => {
  it('trace les années renseignées et ignore les trous', () => {
    const svg = courbe([[2021, 2000, 30], [2022, null, 4], [2023, 2200, 25]]);
    expect(svg).toContain('<path d="M3 23L93 3"/>');
    expect(svg).toMatch(/aria-label="Prix médian au m² : 2021 2.000 €, 2023 2.200 €"/);
  });
  it('ne trace rien avec moins de deux points', () => {
    expect(courbe([[2021, 2000, 30], [2022, null, 4]])).toBe('');
    expect(courbe(null)).toBe('');
  });
});
