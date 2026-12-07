import { describe, expect, it } from 'vitest';
// @ts-expect-error module JavaScript du pipeline de données, sans déclarations de types
import { fusionnerGares } from '../scripts/steps/mobilite.js';
import { lignesGare } from '../src/fiche';

describe('gares du RER et du Transilien', () => {
  const sncf = [
    { nom: 'Massy TGV', lon: 2.2612, lat: 48.7258, trains: 46 },
    { nom: 'Massy-Palaiseau', lon: 2.2588, lat: 48.7247, trains: 2 },
    { nom: 'Paris Gare du Nord', lon: 2.3553, lat: 48.8809, trains: 261 },
  ];
  const idf = [
    { nom: 'Massy - Palaiseau', lon: 2.2588, lat: 48.7245, trains: 530, lignes: ['B', 'C', 'V'] },
    { nom: 'Gare du Nord', lon: 2.3557, lat: 48.8810, trains: 1324, lignes: ['B', 'D', 'H', 'K'] },
    { nom: 'Magenta', lon: 2.3580, lat: 48.8840, trains: 400, lignes: ['E'] },
    { nom: 'Juvisy', lon: 2.3843, lat: 48.6895, trains: 593, lignes: ['C', 'D'] },
  ];
  const { gares, fusionnees } = fusionnerGares(sncf, idf);
  const par = (n: string) => gares.find((g: { nom: string }) => g.nom === n);
  it('reconnaît une même gare par la distance et le nom', () => {
    expect(fusionnees).toBe(2);
    expect(par('Massy-Palaiseau')).toMatchObject({ trains: 532, lignes: ['B', 'C', 'V'] });
    expect(par('Massy TGV')).toMatchObject({ trains: 46 });
    expect(par('Paris Gare du Nord')).toMatchObject({ trains: 1585, lignes: ['B', 'D', 'H', 'K'] });
  });
  it('ajoute les gares absentes des horaires SNCF', () => {
    expect(par('Magenta')).toMatchObject({ trains: 400, lignes: ['E'] });
    expect(par('Juvisy')).toMatchObject({ trains: 593 });
    expect(gares).toHaveLength(5);
  });
  it('ne modifie pas les gares SNCF reçues', () => {
    expect(sncf[1].trains).toBe(2);
  });
  it('écrit les lignes', () => {
    expect(lignesGare('ABD')).toBe('RER A, B, D');
    expect(lignesGare('BDHK')).toBe('RER B, D · Transilien H, K');
    expect(lignesGare('P')).toBe('Transilien P');
    expect(lignesGare(undefined)).toBe('');
  });
});
