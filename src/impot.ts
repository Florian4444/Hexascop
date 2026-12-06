// Impôt sur le revenu d'un foyer de salariés (personne seule ou couple marié ou pacsé, avec ou sans enfants),
// estimé à partir des salaires nets mensuels.
// Sources (service-public.gouv.fr, pages consultées le 6 décembre 2026) :
//  - barème et décote : F1419 et F34328, barème de la loi de finances pour 2026 (revenus de 2025) ;
//  - parts de quotient familial et plafonnement : F2705 (couple), F34328 (exemples, parent isolé) ;
//  - déduction forfaitaire de 10 % : F1989 (minimum 509 €, maximum 14 555 €) ;
//  - cotisations salariales du secteur privé : F2302 ; CSG/CRDS : F2971.
// Le barème appliqué aux revenus de 2026 sera fixé par la loi de finances pour 2027 : on utilise le plus récent publié.

/** Tranches du barème progressif pour une part : [plafond annuel, taux]. */
export const BAREME: ReadonlyArray<readonly [number, number]> = [
  [11_600, 0],
  [29_579, 0.11],
  [84_577, 0.3],
  [181_917, 0.41],
  [Infinity, 0.45],
];
export const DECOTE = { plafond: 1_982, forfait: 897, taux: 0.4525 };
export const DECOTE_COUPLE = { plafond: 3_277, forfait: 1_483, taux: 0.4525 };
/** Avantage maximal par demi-part liée aux enfants ; pour un parent isolé, pour la première part (enfant et case T). */
export const PLAFOND_QF = { demiPart: 1_807, parentIsole: 4_262 };
export const ABATTEMENT = { taux: 0.1, min: 509, max: 14_555 };
/** En dessous de ce montant (après décote), l'impôt n'est pas mis en recouvrement. */
export const SEUIL_RECOUVREMENT = 61;

/** Plafond mensuel de la sécurité sociale 2026, assiette des tranches de cotisation (F2302). */
const PSS = 4_005;
const CSG_CRDS_ASSIETTE = 0.9825;
const CSG_CRDS_ASSIETTE_MAX = 4 * PSS; // 192 240 €/an, au-delà assiette à 100 %
const CSG_CRDS_TAUX = 0.092 + 0.005;
const CSG_NON_DEDUCTIBLE_ET_CRDS = 0.024 + 0.005;

function assietteCsg(brut: number): number {
  return Math.min(brut, CSG_CRDS_ASSIETTE_MAX) * CSG_CRDS_ASSIETTE + Math.max(0, brut - CSG_CRDS_ASSIETTE_MAX);
}

/** Cotisations et contributions salariales mensuelles d'un salarié du privé de moins de 65 ans (non cadre). */
export function prelevementsSalarie(brut: number): number {
  const t1 = Math.min(brut, PSS);
  const t2 = Math.max(0, Math.min(brut, 8 * PSS) - PSS);
  const vieillesse = 0.004 * brut + 0.069 * t1;
  const complementaire = 0.0315 * t1 + 0.0864 * t2 + 0.0086 * t1 + 0.0108 * t2 + (brut > PSS ? 0.0014 * (t1 + t2) : 0);
  return vieillesse + complementaire + CSG_CRDS_TAUX * assietteCsg(brut);
}

