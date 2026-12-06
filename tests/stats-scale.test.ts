import { describe, expect, it } from 'vitest';
import { medianePonderee } from '../src/stats';
import { BORNES, INDISPO_RGB, NEUTRE, SEQ, bornesQuantiles, couleurEcart, couleurSeq } from '../src/scale';

describe('médiane pondérée', () => {
  it('suit les poids', () => {
    expect(medianePonderee([10, 20, 30], [1, 1, 1])).toBe(20);
    expect(medianePonderee([10, 20, 30], [10, 1, 1])).toBe(10);
    expect(medianePonderee([10, 20, 30], [1, 1, 10])).toBe(30);
  });
  it('ignore les valeurs manquantes et les poids nuls', () => {
    expect(medianePonderee([Number.NaN, 20, 30], [100, 1, 2])).toBe(30);
    expect(medianePonderee([10, 20], [null, 0])).toBeNull();
  });
  it('accepte les valeurs négatives et les centimes', () => {
    expect(medianePonderee([-250.5, -10, 40], [1, 3, 1])).toBe(-10);
  });
});

describe('échelle divergente', () => {
  it('reste neutre sous le premier seuil', () => {
    expect(couleurEcart(BORNES[0] - 1)).toEqual(NEUTRE);
    expect(couleurEcart(-(BORNES[0] - 1))).toEqual(NEUTRE);
  });
  it('distingue « plus cher » et « moins cher »', () => {
    expect(couleurEcart(400)).not.toEqual(couleurEcart(-400));
  });
  it('signale la donnée indisponible', () => {
    expect(couleurEcart(null)).toEqual(INDISPO_RGB);
  });
});

describe('échelle séquentielle', () => {
  it('a 7 classes du clair au foncé', () => {
    expect(SEQ).toHaveLength(7);
    const lum = SEQ.map((h) => [1, 3, 5].reduce((s, k) => s + parseInt(h.slice(k, k + 2), 16), 0));
    for (let k = 1; k < lum.length; k++) expect(lum[k]).toBeLessThan(lum[k - 1]);
  });
  it('classe selon les seuils', () => {
    const b = [10, 20, 30, 40, 50, 60];
    expect(couleurSeq(5, b)).toEqual(couleurSeq(9.9, b));
    expect(couleurSeq(10, b)).not.toEqual(couleurSeq(9.9, b));
    expect(couleurSeq(1000, b)).toEqual(couleurSeq(60, b));
    expect(couleurSeq(null, b)).toEqual(INDISPO_RGB);
  });
  it('produit des seuils strictement croissants', () => {
    const v = Array.from({ length: 1000 }, (_, i) => i);
    const b = bornesQuantiles(v, 10);
    expect(b.length).toBe(6);
    for (let k = 1; k < b.length; k++) expect(b[k]).toBeGreaterThan(b[k - 1]);
    expect(bornesQuantiles([5, 5, 5, 5], 1)).toEqual([5]);
    expect(bornesQuantiles([], 1)).toEqual([]);
    // Beaucoup de zéros : pas de seuil à 0, la première classe les contient.
    expect(bornesQuantiles([0, 0, 0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9], 1)[0]).toBeGreaterThan(0);
  });
});
