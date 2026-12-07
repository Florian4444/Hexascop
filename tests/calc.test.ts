import { describe, expect, it } from 'vitest';
import { calcCommune, calcDepartement, capaciteAchat, SEUIL_T12_M2, unitesConsommation, type Params } from '../src/calc';
import { impotMensuel, impotMensuelFoyer } from '../src/impot';
import { aidesLogement } from '../src/aides-logement';
import type { Communes, Departement, Meta } from '../src/data';

// Jeu d'essai synthétique (valeurs arbitraires, pas des données réelles).
const meta = { panier: { zones: { province: { ecart_pct: 0 }, paris: { ecart_pct: 5 } } } } as unknown as Meta;
const dep = {
  code: '99', salaire: 2100, loyer: { app: 12, app12: 14, app3: 11, mai: 10 },
  carburant: { gazole: 1.7, e10: null, sp95: 1.9 }, zones: { province: 0.5, paris: 0.5 },
} as unknown as Departement;
const communes = {
  zones: ['province', 'paris'], code: ['99001', '99002'], dep: ['99', '99'], z: [0, 1], za: [3, 1],
  la12: [15, null], la3: [12, 13], lm: [10, 11], sal: [2400, null], salx: [null, 2200],
} as unknown as Communes;
const P: Params = { menage: 'seul', enfants: 0, salaire: 2500, salaire2: 2000, salaireMode: 'perso', logement: 'app', surface: 40, km: 0, jours: 18, carburant: 'gazole', conso: 6.5, panierBase: 1000, impot: true, aides: false, apport: 0, duree: 25 };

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

describe('ménage', () => {
  it('compte les unités de consommation de l’Insee', () => {
    expect(unitesConsommation({ menage: 'seul', enfants: 0 })).toBe(1);
    expect(unitesConsommation({ menage: 'couple', enfants: 0 })).toBe(1.5);
    expect(unitesConsommation({ menage: 'couple', enfants: 2 })).toBeCloseTo(2.1, 9);
    expect(unitesConsommation({ menage: 'seul', enfants: 1 })).toBeCloseTo(1.3, 9);
  });
  it('additionne les deux salaires d’un couple et calcule l’impôt du foyer', () => {
    const p = { ...P, menage: 'couple' as const, enfants: 2 };
    const d = calcCommune(0, communes, dep, meta, p);
    expect(d.salaire).toBe(4500);
    expect(d.salaires).toEqual([2500, 2000]);
    expect(d.impot).toBeCloseTo(impotMensuelFoyer([2500, 2000], { couple: true, enfants: 2 }), 9);
    expect(d.panier).toBeCloseTo(1000 * 2.1, 9);
    expect(d.rav).toBeCloseTo(4500 - d.impot! - 600 - 2100, 9);
  });
  it('compte un conjoint sans revenu', () => {
    const d = calcCommune(0, communes, dep, meta, { ...P, menage: 'couple', salaire2: 0 });
    expect(d.salaires).toEqual([2500]);
    expect(d.salaire).toBe(2500);
  });
  it('en mode local, chaque adulte qui travaille perçoit le salaire moyen local', () => {
    const d = calcCommune(0, communes, dep, meta, { ...P, menage: 'couple', salaireMode: 'local' });
    expect(d.salaires).toEqual([2400, 2400]);
    expect(calcCommune(0, communes, dep, meta, { ...P, menage: 'couple', salaireMode: 'local', salaire2: 0 }).salaires).toEqual([2400]);
  });
  it('ignore le salaire du conjoint pour une personne seule', () => {
    expect(calcCommune(0, communes, dep, meta, P).salaire).toBe(2500);
  });
});

