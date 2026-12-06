import { describe, expect, it } from 'vitest';
// @ts-expect-error module JavaScript du pipeline de données, sans déclarations de types
import { indicateursRecensement } from '../scripts/steps/recensement.js';

// Valeurs arrondies de Bordeaux au recensement 2023 (Insee, dossier complet).
const bordeaux = {
  'log:2023': 171777, 'rp:2023': 148377, 'rs:2023': 11808, 'vac:2023': 11591,
  'prop:2023': 48983, 'loc:2023': 96347, 'hlm:2023': 20552, 'grat:2023': 3048,
  'act:2023': 142651, 'cho:2023': 16878, 'occ:2023': 128002, 'emp:2023': 211517, 'emp:2017': 183792,
  's_az:2023': 633, 's_be:2023': 9134, 's_fz:2023': 10172, 's_gu:2023': 118448, 's_oq:2023': 73334,
  'pop:2023': 267991, 'pop:2017': 254436,
};

describe('indicateurs du recensement', () => {
  const r = indicateursRecensement(bordeaux, 2023, 2017);
  it('calcule les parts de logements', () => {
    expect(r.part_rs).toBe(6.9);
    expect(r.part_vac).toBe(6.7);
    expect(r.part_prop).toBe(33);
    expect(r.part_hlm).toBe(13.9);
  });
  it('calcule le chômage et la concentration d’emploi', () => {
    expect(r.chomage).toBe(11.8);
    expect(r.concentration).toBe(165.2);
    expect(r.evol_emplois).toBe(15.1);
  });
  it('donne une évolution annuelle moyenne de la population', () => {
    expect(r.evol_pop_an).toBeCloseTo(((267991 / 254436) ** (1 / 6) - 1) * 100, 1);
  });
  it('laisse vide ce qui manque', () => {
    const v = indicateursRecensement({ 'log:2023': 10 }, 2023, 2017);
    expect(v.part_rs).toBeNull();
    expect(v.chomage).toBeNull();
    expect(v.transports).toBeNull();
    expect(indicateursRecensement(undefined, 2023, 2017)).toBeNull();
  });
});
