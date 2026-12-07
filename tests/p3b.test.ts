import { describe, expect, it } from 'vitest';
import { centiles, agreger, rangEtFourchette, scores, scoreCommune, lirePoids, poidsEnTexte, choisirPoids, poidsParDefaut, correlation, SEUIL_POIDS } from '../src/indices';
// @ts-expect-error module JavaScript des scripts de données
import { typologie, VARIABLES } from '../scripts/lib/typologie.js';
import type { Communes } from '../src/data';

describe('rangs centiles', () => {
  it('donne la part des communes qui font moins bien, ex aequo pour moitié', () => {
    const p = centiles([10, 20, 30, null, 20], 1);
    expect(Array.from(p).map((x) => (Number.isNaN(x) ? null : Math.round(x * 10) / 10))).toEqual([0, 50, 100, null, 50]);
    // Sens inversé : une valeur basse est meilleure.
    expect(centiles([10, 20, 30], -1)[0]).toBe(100);
  });
});

describe('agrégation', () => {
  it('moyenne pondérée sur les variables connues, seuil de 75 % du poids', () => {
    expect(agreger([80, 40, 60], [1, 1, 2]).score).toBe(60);
    const partiel = agreger([80, NaN, 60, 60], [1, 1, 1, 1]);
    expect(partiel.couverture).toBe(0.75);
    expect(partiel.score).toBeCloseTo(66.67, 1);
    expect(agreger([80, NaN, NaN], [1, 1, 1]).score).toBeNull();
    expect(SEUIL_POIDS).toBe(0.75);
  });
  it('moyenne géométrique : un mauvais rang n’est pas compensé', () => {
    const a = agreger([100, 1], [1, 1]).score!, g = agreger([100, 1], [1, 1], true).score!;
    expect(a).toBeCloseTo(50.5);
    expect(g).toBeCloseTo(10);
  });
  it('ignore une variable de poids nul', () => {
    expect(agreger([90, 10], [1, 0]).score).toBe(90);
  });
});

/** Communes fictives pour les indices (colonnes de l'indice « Dynamisme économique »). */
const communes = (eve: number[], cho: number[], ice: number[]) => ({
  code: eve.map((_, i) => String(10000 + i)), nom: eve.map((_, i) => `C${i}`), dep: eve.map(() => '01'), pop: eve.map(() => 1000), eve, cho, ice,
}) as unknown as Communes;

describe('scores et rangs', () => {
  it('classe et donne une fourchette qui contient le rang', () => {
    const c = communes([5, 1, -3, 2, 0], [5, 8, 15, 6, 10], [120, 90, 40, 100, 70]);
    const s = scores(c, 'idynamisme');
    expect(s[0]).toBe(100);
    expect(s[2]).toBe(0);
    const r = rangEtFourchette(c, 'idynamisme', 3, [0, 1, 2, 3, 4])!;
    expect(r.rang).toBe(2);
    expect(r.sur).toBe(5);
    expect(r.bas).toBeLessThanOrEqual(r.rang);
    expect(r.haut).toBeGreaterThanOrEqual(r.rang);
    expect(scoreCommune(c, 'idynamisme', 1).manquantes).toEqual([]);
  });
  it('suit les poids et les écrit dans l’adresse', () => {
    const c = communes([5, -5], [20, 2], [100, 100]);
    expect(scores(c, 'idynamisme')[0]).toBe(50);
    choisirPoids('idynamisme', 'cho', 0);
    expect(scores(c, 'idynamisme')[0]).toBe(75);
    expect(poidsEnTexte()).toBe('idynamisme.cho:0');
    poidsParDefaut();
    expect(poidsEnTexte()).toBe('');
    lirePoids('idynamisme.cho:2,inconnu.x:3,iclimat.rad:9');
    expect(poidsEnTexte()).toBe('idynamisme.cho:2');
    lirePoids(null);
  });
  it('corrélation de rang', () => {
    expect(correlation(Float32Array.from([1, 2, 3, NaN]), Float32Array.from([2, 4, 6, 1]))).toBeCloseTo(1);
  });
});

describe('typologie', () => {
  it('range chaque commune complète dans une famille, de façon reproductible', () => {
    const n = 400;
    const r = (i: number, k: number) => ((Math.sin(i * 12.9898 + k * 78.233) * 43758.5453) % 1 + 1) % 1;
    const cols = Object.fromEntries(VARIABLES.map((v: { id: string }, k: number) => [v.id, Array.from({ length: n }, (_, i) => (i % 2 ? 1000 : 100) * (1 + r(i, k)))]));
    cols.rev[0] = null; cols.cho[0] = null; cols.ice[0] = null; cols.prop[0] = null;
    const a = typologie(cols, { k: 4, essais: 2 }), b = typologie(cols, { k: 4, essais: 2 });
    expect(a.typ).toEqual(b.typ);
    expect(a.typ[0]).toBeNull();
    expect(a.typ.slice(1).every((x: number | null) => x != null && x >= 0 && x < 4)).toBe(true);
    expect(a.familles).toHaveLength(4);
    expect(new Set(a.familles.map((f: { nom: string }) => f.nom)).size).toBe(4);
  });
});
