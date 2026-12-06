import { describe, expect, it } from 'vitest';
import { ABATTEMENT, brutDepuisNet, impotAnnuel, impotApresDecote, impotBareme, impotMensuel, netImposable, prelevementsSalarie } from '../src/impot';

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
