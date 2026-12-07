// Indicateurs affichés sur la carte (et dans les classements).
import type { IndicateurId } from './etat';
import { etat, detailCommune, detailDepartement, trajetCommune } from './etat';
import { SEUIL_T12_M2, calcCommune, calcDepartement, capaciteAchat } from './calc';
import { euros, eurM2, entier, INDISPO } from './format';
import { bornesQuantiles } from './scale';
import type { Recensement, Departement, ColonneVie } from './data';
import { INDICES, scores, poidsEnTexte, type IndiceId } from './indices';

export interface Indicateur {
  id: IndicateurId;
  groupe: 'Budget' | 'Immobilier' | 'Revenus' | 'Logement' | 'Emploi et population' | 'Services' | 'Environnement' | 'Sécurité' | 'Risques et climat' | 'Mobilité' | 'Indices et familles';
  court: string;
  libelle: () => string;
  unite: string;
  fmt: (v: number | null) => string;
  commune: (i: number) => number | null;
  departement: (code: string) => number | null;
  pas: number;
  /** Indicateur issu de DVF (indisponible en Alsace-Moselle et à Mayotte). */
  dvf?: boolean;
  /** Valeurs signées (évolutions) : la légende affiche + et −. */
  signe?: boolean;
  /** Catégories (familles de communes) : une couleur par valeur, pas de classes ordonnées. */
  categoriel?: boolean;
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
/** Prix médian au m² de la période récente, quel que soit le curseur temporel (budget, surface achetable…). */
const prixM2Commune = (i: number) => (etat.params.logement === 'mai' ? etat.communes!.pm[i] : etat.communes!.pa[i]);

// ——— Curseur temporel du prix d'achat au m² ———
/** Années des séries DVF complètes (meta.sources.achat.toutes). */
export const anneesDvf = (): number[] => etat.meta?.sources.achat?.toutes ?? [];
/** Rang de l'année choisie dans les séries (−1 : période récente). */
export const rangAnnee = () => (etat.annee == null ? -1 : anneesDvf().indexOf(etat.annee));
const serieCommune = (i: number, k: number) => (etat.params.logement === 'mai' ? etat.communes!.svm : etat.communes!.sva)?.[i]?.[k] ?? null;
const serieDep = (c: string, an: number) => {
  const d = etat.depByCode.get(c);
  const s = d ? (etat.params.logement === 'mai' ? d.achat.mai_serie : d.achat.app_serie) : null;
  return s?.find(([a]) => a === an)?.[1] ?? null;
};

const typeLoyer = () => {
  const p = etat.params;
  return p.logement === 'mai' ? 'maison' : p.surface < SEUIL_T12_M2 ? 'appartement T1-T2' : 'appartement T3 et plus';
};

export const INDICATEURS = {
  rav: {
    id: 'rav', groupe: 'Budget', court: 'Reste à vivre', unite: '€/mois', pas: 50,
    libelle: () => 'Reste à vivre par mois',
    fmt: euros,
    commune: (i) => detailCommune(i).rav,
    departement: (c) => detailDepartement(c)?.rav ?? null,
  },
  aideslog: {
    id: 'aideslog', groupe: 'Budget', court: 'Aides au logement', unite: '€/mois', pas: 10,
    libelle: () => `Aides au logement estimées pour votre ménage, locataire du parc privé (€/mois)`,
    fmt: euros,
    // Montant estimé même si le réglage « Aides au logement » ne les compte pas dans le reste à vivre.
    commune: (i) => { const c = etat.communes!; return calcCommune(i, c, etat.depByCode.get(c.dep[i]), etat.meta, { ...etat.params, aides: true }).aides; },
    departement: (code) => { const d = etat.depByCode.get(code); return d ? calcDepartement(d, etat.meta, { ...etat.params, aides: true }).aides : null; },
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
    libelle: () => `Prix de vente médian, ${etat.params.logement === 'mai' ? 'maisons' : 'appartements'}, ${rangAnnee() >= 0 ? `${etat.annee} (€/m², prix de l’année)` : `${etat.meta.sources.achat.annees.join('-')} (€/m²)`}`,
    fmt: (v) => (v == null ? eurM2(null) : `${entier(v)} €/m²`),
    commune: (i) => { const k = rangAnnee(); return k < 0 ? prixM2Commune(i) : serieCommune(i, k); },
    departement: (c) => (rangAnnee() < 0 ? prixM2Dep(c) : serieDep(c, etat.annee!)),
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
    commune: (i) => { const m2 = prixM2Commune(i); return m2 == null ? null : m2 * etat.params.surface; },
    departement: (c) => { const m2 = prixM2Dep(c); return m2 == null ? null : m2 * etat.params.surface; },
  },
  surfaceachat: {
    id: 'surfaceachat', groupe: 'Immobilier', court: 'Surface achetable', unite: 'm²', pas: 5, dvf: true,
    libelle: () => `Surface ${etat.params.logement === 'mai' ? 'de maison' : 'd’appartement'} achetable avec vos revenus (crédit sur ${Math.min(etat.params.duree, etat.meta?.credit?.duree_max_ans ?? 25)} ans, mensualité à 35 % des revenus, taux moyen ${etat.meta?.credit ? `${nf1.format(etat.meta.credit.taux)} %` : INDISPO})`,
    fmt: (v) => (v == null ? INDISPO : `${entier(v)} m²`),
    commune: (i) => { const m2 = prixM2Commune(i); const b = m2 == null ? null : budget(detailCommune(i).salaire); return b == null || m2 == null ? null : b / m2; },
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
    id: 'evolution', groupe: 'Immobilier', court: 'Évolution des prix', unite: '%', pas: 1, dvf: true, signe: true,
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
} as Record<IndicateurId, Indicateur>;

/** Indicateur du recensement : colonne communale et champ départemental. */
function recensement(id: IndicateurId, groupe: Indicateur['groupe'], court: string, libelle: string, col: 'rs' | 'vac' | 'prop' | 'hlm' | 'cho' | 'ice' | 'eve' | 'evp',
  champ: keyof Recensement, unite: string, pas: number, signe = false): Indicateur {
  const nf = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: unite === '%/an' ? 2 : 1 });
  return {
    id, groupe, court, unite, pas, signe,
    libelle: () => `${libelle} (recensement ${etat.meta?.sources.recensement?.annee ?? ''})`,
    fmt: (v) => (v == null ? INDISPO : `${signe && v > 0 ? '+' : v < 0 ? '−' : ''}${nf.format(Math.abs(v))}${unite === 'emplois' ? ' emplois' : unite === '%/an' ? ' % par an' : ' %'}`),
    commune: (i) => etat.communes![col]?.[i] ?? null,
    departement: (c) => (etat.depByCode.get(c)?.recensement?.[champ] as number | null | undefined) ?? null,
  };
}
const precedent = () => { const r = etat.meta?.sources.recensement; return r?.precedent ? `${r.precedent}-${r.annee}` : ''; };
Object.assign(INDICATEURS, {
  chomage: recensement('chomage', 'Emploi et population', 'Chômage', 'Taux de chômage des 15-64 ans, au sens du recensement', 'cho', 'chomage', '%', 0.5),
  emplois: recensement('emplois', 'Emploi et population', 'Concentration d’emploi', 'Emplois dans la commune pour 100 actifs occupés qui y résident', 'ice', 'concentration', 'emplois', 5),
  evolemploi: { ...recensement('evolemploi', 'Emploi et population', 'Évolution de l’emploi', 'Évolution du nombre d’emplois', 'eve', 'evol_emplois', '%', 1, true), libelle: () => `Évolution du nombre d’emplois situés dans la commune, ${precedent()} (%)` },
  evolpop: { ...recensement('evolpop', 'Emploi et population', 'Évolution de la population', 'Évolution de la population', 'evp', 'evol_pop_an', '%/an', 0.1, true), libelle: () => `Évolution annuelle moyenne de la population, ${precedent()} (% par an)` },
  proprietaires: recensement('proprietaires', 'Logement', 'Propriétaires', 'Part des résidences principales occupées par leur propriétaire', 'prop', 'part_prop', '%', 1),
  sociaux: recensement('sociaux', 'Logement', 'Logements sociaux', 'Part des résidences principales louées dans le parc social (HLM)', 'hlm', 'part_hlm', '%', 0.5),
  residsec: recensement('residsec', 'Logement', 'Résidences secondaires', 'Part des résidences secondaires et logements occasionnels dans les logements', 'rs', 'part_rs', '%', 1),
  vacants: recensement('vacants', 'Logement', 'Logements vacants', 'Part des logements vacants', 'vac', 'part_vac', '%', 0.5),
  trajet: {
    id: 'trajet', groupe: 'Mobilité', court: 'Temps de trajet vers le travail', unite: 'min', pas: 1,
    libelle: () => (etat.travail ? `Temps de trajet en voiture vers ${etat.travail.nom}, sans embouteillages (minutes)` : 'Temps de trajet en voiture vers votre lieu de travail : choisissez-le dans les réglages'),
    fmt: (v) => (v == null ? (etat.travail ? `plus de ${etat.trajets?.limite ?? 60} min` : INDISPO) : v < 1 ? 'moins d’une minute' : `${entier(v)} min`),
    commune: (i) => trajetCommune(i)?.min ?? null,
    // Pas de valeur départementale : la carte se resserre autour du lieu de travail.
    departement: (): number | null => null,
  },
} satisfies Partial<Record<IndicateurId, Indicateur>>);

