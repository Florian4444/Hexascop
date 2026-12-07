import { describe, expect, it } from 'vitest';
import { sectionsFiche, type ContexteFiche } from '../src/fiche';
import type { Communes, Departement, DetailCommune, Meta } from '../src/data';
import { DEFAUTS } from '../src/commun';

// Jeu d'essai synthétique (valeurs arbitraires, pas des données réelles).
describe('cadre de vie dans la fiche', () => {
  const meta = {
    genere_le: '2026-12-06T00:00:00Z', revenu_france: 25000, salaire_france: 2700,
    panier: { zones: { province: { libelle: 'Province', ecart_pct: 0, reference: 'province' } } },
    sources: {
      carburants: { depuis: '2026-11-06', date: '2026-12-06' }, loyers: { fragilite: { r2_min: 0.5, nbobs_min: 30 } },
      achat: { annees: [2024, 2025], min_ventes: 10 }, salaires: { annee: 2024 }, taxe_fonciere: { annee: 2025 },
      air: { annee: 2024 }, eau: { annee: 2024 }, prix_eau: { annee: 2024 }, dpe: { min: 30 }, construction: { debut: 2020, fin: 2024 }, creations: { annee: 2024 }, bpe: { annee: 2024, equipements: [] },
      delinquance: { annee: 2025, indicateurs: [['cam', 'Cambriolages de logement'], ['vio', 'Violences physiques hors cadre familial']] },
    },
    vie_france: { pf: 8, no2: 12, tmo: 12, gel: 30, eau: 97, eaub: 98, pxe: 2.3, pxa: 2.2, delits: [3.3, 5.7], dpe: 15, con: 5, cre: 15, irv: 2 },
  } as unknown as Meta;
  const dep = { code: '99', nom: 'Essai', salaire: 2100, carburant: { gazole: 1.7, e10: 1.8, sp95: null } } as unknown as Departement;
  const un = <T,>(v: T) => [v];
  const c = {
    zones: ['province'], z: [0], za: un(2), code: un('99001'), nom: un('Essai-sur-Test'), dep: un('99'), pop: un(2000), x: un(2), y: un(46),
    la: un(12), la12: un(14), la3: un(11), lm: un(10), fa: un(0), fa12: un(0), fa3: un(0), fm: un(0),
    pa: un(null), pm: un(2100), pva: un(null), pvm: un(180000), rev: un(23000), sal: un(null), salx: un(2000),
    apl: un(3), fib: un(80), cat: un(2), rad: un(1), tc: un(5),
  } as unknown as Communes;
  const ctx: ContexteFiche = { c, meta, params: { ...DEFAUTS, panierBase: 1000 }, dep: () => dep, reference: { rav: 300, libelle: '' }, chezMoi: null };
  const det = (cv: Partial<NonNullable<DetailCommune['cv']>>) => ({
    cv: { air: [6.5, 9], tm: [11.2, 13.1], gel: [40, 25], eau: [100, 99.5], px: [2.5, 1.9], de: [4.2, 'nd'], dpe: [120, 12.5], lo: 10, cr: 30, bo: [0, 3.4], ...cv },
  } as unknown as DetailCommune);

  it('affiche les valeurs, la France en regard et le secret statistique', () => {
    const h = sectionsFiche(0, det({}), ctx, 'h2');
    expect(h).toContain('id="theme-cadre"');
    expect(h).toContain('6,5 µg/m³');
    expect(h).toContain('repère OMS : 5');
    expect(h).toContain('4,40 €/m³');
    expect(h).toMatch(/Cambriolages de logement.*pour 1 000 logements.*4,2 ‰/);
    expect(h).toMatch(/Violences physiques hors cadre familial.*non diffusé/);
    expect(h).toContain('12,5 %');
    expect(h).toContain('5 pour 1 000 hab.');
    expect(h).toContain('15 pour 1 000 hab.');
    expect(h).toMatch(/Bornes de recharge.*aucune.*la plus proche à 3,4 km/);
    expect(h).toMatch(/Jours de gel par an.*40 jours.*25 jours vers 2050/);
  });
  it('n’affiche pas de part de DPE sous le seuil de diagnostics, ni de prix d’assainissement absent', () => {
    const h = sectionsFiche(0, det({ dpe: [12, 50], px: [2.5, null] }), ctx, 'h2');
    expect(h).toContain('moins de 30 diagnostics');
    expect(h).not.toContain('50 %');
    expect(h).toContain('assainissement collectif indisponible');
  });
  it('sans détail du cadre de vie, aucune section vide', () => {
    expect(sectionsFiche(0, null, ctx, 'h2')).not.toContain('theme-cadre');
  });
});

import { cellule, contour, construireGrille, surfaceHex, tailleHex } from '../src/hexagones';

describe('grille d’hexagones', () => {
  const dedans = (p: [number, number], poly: [number, number][]) => {
    let c = false;
    for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) {
      const [xa, ya] = poly[a], [xb, yb] = poly[b];
      if ((ya > p[1]) !== (yb > p[1]) && p[0] < ((xb - xa) * (p[1] - ya)) / (yb - ya) + xa) c = !c;
    }
    return c;
  };
  it('chaque point tombe dans le contour de sa cellule', () => {
    const s = 5000 / Math.cos((46.5 * Math.PI) / 180);
    for (const p of [[2.35, 48.85], [-1.68, 48.11], [5.37, 43.3], [55.45, -20.9], [-61.5, 16.2], [7.75, 48.58]] as [number, number][]) {
      const [q, r] = cellule(p[0], p[1], s);
      expect(dedans(p, contour(q, r, s))).toBe(true);
    }
  });
  it('regroupe les communes proches et nomme la cellule d’après la plus peuplée', () => {
    const g = construireGrille([2.35, 2.351, 4.83, null], [48.85, 48.851, 45.76, null], [100, 2000, 500, 10], ['A', 'B', 'C', 'D'], 12);
    expect(g.cle[0]).toBe(g.cle[1]);
    expect(g.cle[2]).not.toBe(g.cle[0]);
    expect(g.cle[3]).toBeNull();
    expect(g.features).toHaveLength(2);
    expect(g.features.find((f) => f.properties.code === g.cle[0])?.properties.nom).toBe('Autour de B');
  });
  it('choisit des cellules plus petites en zoomant', () => {
    expect(tailleHex(5)).toBe(12);
    expect(tailleHex(7.5)).toBe(5);
    expect(tailleHex(10)).toBe(2.5);
    expect(Math.round(surfaceHex(5))).toBe(65);
  });
});
