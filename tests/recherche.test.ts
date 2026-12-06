import { describe, expect, it } from 'vitest';
import { typeDistant } from '../src/recherche';

describe('recherche confiée au géocodage', () => {
  it('reconnaît un code postal', () => {
    expect(typeDistant('33450')).toBe('postal');
    expect(typeDistant(' 75011 ')).toBe('postal');
  });
  it('reconnaît une adresse', () => {
    expect(typeDistant('8 boulevard du Port Amiens')).toBe('adresse');
    expect(typeDistant('12 rue de l’Église')).toBe('adresse');
  });
  it('garde les noms de commune et les saisies incomplètes sur l’appareil', () => {
    expect(typeDistant('Saint-Étienne')).toBeNull();
    expect(typeDistant('3345')).toBeNull();
    expect(typeDistant('2A004')).toBeNull();
    expect(typeDistant('Lyon 3')).toBeNull();
  });
});