/** Services, risques et mobilité : colonne communale et valeur départementale (moyenne pondérée par la population). */
function cadre(id: IndicateurId, groupe: Indicateur['groupe'], court: string, libelle: () => string, col: 'apl' | 'fib' | 'cat' | 'jtc' | 'gar' | 'tc',
  dep: (d: Departement) => number | null | undefined, unite: string, pas: number, fmt: (v: number) => string): Indicateur {
  return {
    id, groupe, court, unite, pas, libelle,
    fmt: (v) => (v == null ? INDISPO : fmt(v)),
    commune: (i) => etat.communes![col]?.[i] ?? null,
    departement: (c) => { const d = etat.depByCode.get(c); return d ? dep(d) ?? null : null; },
  };
}
const nf2 = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
Object.assign(INDICATEURS, {
  medecins: cadre('medecins', 'Services', 'Accès aux médecins', () => `Consultations de médecine générale accessibles par habitant et par an (APL ${etat.meta?.sources.apl?.annee ?? ''}, DREES)`,
    'apl', (d) => d.cadre?.apl, 'consultations', 0.1, (v) => `${nf2.format(v)} par an`),
  fibre: cadre('fibre', 'Services', 'Fibre optique', () => `Part des locaux raccordables à la fibre optique (${etat.meta?.sources.fibre?.trimestre ?? ''}, %)`,
    'fib', (d) => d.cadre?.fib, '%', 1, (v) => `${nf1.format(v)} %`),
  catnat: cadre('catnat', 'Risques et climat', 'Catastrophes naturelles', () => `Arrêtés de catastrophe naturelle depuis ${etat.meta?.sources.catnat?.premier ?? 1982} (inondations, sécheresse, mouvements de terrain…)`,
    'cat', (d) => d.cadre?.cat, 'arrêtés', 1, (v) => `${entier(v)} arrêté${v >= 2 ? 's' : ''}`),
  chaleur: cadre('chaleur', 'Risques et climat', 'Jours très chauds en 2050', () => 'Jours très chauds par an vers 2050 (au moins 35 °C dans l’Hexagone ; médiane des projections Météo-France)',
    'jtc', (d) => d.cadre?.jtc, 'jours', 1, (v) => `${entier(v)} jour${v >= 2 ? 's' : ''} par an`),
  gare: cadre('gare', 'Mobilité', 'Distance à une gare', () => 'Distance à vol d’oiseau à la gare desservie la plus proche : trains SNCF, RER et Transilien (km ; Corse non couverte)',
    'gar', (d) => d.cadre?.gar, 'km', 1, (v) => `${nf1.format(v)} km`),
  transports: cadre('transports', 'Mobilité', 'Transports en commun', () => `Part des actifs allant travailler en transports en commun (recensement ${etat.meta?.sources.recensement?.annee ?? ''}, %)`,
    'tc', (d) => d.recensement?.transports?.[5], '%', 1, (v) => `${nf1.format(v)} %`),
} satisfies Partial<Record<IndicateurId, Indicateur>>);

