import { describe, it, expect } from 'vitest';
import { evenementsRetour, joursEntre, jourLocal } from '../src/mesure';

describe('mesure : retours sans identifiant', () => {
  it('compte les jours entre deux dates, changement d’heure compris', () => {
    expect(joursEntre('2026-03-28', '2026-03-30')).toBe(2);
    expect(joursEntre('2026-12-31', '2027-01-07')).toBe(7);
    expect(jourLocal(new Date(2026, 0, 5))).toBe('2026-01-05');
  });
  it('première visite : seulement « nouveau »', () => {
    expect(evenementsRetour(null, null, '2026-12-08', [])).toEqual({ evenements: ['retour/nouveau'], envoyes: [] });
  });
  it('deuxième visite le même jour : rien', () => {
    expect(evenementsRetour('2026-12-08', '2026-12-08', '2026-12-08', []).evenements).toEqual([]);
  });
  it('retour à J1 : j1, dans les 7 et 30 jours, une seule fois', () => {
    const r = evenementsRetour('2026-12-08', '2026-12-08', '2026-12-09', []);
    expect(r.evenements).toEqual(['retour/j1', 'retour/dans-7-jours', 'retour/dans-30-jours', 'visite/semaine-1']);
    const r2 = evenementsRetour('2026-12-08', '2026-12-09', '2026-12-15', r.envoyes);
    expect(r2.evenements).toEqual(['retour/j7', 'visite/mois-1']);
  });
  it('retour au 30e jour sans visite intermédiaire', () => {
    const r = evenementsRetour('2026-11-08', '2026-11-08', '2026-12-08', []);
    expect(r.evenements).toEqual(['retour/j30', 'retour/dans-30-jours', 'visite/mois-2-3']);
  });
});
