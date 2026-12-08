// Chargement des fichiers statiques produits par scripts/build-data.js.
import { feature } from 'topojson-client';
import type { FeatureCollection, Geometry } from 'geojson';

const BASE = `${import.meta.env.BASE_URL.replace(/\/?$/, '/')}data/`;

export interface Zone {
  libelle: string;
  ecart_pct: number;
  reference: 'province' | 'france_metropolitaine';
  source?: string;
  definition?: string;
  champ?: string;
  url?: string;
}

export interface Meta {
  genere_le: string;
  sources: Record<string, any>;
  revenu_france: number | null;
  salaire_france: number | null;
  couverture?: { tfpb: number };
  /** Taux moyen des crédits nouveaux à l'habitat (Banque de France) et règle du HCSF. Absent des données antérieures. */
  /** Indicateurs du recensement pour la France entière (comparaison). */
  recensement_france?: Recensement | null;
  /** Moyenne France de l'APL aux médecins généralistes (pondérée par la population standardisée) et part des locaux raccordables à la fibre. */
  services_france?: { apl: number | null; fibre: number | null };
  /** Cadre de vie, France entière : moyennes pondérées par la population (air, climat, eau, prix de l'eau potable et de
   * l'assainissement, distance à une borne) ; taux nationaux des délits (ordre de meta.sources.delinquance.indicateurs) ;
   * part des DPE en F-G ; logements commencés et créations d'entreprises pour 1 000 habitants. Absent des données antérieures. */
  vie_france?: { pf: number | null; no2: number | null; tmo: number | null; gel: number | null; eau: number | null; eaub: number | null;
    pxe: number | null; pxa: number | null; delits: (number | null)[]; dpe: number | null; con: number | null; cre: number | null; irv: number | null };
  /** Intercommunalités : [code SIREN, nom], dans l'ordre des indices de la colonne communale `ep`. */
  epcis?: [string, string][];
  /** Familles de communes ; absent des données antérieures. */
  typologie?: Typologie;
  credit?: { taux: number; mois: string; serie: [string, number][]; taux_effort_max: number; duree_max_ans: number };
  panier: {
    zones: Record<string, Zone>;
    enquete: string;
    base_par_defaut: { valeur_mensuelle_eur: number; libelle: string; calcul: string; sources: { titre: string; url: string }[]; limites: string[] };
    limites: string[];
  };
}

/** Indicateurs dérivés du recensement (scripts/steps/recensement.js) : parts en %, évolutions en %. */
export interface Recensement {
  log: number | null; rp: number | null;
  part_rs: number | null; part_vac: number | null; part_prop: number | null; part_loc: number | null; part_hlm: number | null; part_grat: number | null;
  chomage: number | null; emplois: number | null; actifs_occupes: number | null; concentration: number | null; evol_emplois: number | null;
  /** Parts des emplois : agriculture, industrie, construction, commerce et services marchands, administration-enseignement-santé. */
  secteurs: (number | null)[];
  pop: number | null; evol_pop_an: number | null;
  /** Mode principal des actifs occupés : aucun, marche, vélo, deux-roues motorisé, voiture, transports en commun (%). */
  transports: (number | null)[] | null;
  part_travail_ici: number | null;
}

export interface Departement {
  code: string;
  nom: string;
  reg: string;
  pop: number;
  n: number;
  loyer: { app: number | null; app12: number | null; app3: number | null; mai: number | null };
  achat: {
    app: number | null; app_n: number; mai: number | null; mai_n: number;
    app_prix?: number | null; mai_prix?: number | null; app_surf?: number | null; mai_surf?: number | null;
    /** Évolution du prix médian au m² (%) et série annuelle [année, médiane, ventes]. */
    app_evol?: number | null; mai_evol?: number | null;
    app_serie?: SerieDvf | null; mai_serie?: SerieDvf | null;
  };
  revenu: number | null;
  salaire: number | null;
  carburant: { gazole: number | null; e10: number | null; sp95: number | null; gazole_n?: number; e10_n?: number; sp95_n?: number } | null;
  zones: Record<string, number>;
  /** Parts de la population par zone des aides au logement ; absentes des données antérieures. */
  zonesApl?: Partial<Record<1 | 2 | 3, number>> | null;
  tfpb: number | null;
  recensement?: Recensement | null;
  /** Moyennes des communes pondérées par la population : APL, fibre (%), arrêtés CatNat, jours très chauds 2050, distance à une gare (km). */
  cadre?: { apl: number | null; fib: number | null; cat: number | null; jtc: number | null; gar: number | null } | null;
  /** Cadre de vie : mêmes clés que les colonnes communales du groupe « vie ». */
  vie?: Partial<Record<ColonneVie, number | null>> | null;
}