// ——— Cadre de vie (3.9) ———
/** Colonne communale du groupe « vie » et moyenne départementale pondérée par la population. */
function vie(id: IndicateurId, groupe: Indicateur['groupe'], court: string, libelle: () => string, col: ColonneVie, unite: string, pas: number,
  fmt: (v: number) => string, sansValeur = INDISPO): Indicateur {
  return {
    id, groupe, court, unite, pas, libelle,
    fmt: (v) => (v == null ? sansValeur : fmt(v)),
    commune: (i) => etat.communes![col]?.[i] ?? null,
    departement: (c) => etat.depByCode.get(c)?.vie?.[col] ?? null,
  };
}
const src = () => etat.meta?.sources ?? {};
const ug = (v: number) => `${nf1.format(v)} µg/m³`;
const pourMille = (v: number, de: string) => `${nf1.format(v)} pour 1 000 ${de}`;
Object.assign(INDICATEURS, {
  particules: vie('particules', 'Environnement', 'Particules fines (PM2,5)', () => `Particules fines PM2,5 : concentration moyenne annuelle de fond en ${src().air?.annee ?? ''} (µg/m³ ; valeur guide de l’OMS : 5)`,
    'pf', 'µg/m³', 0.5, ug),
  dioxyde: vie('dioxyde', 'Environnement', 'Dioxyde d’azote (NO₂)', () => `Dioxyde d’azote : concentration moyenne annuelle de fond en ${src().air?.annee ?? ''} (µg/m³ ; valeur guide de l’OMS : 10)`,
    'no2', 'µg/m³', 1, ug),
  eau: vie('eau', 'Environnement', 'Qualité de l’eau du robinet', () => `Prélèvements d’eau distribuée conformes aux limites physico-chimiques (pesticides, nitrates…) en ${src().eau?.annee ?? ''} (%)`,
    'eau', '%', 1, (v) => `${nf1.format(v)} %`),
  temperature: vie('temperature', 'Risques et climat', 'Température moyenne', () => 'Température moyenne annuelle, climat de référence 1976-2005 (°C ; Météo-France, Hexagone)',
    'tmo', '°C', 0.5, (v) => `${nf1.format(v)} °C`),
  gel: vie('gel', 'Risques et climat', 'Jours de gel', () => 'Jours de gel par an, climat de référence 1976-2005 (Météo-France, Hexagone)',
    'gel', 'jours', 1, (v) => `${entier(v)} jour${v >= 2 ? 's' : ''} par an`),
  prixeau: vie('prixeau', 'Budget', 'Prix de l’eau potable', () => `Prix TTC de l’eau potable pour 120 m³ par an, hors assainissement (€/m³, au 1er janvier ${src().prix_eau?.annee ? src().prix_eau.annee + 1 : ''} ; SISPEA)`,
    'pxe', '€/m³', 0.1, (v) => `${nf2.format(v)} €/m³`),
  cambriolages: vie('cambriolages', 'Sécurité', 'Cambriolages', () => `Cambriolages de logement enregistrés en ${src().delinquance?.annee ?? ''} pour 1 000 logements (police et gendarmerie)`,
    'cam', '‰', 0.5, (v) => pourMille(v, 'logements'), 'non diffusé ou indisponible'),
  violences: vie('violences', 'Sécurité', 'Violences physiques', () => `Violences physiques hors cadre familial enregistrées en ${src().delinquance?.annee ?? ''} pour 1 000 habitants (police et gendarmerie)`,
    'vio', '‰', 0.5, (v) => pourMille(v, 'habitants'), 'non diffusé ou indisponible'),
  dpe: vie('dpe', 'Logement', 'DPE classés F ou G', () => 'Part des diagnostics de performance énergétique classés F ou G depuis juillet 2021 (%, ADEME)',
    'dpe', '%', 1, (v) => `${nf1.format(v)} %`),
  construction: vie('construction', 'Logement', 'Construction neuve', () => `Logements commencés par an pour 1 000 habitants, moyenne ${src().construction?.debut ?? ''}-${src().construction?.fin ?? ''} (Sitadel)`,
    'con', '‰', 0.5, (v) => `${nf1.format(v)} pour 1 000 hab. par an`),
  creations: vie('creations', 'Emploi et population', 'Créations d’entreprises', () => `Entreprises créées en ${src().creations?.annee ?? ''} pour 1 000 habitants, micro-entreprises comprises (Insee)`,
    'cre', '‰', 0.5, (v) => pourMille(v, 'habitants')),
  bornes: vie('bornes', 'Mobilité', 'Borne de recharge', () => 'Distance à la borne de recharge publique la plus proche (km, à vol d’oiseau ; 0 si la commune en compte une)',
    'irv', 'km', 0.5, (v) => (v === 0 ? 'dans la commune' : `${nf1.format(v)} km`)),
} satisfies Partial<Record<IndicateurId, Indicateur>>);

