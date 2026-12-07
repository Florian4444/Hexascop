// Typologie des territoires : regroupement des communes en familles par k-moyennes sur des caractéristiques
// standardisées, puis nom et description de chaque famille d'après son profil. Déterministe (graine fixe).
// Une commune dont trop de caractéristiques manquent n'est rangée dans aucune famille (donnée indisponible).

/** Caractéristiques : colonne, transformation, et mots pour décrire une famille au-dessus (+) ou au-dessous (−) de la moyenne. */
export const VARIABLES = [
  { id: 'pop', lib: 'population', f: (v) => (v > 0 ? Math.log10(v) : null) },
  { id: 'rev', lib: 'niveau de vie médian', plus: 'aisées', moins: 'modestes' },
  { id: 'cho', lib: 'taux de chômage', plus: 'à chômage élevé', moins: 'à faible chômage' },
  { id: 'ice', lib: 'emplois pour 100 actifs occupés', f: (v) => Math.log1p(v), plus: 'pôles d’emploi', moins: 'résidentielles' },
  { id: 'prop', lib: 'part de propriétaires', plus: 'de propriétaires', moins: 'de locataires' },
  { id: 'rs', lib: 'part de résidences secondaires', f: (v) => Math.log1p(v), plus: 'touristiques', moins: null },
  { id: 'apl', lib: 'accès aux médecins généralistes', plus: 'bien pourvues en médecins', moins: 'peu pourvues en médecins' },
  { id: 'gar', lib: 'distance à une gare', f: (v) => Math.log1p(v), plus: 'éloignées des gares', moins: 'proches d’une gare' },
  { id: 'evp', lib: 'évolution de la population', plus: 'en croissance', moins: 'en déclin démographique' },
  { id: 'jtc', lib: 'jours très chauds en 2050', plus: 'exposées aux fortes chaleurs', moins: 'peu exposées à la chaleur' },
  { id: 'pm', lib: 'prix des maisons au m²', f: (v) => (v > 0 ? Math.log10(v) : null), plus: 'chères', moins: 'abordables' },
];
export const MIN_CONNUES = 8;

