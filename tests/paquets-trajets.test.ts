import { describe, it, expect } from 'vitest';
import { assembler, lirePaquet } from '../scripts/lib/paquets-trajets.js';
import { extrairePaquet } from '../src/travail';

const ab = (b: Buffer) => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer;

describe('paquets de trajets', () => {
  const a = Buffer.from([1, 2, 3]), b = Buffer.from([9, 8, 7, 6, 5]);
  const paquet = assembler([['44109', a], ['2A004', b]]);
  it('rend le fichier de chaque lieu, à l’octet près', () => {
    expect([...new Uint8Array(extrairePaquet(ab(paquet), '44109')!)]).toEqual([1, 2, 3]);
    expect([...new Uint8Array(extrairePaquet(ab(paquet), '2A004')!)]).toEqual([9, 8, 7, 6, 5]);
    expect([...lirePaquet(paquet).keys()]).toEqual(['44109', '2A004']);
  });
  it('ne rend rien pour un lieu absent du paquet', () => {
    expect(extrairePaquet(ab(paquet), '49007')).toBeNull();
  });
  it('refuse un fichier qui n’est pas un paquet', () => {
    expect(() => extrairePaquet(ab(Buffer.from('gzip...')), '44109')).toThrow();
  });
});