// ——— Indices synthétiques et familles de communes ———
/** Moyenne par département, pondérée par la population, d'une valeur communale (cache par tableau de valeurs). */
const cacheDep = new WeakMap<object, Map<string, number | null>>();
function moyenneDep(cle: object, val: (i: number) => number, code: string): number | null {
  let m = cacheDep.get(cle);
  if (!m) {
    const c = etat.communes!;
    const acc = new Map<string, [number, number]>();
    for (let i = 0; i < c.code.length; i++) {
      const v = val(i), p = c.pop[i] ?? 0;
      if (Number.isNaN(v) || !p) continue;
      const a = acc.get(c.dep[i]) ?? [0, 0];
      a[0] += v * p; a[1] += p;
      acc.set(c.dep[i], a);
    }
    m = new Map([...acc].map(([k, [s, w]]) => [k, w ? s / w : null]));
    cacheDep.set(cle, m);
  }
  return m.get(code) ?? null;
}
const nf0 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
for (const x of INDICES) {
  (INDICATEURS as Record<string, Indicateur>)[x.id] = {
    id: x.id as IndicateurId, groupe: 'Indices et familles', court: x.court, unite: 'sur 100', pas: 1,
    libelle: () => `${x.lib} (score sur 100, ${x.risque ? 'plus haut = plus exposé' : 'rang centile moyen : plus haut = mieux placé'})`,
    fmt: (v) => (v == null ? INDISPO : `${nf0.format(v)} / 100`),
    commune: (i) => { const s = etat.communes ? scores(etat.communes, x.id as IndiceId)[i] : NaN; return Number.isNaN(s) ? null : s; },
    departement: (code) => { if (!etat.communes) return null; const s = scores(etat.communes, x.id as IndiceId); return moyenneDep(s, (i) => s[i], code); },
  };
}
/** Famille la plus répandue d'un département (en nombre de communes : les villes concentrent la population, pas le territoire). */
const cacheFamilleDep = new WeakMap<object, Map<string, number>>();
function familleDep(code: string): number | null {
  const c = etat.communes;
  if (!c?.typ) return null;
  let m = cacheFamilleDep.get(c.typ);
  if (!m) {
    const acc = new Map<string, Map<number, number>>();
    for (let i = 0; i < c.code.length; i++) {
      const t = c.typ[i];
      if (t == null) continue;
      const a = acc.get(c.dep[i]) ?? new Map<number, number>();
      a.set(t, (a.get(t) ?? 0) + 1);
      acc.set(c.dep[i], a);
    }
    m = new Map([...acc].map(([k, a]) => [k, [...a].sort((x, y) => y[1] - x[1])[0][0]]));
    cacheFamilleDep.set(c.typ, m);
  }
  return m.get(code) ?? null;
}
(INDICATEURS as Record<string, Indicateur>).famille = {
  id: 'famille', groupe: 'Indices et familles', court: 'Famille de communes', unite: '', pas: 1, categoriel: true,
  libelle: () => 'Famille de communes (typologie des territoires)',
  fmt: (v) => (v == null ? INDISPO : etat.meta?.typologie?.familles[v]?.nom ?? INDISPO),
  commune: (i) => etat.communes?.typ?.[i] ?? null,
  departement: familleDep,
};