describe('capacité d’achat (HCSF)', () => {
  const credit = { taux: 3.6, mois: '2026-10', serie: [], taux_effort_max: 0.35, duree_max_ans: 25 } as NonNullable<Meta['credit']>;
  it('emprunte avec une mensualité de 35 % des revenus nets', () => {
    const c = capaciteAchat(3000, { apport: 0, duree: 25 }, credit)!;
    expect(c.mensualite).toBe(1050);
    // Formule des mensualités constantes : M = K × r / (1 − (1 + r)^−n)
    const r = 0.036 / 12;
    expect((c.emprunt * r) / (1 - (1 + r) ** -300)).toBeCloseTo(1050, 6);
    expect(c.emprunt).toBeGreaterThan(207_000);
    expect(c.emprunt).toBeLessThan(208_000);
  });
  it('ajoute l’apport et plafonne la durée à 25 ans', () => {
    const c = capaciteAchat(3000, { apport: 20_000, duree: 30 }, credit)!;
    expect(c.duree).toBe(25);
    expect(c.budget - c.emprunt).toBe(20_000);
  });
  it('est indisponible sans taux ou sans revenus', () => {
    expect(capaciteAchat(3000, { apport: 0, duree: 25 }, undefined)).toBeNull();
    expect(capaciteAchat(null, { apport: 0, duree: 25 }, credit)).toBeNull();
  });
});

describe('aides au logement dans le reste à vivre', () => {
  const A: Params = { ...P, aides: true, salaire: 1000 };
  it('ajoute l’aide estimée selon la zone de la commune', () => {
    const d = calcCommune(0, communes, dep, meta, A);
    const attendu = aidesLogement({ couple: false, enfants: 0, salaires: [1000], loyer: 600, zone: 3, dom: false }).montant;
    expect(attendu).toBeGreaterThan(0);
    expect(d.aides).toBe(attendu);
    expect(d.zoneApl).toBe(3);
    expect(d.rav).toBeCloseTo(1000 - d.impot! - 600 + attendu - 1000, 9);
  });
  it('vaut 0 et ne change rien quand le réglage est désactivé', () => {
    const d = calcCommune(0, communes, dep, meta, { ...A, aides: false });
    expect(d.aides).toBe(0);
    expect(d.rav).toBeCloseTo(1000 - d.impot! - 600 - 1000, 9);
  });
  it('rend le reste à vivre indisponible sans zone connue, sans l’estimer', () => {
    const sans = { ...communes, za: [null, null] } as unknown as Communes;
    const d = calcCommune(0, sans, dep, meta, A);
    expect(d.rav).toBeNull();
    expect(d.manque).toEqual(['aides']);
    expect(d.aidesRaison).toMatch(/zone/);
  });
  it('commune à cheval sur deux zones : montant retenu seulement s’il est le même dans chacune', () => {
    const mixte = { ...communes, za: [13, 13] } as unknown as Communes;
    const d = calcCommune(0, mixte, dep, meta, A);
    expect(d.aides).toBeNull();
    expect(d.aidesRaison).toMatch(/zones 1 et 3/);
    const riche = calcCommune(0, mixte, dep, meta, { ...A, salaire: 5000 });
    expect(riche.aides).toBe(0);
    expect(riche.zonesApl).toEqual([1, 3]);
    expect(riche.rav).not.toBeNull();
  });
  it('n’estime pas l’aide à Mayotte', () => {
    const may = { ...communes, dep: ['976', '976'] } as unknown as Communes;
    const d = calcCommune(0, may, { ...dep, code: '976' } as Departement, meta, A);
    expect(d.aides).toBeNull();
    expect(d.rav).toBeNull();
  });
  it('pondère les zones d’un département par leur population', () => {
    const d = calcDepartement({ ...dep, zonesApl: { 1: 0.25, 3: 0.75 } } as Departement, meta, A);
    const m = { couple: false, enfants: 0, salaires: [1000], loyer: 12 * 40, dom: false };
    expect(d.aides).toBeCloseTo(0.25 * aidesLogement({ ...m, zone: 1 }).montant + 0.75 * aidesLogement({ ...m, zone: 3 }).montant, 9);
  });
});
