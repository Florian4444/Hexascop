import { describe, it, expect } from 'vitest';
import { decoderCodes, empreinteParCode, ecartSignificatif, comparerSerie, plusRecents, fragileFort, idEdition } from '../scripts/lib/historique.js';

const loyer = { col: 'la12', relatif: 3, absolu: 0.3, fragilite: 'fa12' };
const prix = { col: 'pm', relatif: 5, absolu: 50, effectif: 'nvm', min_effectif: 30 };

describe('historique des données', () => {
  it('décode les codes Insee comme le site', () => {
    expect(decoderCodes(['01', '01', '2A', '2A'], [1, 1, 4, 2])).toEqual(['01001', '01002', '2A004', '2A006']);
  });
  it('empreinte indépendante de l’ordre, sensible aux valeurs', () => {
    const a = empreinteParCode({ '01001': { x: 1 }, '01002': { x: 2 } });
    expect(empreinteParCode({ '01002': { x: 2 }, '01001': { x: 1 } })).toBe(a);
    expect(empreinteParCode({ '01002': { x: 2 }, '01001': { x: 1.1 } })).not.toBe(a);
  });
  it('un écart doit dépasser tous les seuils', () => {
    expect(ecartSignificatif(loyer, 10, 10.2)).toBeNull(); // 2 % et 0,2 €
    expect(ecartSignificatif(loyer, 20, 20.5)).toBeNull(); // 0,5 € mais 2,5 %
    expect(ecartSignificatif(loyer, 10, 10.5)).toEqual({ avant: 10, apres: 10.5, ecart: 0.5, pct: 5 });
    expect(ecartSignificatif(loyer, 10, 9.5)?.pct).toBe(-5);
  });
  it('pas de changement sur une estimation fragile ou trop peu de ventes', () => {
    expect(ecartSignificatif(loyer, 10, 11, { fragileApres: true })).toBeNull();
    expect(ecartSignificatif(prix, 2000, 2400, { nAvant: 40, nApres: 29 })).toBeNull();
    expect(ecartSignificatif(prix, 2000, 2400, { nAvant: 40, nApres: 30 })?.ecart).toBe(400);
    expect(ecartSignificatif(prix, null, 2400, { nAvant: 40, nApres: 30 })).toBeNull();
  });
  it('fragilité forte : modèle peu explicatif ou intervalle large, pas le seul faible nombre d’annonces', () => {
    expect(fragileFort(2)).toBe(false);
    expect(fragileFort(1)).toBe(true);
    expect(fragileFort(6)).toBe(true);
    expect(fragileFort(null)).toBe(false);
  });
  it('compare seulement les communes connues dans les deux éditions', () => {
    const serie = { colonnes: [prix] };
    const avant = { '49007': { pm: 3000, nvm: 100 }, '49002': { pm: 1800, nvm: 12 }, '49099': { pm: 2000, nvm: 50 } };
    const apres = { '49007': { pm: 3300, nvm: 110 }, '49002': { pm: 2500, nvm: 15 }, '49100': { pm: 2000, nvm: 50 } };
    const r = comparerSerie(serie, avant, apres);
    expect(r.changements).toEqual([{ code: '49007', col: 'pm', avant: 3000, apres: 3300, ecart: 300, pct: 10 }]);
    expect(r.resume.pm).toEqual({ comparees: 2, hausses: 1, baisses: 0, mediane_ecart_pct: 10 });
  });
  it('garde les changements les plus récents par commune et colonne', () => {
    const j = ['2026-01-01', '2026-06-01', '2027-01-01'].map((le) => ({ code: '01001', col: 'pm', le }));
    expect(plusRecents(j, 2).map((x) => x.le)).toEqual(['2027-01-01', '2026-06-01']);
  });
  it('identifiant d’édition lisible', () => {
    expect(idEdition('dvf', '2027-04-15', 'abcdef0123456789')).toBe('dvf-20270415-abcdef01');
  });
});
