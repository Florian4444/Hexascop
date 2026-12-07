import { describe, expect, it } from 'vitest';
import { aidesLogement, BAREME, raisonSansAides, ressourcesAides, type Bareme } from '../src/aides-logement';
import { netImposable } from '../src/impot';

// Paramètres en vigueur en janvier 2021 (OpenFisca-France, mêmes chemins que le barème 2026).
const BAREME_2021: Bareme = {
  ...BAREME,
  plafonds: { 1: [296.82, 357.99, 404.6, 58.7], 2: [258.69, 316.64, 356.3, 51.86], 3: [242.46, 293.92, 329.56, 47.23] },
  charges: { metropole: [53.99, 12.24], dom: BAREME.charges.dom },
  p0: { taux: 0.085, forfait: 35.24 },
  r0: [4588, 6572, 7839, 8015, 8322, 8631, 8938, 9246, 305],
};

// Cas de la réforme de janvier 2021 (tests d'OpenFisca-France, tolérance relative de 1 %), ressources annuelles données.
describe('cas de référence de janvier 2021', () => {
  const cas: [string, Parameters<typeof aidesLogement>[0], number, number][] = [
    ['personne seule sans ressources, zone 3', { couple: false, enfants: 0, salaires: [], loyer: 306, zone: 3, dom: false }, 0, 254.27],
    ['personne seule, zone 3, loyer au-delà du seuil de dégressivité', { couple: false, enfants: 0, salaires: [], loyer: 608, zone: 3, dom: false }, 6900, 181.39],
    ['couple avec deux enfants, zone 3', { couple: true, enfants: 2, salaires: [], loyer: 579.5, zone: 3, dom: false }, 21600, 53],
    ['personne seule, petit loyer, zone 3', { couple: false, enfants: 0, salaires: [], loyer: 214.38, zone: 3, dom: false }, 5000, 213],
  ];
  for (const [nom, m, r, attendu] of cas) {
    it(nom, () => {
      const a = aidesLogement(m, BAREME_2021, r);
      expect(Math.abs(a.montant - attendu) / attendu).toBeLessThan(0.01);
    });
  }
  it('applique la dégressivité quand le loyer dépasse 2,5 fois le plafond en zone 3', () => {
    const a = aidesLogement({ couple: false, enfants: 0, salaires: [], loyer: 608, zone: 3, dom: false }, BAREME_2021, 6900);
    expect(a.degressivite).toBeCloseTo(1 - (608 - 606.15) / (751.63 - 606.15), 6);
  });
});

describe('barème 2026', () => {
  const seul = { couple: false, enfants: 0, salaires: [1000], loyer: 600, zone: 1 as const, dom: false };
  it('retient au plus le plafond de loyer de la zone', () => {
    const a = aidesLogement(seul);
    expect(a.plafond).toBe(336.97);
    expect(a.loyerRetenu).toBe(336.97);
    expect(a.charges).toBe(61.29);
    expect(a.montant).toBeGreaterThan(0);
  });
  it('baisse quand les ressources augmentent, jusqu\'à s\'annuler', () => {
    const montants = [800, 1200, 1600, 2000, 3000].map((s) => aidesLogement({ ...seul, salaires: [s] }).montant);
    for (let k = 1; k < montants.length; k++) expect(montants[k]).toBeLessThanOrEqual(montants[k - 1]);
    expect(montants.at(-1)).toBe(0);
  });
  it('est plus élevée en zone 1 qu\'en zone 3 à loyer égal', () => {
    expect(aidesLogement(seul).montant).toBeGreaterThan(aidesLogement({ ...seul, zone: 3 }).montant);
  });
  it('augmente avec les enfants', () => {
    const couple = { ...seul, couple: true, salaires: [1500, 800], loyer: 900 };
    expect(aidesLogement({ ...couple, enfants: 2 }).montant).toBeGreaterThan(aidesLogement(couple).montant);
  });
  it('s\'annule au-delà du loyer de suppression (4 fois le plafond en zone 1)', () => {
    expect(aidesLogement({ ...seul, salaires: [], loyer: 336.97 * 4 + 1 }).montant).toBe(0);
    expect(aidesLogement({ ...seul, salaires: [], loyer: 336.97 * 3.4 }).degressivite).toBe(1);
  });
  it('ne verse rien sous le seuil de 10 €', () => {
    for (let s = 1000; s < 2000; s += 5) {
      const m = aidesLogement({ ...seul, salaires: [s] }).montant;
      expect(m === 0 || m >= 10 - 5 - 1).toBe(true);
    }
  });
  it('donne un montant entier', () => {
    expect(Number.isInteger(aidesLogement(seul).montant)).toBe(true);
  });
});

describe('ressources', () => {
  it('déduit 10 % des salaires imposables et arrondit à la centaine supérieure', () => {
    const imposable = netImposable(1500) * 12;
    expect(ressourcesAides([1500], false)).toBe(Math.ceil((imposable - Math.round(imposable * 0.1)) / 100) * 100);
    expect(ressourcesAides([1500], false) % 100).toBe(0);
  });
  it('applique l\'abattement de double activité aux couples dont les deux membres travaillent', () => {
    const un = ressourcesAides([1500], true) + ressourcesAides([1500], true);
    expect(ressourcesAides([1500, 1500], true)).toBeLessThanOrEqual(un);
  });
  it('vaut 0 sans revenus', () => {
    expect(ressourcesAides([], false)).toBe(0);
  });
});

describe('champ', () => {
  it('écarte Mayotte et le cas outre-mer non vérifié', () => {
    expect(raisonSansAides('976', 0)).toMatch(/Mayotte/);
    expect(raisonSansAides('974', 1)).toMatch(/outre-mer/);
    expect(raisonSansAides('974', 2)).toBeNull();
    expect(raisonSansAides('75', 1)).toBeNull();
  });
});
