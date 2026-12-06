import { describe, expect, it } from 'vitest';
import { ABATTEMENT, brutDepuisNet, impotAnnuel, impotAnnuelFoyer, impotApresDecote, impotBareme, impotBrutFoyer, impotFoyer, impotMensuel, impotMensuelFoyer, netImposable, partsFoyer, prelevementsSalarie } from '../src/impot';

describe('barème 2026 (revenus 2025), une part', () => {
  it('ne taxe pas la première tranche', () => {
    expect(impotBareme(0)).toBe(0);
    expect(impotBareme(11_600)).toBe(0);
  });
  it('applique chaque taux à sa seule tranche', () => {
    expect(impotBareme(29_579)).toBeCloseTo((29_579 - 11_600) * 0.11, 6);
    expect(impotBareme(84_577)).toBeCloseTo((29_579 - 11_600) * 0.11 + (84_577 - 29_579) * 0.3, 6);
    const jusqua41 = (29_579 - 11_600) * 0.11 + (84_577 - 29_579) * 0.3 + (181_917 - 84_577) * 0.41;
    expect(impotBareme(200_000)).toBeCloseTo(jusqua41 + (200_000 - 181_917) * 0.45, 6);
  });
});

describe('décote', () => {
  it('reproduit l’exemple de Service-Public.fr (impôt brut 1 400 €, décote 263,50 €)', () => {
    expect(impotApresDecote(1_400)).toBeCloseTo(1_400 - 263.5, 6);
  });
  it('ne s’applique plus au-delà de 1 982 €', () => {
    expect(impotApresDecote(1_983)).toBe(1_983);
  });
  it('annule un impôt inférieur à 61 €', () => {
    expect(impotApresDecote(600)).toBe(0); // 600 − (897 − 271,5) = −25,5
    const juste = 650; // 650 − (897 − 294,125) = 47,125 < 61
    expect(impotApresDecote(juste)).toBe(0);
  });
});

describe('déduction forfaitaire de 10 %', () => {
  it('est plafonnée', () => {
    const r = 300_000;
    expect(impotAnnuel(r)).toBeCloseTo(impotApresDecote(impotBareme(r - ABATTEMENT.max)), 6);
  });
  it('a un minimum', () => {
    const r = 3_000; // 10 % = 300 € < 509 €
    expect(impotAnnuel(r)).toBe(0);
  });
});

describe('du net au net imposable', () => {
  it('retrouve le net à partir du brut reconstitué', () => {
    for (const net of [1_000, 1_800, 2_500, 4_000, 8_000, 20_000]) {
      const brut = brutDepuisNet(net);
      expect(brut - prelevementsSalarie(brut)).toBeCloseTo(net, 2);
    }
  });
  it('ajoute 2,9 % de 98,25 % du brut (CSG non déductible et CRDS)', () => {
    const net = 2_500;
    expect(netImposable(net) - net).toBeCloseTo(0.029 * 0.9825 * brutDepuisNet(net), 6);
  });
});

describe('impôt mensuel', () => {
  it('est nul sans salaire', () => {
    expect(impotMensuel(0)).toBe(0);
    expect(impotMensuel(Number.NaN)).toBe(0);
  });
  it('croît avec le salaire', () => {
    let avant = 0;
    for (let net = 500; net <= 20_000; net += 250) {
      const v = impotMensuel(net);
      expect(v).toBeGreaterThanOrEqual(avant);
      avant = v;
    }
  });
  it('est le douzième de l’impôt annuel', () => {
    expect(impotMensuel(3_000)).toBeCloseTo(impotAnnuel(netImposable(3_000) * 12) / 12, 6);
  });
});

describe('foyer : parts, plafonnement et décote (exemples de Service-Public.fr, F34328 et F2705)', () => {
  it('compte les parts', () => {
    expect(partsFoyer({ couple: false, enfants: 0 }).parts).toBe(1);
    expect(partsFoyer({ couple: true, enfants: 0 }).parts).toBe(2);
    expect(partsFoyer({ couple: true, enfants: 1 }).parts).toBe(2.5);
    expect(partsFoyer({ couple: true, enfants: 2 }).parts).toBe(3);
    expect(partsFoyer({ couple: true, enfants: 3 }).parts).toBe(4);
    expect(partsFoyer({ couple: true, enfants: 4 }).parts).toBe(5);
    expect(partsFoyer({ couple: false, enfants: 1 }).parts).toBe(2); // ½ part de parent isolé
  });
  it('couple sans enfant, 60 000 € : 4 207,98 €', () => {
    expect(impotFoyer(60_000, { couple: true, enfants: 0 })).toBeCloseTo(4207.98, 2);
  });
  it('couple avec 1 enfant, 60 000 € : 3 410 €', () => {
    expect(impotFoyer(60_000, { couple: true, enfants: 1 })).toBeCloseTo(3410, 0);
  });
  it('couple avec 1 enfant, 80 000 € : plafonnement (avantage limité à 1 807 €)', () => {
    const sans = impotFoyer(80_000, { couple: true, enfants: 0 });
    expect(sans - impotFoyer(80_000, { couple: true, enfants: 1 })).toBeCloseTo(1807, 0);
  });
  it('parent isolé avec 1 enfant, 30 000 € : impôt brut 748 €', () => {
    expect(impotBrutFoyer(30_000, { couple: false, enfants: 1 })).toBeCloseTo(748, 0);
  });
  it('parent isolé : avantage de la première part limité à 4 262 €', () => {
    const sans = impotFoyer(150_000, { couple: false, enfants: 0 });
    expect(sans - impotFoyer(150_000, { couple: false, enfants: 1 })).toBeCloseTo(4262, 0);
  });
  it('décote d’un couple : 1 483 € − 45,25 % de l’impôt brut (exemple : 2 800 € → 2 584 €)', () => {
    expect(impotApresDecote(2800, true)).toBeCloseTo(2584, 0);
    expect(impotApresDecote(3300, true)).toBe(3300);
  });
  it('une personne seule sans enfant retrouve le calcul à une part', () => {
    expect(impotMensuelFoyer([2500], { couple: false, enfants: 0 })).toBe(impotMensuel(2500));
    expect(impotAnnuelFoyer([30_000], { couple: false, enfants: 0 })).toBeCloseTo(impotAnnuel(30_000), 6);
  });
  it('hors décote, un couple à deux salaires égaux paie le double d’une personne seule', () => {
    expect(impotMensuelFoyer([4000, 4000], { couple: true, enfants: 0 })).toBeCloseTo(2 * impotMensuel(4000), 6);
  });
  it('la décote d’un couple est moins favorable que deux décotes individuelles', () => {
    expect(impotMensuelFoyer([2500, 2500], { couple: true, enfants: 0 })).toBeGreaterThan(2 * impotMensuel(2500));
  });
});