/** Colonnes communales du cadre de vie (3.9). */
export type ColonneVie = 'pf' | 'no2' | 'tmo' | 'gel' | 'eau' | 'pxe' | 'cam' | 'vio' | 'dpe' | 'con' | 'cre' | 'irv';

/** Série annuelle DVF : [année, prix médian au m² (null sous le seuil de ventes), nombre de ventes]. */
export type SerieDvf = [number, number | null, number][];

/** Données communales en colonnes (une entrée par commune, même indice partout). */
export interface Communes {
  zones: string[];
  code: string[];
  nom: string[];
  dep: string[];
  pop: (number | null)[];
  x: (number | null)[];
  y: (number | null)[];
  z: number[];
  /** Zone des aides au logement (1, 2 ou 3) ; absente des données antérieures. */
  za?: (number | null)[];
  la: (number | null)[];
  la12: (number | null)[];
  la3: (number | null)[];
  lm: (number | null)[];
  fa: (number | null)[];
  fa12: (number | null)[];
  fa3: (number | null)[];
  fm: (number | null)[];
  pa: (number | null)[];
  pm: (number | null)[];
  pva: (number | null)[];
  pvm: (number | null)[];
  /** Évolution du prix médian au m² entre les deux premières et les deux dernières années DVF (%). */
  eva: (number | null)[];
  evm: (number | null)[];
  /** Ventes retenues sur les deux dernières années. */
  nva: (number | null)[];
  nvm: (number | null)[];
  rev: (number | null)[];
  sal: (number | null)[];
  salx: (number | null)[];
  /** Zonage A/B/C (indice dans meta.sources.zonage_abc.zones), zone tendue (0/1), encadrement (0 non, 1 toute la commune, 2 en partie). */
  zabc: (number | null)[];
  /** Recensement : résidences secondaires, logements vacants (% des logements), propriétaires, locataires du parc social
   * (% des résidences principales), chômage (%), emplois pour 100 actifs occupés, évolution des emplois (%) et de la population (%/an). */
  rs: (number | null)[]; vac: (number | null)[]; prop: (number | null)[]; hlm: (number | null)[];
  cho: (number | null)[]; ice: (number | null)[]; eve: (number | null)[]; evp: (number | null)[];
  zt: number[];
  enc: number[];
  /** Services, risques, mobilité : APL médecins généralistes, fibre (%), arrêtés CatNat depuis 1982, jours très chauds en 2050,
   * potentiel radon (1 à 3), distance à la gare desservie la plus proche (km), part des transports en commun domicile-travail (%). */
  apl: (number | null)[]; fib: (number | null)[]; cat: (number | null)[]; jtc: (number | null)[]; rad: (number | null)[];
  gar: (number | null)[]; tc: (number | null)[];
  /** Intercommunalité de rattachement : indice dans meta.epcis. */
  ep: (number | null)[];
  /** Prix médian au m² par année (années de meta.sources.achat.toutes ; null sous le seuil de ventes), appartements et maisons. */
  sva: ((number | null)[] | null)[]; svm: ((number | null)[] | null)[];
  /** Famille de communes : indice dans meta.typologie.familles (null : trop de données manquantes). */
  typ: (number | null)[];
  /** Cadre de vie : PM2,5 et NO2 (µg/m³), température moyenne et jours de gel (climat 1976-2005), conformité physico-chimique
   * de l'eau (%), prix de l'eau potable (€/m³), cambriolages (‰ logements) et violences physiques hors famille (‰ habitants ;
   * nuls si non diffusés), part des DPE en F-G (%), logements commencés et créations d'entreprises (‰ habitants), distance à
   * une borne de recharge (km, 0 dans la commune). */
  pf: (number | null)[]; no2: (number | null)[]; tmo: (number | null)[]; gel: (number | null)[]; eau: (number | null)[]; pxe: (number | null)[];
  cam: (number | null)[]; vio: (number | null)[]; dpe: (number | null)[]; con: (number | null)[]; cre: (number | null)[]; irv: (number | null)[];
}

