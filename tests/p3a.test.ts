import { describe, expect, it } from 'vitest';
import { similaires, standardiser, km, MIN_COMMUNES } from '../src/similaires';
import { terciles, classeTercile, BIV } from '../src/scale';
import type { Communes } from '../src/data';

/** Communes fictives pour le test : toutes les caractéristiques connues sauf indication. */
function communes(lignes: Partial<Record<'pop' | 'rev' | 'cho' | 'ice' | 'prop' | 'rs' | 'apl' | 'gar' | 'evp' | 'jtc' | 'x' | 'y', number | null>>[]): Communes {
  const k = (c: string, def: number) => lignes.map((l) => ((l as any)[c] === undefined ? def : (l as any)[c]));
  return {
    code: lignes.map((_, i) => String(10000 + i)), nom: lignes.map((_, i) => `C${i}`), dep: lignes.map(() => '01'),
    pop: k('pop', 1000), rev: k('rev', 22000), cho: k('cho', 8), ice: k('ice', 80), prop: k('prop', 60), rs: k('rs', 5),
    apl: k('apl', 3), gar: k('gar', 5), evp: k('evp', 0.5), jtc: k('jtc', 5), x: k('x', 2), y: k('y', 46),
  } as unknown as Communes;
}

describe('communes similaires', () => {
  it('classe les voisines par ressemblance et exclut la commune elle-même', () => {
    const c = communes([
      { pop: 1000, rev: 20000 }, { pop: 1100, rev: 20500 }, { pop: 200000, rev: 30000, cho: 14 }, { pop: 900, rev: 19500, cho: 9 },
    ]);
    const v = similaires(c, 0)!;
    expect(v.map((x) => x.i)).toEqual([1, 3, 2]);
    expect(v.every((x) => x.i !== 0)).toBe(true);
  });
  it('renvoie null sans assez de caractéristiques connues', () => {
    const c = communes([{ rev: null, cho: null, ice: null, prop: null }, {}, { pop: 5000 }]);
    expect(similaires(c, 0)).toBeNull();
    // Voisine trop incomplète : écartée.
    const c2 = communes([{}, { rev: null, cho: null, ice: null, prop: null }, { pop: 3000 }]);
    expect(similaires(c2, 0)!.map((x) => x.i)).toEqual([2]);
    expect(MIN_COMMUNES).toBe(7);
  });
  it('limite la recherche à un rayon', () => {
    const c = communes([{ x: 2, y: 46 }, { x: 2.1, y: 46, pop: 50000 }, { x: 5, y: 46, pop: 1000 }]);
    expect(similaires(c, 0)!.map((x) => x.i)).toEqual([2, 1]);
    expect(similaires(c, 0, { rayon: 50 })!.map((x) => x.i)).toEqual([1]);
  });
  it('standardise chaque caractéristique (moyenne 0)', () => {
    const c = communes([{ rev: 10000 }, { rev: 20000 }, { rev: 30000 }]);
    const z = standardiser(c);
    expect(z[1] + z[11] + z[21]).toBeCloseTo(0, 5);
    expect(z[11]).toBeCloseTo(0, 5);
  });
  it('mesure les distances à vol d’oiseau', () => {
    expect(km(2.3522, 48.8566, 4.8357, 45.764)).toBeGreaterThan(385);
    expect(km(2.3522, 48.8566, 4.8357, 45.764)).toBeLessThan(395);
  });
});

describe('carte bivariée', () => {
  it('coupe en terciles arrondis au pas', () => {
    const v = Array.from({ length: 300 }, (_, i) => i * 10);
    expect(terciles(v, 100)).toEqual([1000, 2000]);
    expect(classeTercile(500, [1000, 2000])).toBe(0);
    expect(classeTercile(1000, [1000, 2000])).toBe(1);
    expect(classeTercile(2500, [1000, 2000])).toBe(2);
    expect(classeTercile(null, [1000, 2000])).toBe(-1);
  });
  it('garde les seuils exacts quand l’arrondi les confondrait', () => {
    const t = terciles([1, 1.1, 1.2, 1.3, 1.4, 1.5], 5)!;
    expect(t[0]).toBeLessThan(t[1]);
  });
  it('a neuf couleurs, de plus en plus foncées avec chaque indicateur', () => {
    expect(BIV).toHaveLength(9);
    const lum = (h: string) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16)).reduce((a, b) => a + b, 0);
    for (let a = 0; a < 3; a++) for (let b = 0; b < 2; b++) expect(lum(BIV[3 * a + b + 1])).toBeLessThan(lum(BIV[3 * a + b]));
    for (let a = 0; a < 2; a++) for (let b = 0; b < 3; b++) expect(lum(BIV[3 * (a + 1) + b])).toBeLessThan(lum(BIV[3 * a + b]));
  });
});