/** Générateur pseudo-aléatoire à graine (mulberry32). */
function alea(graine) {
  let a = graine >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const mediane = (v) => {
  const s = v.filter((x) => x != null && Number.isFinite(x)).sort((a, b) => a - b);
  if (!s.length) return null;
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/**
 * cols : colonnes communales (pop, rev, cho, ice, prop, rs, apl, gar, evp, jtc, pm), même longueur.
 * Renvoie la famille de chaque commune (null : trop de données manquantes) et la description des familles.
 */
export function typologie(cols, { k = 8, essais = 6, graine = 20251, iterations = 60 } = {}) {
  const n = cols.pop.length;
  const F = VARIABLES.length;
  // Valeurs transformées puis centrées-réduites (NaN : inconnue).
  const z = new Float64Array(n * F).fill(NaN);
  VARIABLES.forEach((v, f) => {
    const t = cols[v.id].map((x) => (x == null ? null : v.f ? v.f(x) : x));
    const ok = t.filter((x) => x != null && Number.isFinite(x));
    const moy = ok.reduce((a, b) => a + b, 0) / ok.length;
    const et = Math.sqrt(ok.reduce((a, b) => a + (b - moy) ** 2, 0) / ok.length) || 1;
    // Écrêtage à ±3 écarts-types : quelques valeurs extrêmes (outre-mer, grandes villes) ne font pas une famille à elles seules.
    for (let i = 0; i < n; i++) if (t[i] != null && Number.isFinite(t[i])) z[i * F + f] = Math.max(-3, Math.min(3, (t[i] - moy) / et));
  });
  const retenues = [];
  for (let i = 0; i < n; i++) {
    let m = 0;
    for (let f = 0; f < F; f++) if (!Number.isNaN(z[i * F + f])) m++;
    if (m >= MIN_CONNUES) retenues.push(i);
  }
  // Distance sur les caractéristiques connues, ramenée au nombre total de caractéristiques.
  const dist = (i, c, f0 = 0) => {
    let s = 0, m = 0;
    for (let f = f0; f < F; f++) { const a = z[i * F + f]; if (Number.isNaN(a)) continue; s += (a - c[f]) ** 2; m++; }
    return (s * F) / m;
  };
  let meilleur = null;
  const r = alea(graine);
  for (let e = 0; e < essais; e++) {
    // Initialisation k-means++.
    const centres = [];
    const premier = retenues[Math.floor(r() * retenues.length)];
    centres.push(Array.from({ length: F }, (_, f) => (Number.isNaN(z[premier * F + f]) ? 0 : z[premier * F + f])));
    const d2 = new Float64Array(retenues.length).fill(Infinity);
    while (centres.length < k) {
      let tot = 0;
      retenues.forEach((i, j) => { d2[j] = Math.min(d2[j], dist(i, centres[centres.length - 1])); tot += d2[j]; });
      let x = r() * tot, j = 0;
      while (j < retenues.length - 1 && (x -= d2[j]) > 0) j++;
      const i = retenues[j];
      centres.push(Array.from({ length: F }, (_, f) => (Number.isNaN(z[i * F + f]) ? 0 : z[i * F + f])));
    }
    const lab = new Int8Array(n).fill(-1);
    let inertie = 0;
    for (let it = 0; it < iterations; it++) {
      let change = 0;
      inertie = 0;
      for (const i of retenues) {
        let b = 0, bd = Infinity;
        for (let c = 0; c < k; c++) { const d = dist(i, centres[c]); if (d < bd) { bd = d; b = c; } }
        if (lab[i] !== b) { lab[i] = b; change++; }
        inertie += bd;
      }
      // Nouveaux centres : moyenne des valeurs connues des communes de la famille.
      const s = Array.from({ length: k }, () => new Float64Array(F)), m = Array.from({ length: k }, () => new Float64Array(F));
      for (const i of retenues) for (let f = 0; f < F; f++) { const a = z[i * F + f]; if (!Number.isNaN(a)) { s[lab[i]][f] += a; m[lab[i]][f]++; } }
      for (let c = 0; c < k; c++) for (let f = 0; f < F; f++) if (m[c][f]) centres[c][f] = s[c][f] / m[c][f];
      if (!change) break;
    }
    if (!meilleur || inertie < meilleur.inertie) meilleur = { inertie, lab: Int8Array.from(lab), centres: centres.map((c) => [...c]) };
  }
  // Familles triées de la plus peuplée (médiane) à la moins peuplée.
  const membres = Array.from({ length: k }, () => []);
  for (const i of retenues) membres[meilleur.lab[i]].push(i);
  const ordre = [...membres.keys()].sort((a, b) => meilleur.centres[b][0] - meilleur.centres[a][0]);
  const rang = new Map(ordre.map((c, j) => [c, j]));
  const typ = Array.from({ length: n }, (_, i) => (meilleur.lab[i] >= 0 ? rang.get(meilleur.lab[i]) : null));
  const medFrance = Object.fromEntries(VARIABLES.map((v) => [v.id, mediane(retenues.map((i) => cols[v.id][i]))]));
  const familles = ordre.map((c) => {
    const ids = membres[c];
    const centre = meilleur.centres[c];
    const medianes = Object.fromEntries(VARIABLES.map((v) => [v.id, mediane(ids.map((i) => cols[v.id][i]))]));
    const popMed = medianes.pop ?? 0;
    // Noms féminins pluriels, pour accorder les traits (« aisées », « touristiques »…).
    const taille = popMed >= 5000 ? 'Villes' : popMed >= 1500 ? 'Petites villes' : popMed >= 500 ? 'Communes rurales' : 'Petites communes rurales';
    // Traits : caractéristiques les plus éloignées de la moyenne (hors population), avec leur sens.
    const traits = VARIABLES.map((v, f) => ({ v, zc: centre[f] })).filter(({ v, zc }) => v.id !== 'pop' && (zc > 0 ? v.plus : v.moins))
      .sort((a, b) => Math.abs(b.zc) - Math.abs(a.zc)).filter(({ zc }) => Math.abs(zc) >= 0.35)
      .map(({ v, zc }) => ({ id: v.id, sens: zc > 0 ? 1 : -1, mot: zc > 0 ? v.plus : v.moins, z: Math.round(zc * 100) / 100 }));
    return {
      taille, traits, medianes,
      effectif: ids.length,
      habitants: ids.reduce((a, i) => a + (cols.pop[i] ?? 0), 0),
    };
  });
  // Nom : taille et deux traits ; un troisième si deux familles portaient le même nom.
  const nommer = (fa, nb) => `${fa.taille} ${fa.traits.slice(0, nb).map((t) => t.mot).join(nb > 2 ? ', ' : ' et ').replace(/, ([^,]*)$/, ' et $1')}`.trim();
  familles.forEach((fa) => { fa.nom = nommer(fa, 2); });
  for (let tour = 3; tour <= 4; tour++) {
    const vus = new Map();
    familles.forEach((fa) => vus.set(fa.nom, (vus.get(fa.nom) ?? 0) + 1));
    familles.forEach((fa) => { if (vus.get(fa.nom) > 1) fa.nom = nommer(fa, tour); });
  }
  return { typ, familles, medianes_france: medFrance, variables: VARIABLES.map((v) => ({ id: v.id, lib: v.lib })), min_connues: MIN_CONNUES, k };
}