/** Typologie des territoires (scripts/lib/typologie.js). */
export interface Famille {
  nom: string;
  taille: string;
  /** Traits distinctifs : variable, sens par rapport à la moyenne, mot, écart en écarts-types. */
  traits: { id: string; sens: 1 | -1; mot: string; z: number }[];
  /** Médianes des communes de la famille, par variable. */
  medianes: Record<string, number | null>;
  effectif: number;
  habitants: number;
}
export interface Typologie {
  familles: Famille[];
  medianes_france: Record<string, number | null>;
  variables: { id: string; lib: string }[];
  min_connues: number;
  k: number;
}

/** Format publié : codes Insee et centroïdes encodés en écarts successifs (voir scripts/build-data.js). */
export type CommunesBrutes = Omit<Communes, 'code'> & { v: number; cs: number[]; groupes?: unknown; champs?: unknown };

/**
 * Colonnes publiées à part (scripts/lib/groupes-communes.js) et chargées à la demande : elles ne sont
 * présentes dans `Communes` qu'une fois leur groupe chargé par `chargerGroupes`.
 */
export const GROUPES = {
  ventes: ['pa', 'pm', 'pva', 'pvm', 'eva', 'evm', 'nva', 'nvm'],
  revenus: ['rev'],
  salaires: ['sal', 'salx'],
  appartements: ['la', 'fa'],
  marche: ['zabc', 'zt', 'enc'],
  territoire: ['rs', 'vac', 'prop', 'hlm', 'cho', 'ice', 'eve', 'evp'],
  cadre: ['apl', 'fib', 'cat', 'jtc', 'rad', 'gar', 'tc'],
  epci: ['ep'],
  series: ['sva', 'svm'],
  typologie: ['typ'],
  vie: ['pf', 'no2', 'tmo', 'gel', 'eau', 'pxe', 'cam', 'vio', 'dpe', 'con', 'cre', 'irv'],
} as const satisfies Record<string, readonly (keyof Communes)[]>;
export type Groupe = keyof typeof GROUPES;
/** Groupes lus par la fiche, le comparateur, les classements et la recherche (les séries annuelles, réservées au curseur temporel, à part). */
export const TOUS_GROUPES = (Object.keys(GROUPES) as Groupe[]).filter((g) => g !== 'series');

export function decoderCommunes(b: CommunesBrutes): Communes {
  const n = b.cs.length;
  const code = new Array<string>(n);
  let prevDep = '', suf = 0;
  for (let i = 0; i < n; i++) {
    const d = b.dep[i];
    suf = d === prevDep ? suf + b.cs[i] : b.cs[i];
    prevDep = d;
    code[i] = d + String(suf).padStart(5 - d.length, '0');
  }
  const cumul = (a: (number | null)[]) => {
    let acc = 0;
    return a.map((v) => (v == null ? null : ((acc += v), acc / 1000)));
  };
  const { cs: _cs, v: _v, groupes: _g, champs: _c, ...reste } = b;
  return { ...reste, code, x: cumul(b.x), y: cumul(b.y) };
}

async function getJSON<T>(path: string): Promise<T> {
  const r = await fetch(BASE + path);
  if (!r.ok) throw new Error(`Chargement impossible : ${path} (${r.status})`);
  return r.json() as Promise<T>;
}

export type Shapes = FeatureCollection<Geometry, { code: string; nom?: string }>;

