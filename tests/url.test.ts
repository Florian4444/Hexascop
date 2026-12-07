import { beforeEach, describe, expect, it } from 'vitest';
import { ecrireUrl, lireUrl } from '../src/url';
import { DEFAUTS } from '../src/etat';

const aller = (q: string) => history.replaceState(null, '', `/Hexascop/${q}`);

describe('adresse partageable', () => {
  beforeEach(() => aller(''));

  it('n’écrit que les valeurs différentes des défauts', () => {
    ecrireUrl({ ...DEFAUTS }, 'rav', { type: 'aucune' }, false);
    expect(location.search).toBe('');
    ecrireUrl({ ...DEFAUTS, salaire: 3100, logement: 'mai', impot: false }, 'loyer', { type: 'fiche', code: '33063' }, false);
    expect(location.search).toBe('?salaire=3100&logement=maison&impot=non&carte=loyer&commune=33063');
  });

  it('relit ce qu’elle a écrit', () => {
    const p = { ...DEFAUTS, salaire: 1800, salaireMode: 'local' as const, surface: 72, km: 600, carburant: 'e10' as const, conso: 5.2, panierBase: 1200, impot: false };
    ecrireUrl(p, 'achat', { type: 'comparateur', codes: ['75056', '2A004', '33063', '69123'] }, false);
    const u = lireUrl();
    expect({ ...DEFAUTS, ...u.params }).toEqual(p);
    expect(u.indicateur).toBe('achat');
    expect(u.vue).toEqual({ type: 'comparateur', codes: ['75056', '2A004', '33063', '69123'] });
    expect(location.search).toContain('comparer=75056,2A004,33063,69123');
  });

  it('écarte les codes invalides, les doublons et au-delà de quatre communes', () => {
    history.replaceState(null, '', '/?comparer=75056,xx,75056,2A004,33063,69123,13055');
    expect(lireUrl().vue).toEqual({ type: 'comparateur', codes: ['75056', '2A004', '33063', '69123'] });
  });

  it('garde la composition du ménage et le crédit', () => {
    const p = { ...DEFAUTS, menage: 'couple' as const, enfants: 2, salaire2: 1900, apport: 30000, duree: 20 };
    ecrireUrl(p, 'surfaceachat', { type: 'aucune' }, false);
    expect(location.search).toBe('?menage=couple&enfants=2&salaire-2=1900&apport=30000&duree=20&carte=surfaceachat');
    expect({ ...DEFAUTS, ...lireUrl().params }).toEqual(p);
  });

  it('ignore les valeurs invalides ou hors bornes', () => {
    aller('?salaire=abc&surface=5000&logement=chateau&carte=inconnu&commune=../x');
    const u = lireUrl();
    expect(u.params).toEqual({});
    expect(u.indicateur).toBeNull();
    expect(u.vue).toEqual({ type: 'aucune' });
  });

  it('conserve les paramètres qui ne lui appartiennent pas', () => {
    aller('?mesure');
    ecrireUrl({ ...DEFAUTS, km: 300 }, 'rav', { type: 'classements' }, false);
    expect(location.search).toBe('?mesure&km=300&classements');
  });

  it('ajoute une entrée d’historique seulement quand on le demande', () => {
    const n = history.length;
    ecrireUrl({ ...DEFAUTS, km: 100 }, 'rav', { type: 'aucune' }, false);
    expect(history.length).toBe(n);
    ecrireUrl({ ...DEFAUTS, km: 100 }, 'rav', { type: 'fiche', code: '69123' }, true);
    expect(history.length).toBe(n + 1);
  });

  it('garde l’année du prix d’achat et l’indicateur croisé', () => {
    ecrireUrl({ ...DEFAUTS }, 'achat', { type: 'aucune' }, false, '', 'auto', 2022, 'medecins');
    expect(location.search).toBe('?carte=achat&annee=2022&croiser=medecins');
    const u = lireUrl();
    expect(u.annee).toBe(2022);
    expect(u.croiser).toBe('medecins');
    // L'année ne vaut que pour le prix d'achat ; un croisement avec soi-même est ignoré.
    ecrireUrl({ ...DEFAUTS }, 'loyer', { type: 'aucune' }, false, '', 'auto', 2022, 'loyer');
    expect(location.search).toBe('?carte=loyer');
    aller('?carte=rav&annee=2022&croiser=rav');
    expect(lireUrl().annee).toBeNull();
    expect(lireUrl().croiser).toBeNull();
    aller('?croiser=inconnu');
    expect(lireUrl().croiser).toBeNull();
  });
});
