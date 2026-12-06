// Géométries : simplification et export TopoJSON (communes découpées par département).
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import mapshaper from 'mapshaper';
import { CACHE, OUT, log } from '../lib/util.js';

const TMP = path.join(CACHE, 'tmp');

async function run(cmd, inputs) {
  return mapshaper.applyCommands(cmd, inputs);
}

/**
 * Renvoie les points intérieurs (pour les étiquettes, la recherche et le vol de caméra)
 * et écrit les TopoJSON simplifiés.
 */
export async function buildGeo({ communes, departements, regions }, opts) {
  await fsp.mkdir(TMP, { recursive: true });
  const outGeo = path.join(OUT, 'geo');
  await fsp.mkdir(path.join(outGeo, 'communes'), { recursive: true });

  // Points intérieurs (calculés sur la géométrie non simplifiée).
  const pts = await run('-i communes.json -points inner -each "x=+this.x.toFixed(4); y=+this.y.toFixed(4)" -o format=json', {
    'communes.json': communes,
  });
  const centres = new Map();
  for (const r of JSON.parse(pts['communes.json'])) centres.set(r.code, [r.x, r.y]);

  // Communes : simplification puis découpage par département.
  const keep = (p) => ({ c: p.code });
  const slim = {
    type: 'FeatureCollection',
    features: communes.features.map((f) => ({ type: 'Feature', properties: { ...keep(f.properties), dep: f.properties.dep }, geometry: f.geometry })),
  };
  const res = await run(
    `-i communes.json -simplify interval=${opts.intervalCommunes} keep-shapes -clean ` +
      `-split dep -drop fields=dep -o singles format=topojson quantization=${opts.quantization} id-field=c`,
    { 'communes.json': slim },
  );
  let total = 0;
  for (const [name, content] of Object.entries(res)) {
    const dep = name.replace(/^communes-?/, '').replace(/\.json$/, '');
    const dest = path.join(outGeo, 'communes', `${dep}.json`);
    await fsp.writeFile(dest, content);
    total += Buffer.byteLength(content);
  }
  log(`TopoJSON communes : ${Object.keys(res).length} fichiers départementaux, ${(total / 1024 / 1024).toFixed(2)} Mo`);

  // Intercommunalités : contours des communes fusionnés (avant simplification, pour des limites communes exactes).
  const ep = await run(
    `-i communes.json -dissolve epci -simplify interval=${opts.intervalEpci} keep-shapes -clean -o format=topojson quantization=${opts.quantization} id-field=epci out.json`,
    { 'communes.json': { type: 'FeatureCollection', features: communes.features.map((f) => ({ type: 'Feature', properties: { epci: f.properties.epci }, geometry: f.geometry })) } },
  );
  await fsp.writeFile(path.join(outGeo, 'epci.json'), ep['out.json']);
  log(`TopoJSON intercommunalités : ${(Buffer.byteLength(ep['out.json']) / 1024 / 1024).toFixed(2)} Mo`);

  // Départements et régions.
  for (const [nom, fc, interval] of [
    ['departements', departements, opts.intervalDepartements],
    ['regions', regions, opts.intervalRegions],
  ]) {
    const r = await run(
      `-i in.json -simplify interval=${interval} keep-shapes -clean -o format=topojson quantization=${opts.quantization} id-field=code out.json`,
      { 'in.json': fc },
    );
    await fsp.writeFile(path.join(outGeo, `${nom}.json`), r['out.json']);
  }
  return centres;
}
