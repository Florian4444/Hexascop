import { describe, expect, it } from 'vitest';
// @ts-expect-error module JavaScript du pipeline de données, sans déclarations de types
import { distanceKm, indexPoints } from '../scripts/lib/proximite.js';
import { raisonSansGare } from '../src/fiche';

describe('distance à vol d’oiseau', () => {
  it('donne environ 392 km entre Paris et Lyon', () => {
    // Notre-Dame de Paris → place Bellecour
    expect(distanceKm(2.3499, 48.853, 4.832, 45.7578)).toBeGreaterThan(388);
    expect(distanceKm(2.3499, 48.853, 4.832, 45.7578)).toBeLessThan(396);
  });
  it('vaut zéro pour un même point', () => {
    expect(distanceKm(-0.57, 44.84, -0.57, 44.84)).toBe(0);
  });
});

describe('point le plus proche', () => {
  // Générateur pseudo-aléatoire déterministe
  let graine = 42;
  const alea = () => ((graine = (graine * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  const points = Array.from({ length: 3000 }, (_, k) => ({ id: k, lon: -5 + alea() * 14, lat: 42 + alea() * 9 }));
  const idx = indexPoints(points, { maxKm: 2000 });

  it('trouve le même point qu’une recherche exhaustive', () => {
    for (let t = 0; t < 200; t++) {
      const lon = -5 + alea() * 14, lat = 42 + alea() * 9;
      let best = null as null | { id: number }, bestKm = Infinity;
      for (const p of points) { const d = distanceKm(lon, lat, p.lon, p.lat); if (d < bestKm) { bestKm = d; best = p; } }
      const r = idx.plusProche(lon, lat);
      expect(r.point.id).toBe(best!.id);
      expect(r.km).toBeCloseTo(bestKm, 6);
    }
  });
  it('ne renvoie rien au-delà de la distance maximale', () => {
    const loin = indexPoints([{ lon: 2, lat: 48 }], { maxKm: 50 });
    expect(loin.plusProche(5, 43)).toBeNull();
    expect(loin.plusProche(2.1, 48.1)?.km).toBeLessThan(50);
  });
});

describe('gares non couvertes par les horaires SNCF', () => {
  it('signale l’Île-de-France, la Corse et l’outre-mer', () => {
    expect(raisonSansGare('93')).toBeNull();
    expect(raisonSansGare('93', false)).toMatch(/RER/);
    expect(raisonSansGare('2A')).toMatch(/Corse/);
    expect(raisonSansGare('974')).toMatch(/outre-mer/);
    expect(raisonSansGare('33')).toBeNull();
  });
});