const cacheBornes = new Map<string, number[]>();
/** Seuils de classes de l'indicateur, calculés sur les communes (mêmes couleurs aux deux niveaux). */
export function bornesIndicateur(id: IndicateurId): number[] {
  const p = etat.params;
  // Curseur temporel : seuils communs à toutes les années (septiles de l'ensemble des prix annuels), pour des couleurs comparables.
  // Temps de trajet : seuils fixes (zones de 15, 30 et 45 minutes et intermédiaires).
  if (id === 'trajet') return [5, 10, 15, 20, 30, 45];
  // Qualité de l'eau : la moitié des communes est à 100 %, des quantiles n'auraient pas de sens.
  if (id === 'eau') return [70, 90, 95, 99, 100];
  // Aides au logement : quelques montants seulement (selon la zone) et beaucoup de zéros ; seuils fixes, 0 € à part.
  if (id === 'aideslog') return [1, 50, 100, 150, 200, 300];
  if (id === 'achat' && rangAnnee() >= 0) {
    const cle = `achat-${p.logement}-annees`;
    const s = p.logement === 'mai' ? etat.communes?.svm : etat.communes?.sva;
    if (!cacheBornes.has(cle) && s) {
      const v: number[] = [];
      for (const serie of s) if (serie) for (const x of serie) if (x != null) v.push(x);
      cacheBornes.set(cle, bornesQuantiles(v, INDICATEURS.achat.pas));
    }
    if (cacheBornes.has(cle)) return cacheBornes.get(cle)!;
  }
  const cle = id === 'loyer' ? `loyer-${p.logement}-${p.surface < SEUIL_T12_M2}`
    : id === 'achat' || id === 'bien' || id === 'evolution' || id === 'ventes' ? `${id}-${p.logement}`
    : id === 'votrebien' ? `${id}-${p.logement}-${p.surface}`
    : id === 'rav' || id === 'surfaceachat' || id === 'annees' ? `${id}-${JSON.stringify(p)}-${etat.travail?.code ?? ''}`
    : INDICES.some((x) => x.id === id) ? `${id}-${poidsEnTexte()}` : id;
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
export function optionsIndicateurs(actif: IndicateurId, exclure: IndicateurId[] = []): string {
  const groupes = ['Budget', 'Indices et familles', 'Immobilier', 'Revenus', 'Logement', 'Emploi et population', 'Services', 'Environnement', 'Sécurité', 'Risques et climat', 'Mobilité'] as const;
  return groupes.map((g) => `<optgroup label="${g}">${Object.values(INDICATEURS).filter((x) => x.groupe === g && !exclure.includes(x.id))
    .map((x) => `<option value="${x.id}" ${x.id === actif ? 'selected' : ''}>${x.court}</option>`).join('')}</optgroup>`).join('');
}
