// État partagé de l'application (paramètres, données chargées, référence).
import { chargerGroupes, groupesPresents, type Communes, type Departement, type Groupe, type Meta } from './data';
import { calcCommune, calcDepartement, type Detail, type Params, type Trajet } from './calc';
import { DEFAUTS } from './commun';
import type { ContexteFiche } from './fiche';
import { habite } from './lieux';

export { DEFAUTS, HORS_DVF, raisonHorsDvf, esc } from './commun';

export type IndicateurId = 'rav' | 'aideslog' | 'loyer' | 'achat' | 'bien' | 'votrebien' | 'surfaceachat' | 'annees' | 'evolution' | 'ventes' | 'revenu' | 'salaire'
  | 'chomage' | 'emplois' | 'evolemploi' | 'evolpop' | 'proprietaires' | 'sociaux' | 'residsec' | 'vacants'
  | 'medecins' | 'fibre' | 'catnat' | 'chaleur' | 'gare' | 'transports'
  | 'ilogement' | 'iservices' | 'idynamisme' | 'iattractivite' | 'iclimat' | 'famille' | 'trajet'
  | 'particules' | 'dioxyde' | 'temperature' | 'gel' | 'eau' | 'prixeau' | 'cambriolages' | 'violences' | 'dpe' | 'construction' | 'creations' | 'bornes';

/** Indicateurs du recensement (groupe de colonnes « territoire »). */
export const INDICATEURS_TERRITOIRE: IndicateurId[] = ['chomage', 'emplois', 'evolemploi', 'evolpop', 'proprietaires', 'sociaux', 'residsec', 'vacants'];
/** Services, risques et mobilité (groupe de colonnes « cadre »). */
export const INDICATEURS_CADRE: IndicateurId[] = ['medecins', 'fibre', 'catnat', 'chaleur', 'gare', 'transports'];
/** Cadre de vie : air, climat actuel, eau, délinquance, DPE, construction, créations d'entreprises, bornes (groupe « vie »). */
export const INDICATEURS_VIE: IndicateurId[] = ['particules', 'dioxyde', 'temperature', 'gel', 'eau', 'prixeau', 'cambriolages', 'violences', 'dpe', 'construction', 'creations', 'bornes'];

export const etat = {
  params: { ...DEFAUTS, ...JSON.parse(localStorage.getItem('ccvi-params') ?? '{}') } as Params,
  meta: null as unknown as Meta,
  deps: [] as Departement[],
  depByCode: new Map<string, Departement>(),
  communes: null as Communes | null,
  idx: new Map<string, number>(),
  /** Commune « J'habite » de Mes lieux : référence de couleur de la carte. */
  chezMoi: ((h) => (h ? { code: h.code, nom: h.nom } : null))(habite()) as { code: string; nom: string } | null,
  reference: { rav: null as number | null, libelle: '' },
  indicateur: 'rav' as IndicateurId,
  /** Niveau de la carte : automatique (départements puis communes) ou imposé. */
  niveau: 'auto' as 'auto' | 'region' | 'departement' | 'epci' | 'hexagone',
  /** Année du prix d'achat au m² (curseur temporel) ; null : période récente (deux dernières années). */
  annee: null as number | null,
  /** Second indicateur de la carte bivariée ; null : carte d'un seul indicateur. */
  croiser: null as IndicateurId | null,
  /** Lieu de travail choisi (commune) : trajets domicile-travail comptés dans le carburant. */
  travail: JSON.parse(localStorage.getItem('ccvi-travail') ?? 'null') as { code: string; nom: string } | null,
  /** Trajets en voiture vers le lieu de travail, par commune (minutes, km ; AU_DELA : plus loin que la durée calculée). */
  trajets: null as { code: string; min: Uint8Array; km: Uint8Array; limite: number; erreur?: boolean } | null,
};

