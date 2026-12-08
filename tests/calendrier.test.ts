import { describe, it, expect } from 'vitest';
import { prochainMois, prochainePublication, dateLongue } from '../src/calendrier';
import cal from '../config/calendrier.json';

const le = (iso: string) => new Date(`${iso}T12:00:00`);

describe('calendrier des données', () => {
  it('donne le prochain mois habituel, l’année suivante si besoin', () => {
    const dvf = { rythme: 'semestrielle' as const, mois: [4, 10] };
    expect(prochainMois(dvf, le('2026-12-08'))).toEqual({ annee: 2027, mois: 4 });
    expect(prochainMois(dvf, le('2026-05-02'))).toEqual({ annee: 2026, mois: 10 });
    expect(prochainePublication(dvf, le('2026-12-08'))).toBe('Habituellement en avril 2027');
    expect(prochainePublication(dvf, le('2026-10-15'))).toBe('Ce mois-ci, octobre 2026');
  });
  it('ne promet aucune date quand le producteur n’en annonce pas', () => {
    expect(prochainePublication({ rythme: 'annuelle', mois: [] }, le('2026-12-08'))).toBe('Date non annoncée');
    expect(prochainePublication({ rythme: 'continue', mois: [] }, le('2026-12-08'))).toBe('Au fil de l’eau');
  });
  it('écrit les dates en français', () => {
    expect(dateLongue('2026-12-01')).toBe('1er décembre 2026');
    expect(dateLongue('2026-12-08T21:45:00Z')).toBe('8 décembre 2026');
  });
  it('a une configuration valide', () => {
    for (const [k, e] of Object.entries(cal.series)) {
      expect(['continue', 'mensuelle', 'trimestrielle', 'semestrielle', 'annuelle'], k).toContain(e.rythme);
      for (const m of e.mois) expect(m >= 1 && m <= 12, k).toBe(true);
    }
  });
});
