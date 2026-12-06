import { describe, expect, it } from 'vitest';
import { csv, nomFichier } from '../src/export';

describe('export CSV', () => {
  it('écrit un CSV lisible par un tableur français', () => {
    const t = csv([['Commune', 'Loyer (€/m²)', 'Zone tendue'], ['Saint-Étienne', 9.456, false], ['L’Haÿ-les-Roses; test', null, true]], ['Source : « ANIL »']);
    expect(t.startsWith('﻿')).toBe(true);
    const l = t.slice(1).split('\r\n');
    expect(l[0]).toBe('Commune;Loyer (€/m²);Zone tendue');
    expect(l[1]).toBe('Saint-Étienne;9,46;non');
    expect(l[2]).toBe('"L’Haÿ-les-Roses; test";;oui');
    expect(l[3]).toBe('');
    expect(l[4]).toBe('Source : « ANIL »');
  });
  it('double les guillemets', () => {
    expect(csv([['a "b"']])).toBe('﻿"a ""b"""\r\n');
  });
  it('fabrique des noms de fichier sans accents', () => {
    expect(nomFichier('Prix d’achat au m² · Île-de-France')).toBe('prix-d-achat-au-m-ile-de-france');
  });
});
