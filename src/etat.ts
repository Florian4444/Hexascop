// État partagé de l'application (paramètres, données chargées, référence).
import type { Communes, Departement, Meta } from './data';
import { calcCommune, calcDepartement, type Detail, type Params } from './calc';

export const DEFAUTS: Params = { salaire: 2500, salaireMode: 'perso', logement: 'app', surface: 45, km: 0, carburant: 'gazole', conso: 6.5, panierBase: 1367, impot: true };

export type IndicateurId = 'rav' | 'loyer' | 'achat' | 'bien' | 'votrebien' | 'revenu' | 'salaire';

export const etat = {
  params: { ...DEFAUTS, ...JSON.parse(localStorage.getItem('ccvi-params') ?? '{}') } as Params,
  meta: null as unknown as Meta,
  deps: [] as Departement[],
  depByCode: new Map<string, Departement>(),
  communes: null as Communes | null,
  idx: new Map<string, number>(),
  chezMoi: JSON.parse(localStorage.getItem('ccvi-chezmoi') ?? 'null') as { code: string; nom: string } | null,
  reference: { rav: null as number | null, libelle: '' },
  indicateur: 'rav' as IndicateurId,
};

export function detailCommune(i: number): Detail {
  const c = etat.communes!;
  return calcCommune(i, c, etat.depByCode.get(c.dep[i]), etat.meta, etat.params);
}
export function detailDepartement(code: string): Detail | null {
  const d = etat.depByCode.get(code);
  return d ? calcDepartement(d, etat.meta, etat.params) : null;
}
/** Départements absents de DVF : Alsace-Moselle (livre foncier, géré à part) et Mayotte. */
export const HORS_DVF = new Set(['57', '67', '68', '976']);
export const raisonHorsDvf = (dep: string) =>
  dep === '976' ? 'Mayotte n’est pas couverte par les données de ventes DVF.' : 'L’Alsace-Moselle n’est pas couverte par les données de ventes DVF : la publicité foncière y relève du livre foncier, géré à part.';
export const ecartRef = (r: number | null) => (r == null || etat.reference.rav == null ? null : r - etat.reference.rav);
export const nomDep = (code: string) => etat.depByCode.get(code)?.nom ?? code;

/** Échappe le texte inséré dans le HTML (noms de communes, saisies). */
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
