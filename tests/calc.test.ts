import { describe, expect, it } from 'vitest';
import { calcCommune, calcDepartement, SEUIL_T12_M2, type Params } from '../src/calc';
import { impotMensuel } from '../src/impot';
import type { Communes, Departement, Meta } from '../src/data';

// Jeu d'essai synthétique (valeurs arbitraires, pas des données réelles).
const meta = { panier: { zones: { province: { ecart_pct: 0 }, paris: { ecart_pct: 5 } } } } as unknown as Meta;
const dep = {
  code: '99', salaire: 2100, loyer: { app: 12, app12: 14, app3: 11, mai: 10 },
  carburant: { gazole: 1.7, e10: null, sp95: 1.9 }, zones: { province: 0.5, paris: 0.5 },
} as unknown as Departement;
const communes = {
  zones: ['province', 'paris'], code: ['99001', '99002'], dep: ['99', '99'], z: [0, 1],
  la12: [15, null], la3: [12, 13], lm: [10, 11], sal: [2400, null], salx: [null, 2200],
} as unknown as Communes;
const P: Params = { salaire: 2500, salaireMode: 'perso', logement: 'app', surface: 40, km: 0, carburant: 'gazole', conso: 6.5, panierBase: 1000, impot: true };

describe('reste à vivre d’une commune', () => {
  it('retranche impôt, loyer, carburant et dépenses courantes', () => {
    const d = calcCommune(0, communes, dep, meta, { ...P, km: 500 });
    const impot = impotMensuel(2500);
    expect(d.loyer).toBe(15 * 40);
    expect(d.carbu).toBeCloseTo((500 * 6.5 * 1.7) / 100, 9);
    expect(d.panier).toBe(1000);
    expect(d.impot).toBeCloseTo(impot, 9);
    expect(d.rav).toBeCloseTo(2500 - impot - 600 - d.carbu! - 1000, 9);
  });
  it('ne déduit pas l’impôt quand l’option est désactivée', () => {
    const d = calcCommune(0, communes, dep, meta, { ...P, impot: false });
    expect(d.impot).toBe(0);
    expect(d.rav).toBe(2500 - 600 - 1000);
  });
  it('choisit l’indicateur de loyer selon la surface et le type', () => {
    expect(calcCommune(0, communes, dep, meta, { ...P, surface: SEUIL_T12_M2 - 1 }).indicateur).toBe('app12');
    expect(calcCommune(0, communes, dep, meta, { ...P, surface: SEUIL_T12_M2 }).indicateur).toBe('app3');
    expect(calcCommune(0, communes, dep, meta, { ...P, logement: 'mai' }).loyerM2).toBe(10);
  });
  it('ajuste les dépenses courantes selon la zone de prix', () => {
    expect(calcCommune(1, communes, dep, meta, { ...P, surface: 60 }).panier).toBeCloseTo(1050, 9);
  });
  it('rend un reste à vivre indisponible si une donnée manque, sans l’estimer', () => {
    const d = calcCommune(1, communes, dep, meta, P); // pas de loyer T1-T2
    expect(d.rav).toBeNull();
    expect(d.manque).toEqual(['loyer']);
  });
  it('affiche le SP95 sous son nom quand l’E10 manque', () => {
    const d = calcCommune(0, communes, dep, meta, { ...P, km: 100, carburant: 'e10' });
    expect(d.carbuPrix).toBe(1.9);
    expect(d.carbuLibelle).toContain('SP95');
  });
  it('salaire local : commune, puis intercommunalité, puis département', () => {
    const L = { ...P, salaireMode: 'local' as const, surface: 60 };
    expect(calcCommune(0, communes, dep, meta, L)).toMatchObject({ salaire: 2400, salaireSource: 'commune' });
    expect(calcCommune(1, communes, dep, meta, L)).toMatchObject({ salaire: 2200, salaireSource: 'epci' });
    const sans = { ...communes, salx: [null, null] } as unknown as Communes;
    expect(calcCommune(1, sans, dep, meta, L)).toMatchObject({ salaire: 2100, salaireSource: 'departement' });
  });
});

describe('reste à vivre d’un département', () => {
  it('pondère le coefficient de prix par la population des zones', () => {
    expect(calcDepartement(dep, meta, P).panier).toBeCloseTo(1000 * (0.5 * 1 + 0.5 * 1.05), 9);
  });
});