function topoToGeo(topo: any): Shapes {
  const key = Object.keys(topo.objects)[0];
  const fc = feature(topo, topo.objects[key]) as unknown as Shapes;
  for (const f of fc.features) f.properties = { ...(f.properties ?? {}), code: String(f.id ?? f.properties?.code) };
  return fc;
}

export const loadMeta = () => getJSON<Meta>('meta.json');
export const loadDepartements = () => getJSON<Departement[]>('departements.json');
export const loadCommunes = async () => decoderCommunes(await getJSON<CommunesBrutes>('communes.json'));
const groupesCharges = new Map<Groupe, Promise<void>>();
/** Ajoute à `c` les colonnes des groupes demandés (chaque fichier n'est téléchargé qu'une fois). */
export function chargerGroupes(c: Communes, groupes: readonly Groupe[]): Promise<void> {
  return Promise.all(groupes.map((g) => {
    if (!groupesCharges.has(g)) {
      groupesCharges.set(g, getJSON<Record<string, unknown>>(`communes-${g}.json`).then((b) => {
        if (b.n !== c.code.length) throw new Error(`communes-${g}.json ne correspond pas à communes.json`);
        for (const k of GROUPES[g]) (c as any)[k] = b[k];
      }).catch((e) => { groupesCharges.delete(g); throw e; }));
    }
    return groupesCharges.get(g)!;
  })).then(() => undefined);
}
/** Les colonnes de ces groupes sont-elles déjà là ? */
export const groupesPresents = (c: Communes, groupes: readonly Groupe[]) => groupes.every((g) => GROUPES[g].every((k) => Array.isArray(c[k])));

export const loadDepShapes = async () => topoToGeo(await getJSON('geo/departements.json'));
export const loadRegionShapes = async () => topoToGeo(await getJSON('geo/regions.json'));
export const loadEpciShapes = async () => topoToGeo(await getJSON('geo/epci.json'));

/** Quartiers IRIS d'un département (communes d'au moins 10 000 habitants) : code IRIS, nom, commune, type, valeurs
 *  [niveau de vie médian, chômage %, propriétaires %, HLM %, logements vacants %, population des ménages]. */
export interface ProprietesIris { code: string; n: string; m: string; t: string; v: (number | null)[] }
const irisCache = new Map<string, Promise<FeatureCollection<Geometry, ProprietesIris>>>();
export function loadIris(dep: string): Promise<FeatureCollection<Geometry, ProprietesIris>> {
  if (!irisCache.has(dep)) {
    irisCache.set(dep, getJSON(`iris/${dep}.json`).then((t) => topoToGeo(t) as unknown as FeatureCollection<Geometry, ProprietesIris>)
      .catch((e) => { irisCache.delete(dep); throw e; }));
  }
  return irisCache.get(dep)!;
}

const communeShapeCache = new Map<string, Promise<Shapes>>();
export function loadCommuneShapes(dep: string): Promise<Shapes> {
  if (!communeShapeCache.has(dep)) {
    // En cas d'échec, on oublie la promesse : le département sera redemandé au prochain déplacement.
    communeShapeCache.set(dep, getJSON(`geo/communes/${dep}.json`).then(topoToGeo).catch((e) => { communeShapeCache.delete(dep); throw e; }));
  }
  return communeShapeCache.get(dep)!;
}

