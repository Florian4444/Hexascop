import { describe, expect, it } from 'vitest';
import { calcCommune, type Params } from '../src/calc';
import { decoderTrajets } from '../src/travail';
import { AU_DELA } from '../src/etat';
import type { Communes, Departement, Meta } from '../src/data';

// Jeu d'essai synthétique (valeurs arbitraires, pas des données réelles).
const meta = { panier: { zones: { province: { ecart_pct: 0 } } } } as unknown as Meta;
const dep = { code: '99', salaire: 2100, carburant: { gazole: 1.8, e10: 1.9, sp95: 2 }, zones: { province: 1 } } as unknown as Departement;
const communes = { zones: ['province'], code: ['99001'], dep: ['99'], z: [0], za: [2], la12: [15], la3: [12], lm: [10], sal: [2400], salx: [null] } as unknown as Communes;
const P: Params = { menage: 'seul', enfants: 0, salaire: 2500, salaire2: 0, salaireMode: 'perso', logement: 'app', surface: 40, km: 100, jours: 18, carburant: 'gazole', conso: 6, panierBase: 1000, impot: true, apport: 0, duree: 25 };

describe('trajets domicile-travail dans le budget', () => {
  it('ajoute l’aller-retour de chaque jour de trajet aux autres kilomètres', () => {
    const d = calcCommune(0, communes, dep, meta, P, { min: 25, km: 20 });
    expect(d.kmTrajets).toBe(2 * 20 * 18);
    expect(d.kmMois).toBe(100 + 720);
    expect(d.carbu).toBeCloseTo((820 * 6 * 1.8) / 100, 9);
    expect(d.rav).not.toBeNull();
  });
  it('sans lieu de travail, seuls les autres kilomètres comptent', () => {
    const d = calcCommune(0, communes, dep, meta, P);
    expect(d.kmTrajets).toBe(0);
    expect(d.carbu).toBeCloseTo((100 * 6 * 1.8) / 100, 9);
  });
  it('lieu de travail trop loin : reste à vivre non calculé, jamais estimé', () => {
    const d = calcCommune(0, communes, dep, meta, P, null);
    expect(d.rav).toBeNull();
    expect(d.manque).toContain('trajet');
    expect(d.carbu).toBeNull();
  });
});

describe('fichier de trajets d’un lieu de travail', () => {
  it('décode les écarts d’indice, minutes et kilomètres', () => {
    // Limite 60 min ; communes 0 (12 min, 9 km), 3 (45 min, 51 km), 200 (5 min, 3 km : écart 196 sur deux octets).
    const b = new Uint8Array([60, 0, 0, 12, 9, 2, 45, 51, 0xc4, 0x01, 5, 3]);
    const t = decoderTrajets(b.buffer, 300);
    expect(t.limite).toBe(60);
    expect([t.min[0], t.km[0]]).toEqual([12, 9]);
    expect([t.min[3], t.km[3]]).toEqual([45, 51]);
    expect([t.min[200], t.km[200]]).toEqual([5, 3]);
    expect(t.min[1]).toBe(AU_DELA);
    expect(t.min[299]).toBe(AU_DELA);
  });
});
