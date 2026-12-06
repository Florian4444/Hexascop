// Indicateurs affichés sur la carte (et dans les classements).
import type { IndicateurId } from './etat';
import { etat, detailCommune, detailDepartement } from './etat';
import { SEUIL_T12_M2, capaciteAchat } from './calc';
import { euros, eurM2, entier, INDISPO } from './format';
import { bornesQuantiles } from './scale';

export interface Indicateur {
  id: IndicateurId;
  groupe: 'Budget' | 'Immobilier' | 'Revenus';
  court: string;
  libelle: () => string;
  unite: string;
  fmt: (v: number | null) => string;
  commune: (i: number) => number | null;
  departement: (code: string) => number | null;
  pas: number;
  /** Indicateur issu de DVF (indisponible en Alsace-Moselle et à Mayotte). */
  dvf?: boolean;
}

const nf1 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
const biens = () => (etat.params.logement === 'mai' ? 'maisons' : 'appartements');
const periodeEvolution = () => {
  const a = etat.meta?.sources.achat;
  return a?.debut ? `${a.debut.join('-')} → ${a.annees.join('-')}` : 'période indisponible';
};
/** Revenus nets mensuels du ménage et budget d'achat (emprunt HCSF + apport) pour une commune ou un département. */
const budget = (revenu: number | null) => capaciteAchat(revenu, etat.params, etat.meta.credit)?.budget ?? null;
const prixM2Dep = (c: string) => { const d = etat.depByCode.get(c); return d ? (etat.params.logement === 'mai' ? d.achat.mai : d.achat.app) : null; };

const typeLoyer = () => {
  const p = etat.params;
  return p.logement === 'mai' ? 'maison' : p.surface < SEUIL_T12_M2 ? 'appartement T1-T2' : 'appartement T3 et plus';
};

export const INDICATEURS: Record<IndicateurId, Indicateur> = {
  rav: {
    id: 'rav', groupe: 'Budget', court: 'Reste à vivre', unite: '€/mois', pas: 50,
    libelle: () => 'Reste à vivre par mois',
    fmt: euros,
    commune: (i) => detailCommune(i).rav,
    departement: (c) => detailDepartement(c)?.rav ?? null,
  },
  loyer: {
    id: 'loyer', groupe: 'Immobilier', court: 'Loyer au m²', unite: '€/m²', pas: 0.5,
    libelle: () => `Loyer d’annonce charges comprises, ${typeLoyer()} (€/m²)`,
    fmt: (v) => eurM2(v),
    commune: (i) => detailCommune(i).loyerM2,
    departement: (c) => detailDepartement(c)?.loyerM2 ?? null,
  },
  achat: {
    id: 'achat', groupe: 'Immobilier', court: 'Prix d’achat au m²', unite: '€/m²', pas: 100, dvf: true,
    libelle: () => `Prix de vente médian, ${etat.params.logement === 'mai' ? 'maisons' : 'appartements'}, ${etat.meta.sources.achat.annees.join('-')} (€/m²)`,
    fmt: (v) => (v == null ? eurM2(null) : `${entier(v)} €/m²`),
    commune: (i) => (etat.params.logement === 'mai' ? etat.communes!.pm[i] : etat.communes!.pa[i]),
    departement: (c) => { const d = etat.depByCode.get(c); return d ? (etat.params.logement === 'mai' ? d.achat.mai : d.achat.app) : null; },
  },
  bien: {
    id: 'bien', groupe: 'Immobilier', court: 'Prix d’un bien vendu', unite: '€', pas: 5000, dvf: true,
    libelle: () => `Prix médian d’${etat.params.logement === 'mai' ? 'une maison vendue' : 'un appartement vendu'}, ${etat.meta.sources.achat.annees.join('-')} (€)`,
    fmt: (v) => euros(v),
    commune: (i) => (etat.params.logement === 'mai' ? etat.communes!.pvm[i] : etat.communes!.pva[i]),
    departement: (c) => { const d = etat.depByCode.get(c); return d ? (etat.params.logement === 'mai' ? d.achat.mai_prix : d.achat.app_prix) ?? null : null; },
  },
  votrebien: {
    id: 'votrebien', groupe: 'Immobilier', court: 'Prix pour votre surface', unite: '€', pas: 5000, dvf: true,
    libelle: () => `Prix estimé d’${etat.params.logement === 'mai' ? 'une maison' : 'un appartement'} de ${etat.params.surface} m² (surface × prix médian au m²)`,
    fmt: (v) => euros(v),
    commune: (i) => { const m2 = INDICATEURS.achat.commune(i); return m2 == null ? null : m2 * etat.params.surface; },
    departement: (c) => { const m2 = INDICATEURS.achat.departement(c); return m2 == null ? null : m2 * etat.params.surface; },
  },
  surfaceachat: {
    id: 'surfaceachat', groupe: 'Immobilier', court: 'Surface achetable', unite: 'm²', pas: 5, dvf: true,
    libelle: () => `Surface ${etat.params.logement === 'mai' ? 'de maison' : 'd’appartement'} achetable avec vos revenus (crédit sur ${Math.min(etat.params.duree, etat.meta?.credit?.duree_max_ans ?? 25)} ans, mensualité à 35 % des revenus, taux moyen ${etat.meta?.credit ? `${nf1.format(etat.meta.credit.taux)} %` : INDISPO})`,
    fmt: (v) => (v == null ? INDISPO : `${entier(v)} m²`),
    commune: (i) => { const m2 = INDICATEURS.achat.commune(i); const b = m2 == null ? null : budget(detailCommune(i).salaire); return b == null || m2 == null ? null : b / m2; },
    departement: (c) => { const m2 = prixM2Dep(c); const b = m2 == null ? null : budget(detailDepartement(c)?.salaire ?? null); return b == null || m2 == null ? null : b / m2; },
  },
  annees: {
    id: 'annees', groupe: 'Immobilier', court: 'Années de revenus', unite: 'ans', pas: 0.5, dvf: true,
    libelle: () => `Années de revenus nets du ménage pour ${etat.params.logement === 'mai' ? 'une maison' : 'un appartement'} de ${etat.params.surface} m² (hors frais d’acquisition)`,
    fmt: (v) => (v == null ? INDISPO : `${nf1.format(v)} ans`),
    commune: (i) => { const prix = INDICATEURS.votrebien.commune(i); const r = prix == null ? null : detailCommune(i).salaire; return prix == null || !r ? null : prix / (r * 12); },
    departement: (c) => { const prix = INDICATEURS.votrebien.departement(c); const r = prix == null ? null : detailDepartement(c)?.salaire; return prix == null || !r ? null : prix / (r * 12); },
  },
  evolution: {
    id: 'evolution', groupe: 'Immobilier', court: 'Évolution des prix', unite: '%', pas: 1, dvf: true,
    libelle: () => `Évolution du prix médian au m² des ${biens()}, ${periodeEvolution()} (%)`,
    fmt: (v) => (v == null ? INDISPO : `${v > 0 ? '+' : v < 0 ? '−' : ''}${nf1.format(Math.abs(v))} %`),
    commune: (i) => (etat.params.logement === 'mai' ? etat.communes!.evm[i] : etat.communes!.eva[i]),
    departement: (c) => { const d = etat.depByCode.get(c); return d ? (etat.params.logement === 'mai' ? d.achat.mai_evol : d.achat.app_evol) ?? null : null; },
  },
  ventes: {
    id: 'ventes', groupe: 'Immobilier', court: 'Ventes par an', unite: 'ventes/an', pas: 1, dvf: true,
    libelle: () => `Ventes ${etat.params.logement === 'mai' ? 'de maisons' : 'd’appartements'} par an (moyenne ${etat.meta?.sources.achat.annees.join('-') ?? ''}, ventes retenues)`,
    fmt: (v) => (v == null ? INDISPO : `${nf1.format(v)} par an`),
    commune: (i) => { const n = etat.params.logement === 'mai' ? etat.communes!.nvm[i] : etat.communes!.nva[i]; return n == null ? null : n / (etat.meta.sources.achat.annees.length || 1); },
    departement: (c) => { const d = etat.depByCode.get(c); return d ? (etat.params.logement === 'mai' ? d.achat.mai_n : d.achat.app_n) / (etat.meta.sources.achat.annees.length || 1) : null; },
  },
  revenu: {
    id: 'revenu', groupe: 'Revenus', court: 'Niveau de vie médian', unite: '€/an', pas: 500,
    libelle: () => 'Niveau de vie médian des habitants (€ par an)',
    fmt: (v) => (v == null ? euros(null) : `${euros(v)} /an`),
    commune: (i) => etat.communes!.rev[i],
    departement: (c) => etat.depByCode.get(c)?.revenu ?? null,
  },
  salaire: {
    id: 'salaire', groupe: 'Revenus', court: 'Salaire net moyen', unite: '€/mois', pas: 50,
    libelle: () => 'Salaire net mensuel moyen des emplois situés dans la commune (équivalent temps plein, secteur privé)',
    fmt: (v) => (v == null ? euros(null) : `${euros(v)} /mois`),
    // Commune non publiée (secret statistique) : valeur de son intercommunalité, signalée en légende et info-bulle.
    commune: (i) => etat.communes!.sal[i] ?? etat.communes!.salx[i],
    departement: (c) => etat.depByCode.get(c)?.salaire ?? null,
  },
};

