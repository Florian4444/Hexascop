// Historique des données : éditions des séries suivies et changements significatifs entre deux éditions.
// Fonctions pures, sans accès disque (testées dans tests/historique.test.js) ; le script scripts/historiser.js
// s'occupe de lire public/data, de garder les éditions dans le dossier d'historique et d'écrire les fichiers publiés.
import crypto from 'node:crypto';

/** Décode les codes Insee de communes.json (écarts successifs, voir scripts/build-data.js et src/data.ts). */
export function decoderCodes(dep, cs) {
  const codes = new Array(cs.length);
  let prevDep = '', suf = 0;
  for (let i = 0; i < cs.length; i++) {
    const d = dep[i];
    suf = d === prevDep ? suf + cs[i] : cs[i];
    prevDep = d;
    codes[i] = d + String(suf).padStart(5 - d.length, '0');
  }
  return codes;
}

/** Empreinte stable de valeurs (objet ou tableau) : deux éditions identiques ont la même empreinte. */
export function empreinte(valeurs) {
  const texte = JSON.stringify(valeurs, Object.keys(valeurs).sort());
  return crypto.createHash('sha256').update(texte).digest('hex').slice(0, 16);
}
/** Empreinte d'un objet { code: valeurs } indépendante de l'ordre des clés. */
export function empreinteParCode(parCode) {
  const h = crypto.createHash('sha256');
  for (const k of Object.keys(parCode).sort()) h.update(`${k}=${JSON.stringify(parCode[k])};`);
  return h.digest('hex').slice(0, 16);
}

const arrondi = (v, n = 2) => Math.round(v * 10 ** n) / 10 ** n;

/**
 * Écart significatif entre deux valeurs d'une colonne, ou null.
 * Seuils (tous ceux indiqués doivent être dépassés) : `relatif` en %, `absolu` dans l'unité de la colonne.
 * `nAvant`, `nApres` : nombre d'observations (ventes…), exigé au moins `min_effectif` dans les deux éditions.
 * `fragileAvant`, `fragileApres` : estimation fragile (loyers) dans l'une des éditions : écart non signalé.
 */
export function ecartSignificatif(def, avant, apres, { nAvant = null, nApres = null, fragileAvant = false, fragileApres = false } = {}) {
  if (avant == null || apres == null || !Number.isFinite(avant) || !Number.isFinite(apres)) return null;
  if (fragileAvant || fragileApres) return null;
  if (def.min_effectif != null && (nAvant == null || nApres == null || nAvant < def.min_effectif || nApres < def.min_effectif)) return null;
  const ecart = apres - avant;
  if (ecart === 0) return null;
  if (def.absolu != null && Math.abs(ecart) < def.absolu - 1e-9) return null;
  const pct = avant !== 0 ? (ecart / Math.abs(avant)) * 100 : null;
  if (def.relatif != null && (pct == null || Math.abs(pct) < def.relatif - 1e-9)) return null;
  return { avant, apres, ecart: arrondi(ecart, 3), pct: pct == null ? null : arrondi(pct, 1) };
}

/** Estimation de loyer fragile au sens fort (modèle peu explicatif ou intervalle large : bits 1 et 4). */
export const fragileFort = (bits) => bits != null && (bits & 5) !== 0;

/**
 * Compare deux éditions d'une série communale. `avant`, `apres` : { code: { col: valeur, … } }.
 * Seules les communes présentes dans les deux éditions sont comparées (fusions et scissions : ni hausse ni baisse).
 * Retourne les changements significatifs et un résumé.
 */
export function comparerSerie(serie, avant, apres) {
  const changements = [];
  const resume = {};
  for (const def of serie.colonnes) resume[def.col] = { comparees: 0, hausses: 0, baisses: 0, ecarts_pct: [] };
  for (const code of Object.keys(apres)) {
    const a = avant[code], b = apres[code];
    if (!a || !b) continue;
    for (const def of serie.colonnes) {
      const r = resume[def.col];
      if (a[def.col] == null || b[def.col] == null) continue;
      r.comparees++;
      const e = ecartSignificatif(def, a[def.col], b[def.col], {
        nAvant: def.effectif ? a[def.effectif] : null, nApres: def.effectif ? b[def.effectif] : null,
        fragileAvant: def.fragilite ? fragileFort(a[def.fragilite]) : false, fragileApres: def.fragilite ? fragileFort(b[def.fragilite]) : false,
      });
      if (!e) continue;
      if (e.ecart > 0) r.hausses++; else r.baisses++;
      if (e.pct != null) r.ecarts_pct.push(e.pct);
      changements.push({ code, col: def.col, ...e });
    }
  }
  for (const r of Object.values(resume)) {
    const t = r.ecarts_pct.sort((x, y) => x - y);
    r.mediane_ecart_pct = t.length ? t[Math.floor(t.length / 2)] : null;
    delete r.ecarts_pct;
  }
  return { changements, resume };
}

/** Compare deux éditions départementales (carburants) : { dep: { col: valeur } }. */
export function comparerDepartements(serie, avant, apres) {
  return comparerSerie(serie, avant, apres);
}

/**
 * Garde, par commune et par colonne, les `n` changements les plus récents.
 * `journal` : changements cumulés [{ code, col, serie, de, a, le, avant, apres, ecart, pct }].
 */
export function plusRecents(journal, n) {
  const parCle = new Map();
  for (const c of journal) {
    const k = `${c.code}|${c.col}`;
    const l = parCle.get(k) ?? [];
    l.push(c);
    parCle.set(k, l);
  }
  const out = [];
  for (const l of parCle.values()) out.push(...l.sort((x, y) => (x.le < y.le ? 1 : x.le > y.le ? -1 : 0)).slice(0, n));
  return out;
}

/** Identifiant d'édition : série, date de détection et empreinte. */
export const idEdition = (serie, jour, emp) => `${serie}-${jour.replaceAll('-', '')}-${emp.slice(0, 8)}`;
