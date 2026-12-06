// Statistiques utilisées pour la référence de la carte.

/** Médiane pondérée exacte. Tri natif d'un Float64Array dont chaque clé combine la valeur (au centime) et l'indice :
 *  bien plus rapide qu'un tri d'objets avec comparateur, sur 35 000 communes à chaque mouvement de curseur. */
export function medianePonderee(v: ArrayLike<number>, w: ArrayLike<number | null>): number | null {
  const n = v.length;
  if (n >= 65536) throw new Error('medianePonderee : trop de valeurs');
  const cles = new Float64Array(n);
  let m = 0, tot = 0;
  for (let i = 0; i < n; i++) {
    const wi = w[i];
    if (!(wi! > 0) || Number.isNaN(v[i])) continue;
    cles[m++] = (Math.round(v[i] * 100) + 2 ** 30) * 65536 + i;
    tot += wi!;
  }
  if (!m) return null;
  const tri = cles.subarray(0, m).sort();
  let acc = 0;
  for (let k = 0; k < m; k++) {
    const i = tri[k] % 65536;
    acc += w[i]!;
    if (acc >= tot / 2) return v[i];
  }
  return null;
}
