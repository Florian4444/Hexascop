// Indicateurs affichés sur la carte (et dans les classements).
import type { IndicateurId } from './etat';
import { etat, detailCommune, detailDepartement } from './etat';
import { SEUIL_T12_M2 } from './calc';
import { euros, eurM2, entier } from './format';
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
    : id === 'achat' || id === 'bien' ? `${id}-${p.logement}`
    : id === 'votrebien' ? `${id}-${p.logement}-${p.surface}`
    : id === 'rav' ? `rav-${JSON.stringify(p)}` : id;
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
