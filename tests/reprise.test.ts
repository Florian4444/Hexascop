import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { reprendre, CLES_REPRISES, PREFIXE_REPRISE } from '../src/reprise';
import { CLES_TRANSMISES, ecrireRedirections, normaliserAdresse, pageRedirection } from '../scripts/redirections.js';

const stockage = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } };
};
const lien = (o: unknown) => `${PREFIXE_REPRISE}${encodeURIComponent(JSON.stringify(o))}`;

describe('reprise des réglages après changement d’adresse', () => {
  it('l’ancienne adresse transmet exactement les clés que la nouvelle accepte', () => {
    expect([...CLES_TRANSMISES].sort()).toEqual(Object.keys(CLES_REPRISES).sort());
  });

  it('range réglages, lieux suivis et refus de la mesure', () => {
    const s = stockage();
    const repris = reprendre(lien({
      'ccvi-params': '{"salaire":2100}', 'hx-lieux': '[{"code":"44109"}]', 'ccvi-chezmoi': '{"code":"44109","nom":"Nantes"}',
      'hx-mesure-refusee': '1', 'hx-premiere-visite': '2026-11-02',
    }), s);
    expect(repris.sort()).toEqual(['ccvi-chezmoi', 'ccvi-params', 'hx-lieux', 'hx-mesure-refusee', 'hx-premiere-visite']);
    expect(s.m.get('hx-lieux')).toBe('[{"code":"44109"}]');
  });

  it('ne remplace jamais une valeur déjà enregistrée à la nouvelle adresse', () => {
    const s = stockage({ 'ccvi-params': '{"salaire":3000}' });
    reprendre(lien({ 'ccvi-params': '{"salaire":2100}' }), s);
    expect(s.m.get('ccvi-params')).toBe('{"salaire":3000}');
  });

  it('ignore les clés inconnues et les valeurs invalides (qui casseraient la page)', () => {
    const s = stockage();
    const repris = reprendre(lien({
      'ccvi-params': '{pas du json', 'hx-lieux': '{"code":"1"}', 'hx-mesure-refusee': 'oui', 'hx-premiere-visite': 'hier',
      'autre-cle': 'x', 'ccvi-travail': 42,
    }), s);
    expect(repris).toEqual([]);
    expect(s.m.size).toBe(0);
  });

  it('ignore un fragment illisible ou sans rapport', () => {
    const s = stockage();
    expect(reprendre('#reprise=%E0%A4%A', s)).toEqual([]);
    expect(reprendre('#reprise=%5B1%5D', s)).toEqual([]);
    expect(reprendre('#commune=44109', s)).toEqual([]);
  });
});

describe('pages de redirection de l’ancienne adresse', () => {
  it('normalise la nouvelle adresse', () => {
    expect(normaliserAdresse('hexascop.fr')).toBe('https://hexascop.fr/');
    expect(normaliserAdresse('https://hexascop.fr/')).toBe('https://hexascop.fr/');
    expect(() => normaliserAdresse('http://hexascop.fr')).toThrow();
  });

  it('remplace chaque page par une redirection et retire le reste', () => {
    const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'redir-'));
    const ecrire = (f: string, c = 'x') => { fs.mkdirSync(path.dirname(path.join(dist, f)), { recursive: true }); fs.writeFileSync(path.join(dist, f), c); };
    ['index.html', 'commune/nantes-44109/index.html', '404.html', 'data/meta.json', '_astro/a.js', 'sitemap-0.xml'].forEach((f) => ecrire(f));
    const n = ecrireRedirections(dist, 'https://hexascop.fr', '/Hexascop/');
    expect(n).toBe(3);
    const commune = fs.readFileSync(path.join(dist, 'commune/nantes-44109/index.html'), 'utf8');
    expect(commune).toContain('<link rel="canonical" href="https://hexascop.fr/commune/nantes-44109/">');
    expect(commune).toContain('url=https://hexascop.fr/commune/nantes-44109/');
    expect(fs.readFileSync(path.join(dist, '404.html'), 'utf8')).toContain('noindex');
    expect(fs.existsSync(path.join(dist, 'data'))).toBe(false);
    expect(fs.existsSync(path.join(dist, '_astro'))).toBe(false);
    expect(fs.existsSync(path.join(dist, 'sitemap-0.xml'))).toBe(false);
    fs.rmSync(dist, { recursive: true });
  });

  it('le script envoie vers la même page, paramètres et réglages compris', () => {
    const html = pageRedirection('https://hexascop.fr/', '/Hexascop/', null);
    const js = html.match(/<script>([\s\S]*?)<\/script>/)![1];
    let destination = '';
    const loc = { pathname: '/Hexascop/commune/nantes-44109/', search: '?commune=44109', hash: '', replace: (u: string) => { destination = u; } };
    const ls = { getItem: (k: string) => (k === 'hx-lieux' ? '[{"code":"44109"}]' : null) };
    new Function('location', 'localStorage', js)(loc, ls);
    expect(destination.startsWith('https://hexascop.fr/commune/nantes-44109/?commune=44109#reprise=')).toBe(true);
    const s = stockage();
    reprendre(destination.slice(destination.indexOf('#')), s);
    expect(s.m.get('hx-lieux')).toBe('[{"code":"44109"}]');
  });
});
