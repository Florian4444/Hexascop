import { describe, expect, it } from 'vitest';
import { cheminCommune, cheminDepartement, compact, slugifier } from '../src/commun';
import { sectionsFiche, syntheseFiche, type ContexteFiche } from '../src/fiche';
import type { Communes, Departement, Meta } from '../src/data';
import { DEFAUTS } from '../src/commun';
import { ecrireUrl, lireUrl } from '../src/url';

describe('adresses des pages statiques', () => {
  it('forme un nom lisible et sans accents', () => {
    expect(slugifier('Saint-Étienne-du-Rouvray')).toBe('saint-etienne-du-rouvray');
    expect(slugifier('L’Haÿ-les-Roses')).toBe('l-hay-les-roses');
    expect(slugifier('Paris 1er Arrondissement')).toBe('paris-1er-arrondissement');
    expect(slugifier('Œuilly')).toBe('oeuilly');
  });
  it('garantit l’unicité par le code Insee, Corse comprise', () => {
    expect(cheminCommune('Ajaccio', '2A004')).toBe('commune/ajaccio-2a004/');
    expect(cheminCommune('Bordeaux', '33063')).toBe('commune/bordeaux-33063/');
    expect(cheminDepartement('Côtes-d’Armor', '22')).toBe('departement/22-cotes-d-armor/');
  });
  it('retire l’indentation sans coller les mots', () => {
    expect(compact('<p>\n    Il reste\n    <strong>12 €</strong>\n</p>')).toBe('<p> Il reste <strong>12 €</strong> </p>');
  });
});

describe('fiche rendue sans la carte', () => {
  // Jeu d'essai synthétique (valeurs arbitraires, pas des données réelles).
  const meta = {
    genere_le: '2026-12-06T00:00:00Z', revenu_france: 25000, salaire_france: 2700,
    panier: { zones: { province: { libelle: 'Province', ecart_pct: 0, reference: 'province' } } },
    sources: {
      zonage_abc: { zones: ['Abis', 'A', 'B1', 'B2', 'C'], vigueur: '26 juin 2026' }, encadrement: { page: 'https://example.org/' },
      carburants: { depuis: '2026-11-06', date: '2026-12-06' }, loyers: { fragilite: { r2_min: 0.5, nbobs_min: 30 } },
      achat: { annees: [2024, 2025], min_ventes: 10 }, salaires: { annee: 2024 }, taxe_fonciere: { annee: 2025 },
    },
  } as unknown as Meta;
  const dep = { code: '99', nom: 'Essai', salaire: 2100, carburant: { gazole: 1.7, e10: 1.8, sp95: null } } as unknown as Departement;
  const un = <T,>(v: T) => [v];
  const c = {
    zones: ['province'], z: [0], za: un(2), code: un('99001'), nom: un('Essai-sur-Test'), dep: un('99'), pop: un(1200), x: un(2), y: un(46),
    la: un(12), la12: un(14), la3: un(11), lm: un(10), fa: un(0), fa12: un(0), fa3: un(0), fm: un(0),
    pa: un(null), pm: un(2100), pva: un(null), pvm: un(180000), rev: un(23000), sal: un(null), salx: un(2000),
    zabc: un(1), zt: un(1), enc: un(2),
  } as unknown as Communes;
  const ctx: ContexteFiche = { c, meta, params: { ...DEFAUTS, panierBase: 1000 }, dep: () => dep, reference: { rav: 300, libelle: '' }, chezMoi: null };

  it('produit les sections avec le niveau de titre demandé', () => {
    const h = sectionsFiche(0, null, ctx, 'h2');
    expect(h).toContain('<h2>Règles du marché locatif');
    expect(h).not.toContain('<h3>');
    expect(h).toContain('Sur une partie de la commune');
    expect(h).toContain('d’appartements dans la commune');
  });
  it('masque l’écart à la référence quand il n’est pas connu', () => {
    expect(syntheseFiche(0, null, ctx)).toContain('la commune du Français médian');
    expect(syntheseFiche(0, null, ctx, { ecart: false })).not.toContain('Français médian');
  });
});

describe('adresse de la vue tableau', () => {
  it('s’écrit et se relit', () => {
    history.replaceState(null, '', '/Hexascop/');
    ecrireUrl({ ...DEFAUTS }, 'rav', { type: 'tableau' }, false);
    expect(location.search).toBe('?tableau');
    expect(lireUrl().vue).toEqual({ type: 'tableau' });
  });
});
