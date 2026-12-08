// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi } from 'vitest';

const charger = async () => { vi.resetModules(); return import('../src/lieux'); };

describe('Mes lieux', () => {
  beforeEach(() => localStorage.clear());

  it('reprend l’ancien « chez moi » comme lieu « J’habite »', async () => {
    localStorage.setItem('ccvi-chezmoi', JSON.stringify({ code: '49007', nom: 'Angers' }));
    const l = await charger();
    expect(l.mesLieux()).toMatchObject([{ code: '49007', nom: 'Angers', role: 'habite' }]);
    expect(l.habite()?.code).toBe('49007');
  });

  it('une seule commune « J’habite » : l’ancienne passe en coup de cœur, le « chez moi » suit', async () => {
    const l = await charger();
    l.suivre('49007', 'Angers', 'habite');
    l.suivre('44109', 'Nantes', 'habite');
    expect(l.lieu('49007')?.role).toBe('coeur');
    expect(l.habite()?.code).toBe('44109');
    expect(JSON.parse(localStorage.getItem('ccvi-chezmoi')!)).toEqual({ code: '44109', nom: 'Nantes' });
    l.retirer('44109');
    expect(localStorage.getItem('ccvi-chezmoi')).toBeNull();
  });

  it('au plus 12 lieux, sans doublon, ordre : j’habite d’abord', async () => {
    const l = await charger();
    for (let k = 0; k < 12; k++) expect(l.suivre(`01${String(k + 1).padStart(3, '0')}`, `C${k}`, 'coeur')).toBe(true);
    expect(l.suivre('02001', 'Pleine', 'vise')).toBe(false);
    expect(l.suivre('01005', 'C4', 'habite')).toBe(true);
    expect(l.mesLieux()).toHaveLength(12);
    expect(l.lieuxTries()[0].code).toBe('01005');
  });

  it('ignore les entrées invalides du stockage', async () => {
    const l = await charger();
    expect(l.nettoyer([{ code: 'x', nom: 'a' }, { code: '01001', nom: 'A', role: 'inconnu' }, { code: '01001', nom: 'A' }, { code: '01002', nom: 'B', role: 'habite' }, { code: '01003', nom: 'C', role: 'habite' }]))
      .toMatchObject([{ code: '01001', role: 'coeur' }, { code: '01002', role: 'habite' }, { code: '01003', role: 'coeur' }]);
    expect(l.nettoyer('rien')).toEqual([]);
  });
});