const cacheBornes = new Map<string, number[]>();
/** Seuils de classes de l'indicateur, calculés sur les communes (mêmes couleurs aux deux niveaux). */
export function bornesIndicateur(id: IndicateurId): number[] {
  const p = etat.params;
  const cle = id === 'loyer' ? `loyer-${p.logement}-${p.surface < SEUIL_T12_M2}`
    : id === 'achat' || id === 'bien' || id === 'evolution' || id === 'ventes' ? `${id}-${p.logement}`
    : id === 'votrebien' ? `${id}-${p.logement}-${p.surface}`
    : id === 'rav' || id === 'surfaceachat' || id === 'annees' ? `${id}-${JSON.stringify(p)}` : id;
  if (!cacheBornes.has(cle) && etat.communes) {
    const ind = INDICATEURS[id];
    const v: number[] = [];
    for (let i = 0; i < etat.communes.code.length; i++) { const x = ind.commune(i); if (x != null) v.push(x); }
    cacheBornes.set(cle, bornesQuantiles(v, ind.pas));
  }
  if (cacheBornes.has(cle)) return cacheBornes.get(cle)!;
  // Avant l'arrivée des communes : quantiles des départements (provisoire, non mis en cache).
  const ind = INDICATEURS[id];
  return bornesQuantiles(etat.deps.map((d) => ind.departement(d.code)).filter((x): x is number => x != null), ind.pas);
}

/** Options groupées (Budget, Immobilier, Revenus) pour les listes d'indicateurs. */
export function optionsIndicateurs(actif: IndicateurId): string {
  const groupes = ['Budget', 'Immobilier', 'Revenus'] as const;
  return groupes.map((g) => `<optgroup label="${g}">${Object.values(INDICATEURS).filter((x) => x.groupe === g)
    .map((x) => `<option value="${x.id}" ${x.id === actif ? 'selected' : ''}>${x.court}</option>`).join('')}</optgroup>`).join('');
}
