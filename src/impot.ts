// Impôt sur le revenu d'une personne seule (1 part), estimé à partir d'un salaire net mensuel.
// Sources (service-public.gouv.fr, pages consultées le 6 décembre 2026) :
//  - barème et décote : F1419 et F34328, barème de la loi de finances pour 2026 (revenus de 2025) ;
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

/** Impôt brut diminué de la décote (personne seule), puis seuil de mise en recouvrement. */
export function impotApresDecote(brut: number): number {
  const decote = brut <= DECOTE.plafond ? Math.max(0, DECOTE.forfait - DECOTE.taux * brut) : 0;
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