/** Détail d'une commune (fichier par département, chargé à l'ouverture d'une fiche). */
export type LoyerDetail = [pred: number, lwr: number, upr: number, r2: number, nbobs: number, niveau: 'c' | 'e' | 'm' | string];
export interface DetailCommune {
  l: Partial<Record<'app' | 'app12' | 'app3' | 'mai', LoyerDetail | null>> | null;
  v: { app: number; mai: number; sa?: number | null; sm?: number | null; ea?: SerieDvf | null; em?: SerieDvf | null } | null;
  rn: string | null;
  ep: [code: string, nom: string | null, salaire: number | null] | null;
  tf: { commune: number | null; interco: number | null; total: number | null; niveau?: string } | null;
  /** Recensement : logements, résidences principales, parts de locataires et de logés gratuitement (%), emplois, actifs occupés
   * résidents, parts des secteurs et des modes de transport (%), part travaillant dans la commune (%), population. */
  rp?: { log: number; rp: number; loc: number | null; grat: number | null; emp: number | null; occ: number | null;
    sect: (number | null)[]; tr: (number | null)[] | null; ici: number | null; pop: number | null; note: string | null } | null;
  /** Équipements (ordre de meta.sources.bpe.equipements) : nombre dans la commune puis distance au plus proche (km) s'il n'y en a aucun. */
  eq?: (number | null)[];
  /** Arrêtés CatNat : inondations, sécheresse (argiles), mouvements de terrain, autres, année du dernier arrêté. */
  cn?: [number, number, number, number, number | null] | null;
  /** Jours très chauds par an : référence 1976-2005, 2030, 2050, 2050 bas, 2050 haut, 2100. */
  ch?: (number | null)[] | null;
  /** Gare desservie la plus proche : nom, distance (km), trains par jour un mardi type. */
  ga?: [nom: string, km: number, trains: number, lignes?: string] | null;
  /** Cadre de vie (scripts/build-data.js) ; absent des données antérieures. */
  cv?: DetailVie;
}
/** Cadre de vie d'une commune : air [PM2,5, NO2] ; température et gel [référence 1976-2005, 2050] ; eau [microbiologie,
 * physico-chimie] (%) ; prix [eau potable, assainissement] (€/m³) ; délits (taux, « nd » si non diffusé ; ordre de
 * meta.sources.delinquance.indicateurs) ; DPE [nombre, part F-G %] ; logements commencés par an ; créations d'entreprises ;
 * bornes [points de charge dans la commune (null pour un arrondissement), distance à la plus proche (km)]. */
export interface DetailVie {
  air: [number | null, number | null] | null; tm: [number | null, number | null] | null; gel: [number | null, number | null] | null;
  eau: [number | null, number | null] | null; px: [number | null, number | null] | null; de: (number | 'nd' | null)[] | null;
  dpe: [number, number | null] | null; lo: number | null; cr: number | null; bo: [number | null, number | null];
}
const detailCache = new Map<string, Promise<Record<string, DetailCommune>>>();
export function loadDetail(dep: string): Promise<Record<string, DetailCommune>> {
  if (!detailCache.has(dep)) detailCache.set(dep, getJSON(`detail/${dep}.json`));
  return detailCache.get(dep)!;
}

// ——— Historique des données (scripts/historiser.js) ———
export interface ChangementCommune { serie: string; col: string; avant: number; apres: number; ecart: number; pct: number | null; de: string; a: string; le: string }
export interface ChangementsDep { v: number; dep: string; debut: string; communes: Record<string, ChangementCommune[]>; departement: ChangementCommune[]; derniere_modif: Record<string, string> }
export interface EditionJournal { id: string; serie: string; niveau: string; detectee_le: string; edition: string; type: 'debut' | 'nouvelle'; avec?: string; significatifs?: number; valeur?: { taux: number; mois: string }; ecart?: { avant: number; apres: number; ecart: number; pct: number | null } | null }
export interface Journal { v: number; debut: string; mis_a_jour: string; series: Record<string, string>; colonnes: Record<string, { libelle: string; unite: string }>; courantes: Record<string, string>; editions: EditionJournal[] }
/** Journal des éditions, ou null tant que l'historique n'est pas publié (ou injoignable). */
let journal: Promise<Journal | null> | null = null;
export const loadJournal = () => (journal ??= getJSON<Journal>('journal.json').catch(() => null));
const changementsCache = new Map<string, Promise<ChangementsDep | null>>();
export function loadChangements(dep: string): Promise<ChangementsDep | null> {
  if (!changementsCache.has(dep)) changementsCache.set(dep, getJSON<ChangementsDep>(`changements/${dep}.json`).catch(() => null));
  return changementsCache.get(dep)!;
}