/** Valeur des tableaux de trajets pour une commune au-delà de la durée calculée. */
export const AU_DELA = 255;
/** Trajet vers le lieu de travail : undefined sans lieu de travail (ou trajets pas encore chargés), null s'il est trop loin. */
export function trajetCommune(i: number): Trajet | null | undefined {
  const t = etat.trajets;
  if (!etat.travail || !t || t.code !== etat.travail.code || t.erreur) return undefined;
  const m = t.min[i];
  return m === AU_DELA ? null : { min: m, km: t.km[i] };
}
/** Trajets du lieu de travail choisi déjà chargés (ou aucun lieu de travail). */
export const trajetsPrets = () => !etat.travail || !etat.meta?.sources.trajets || etat.trajets?.code === etat.travail.code;

export function detailCommune(i: number): Detail {
  const c = etat.communes!;
  return calcCommune(i, c, etat.depByCode.get(c.dep[i]), etat.meta, etat.params, trajetCommune(i));
}
export function detailDepartement(code: string): Detail | null {
  const d = etat.depByCode.get(code);
  return d ? calcDepartement(d, etat.meta, etat.params) : null;
}
export const ecartRef = (r: number | null) => (r == null || etat.reference.rav == null ? null : r - etat.reference.rav);
export const nomDep = (code: string) => etat.depByCode.get(code)?.nom ?? code;


/** Groupes de colonnes communales nécessaires à la carte pour un indicateur et un mode de salaire. */
export function groupesRequis(indicateur: IndicateurId, salaireMode: Params['salaireMode'], croiser = etat.croiser, annee = etat.annee): Groupe[] {
  const g = new Set<Groupe>();
  if (croiser && croiser !== indicateur) for (const x of groupesRequis(croiser, salaireMode, null, null)) g.add(x);
  if (indicateur === 'achat' && annee != null) g.add('series');
  // Indices : colonnes de leurs variables ; famille de communes : sa colonne.
  const parIndice: Partial<Record<IndicateurId, Groupe[]>> = {
    ilogement: ['ventes', 'revenus', 'appartements'], iservices: ['cadre'], idynamisme: ['territoire'],
    iattractivite: ['territoire', 'ventes'], iclimat: ['cadre'], famille: ['typologie'],
  };
  for (const x of parIndice[indicateur] ?? []) g.add(x);
  if (['achat', 'bien', 'votrebien', 'surfaceachat', 'annees', 'evolution', 'ventes'].includes(indicateur)) g.add('ventes');
  if (indicateur === 'revenu') g.add('revenus');
  if (INDICATEURS_TERRITOIRE.includes(indicateur)) g.add('territoire');
  if (INDICATEURS_CADRE.includes(indicateur)) g.add('cadre');
  if (INDICATEURS_VIE.includes(indicateur)) g.add('vie');
  if (indicateur === 'salaire' || salaireMode === 'local') g.add('salaires');
  return [...g];
}
/** Colonnes prêtes pour l'état courant de la carte (sinon, une mise à jour attend leur chargement). */
export const colonnesPretes = () => !etat.communes || groupesPresents(etat.communes, groupesRequis(etat.indicateur, etat.params.salaireMode));
/** Charge ce qu'il faut pour un indicateur, un mode de salaire, un croisement et une année (rien si les communes ne sont pas encore là). */
export const assurerColonnes = (indicateur = etat.indicateur, salaireMode = etat.params.salaireMode, croiser = etat.croiser, annee = etat.annee) =>
  etat.communes ? chargerGroupes(etat.communes, groupesRequis(indicateur, salaireMode, croiser, annee)) : Promise.resolve();


/** Contexte de rendu de la fiche à partir de l'état de la carte. */
export const contexteFiche = (): ContexteFiche => ({
  c: etat.communes!, meta: etat.meta, params: etat.params, dep: (code) => etat.depByCode.get(code),
  reference: etat.reference, chezMoi: etat.chezMoi, travail: etat.travail, trajet: trajetCommune, limiteTrajet: etat.trajets?.limite,
});
