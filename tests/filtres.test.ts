import { describe, expect, it } from 'vitest';
import { classeEcart, classeSeq, classesLegende } from '../src/scale';
import { filtres, filtreEnTexte, lireFiltre } from '../src/filtres';

describe('classes de couleur', () => {
  it('range un écart dans la même classe que sa couleur', () => {
    const cl = classesLegende();
    for (const e of [-1000, -800, -799, -320, -50, -49, 0, 49, 50, 151, 500, 799, 800, 5000]) {
      const k = classeEcart(e);
      expect(e >= (cl[k].de ?? -Infinity) || (Math.abs(e) < 50 && k === 5)).toBe(true);
      expect(e < (cl[k].a ?? Infinity) || e === cl[k].a).toBe(true);
    }
    expect(classeEcart(0)).toBe(5);
    expect(classeEcart(-900)).toBe(0);
    expect(classeEcart(900)).toBe(10);
    expect(classeEcart(null)).toBe(-1);
  });
  it('classe séquentielle selon les seuils', () => {
    expect(classeSeq(5, [10, 20])).toBe(0);
    expect(classeSeq(10, [10, 20])).toBe(1);
    expect(classeSeq(25, [10, 20])).toBe(2);
    expect(classeSeq(null, [10])).toBe(-1);
  });
});

describe('critères dans l’adresse', () => {
  it('relit ce qu’elle a écrit et écarte les valeurs inconnues', () => {
    lireFiltre('rav:400,gare:10,taille:2,reg:53,dep:35,gare:7,inconnu:3,fibre:abc');
    expect(filtres).toEqual({ seuils: { rav: 400, gare: 10 }, taille: 2, region: '53', dep: '35' });
    expect(filtreEnTexte()).toBe('rav:400,gare:10,taille:2,reg:53,dep:35');
    lireFiltre(null);
    expect(filtreEnTexte()).toBe('');
  });
});
