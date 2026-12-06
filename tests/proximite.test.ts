import { describe, expect, it } from 'vitest';
// @ts-expect-error module JavaScript du pipeline de données, sans déclarations de types
import { distanceKm, indexPoints } from '../scripts/lib/proximite.js';
// @ts-expect-error module JavaScript du pipeline de données, sans déclarations de types
import { fusionnerGares } from '../scripts/steps/mobilite.js';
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

describe('gares non couvertes par les horaires publiés', () => {
  it('signale la Corse et l’outre-mer, pas l’Île-de-France (couverte par les horaires IDFM)', () => {
    expect(raisonSansGare('2A')).toMatch(/Corse/);
    expect(raisonSansGare('974')).toMatch(/outre-mer/);
    for (const dep of ['75', '77', '78', '91', '92', '93', '94', '95']) expect(raisonSansGare(dep)).toBeNull();
    expect(raisonSansGare('33')).toBeNull();
  });
});

describe('fusion des gares SNCF et franciliennes', () => {
  const sncf = [
    { nom: 'Massy TGV', lon: 2.2617, lat: 48.7258, trains: 46 },
    { nom: 'Massy-Palaiseau', lon: 2.2587, lat: 48.7265, trains: 2 },
    { nom: 'Paris Saint-Lazare', lon: 2.3254, lat: 48.8764, trains: 129 },
    { nom: 'Meaux', lon: 2.8785, lat: 48.9638, trains: 10 },
    { nom: 'Lyon Part-Dieu', lon: 4.8594, lat: 45.7605, trains: 400 },
  ];
  const idf = [
    { nom: 'Massy - Palaiseau', lon: 2.2588, lat: 48.7245, trains: 704 },
    { nom: 'Gare Saint-Lazare', lon: 2.3257, lat: 48.8761, trains: 1044 },
    { nom: 'Haussmann Saint-Lazare', lon: 2.3275, lat: 48.8746, trains: 250 },
    { nom: 'Meaux', lon: 2.8787, lat: 48.9636, trains: 161 },
    { nom: 'Versailles Rive Droite', lon: 2.1340, lat: 48.8099, trains: 154 },
  ];
  const { gares, fusions } = fusionnerGares(sncf, idf);
  const gare = (nom: string) => gares.filter((g: { nom: string }) => g.nom === nom);

  it('compte une seule fois une gare présente dans les deux jeux, avec les trains des deux', () => {
    expect(gare('Meaux')).toEqual([{ nom: 'Meaux', lon: 2.8787, lat: 48.9636, trains: 171, idf: true }]);
    expect(gare('Massy - Palaiseau')[0].trains).toBe(704 + 46 + 2);
    expect(gare('Massy TGV')).toHaveLength(0);
    expect(gare('Massy-Palaiseau')).toHaveLength(0);
    expect(fusions).toHaveLength(3);
  });
  it('rattache une gare SNCF à la gare francilienne la plus proche seulement', () => {
    expect(gare('Gare Saint-Lazare')[0].trains).toBe(1044 + 129);
    expect(gare('Haussmann Saint-Lazare')[0].trains).toBe(250);
  });
  it('garde les gares présentes dans un seul jeu', () => {
    expect(gare('Lyon Part-Dieu')).toEqual([{ ...sncf[4], idf: false }]);
    expect(gare('Versailles Rive Droite')[0].idf).toBe(true);
    expect(gares).toHaveLength(6);
  });
});
