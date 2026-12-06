// Calcul du « reste à vivre » : salaire − impôt sur le revenu − loyer − carburant − panier ajusté selon la zone.
import type { Communes, Departement, Meta } from './data';
import { impotMensuel } from './impot';

export type Logement = 'app' | 'mai';
export type Carburant = 'gazole' | 'e10';

export interface Params {
  salaire: number;
  /** « perso » : le salaire saisi ; « local » : le salaire net moyen de chaque lieu (Insee). */
  salaireMode: 'perso' | 'local';
  logement: Logement;
  surface: number;
  km: number;
  carburant: Carburant;
  conso: number; // L/100 km
  panierBase: number; // €/mois au niveau de prix de référence
  /** Déduire l'impôt sur le revenu estimé (personne seule, barème le plus récent). */
  impot: boolean;
}

/** Seuil retenu pour choisir l'indicateur ANIL T1-T2 ou T3 et plus. */
export const SEUIL_T12_M2 = 55;

export interface Detail {
  salaire: number | null;
  salaireSource: 'perso' | 'commune' | 'epci' | 'departement' | null;
  /** Impôt sur le revenu mensuel moyen ; 0 si le calcul est désactivé. */
  impot: number | null;
  loyerM2: number | null;
  loyer: number | null;
  indicateur: 'app12' | 'app3' | 'mai';
  carbuPrix: number | null;
  carbuLibelle: string;
  carbu: number | null;
  panierCoef: number | null;
  panier: number | null;
  rav: number | null;
  manque: string[];
}

function finish(p: Params, sal: { v: number | null; src: Detail['salaireSource'] }, loyerM2: number | null, indicateur: Detail['indicateur'], carb: Departement['carburant'], coef: number | null): Detail {
  const manque: string[] = [];
  if (sal.v == null) manque.push('salaire');
  const impot = sal.v == null ? null : p.impot ? impotMensuel(sal.v) : 0;
  const loyer = loyerM2 != null ? loyerM2 * p.surface : null;
  if (loyer == null) manque.push('loyer');

  let carbuPrix: number | null = null;
  let carbuLibelle = p.carburant === 'gazole' ? 'gazole' : 'SP95-E10';
  if (p.km > 0) {
    if (p.carburant === 'gazole') carbuPrix = carb?.gazole ?? null;
    else {
      carbuPrix = carb?.e10 ?? null;
      // Pas d'E10 dans le flux (Corse) : SP95 affiché sous son propre nom, jamais en silence.
      if (carbuPrix == null && carb?.sp95 != null) { carbuPrix = carb.sp95; carbuLibelle = 'SP95 (E10 indisponible)'; }
    }
  }
  const carbu = p.km > 0 ? (carbuPrix != null ? (p.km * p.conso * carbuPrix) / 100 : null) : 0;
  if (carbu == null) manque.push('carburant');

  const panier = coef != null ? p.panierBase * coef : null;
  if (panier == null) manque.push('panier');
  const rav = manque.length ? null : sal.v! - impot! - loyer! - carbu! - panier!;
  return { salaire: sal.v, salaireSource: sal.v == null ? null : sal.src, impot, loyerM2, loyer, indicateur, carbuPrix, carbuLibelle, carbu, panierCoef: coef, panier, rav, manque };
}

const indicateurOf = (p: Params): Detail['indicateur'] =>
  p.logement === 'mai' ? 'mai' : p.surface < SEUIL_T12_M2 ? 'app12' : 'app3';

export function calcCommune(i: number, c: Communes, dep: Departement | undefined, meta: Meta, p: Params): Detail {
  const ind = indicateurOf(p);
  const loyerM2 = ind === 'mai' ? c.lm[i] : ind === 'app12' ? c.la12[i] : c.la3[i];
  const zone = meta.panier.zones[c.zones[c.z[i]]];
  // Salaire local : celui de la commune, sinon de l'intercommunalité, sinon du département, toujours signalé comme tel.
  const sal = p.salaireMode === 'perso' ? { v: p.salaire, src: 'perso' as const }
    : c.sal[i] != null ? { v: c.sal[i], src: 'commune' as const }
    : c.salx[i] != null ? { v: c.salx[i], src: 'epci' as const }
    : { v: dep?.salaire ?? null, src: 'departement' as const };
  return finish(p, sal, loyerM2, ind, dep?.carburant ?? null, zone ? 1 + zone.ecart_pct / 100 : null);
}

export function calcDepartement(d: Departement, meta: Meta, p: Params): Detail {
  const ind = indicateurOf(p);
  const loyerM2 = d.loyer[ind];
  // Coefficient de panier pondéré par la population des zones du département.
  const parts = Object.entries(d.zones);
  const coef = parts.length ? parts.reduce((s, [z, w]) => s + w * (1 + meta.panier.zones[z].ecart_pct / 100), 0) : null;
  const sal = p.salaireMode === 'perso' ? { v: p.salaire, src: 'perso' as const } : { v: d.salaire ?? null, src: 'departement' as const };
  return finish(p, sal, loyerM2, ind, d.carburant, coef);
}

/** Bits de fragilité ANIL pour l'indicateur de loyer utilisé. */
export function fragilite(i: number, c: Communes, p: Params): number | null {
  const ind = indicateurOf(p);
  return ind === 'mai' ? c.fm[i] : ind === 'app12' ? c.fa12[i] : c.fa3[i];
}