/** Salaire brut mensuel correspondant à un net avant impôt (inversion par dichotomie). */
export function brutDepuisNet(net: number): number {
  let lo = net, hi = net * 1.6;
  for (let k = 0; k < 50; k++) {
    const mid = (lo + hi) / 2;
    if (mid - prelevementsSalarie(mid) < net) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Net imposable mensuel : le net avant impôt plus la CSG non déductible et la CRDS. */
export function netImposable(net: number): number {
  return net + CSG_NON_DEDUCTIBLE_ET_CRDS * assietteCsg(brutDepuisNet(net));
}

/** Impôt brut annuel d'après le barème, pour un revenu net imposable annuel (1 part). */
export function impotBareme(revenu: number): number {
  let impot = 0, bas = 0;
  for (const [haut, taux] of BAREME) {
    if (revenu <= bas) break;
    impot += (Math.min(revenu, haut) - bas) * taux;
    bas = haut;
  }
  return impot;
}

/** Impôt annuel net dû par une personne seule, à partir de son revenu net imposable annuel (salaires). */
export function impotAnnuel(salairesImposables: number): number {
  const abattement = Math.min(ABATTEMENT.max, Math.max(ABATTEMENT.min, salairesImposables * ABATTEMENT.taux));
  const revenu = Math.max(0, salairesImposables - abattement);
  return impotApresDecote(impotBareme(revenu));
}

/** Impôt brut diminué de la décote (personne seule ou couple), puis seuil de mise en recouvrement. */
export function impotApresDecote(brut: number, couple = false): number {
  const d = couple ? DECOTE_COUPLE : DECOTE;
  const decote = brut <= d.plafond ? Math.max(0, d.forfait - d.taux * brut) : 0;
  const net = Math.max(0, brut - decote);
  return net < SEUIL_RECOUVREMENT ? 0 : net;
}

/** Impôt mensuel moyen (douzième de l'impôt annuel) pour un salaire net mensuel avant impôt. */
const cache = new Map<number, number>();
export function impotMensuel(netMensuel: number): number {
  if (!(netMensuel > 0)) return 0;
  let v = cache.get(netMensuel);
  if (v === undefined) {
    v = impotAnnuel(netImposable(netMensuel) * 12) / 12;
    if (cache.size > 100_000) cache.clear();
    cache.set(netMensuel, v);
  }
  return v;
}

// ——— Foyer : couple marié ou pacsé (imposition commune) et enfants à charge ———

export interface Foyer {
  couple: boolean;
  /** Enfants à charge, en résidence principale (pas de garde alternée). */
  enfants: number;
}

/** Parts de base (1 ou 2) et parts du foyer : ½ part pour chacun des deux premiers enfants, 1 part à partir du 3e,
 * ½ part supplémentaire pour un parent isolé (case T). */
export function partsFoyer(f: Foyer): { base: number; parts: number } {
  const base = f.couple ? 2 : 1;
  const n = Math.max(0, Math.floor(f.enfants));
  const enfants = n <= 2 ? n / 2 : 1 + (n - 2);
  return { base, parts: base + enfants + (!f.couple && n > 0 ? 0.5 : 0) };
}

/** Impôt brut du foyer après plafonnement des effets du quotient familial, pour un revenu net imposable annuel. */
export function impotBrutFoyer(revenu: number, f: Foyer): number {
  const { base, parts } = partsFoyer(f);
  const avec = impotBareme(revenu / parts) * parts;
  if (parts === base) return avec;
  const sans = impotBareme(revenu / base) * base;
  const demiParts = Math.round((parts - base) * 2);
  const plafond = f.couple ? demiParts * PLAFOND_QF.demiPart : PLAFOND_QF.parentIsole + Math.max(0, demiParts - 2) * PLAFOND_QF.demiPart;
  return Math.max(avec, sans - plafond);
}

/** Impôt net annuel d'un foyer, à partir de son revenu net imposable annuel (après déduction de 10 %). */
export function impotFoyer(revenu: number, f: Foyer): number {
  return impotApresDecote(impotBrutFoyer(Math.max(0, revenu), f), f.couple);
}

/** Impôt annuel d'un foyer de salariés : déduction forfaitaire de 10 % appliquée à chaque salaire. */
export function impotAnnuelFoyer(salairesImposables: number[], f: Foyer): number {
  const revenu = salairesImposables.filter((s) => s > 0)
    .reduce((t, s) => t + s - Math.min(ABATTEMENT.max, Math.max(ABATTEMENT.min, s * ABATTEMENT.taux)), 0);
  return impotFoyer(Math.max(0, revenu), f);
}

const cacheFoyer = new Map<string, number>();
/** Impôt mensuel moyen d'un foyer pour ses salaires nets mensuels avant impôt (un ou deux). */
export function impotMensuelFoyer(netsMensuels: number[], f: Foyer): number {
  const nets = netsMensuels.filter((n) => n > 0);
  if (!nets.length) return 0;
  if (!f.couple && !f.enfants && nets.length === 1) return impotMensuel(nets[0]);
  const cle = `${nets.join('|')}|${f.couple ? 1 : 0}|${f.enfants}`;
  let v = cacheFoyer.get(cle);
  if (v === undefined) {
    v = impotAnnuelFoyer(nets.map((n) => netImposable(n) * 12), f) / 12;
    if (cacheFoyer.size > 100_000) cacheFoyer.clear();
    cacheFoyer.set(cle, v);
  }
  return v;
}
