#!/usr/bin/env node
// Construit les fichiers statiques de /public/data à partir des sources open data.
// Usage : npm run build-data   (les téléchargements sont mis en cache dans .cache/)
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { ROOT, OUT, log, warn, round, writeJSON, humanSize } from './lib/util.js';
import { decouper } from './lib/groupes-communes.js';
import { typologie } from './lib/typologie.js';
import {
  loadContours, loadPopulation, loadUnitesUrbaines, loadCogMouvements, makeCodeMapper, plmParent, PLM,
} from './steps/referentiel.js';
import { loadZonageAbc, loadZonesTendues, loadEncadrement, loadZonageApl } from './steps/zonages.js';
import { loadLoyers, FRAGILITE } from './steps/loyers.js';
import { loadDvf } from './steps/dvf.js';
import { loadCredit } from './steps/credit.js';
import { loadRecensement, indicateursRecensement } from './steps/recensement.js';
import { loadFilosofi, loadCarburants, loadRei, loadSalaires } from './steps/autres.js';
import { buildGeo } from './steps/geo.js';
import { loadApl, loadBpe, loadFibre, EQUIPEMENTS } from './steps/services.js';
import { loadCatnat, loadRadon, loadChaleur } from './steps/risques.js';
import { loadGares, loadGaresIdf, fusionnerGares } from './steps/mobilite.js';
import { loadAir, loadClimat, loadEau, loadPrixEau, loadDelinquance, loadDpe, loadConstruction, loadCreations, loadIrve, DELITS } from './steps/cadre.js';
import { buildIris } from './steps/iris.js';
import { ecrireTrajets } from './steps/trajets.js';
import { indexPoints } from './lib/proximite.js';

const sources = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/sources.json'), 'utf8'));
const panier = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/panier.json'), 'utf8'));

const GEO_OPTS = { intervalCommunes: 120, intervalEpci: 300, intervalDepartements: 600, intervalRegions: 900, quantization: 100000 };
const FRAG_BITS = { r2: 1, obs: 2, ip: 4 };
const fragMask = (l) => (l ? l.fragile.reduce((m, r) => m | FRAG_BITS[r], 0) : null);

async function main() {
  const t0 = Date.now();
  await fsp.rm(OUT, { recursive: true, force: true });
  await fsp.mkdir(OUT, { recursive: true });

  // 1. Référentiel 2025
  const contours = await loadContours(sources.contours);
  const units = contours.communes.features.map((f) => f.properties);
  const validCodes = new Set(units.map((u) => u.code));
  // Les codes PLM « commune » restent valides comme cibles de rattachement (REI, Filosofi…)
  const [pop, uu, events] = await Promise.all([
    loadPopulation(sources.population),
    loadUnitesUrbaines(sources.unites_urbaines),
    loadCogMouvements(sources.cog_mouvements),
  ]);
  const depNoms = new Map(contours.departements.features.map((f) => [f.properties.code, f.properties.nom]));

  // 2. Sources thématiques
  const { loyers, meta: loyersMeta } = await loadLoyers(sources.anil_loyers);
  const mapDvf = makeCodeMapper(events, validCodes, '2025-01-01');
  const dvf = await loadDvf(sources.dvf, mapDvf);
  const credit = await loadCredit(sources.credit_habitat);
  const filosofi = await loadFilosofi(sources.filosofi);
  const carb = await loadCarburants(sources.carburants);
  const rei = await loadRei(sources.rei);
  const sal = await loadSalaires(sources.salaires);
  const rp = await loadRecensement(sources.recensement);
  const indRp = (o) => indicateursRecensement(o, rp.annee, rp.precedent);
  // Services, risques, mobilité : codes des fichiers ramenés à la géographie 2025 quand ils ont changé.
  const normaliser = makeCodeMapper(events, new Set([...validCodes, ...Object.keys(PLM)]), '2025-01-01');
  const apl = await loadApl(sources.apl, normaliser);
  const fibre = await loadFibre(sources.fibre, normaliser);
  const bpe = await loadBpe(sources.bpe, normaliser);
  const catnat = await loadCatnat(sources.catnat, normaliser);
  const radon = await loadRadon(sources.radon, normaliser);
  const chaleur = await loadChaleur(sources.chaleur, normaliser);
  // Gares : horaires SNCF, plus le RER et le Transilien (Île-de-France Mobilités). Sans ces derniers, les communes
  // franciliennes restent sans gare (donnée indisponible) plutôt que rattachées aux seules gares TER, TGV ou Intercités.
  const garesSncf = await loadGares(sources.gares);
  let garesIdf = null;
  try { garesIdf = await loadGaresIdf(sources.gares_idf); } catch (e) { warn(`horaires du RER et du Transilien indisponibles : ${e.message}`); }
  const fusion = garesIdf ? fusionnerGares(garesSncf.gares, garesIdf.gares) : { gares: garesSncf.gares, fusionnees: 0 };
  if (garesIdf) log(`Gares : ${garesSncf.gares.length} SNCF + ${garesIdf.gares.length} RER et Transilien, dont ${fusion.fusionnees} déjà connues des horaires SNCF`);
  // Cadre de vie (3.9). Le prix de l'eau passe par Python (fichiers .xls) : s'il échoue, la donnée reste indisponible.
  const air = await loadAir(sources.air, normaliser);
  const climat = await loadClimat(sources.temperature, sources.gel, normaliser);
  const eau = await loadEau(sources.eau_micro, sources.eau_pc, normaliser);
  let prixEau = null;
  try { prixEau = await loadPrixEau(sources.prix_eau, normaliser); } catch (e) { warn(`prix de l'eau indisponible : ${e.message}`); }
  const delits = await loadDelinquance(sources.delinquance, normaliser);
  const dpe = await loadDpe(sources.dpe, [...new Set(units.map((u) => u.dep))].sort(), normaliser);
  const construction = await loadConstruction(sources.construction, normaliser);
  const creations = await loadCreations(sources.creations, normaliser);
  const irve = await loadIrve(sources.irve, normaliser);
  // Zonages du logement : les listes nomment Paris, Lyon et Marseille, appliquées ensuite à leurs arrondissements.
  const NOMS_PLM = { '75056': 'Paris', '69123': 'Lyon', '13055': 'Marseille' };
  const zabc = await loadZonageAbc(sources.zonage_abc);
  const zt = await loadZonesTendues(sources.zones_tendues, makeCodeMapper(events, new Set([...validCodes, ...Object.keys(PLM)]), '2025-01-01'));
  const zal = await loadZonageApl(sources.zonage_apl, normaliser);
  const enc = loadEncadrement(new Map([...units.map((u) => [u.code, u.nom]), ...Object.entries(NOMS_PLM)]));

  // Filosofi est en géographie 2026 : rattachement des codes 2025 qui auraient changé.
  const mvt2026 = new Map();
  for (const e of events) {
    if (e.DATE_EFF > '2025-01-01' && e.TYPECOM_AP === 'COM' && e.TYPECOM_AV === 'COM' && e.COM_AV !== e.COM_AP) mvt2026.set(e.COM_AV, e.COM_AP);
  }

  // 3. Jointure
  const zoneKeys = Object.keys(panier.zones);
  const zoneOf = (code, dep) => {
    if (panier.mapping.departements[dep]) return panier.mapping.departements[dep];
    const u = uu.get(code) ?? uu.get(plmParent(code));
    return u === panier.mapping.unite_urbaine_paris ? 'region_parisienne' : 'province';
  };

  const communes = [];
  for (const u of units) {
    const code = u.code;
    const dep = u.dep;
    const parent = plmParent(code);
    let revenu = filosofi.communes.get(code) ?? null;
    let revenuNote = null;
    if (revenu == null && mvt2026.has(code)) {
      revenu = filosofi.communes.get(mvt2026.get(code)) ?? null;
      if (revenu != null) revenuNote = `valeur de la commune ${mvt2026.get(code)} (géographie 2026)`;
    }
    if (revenu == null && !filosofi.communes.has(code)) revenuNote = revenuNote ?? 'absente de Filosofi 2023';
    else if (revenu == null) revenuNote = 'non diffusée (secret statistique)';
    // Salaire : commune (géographie 2026 comme Filosofi), sinon intercommunalité, sinon département (côté interface).
    const code26 = mvt2026.get(code) ?? code;
    const salCommune = sal.communes.get(code) ?? sal.communes.get(code26) ?? null;
    const epci = sal.comEpci.get(code26) ?? sal.comEpci.get(code) ?? (parent ? sal.comEpci.get(parent) : null) ?? null;
    const salEpci = epci ? sal.epci.get(epci) ?? null : null;
    // Recensement (géographie 2026) : valeur de la commune nouvelle si la commune a fusionné depuis, signalée comme telle.
    const rpCode = rp.communes.has(code) ? code : rp.communes.has(code26) ? code26 : null;
    const recensement = rpCode ? indRp(rp.communes.get(rpCode)) : null;
    const tf = rei.communes.get(code) ?? (parent ? rei.communes.get(parent) : null) ?? null;
    // Valeur de la commune, sinon de la commune nouvelle (géographie 2026), sinon de la commune PLM entière.
    const chercher = (m) => m.get(code) ?? m.get(code26) ?? (parent ? m.get(parent) : undefined) ?? null;
    const c = carb.departements.get(dep) ?? null;
    communes.push({
      code, nom: u.nom, dep, reg: u.reg,
      pop: pop.get(code) ?? null,
      zone: zoneOf(code, dep),
      loyers: Object.fromEntries(Object.keys(loyers).map((k) => [k, loyers[k].get(code) ?? null])),
      achat: dvf.communes.get(code) ?? { app: { n: 0, med: null, prix: null, surf: null, evol: null, serie: null }, mai: { n: 0, med: null, prix: null, surf: null, evol: null, serie: null } },
      revenu, revenuNote,
      salaire: salCommune, salaireEpci: salEpci, epci, epciNom: epci ? sal.nomEpci.get(epci) ?? null : null,
      carburant: c ? { gazole: c.gazole, e10: c.e10, sp95: c.sp95 } : null,
      tfpb: tf ? { ...tf, niveau: parent && !rei.communes.has(code) ? 'commune PLM' : 'commune' } : null,
      zonage: zabc.zones.get(code) ?? (parent ? zabc.zones.get(parent) : null) ?? null,
      tendue: zt.codes.has(code) || (parent != null && zt.codes.has(parent)),
      // Zone des aides au logement : Paris, Lyon et Marseille sont listées entières, leurs arrondissements en relèvent.
      zoneApl: zal.zones.get(code) ?? (parent ? zal.zones.get(parent) : null) ?? null,
      encadrement: enc.portee.get(code) ?? (parent ? enc.portee.get(parent) : null) ?? null,
      recensement, recensementNote: rpCode && rpCode !== code ? `valeurs de la commune ${rpCode} (géographie 2026)` : null,
      apl: chercher(apl.communes), fibre: chercher(fibre.communes),
      // Équipements : les arrondissements de Paris, Lyon et Marseille ont leurs propres comptes dans la BPE.
      equip: bpe.nombres.map((m) => m.get(code) ?? 0),
      catnat: chercher(catnat.communes) ?? (catnat.communes.size ? [0, 0, 0, 0, null] : null),
      radon: chercher(radon.communes), chaleur: chercher(chaleur.communes),
      // Cadre de vie : valeurs de la commune, sinon de la commune nouvelle, sinon de la commune PLM entière (air, climat, eau…).
      // Délinquance, créations, construction, DPE : les arrondissements de Paris, Lyon et Marseille ont leurs propres valeurs.
      air: chercher(air.communes), temperature: chercher(climat.temperature), gel: chercher(climat.gel),
      eau: chercher(eau.communes), prixEau: prixEau ? chercher(prixEau.communes) : null,
      delits: delits.communes.get(code) ?? delits.communes.get(code26) ?? null,
      dpe: dpe.communes.get(code) ?? dpe.communes.get(code26) ?? null,
      logementsAn: construction.communes.get(code) ?? construction.communes.get(code26) ?? null,
      creations: creations.communes.get(code) ?? creations.communes.get(code26) ?? null,
      // Points de charge déclarés dans la commune (le code commune des arrondissements est souvent celui de la ville : non compté).
      pdc: parent ? null : irve.communes.get(code) ?? irve.communes.get(code26) ?? 0,
    });
  }

  // 4. Géométries (intercommunalités : fusion des contours de leurs communes ; une commune sans intercommunalité reste seule)
  const epciDe = new Map(communes.map((c) => [c.code, c.epci]));
  for (const f of contours.communes.features) f.properties.epci = epciDe.get(f.properties.code) ?? f.properties.code;
  const centres = await buildGeo(contours, GEO_OPTS);
  for (const c of communes) c.centre = centres.get(c.code) ?? null;

  // Distances à vol d'oiseau depuis le point intérieur de la commune : équipement le plus proche, gare desservie.
  const idxEquip = bpe.points.map((pts) => indexPoints(pts, { maxKm: 200 }));
  const idxGares = indexPoints(fusion.gares, { maxKm: 150 });
  const idxBornes = indexPoints(irve.stations, { maxKm: 100 });
  // Réseaux absents des horaires : Chemins de fer de la Corse ; pas de train outre-mer. Île-de-France : seulement avec le RER
  // et le Transilien.
  const IDF = ['75', '77', '78', '91', '92', '93', '94', '95'];
  const horsGtfs = (dep) => (!garesIdf && IDF.includes(dep)) || ['2A', '2B'].includes(dep) || dep.startsWith('97');
  for (const c of communes) {
    const [lon, lat] = c.centre ?? [null, null];
    c.equipDist = c.equip.map((n, k) => {
      if (n > 0 || lon == null) return null;
      const p = idxEquip[k].plusProche(lon, lat);
      return p ? round(p.km, 1) : null;
    });
    const g = lon == null || horsGtfs(c.dep) ? null : idxGares.plusProche(lon, lat);
    c.gare = g ? { nom: g.point.nom, km: round(g.km, 1), trains: g.point.trains, lignes: g.point.lignes ?? null } : null;
    // Borne de recharge : 0 si la commune déclare des points de charge, sinon station la plus proche.
    const b = c.pdc > 0 || lon == null ? null : idxBornes.plusProche(lon, lat);
    c.borneKm = c.pdc > 0 ? 0 : b ? round(b.km, 1) : null;
  }

  // 5. Fichiers de sortie
  communes.sort((a, b) => a.code.localeCompare(b.code));
  const col = (fn) => communes.map(fn);
  // Encodages compacts (décodés par src/data.ts) : écarts successifs, bien mieux compressés par gzip.
  const deltas = (vals, facteur) => { let p = 0; return vals.map((v) => { if (v == null) return null; const q = Math.round(v * facteur); const d = q - p; p = q; return d; }); };
  let prevDep = null, prevSuf = 0;
  const codeSuffixes = communes.map((c) => {
    const suf = Number(c.code.slice(c.dep.length));
    if (!c.code.startsWith(c.dep) || !Number.isInteger(suf)) throw new Error(`code commune non encodable : ${c.code}`);
    const d = c.dep === prevDep ? suf - prevSuf : suf;
    prevDep = c.dep; prevSuf = suf;
    return d;
  });
  // Intercommunalités : liste [code, nom] (meta.epcis) et indice par commune.
  const epcis = [...new Map(communes.filter((c) => c.epci).map((c) => [c.epci, c.epciNom ?? c.epci]))].sort((a, b) => a[0].localeCompare(b[0]));
  const idxEpci = new Map(epcis.map(([k], i) => [k, i]));
  // Séries DVF : une valeur par année de dvf.toutes (null sous le seuil de ventes) ; null si aucune année n'est publiée.
  const serieAnnuelle = (s) => {
    if (!s) return null;
    const parAn = new Map(s.map(([a, med]) => [a, med]));
    const v = dvf.toutes.map((a) => parAn.get(a) ?? null);
    return v.some((x) => x != null) ? v : null;
  };
  const core = {
    v: 2,
    champs: {
      la: 'loyer appartement toutes typologies (€/m² cc)', la12: 'loyer T1-T2', la3: 'loyer T3+', lm: 'loyer maison',
      fa: 'fragilité ANIL (bits : 1 R² < 0,5 ; 2 < 30 obs. ; 4 IP large)',
      pa: 'prix médian appartement (€/m²)', pm: 'prix médian maison (€/m²)', pva: 'prix médian d’un appartement vendu (€)', pvm: 'prix médian d’une maison vendue (€)', eva: 'évolution du prix médian au m² des appartements (%)', evm: 'idem, maisons (%)', nva: 'ventes d’appartements retenues sur la période', nvm: 'idem, maisons', rev: 'niveau de vie médian (€/an)', sal: 'salaire net mensuel moyen EQTP de la commune (€)', salx: 'à défaut, celui de l’intercommunalité (€)',
      z: 'indice de zone panier',
      rs: 'part des résidences secondaires (%)', vac: 'part des logements vacants (%)', prop: 'part des propriétaires parmi les résidences principales (%)', hlm: 'part des locataires du parc social (%)',
      apl: 'accessibilité potentielle localisée aux médecins généralistes (consultations par habitant et par an)', fib: 'part des locaux raccordables à la fibre (%)',
      cat: 'arrêtés de catastrophe naturelle depuis 1982', jtc: 'jours très chauds par an à l’horizon 2050 (médiane)', rad: 'potentiel radon (catégorie 1 à 3)',
      gar: 'distance à la gare desservie la plus proche (km)', tc: 'part des actifs allant travailler en transports en commun (%)',
      ep: 'intercommunalité : indice dans meta.epcis',
      sva: 'prix médian au m² des appartements par année (meta.sources.achat.toutes), nul sous le seuil de ventes', svm: 'idem, maisons',
      cho: 'taux de chômage au sens du recensement (%)', ice: 'emplois pour 100 actifs occupés résidents', eve: 'évolution du nombre d’emplois (%)', evp: 'évolution annuelle moyenne de la population (%)',
      zabc: `zonage A/B/C : indice dans ${JSON.stringify(sources.zonage_abc.zones)}`, zt: 'zone tendue (1) ou non (0)', za: 'zone des aides au logement (1, 2 ou 3 ; 1 bis comptée en 1 ; plusieurs chiffres pour une commune nouvelle à cheval sur plusieurs zones, ex. 23)', enc: 'encadrement des loyers : 0 non, 1 toute la commune, 2 une partie',
      cs: 'code Insee = dep + suffixe sur 5 − longueur(dep) chiffres ; suffixe en écart avec la commune précédente du même département (sinon valeur absolue)',
      x: 'longitude × 1000, écart avec la précédente valeur non nulle', y: 'latitude × 1000, idem',
      pf: 'particules fines PM2,5, moyenne annuelle de fond (µg/m³)', no2: 'dioxyde d’azote, moyenne annuelle de fond (µg/m³)',
      tmo: 'température moyenne annuelle, climat de référence 1976-2005 (°C)', gel: 'jours de gel par an, climat de référence 1976-2005',
      eau: 'conformité physico-chimique de l’eau distribuée (% des prélèvements)', pxe: 'prix TTC de l’eau potable pour 120 m³ (€/m³)',
      cam: 'cambriolages de logement pour 1 000 logements (nul si non diffusé)', vio: 'violences physiques hors cadre familial pour 1 000 habitants (nul si non diffusé)',
      dpe: 'part des DPE classés F ou G (%, au moins 30 diagnostics)', con: 'logements commencés par an pour 1 000 habitants (moyenne sur 5 ans)',
      cre: 'créations d’entreprises dans l’année pour 1 000 habitants', irv: 'distance à la borne de recharge publique la plus proche (km ; 0 dans la commune)',
    },
    zones: zoneKeys,
    cs: codeSuffixes,
    nom: col((c) => c.nom),
    dep: col((c) => c.dep),
    pop: col((c) => c.pop),
    x: deltas(col((c) => c.centre?.[0] ?? null), 1000),
    y: deltas(col((c) => c.centre?.[1] ?? null), 1000),
    z: col((c) => zoneKeys.indexOf(c.zone)),
    za: col((c) => c.zoneApl),
    la: col((c) => round(c.loyers.app?.pred, 1)),
    la12: col((c) => round(c.loyers.app12?.pred, 1)),
    la3: col((c) => round(c.loyers.app3?.pred, 1)),
    lm: col((c) => round(c.loyers.mai?.pred, 1)),
    fa: col((c) => fragMask(c.loyers.app)),
    fa12: col((c) => fragMask(c.loyers.app12)),
    fa3: col((c) => fragMask(c.loyers.app3)),
    fm: col((c) => fragMask(c.loyers.mai)),
    pa: col((c) => c.achat.app.med),
    pm: col((c) => c.achat.mai.med),
    pva: col((c) => c.achat.app.prix),
    pvm: col((c) => c.achat.mai.prix),
    eva: col((c) => c.achat.app.evol),
    evm: col((c) => c.achat.mai.evol),
    nva: col((c) => c.achat.app.n || null),
    nvm: col((c) => c.achat.mai.n || null),
    rev: col((c) => c.revenu),
    sal: col((c) => c.salaire),
    salx: col((c) => (c.salaire == null ? c.salaireEpci : null)),
    rs: col((c) => c.recensement?.part_rs ?? null),
    vac: col((c) => c.recensement?.part_vac ?? null),
    prop: col((c) => c.recensement?.part_prop ?? null),
    hlm: col((c) => c.recensement?.part_hlm ?? null),
    cho: col((c) => c.recensement?.chomage ?? null),
    ice: col((c) => c.recensement?.concentration ?? null),
    eve: col((c) => c.recensement?.evol_emplois ?? null),
    evp: col((c) => c.recensement?.evol_pop_an ?? null),
    apl: col((c) => c.apl),
    fib: col((c) => c.fibre),
    cat: col((c) => (c.catnat ? c.catnat[0] + c.catnat[1] + c.catnat[2] + c.catnat[3] : null)),
    jtc: col((c) => c.chaleur?.[2] ?? null),
    rad: col((c) => c.radon),
    gar: col((c) => c.gare?.km ?? null),
    tc: col((c) => c.recensement?.transports?.[5] ?? null),
    ep: col((c) => (c.epci ? idxEpci.get(c.epci) : null)),
    sva: col((c) => serieAnnuelle(c.achat.app.serie)),
    svm: col((c) => serieAnnuelle(c.achat.mai.serie)),
    zabc: col((c) => (c.zonage == null ? null : sources.zonage_abc.zones.indexOf(c.zonage))),
    zt: col((c) => (c.tendue ? 1 : 0)),
    enc: col((c) => (c.encadrement === 'entiere' ? 1 : c.encadrement === 'partielle' ? 2 : 0)),
    pf: col((c) => c.air?.[0] ?? null),
    no2: col((c) => c.air?.[1] ?? null),
    tmo: col((c) => c.temperature?.[0] ?? null),
    gel: col((c) => c.gel?.[0] ?? null),
    eau: col((c) => c.eau?.[1] ?? null),
    pxe: col((c) => c.prixEau?.[0] ?? null),
    cam: col((c) => taux(c.delits?.[0])),
    vio: col((c) => taux(c.delits?.[1])),
    dpe: col((c) => (c.dpe && c.dpe[0] >= MIN_DPE ? c.dpe[1] : null)),
    con: col((c) => parMille(c.logementsAn, c.pop)),
    cre: col((c) => parMille(c.creations, c.pop)),
    irv: col((c) => c.borneKm),
  };
  // Taux de taxe foncière : dans les fichiers de détail ; ici, seulement la couverture (page Méthode).
  const couvertureTfpb = communes.filter((c) => c.tfpb?.total != null).length;
  // Fichier principal (carte du reste à vivre) et colonnes chargées à la demande par le site.
  // Typologie des territoires : familles de communes (k-moyennes sur les colonnes publiées).
  const typo = typologie(core);
  core.typ = typo.typ;
  core.champs.typ = 'famille de communes : indice dans meta.typologie.familles (null : trop de données manquantes)';
  const { typ: _typ, ...typoMeta } = typo;
  log(`typologie : ${typo.familles.length} familles, ${typo.typ.filter((x) => x == null).length} communes sans famille`);
  const { base, fichiers } = decouper(core);
  await writeJSON('communes.json', base);
  for (const [f, g] of Object.entries(fichiers)) await writeJSON(f, g);
  // Temps de trajet en voiture vers chaque lieu de travail (matrice OSRM calculée à part, release « trajets »).
  const trajets = await ecrireTrajets(communes.map((c) => c.code), { limite: 60 });

  // Détail par département (chargé à l'ouverture d'une fiche commune)
  const byDep = new Map();
  for (const c of communes) {
    if (!byDep.has(c.dep)) byDep.set(c.dep, {});
    const L = (l) => (l ? [l.pred, l.lwr, l.upr, l.r2, l.nbobs, l.niveau] : null);
    byDep.get(c.dep)[c.code] = {
      l: { app: L(c.loyers.app), app12: L(c.loyers.app12), app3: L(c.loyers.app3), mai: L(c.loyers.mai) },
      v: { app: c.achat.app.n, mai: c.achat.mai.n, sa: c.achat.app.surf, sm: c.achat.mai.surf, ea: c.achat.app.serie, em: c.achat.mai.serie },
      rn: c.revenuNote,
      ep: c.epci ? [c.epci, c.epciNom, c.salaireEpci] : null,
      tf: c.tfpb,
      rp: c.recensement ? {
        log: Math.round(c.recensement.log ?? 0), rp: Math.round(c.recensement.rp ?? 0), loc: c.recensement.part_loc, grat: c.recensement.part_grat,
        emp: c.recensement.emplois == null ? null : Math.round(c.recensement.emplois), occ: c.recensement.actifs_occupes == null ? null : Math.round(c.recensement.actifs_occupes),
        sect: c.recensement.secteurs, tr: c.recensement.transports, ici: c.recensement.part_travail_ici, pop: c.recensement.pop,
        note: c.recensementNote,
      } : null,
      // Équipements : [nombre dans la commune, distance au plus proche (km) s'il n'y en a pas], dans l'ordre de EQUIPEMENTS.
      eq: c.equip.flatMap((n, k) => [n, c.equipDist[k]]),
      cn: c.catnat,
      ch: c.chaleur,
      ga: c.gare ? [c.gare.nom, c.gare.km, c.gare.trains, ...(c.gare.lignes?.length ? [c.gare.lignes.join('')] : [])] : null,
      // Cadre de vie : air [PM2,5, NO2], température et gel [référence, 2050], eau [microbiologie, physico-chimie],
      // prix de l'eau [eau potable, assainissement], délits (taux ou « nd »), DPE [nombre, part F-G], logements commencés par an,
      // créations d'entreprises, bornes [points de charge dans la commune, distance à la plus proche].
      cv: { air: c.air, tm: c.temperature, gel: c.gel, eau: c.eau, px: c.prixEau, de: c.delits, dpe: c.dpe, lo: c.logementsAn, cr: c.creations, bo: [c.pdc, c.borneKm] },
    };
  }
  for (const [dep, d] of byDep) await writeJSON(`detail/${dep}.json`, d);

  // Agrégats départementaux (vue nationale)
  const deps = [];
  for (const f of contours.departements.features) {
    const dep = f.properties.code;
    const list = communes.filter((c) => c.dep === dep);
    const wmean = (fn) => {
      let s = 0, w = 0;
      for (const c of list) { const v = fn(c); if (v != null && c.pop) { s += v * c.pop; w += c.pop; } }
      return w ? round(s / w, 2) : null;
    };
    const coefs = Object.fromEntries(zoneKeys.map((z) => [z, 0]));
    let popTot = 0;
    const zonesApl = { 1: 0, 2: 0, 3: 0 };
    let popApl = 0;
    for (const c of list) {
      popTot += c.pop ?? 0; coefs[c.zone] += c.pop ?? 0;
      // Commune à cheval sur plusieurs zones : sa population est répartie à parts égales entre elles.
      if (c.zoneApl != null && c.pop) { const zs = String(c.zoneApl).split(''); for (const z of zs) zonesApl[z] += c.pop / zs.length; popApl += c.pop; }
    }
    const dv = dvf.departements.get(dep);
    const cb = carb.departements.get(dep);
    deps.push({
      code: dep, nom: f.properties.nom, reg: f.properties.region, pop: popTot, n: list.length,
      loyer: { app: wmean((c) => c.loyers.app?.pred), app12: wmean((c) => c.loyers.app12?.pred), app3: wmean((c) => c.loyers.app3?.pred), mai: wmean((c) => c.loyers.mai?.pred) },
      achat: {
        app: dv?.app.med ?? null, app_n: dv?.app.n ?? 0, mai: dv?.mai.med ?? null, mai_n: dv?.mai.n ?? 0,
        app_prix: dv?.app.prix ?? null, mai_prix: dv?.mai.prix ?? null, app_surf: dv?.app.surf ?? null, mai_surf: dv?.mai.surf ?? null,
        app_evol: dv?.app.evol ?? null, mai_evol: dv?.mai.evol ?? null, app_serie: dv?.app.serie ?? null, mai_serie: dv?.mai.serie ?? null,
      },
      revenu: filosofi.departements.get(dep) ?? null,
      salaire: sal.departements.get(dep) ?? null,
      carburant: cb ? { gazole: cb.gazole, gazole_n: cb.gazole_n, e10: cb.e10, e10_n: cb.e10_n, sp95: cb.sp95, sp95_n: cb.sp95_n } : null,
      zones: Object.fromEntries(Object.entries(coefs).filter(([, v]) => v > 0).map(([z, v]) => [z, round(v / popTot, 4)])),
      // Parts de la population par zone des aides au logement (communes dont la zone est connue).
      zonesApl: popApl ? Object.fromEntries(Object.entries(zonesApl).filter(([, v]) => v > 0).map(([z, v]) => [z, round(v / popApl, 4)])) : null,
      tfpb: wmean((c) => c.tfpb?.commune),
      recensement: indRp(rp.departements.get(dep)),
      cadre: { apl: wmean((c) => c.apl), fib: wmean((c) => c.fibre), cat: wmean((c) => (c.catnat ? c.catnat[0] + c.catnat[1] + c.catnat[2] + c.catnat[3] : null)), jtc: wmean((c) => c.chaleur?.[2]), gar: wmean((c) => c.gare?.km) },
      // Cadre de vie : moyennes pondérées par la population ; taux (délits, construction, créations) recalculés sur les totaux.
      vie: {
        pf: wmean((c) => c.air?.[0]), no2: wmean((c) => c.air?.[1]), tmo: wmean((c) => c.temperature?.[0]), gel: wmean((c) => c.gel?.[0]),
        eau: wmean((c) => c.eau?.[1]), pxe: wmean((c) => c.prixEau?.[0]),
        cam: wmean((c) => taux(c.delits?.[0])), vio: wmean((c) => taux(c.delits?.[1])),
        dpe: ratio(list, (c) => (c.dpe ? (c.dpe[0] * c.dpe[1]) / 100 : null), (c) => (c.dpe ? c.dpe[0] : null), 100),
        con: ratio(list, (c) => c.logementsAn, (c) => (c.logementsAn != null ? c.pop : null), 1000),
        cre: ratio(list, (c) => c.creations, (c) => (c.creations != null ? c.pop : null), 1000),
        irv: wmean((c) => c.borneKm),
      },
    });
  }
  await writeJSON('departements.json', deps);

  /** Moyenne nationale pondérée par la population. */
  const wmeanFr = (fn) => {
    let a = 0, w = 0;
    for (const c of communes) { const v = fn(c); if (v != null && c.pop) { a += v * c.pop; w += c.pop; } }
    return w ? round(a / w, 2) : null;
  };
  const meta = {
    genere_le: new Date().toISOString(),
    sources: {
      loyers: { ...pick(sources.anil_loyers, ['titre', 'producteur', 'page', 'mention', 'geographie']), fichiers: loyersMeta, fragilite: FRAGILITE },
      achat: { ...pick(sources.dvf, ['titre', 'producteur', 'page', 'min_ventes', 'bornes']), annees: dvf.annees, debut: dvf.debut, toutes: dvf.toutes, regle: 'Mutations de type « Vente » portant sur un seul logement (maison ou appartement), sans local d\'activité ; prix = valeur foncière / surface réelle bâtie.' },
      revenu: pick(sources.filosofi, ['titre', 'producteur', 'page', 'libelle', 'geographie']),
      salaires: { ...pick(sources.salaires, ['titre', 'producteur', 'page', 'page_fichier', 'fichier', 'libelle', 'epci_page']), annee: sal.annee },
      carburants: { ...pick(sources.carburants, ['titre', 'producteur', 'page', 'fraicheur_jours']), date: carb.date, depuis: carb.limite },
      taxe_fonciere: { ...pick(sources.rei, ['titre', 'producteur', 'page']), annee: rei.annee },
      population: pick(sources.population, ['titre', 'producteur', 'page']),
      unites_urbaines: pick(sources.unites_urbaines, ['titre', 'producteur', 'page']),
      contours: pick(sources.contours, ['titre', 'producteur', 'page']),
      zonage_abc: { ...pick(sources.zonage_abc, ['titre', 'producteur', 'page', 'definition', 'zones']), vigueur: zabc.vigueur },
      zonage_apl: { ...pick(sources.zonage_apl, ['titre', 'producteur', 'page', 'definition']), communes: communes.filter((c) => c.zoneApl != null).length, mixtes: zal.mixtes },
      zones_tendues: { ...pick(sources.zones_tendues, ['titre', 'producteur', 'page', 'definition', 'simulateur']), rattaches: zt.rattaches },
      encadrement: enc.meta,
      credit: pick(sources.credit_habitat, ['titre', 'producteur', 'page', 'serie']),
      recensement: { ...pick(sources.recensement, ['titre', 'producteur', 'page', 'definitions']), annee: rp.annee, precedent: rp.precedent },
      hcsf: pick(sources.hcsf, ['titre', 'producteur', 'page', 'regle']),
      apl: { ...pick(sources.apl, ['titre', 'producteur', 'page', 'definition', 'seuil_sous_dense']), annee: apl.annee },
      bpe: { ...pick(sources.bpe, ['titre', 'producteur', 'page', 'annee']), equipements: EQUIPEMENTS.map(([k]) => k) },
      fibre: { ...pick(sources.fibre, ['titre', 'producteur', 'page', 'definition']), trimestre: fibre.trimestre },
      catnat: { ...pick(sources.catnat, ['titre', 'producteur', 'page', 'definition']), premier: catnat.premier, dernier: catnat.dernier },
      radon: pick(sources.radon, ['titre', 'producteur', 'page', 'definition']),
      chaleur: pick(sources.chaleur, ['titre', 'producteur', 'page', 'definition']),
      gares: { ...pick(sources.gares, ['titre', 'producteur', 'page', 'definition']), jour: garesSncf.jour, debut: garesSncf.debut, fin: garesSncf.fin },
      ...(garesIdf ? { gares_idf: { ...pick(sources.gares_idf, ['titre', 'producteur', 'page', 'definition']), mardis: garesIdf.mardis, debut: garesIdf.debut, fin: garesIdf.fin, gares: garesIdf.gares.length, fusionnees: fusion.fusionnees } } : {}),
      air: { ...pick(sources.air, ['titre', 'producteur', 'page', 'definition']), annee: air.annee },
      temperature: pick(sources.temperature, ['titre', 'producteur', 'page', 'definition']),
      gel: pick(sources.gel, ['titre', 'producteur', 'page', 'definition']),
      eau: { titre: 'Conformité de l’eau distribuée (contrôle sanitaire)', ...pick(sources.eau_pc, ['producteur', 'page']), definition: `${sources.eau_micro.definition} ${sources.eau_pc.definition}`, page_micro: sources.eau_micro.page, annee: eau.annee },
      ...(prixEau ? { prix_eau: { ...pick(sources.prix_eau, ['titre', 'producteur', 'page', 'definition']), annee: prixEau.annee } } : {}),
      delinquance: { ...pick(sources.delinquance, ['titre', 'producteur', 'page', 'definition']), annee: delits.annee, indicateurs: DELITS.map(([k, lib]) => [k, lib]), france: delits.france },
      dpe: { ...pick(sources.dpe, ['titre', 'producteur', 'page', 'definition']), min: MIN_DPE, france: dpe.france, total: dpe.total, extrait: new Date().toISOString().slice(0, 10) },
      construction: { ...pick(sources.construction, ['titre', 'producteur', 'page', 'definition']), debut: construction.debut, fin: construction.fin },
      creations: { ...pick(sources.creations, ['titre', 'producteur', 'page', 'definition']), annee: creations.annee },
      irve: { ...pick(sources.irve, ['titre', 'producteur', 'page', 'definition']), maj: irve.maj, points: irve.points, stations: irve.stations.length },
      ...(trajets ? { trajets: {
        titre: 'Temps de trajet en voiture entre communes', producteur: 'Calcul Hexascop avec OSRM (Open Source Routing Machine) sur le réseau routier OpenStreetMap',
        page: 'https://www.openstreetmap.org/copyright', licence: '© les contributeurs d’OpenStreetMap, licence ODbL', ...trajets,
      } } : {}),
    },
    credit: { taux: credit.dernier.taux, mois: credit.dernier.mois, serie: credit.serie.map((o) => [o.mois, o.taux]), taux_effort_max: sources.hcsf.taux_effort_max, duree_max_ans: sources.hcsf.duree_max_ans },
    panier,
    revenu_france: filosofi.france,
    salaire_france: sal.france,
    couverture: { tfpb: couvertureTfpb },
    recensement_france: indRp(rp.france),
    services_france: { apl: apl.france, fibre: fibre.france },
    vie_france: {
      pf: wmeanFr((c) => c.air?.[0]), no2: wmeanFr((c) => c.air?.[1]), tmo: wmeanFr((c) => c.temperature?.[0]), gel: wmeanFr((c) => c.gel?.[0]),
      eau: wmeanFr((c) => c.eau?.[1]), eaub: wmeanFr((c) => c.eau?.[0]), pxe: wmeanFr((c) => c.prixEau?.[0]), pxa: wmeanFr((c) => c.prixEau?.[1]),
      delits: delits.france, dpe: dpe.france,
      con: ratio(communes, (c) => c.logementsAn, (c) => (c.logementsAn != null ? c.pop : null), 1000),
      cre: ratio(communes, (c) => c.creations, (c) => (c.creations != null ? c.pop : null), 1000),
      irv: wmeanFr((c) => c.borneKm),
    },
    epcis,
    typologie: typoMeta,
  };
  // Niveau IRIS des communes d'au moins 10 000 habitants (facultatif : sans lui, la carte reste au niveau communal).
  try {
    const iris = await buildIris(sources, communes.map((c) => ({ code: c.code, dep: c.dep, pop: c.pop })), { quantization: GEO_OPTS.quantization });
    meta.sources.iris = {
      ...pick(sources.iris_contours, ['titre', 'producteur', 'page', 'definition']), ...iris,
      revenus: pick(sources.iris_revenus, ['titre', 'producteur', 'page', 'definition']),
      logement: pick(sources.iris_logement, ['titre', 'producteur', 'page']), activite: pick(sources.iris_activite, ['titre', 'producteur', 'page']),
    };
  } catch (e) { warn(`niveau IRIS non produit : ${e.message}`); }
  await writeJSON('meta.json', meta);

  // 6. Rapport
  const report = buildReport({ communes, dvf, carb, rei, filosofi, deps });
  const tests = buildTests(communes, sources.communes_test, meta);
  const sizes = await listSizes(OUT);
  const md = [report, tests, sizes].join('\n\n');
  await fsp.writeFile(path.join(ROOT, 'data-report.md'), md);
  console.log('\n' + md);
  log(`terminé en ${Math.round((Date.now() - t0) / 1000)} s`);
}

/** Taux de délinquance : nombre, ou null si non diffusé (« nd ») ou absent. */
const taux = (v) => (typeof v === 'number' ? v : null);
/** Seuil de diagnostics DPE en dessous duquel la part F-G n'est pas publiée. */
const MIN_DPE = 30;
const parMille = (n, pop) => (n == null || !pop ? null : round((n / pop) * 1000, 1));
/** Rapport de deux sommes (num / den × facteur) sur une liste de communes. */
function ratio(list, num, den, facteur) {
  let a = 0, b = 0;
  for (const c of list) { const x = num(c), y = den(c); if (x != null && y) { a += x; b += y; } }
  return b ? round((a / b) * facteur, 1) : null;
}

function pick(o, keys) { return Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]])); }

const fmt = (n, d = 0) => (n == null ? '—' : Number(n).toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }));

function buildReport({ communes, dvf, carb, rei, filosofi }) {
  const N = communes.length;
  const rows = [
    ['Population 2023', (c) => c.pop != null],
    ['Point intérieur (centroïde)', (c) => c.centre != null],
    ['Loyer appartement (ANIL)', (c) => c.loyers.app != null],
    ['Loyer appartement T1-T2', (c) => c.loyers.app12 != null],
    ['Loyer appartement T3+', (c) => c.loyers.app3 != null],
    ['Loyer maison (ANIL)', (c) => c.loyers.mai != null],
    ['  dont loyer appartement fragile', (c) => c.loyers.app?.fragile.length > 0],
    ['  dont loyer maison fragile', (c) => c.loyers.mai?.fragile.length > 0],
    ['Prix d\'achat appartement (≥ 10 ventes)', (c) => c.achat.app.med != null],
    ['Prix d\'achat maison (≥ 10 ventes)', (c) => c.achat.mai.med != null],
    ['Prix médian d\'un appartement vendu', (c) => c.achat.app.prix != null],
    ['Prix médian d\'une maison vendue', (c) => c.achat.mai.prix != null],
    ['Évolution du prix des appartements', (c) => c.achat.app.evol != null],
    ['Évolution du prix des maisons', (c) => c.achat.mai.evol != null],
    ['Revenu médian (Filosofi 2023)', (c) => c.revenu != null],
    ['Salaire moyen EQTP de la commune (BTS)', (c) => c.salaire != null],
    ['Salaire moyen : commune ou intercommunalité', (c) => c.salaire != null || c.salaireEpci != null],
    ['Carburants (médiane départementale)', (c) => c.carburant?.gazole != null],
    ['Taxe foncière (REI)', (c) => c.tfpb != null],
    ['Recensement : logement', (c) => c.recensement?.part_rs != null],
    ['Recensement : chômage', (c) => c.recensement?.chomage != null],
    ['  dont valeurs de la commune nouvelle (fusion)', (c) => c.recensementNote != null],
    ['APL médecins généralistes (DREES)', (c) => c.apl != null],
    ['Fibre : part des locaux raccordables', (c) => c.fibre != null],
    ['Équipements : médecin dans la commune', (c) => c.equip[0] > 0],
    ['Équipements : distance calculée', (c) => c.equip.every((n, k) => n > 0 || c.equipDist[k] != null)],
    ['Arrêtés CatNat (au moins un)', (c) => c.catnat && c.catnat.slice(0, 4).some((n) => n > 0)],
    ['Potentiel radon', (c) => c.radon != null],
    ['Jours très chauds 2050', (c) => c.chaleur?.[2] != null],
    ['Gare desservie à moins de 150 km', (c) => c.gare != null],
    ['Part des transports en commun (domicile-travail)', (c) => c.recensement?.transports?.[5] != null],
    ['Qualité de l’air (PM2,5)', (c) => c.air?.[0] != null],
    ['Température moyenne de référence', (c) => c.temperature?.[0] != null],
    ['Conformité de l’eau distribuée', (c) => c.eau != null],
    ['Prix de l’eau potable (SISPEA)', (c) => c.prixEau?.[0] != null],
    ['Prix de l’assainissement collectif (SISPEA)', (c) => c.prixEau?.[1] != null],
    ['Délinquance : cambriolages diffusés', (c) => typeof c.delits?.[0] === 'number'],
    ['DPE : au moins 30 diagnostics', (c) => c.dpe?.[0] >= MIN_DPE],
    ['Logements commencés (Sitadel)', (c) => c.logementsAn != null],
    ['Créations d’entreprises', (c) => c.creations != null],
    ['Borne de recharge dans la commune', (c) => c.pdc > 0],
    ['Borne de recharge à moins de 100 km', (c) => c.borneKm != null],
    ['Zonage A/B/C', (c) => c.zonage != null],
    ['Zone des aides au logement', (c) => c.zoneApl != null],
    ['  dont zone tendue', (c) => c.tendue],
    ['  dont encadrement des loyers (tout ou partie)', (c) => c.encadrement != null],
  ];
  const out = ['# Rapport de couverture des données', '', `Unités géographiques : **${fmt(N)}** (communes au 1er janvier 2025, dont les 45 arrondissements de Paris, Lyon et Marseille à la place des trois communes).`, '', '| Indicateur | Communes couvertes | % | Manquantes |', '|---|---:|---:|---:|'];
  for (const [label, test] of rows) {
    const n = communes.filter(test).length;
    const miss = label.startsWith('  ') ? '' : fmt(N - n);
    out.push(`| ${label} | ${fmt(n)} | ${fmt((100 * n) / N, 1)} % | ${miss} |`);
  }
  // Manquants par indicateur (aperçu)
  const missing = (test) => communes.filter((c) => !test(c));
  const sample = (list) => list.slice(0, 12).map((c) => `${c.code} ${c.nom}`).join(', ') + (list.length > 12 ? `… (+${list.length - 12})` : '');
  const byDepCount = (list) => {
    const m = {};
    for (const c of list) m[c.dep] = (m[c.dep] ?? 0) + 1;
    return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([d, n]) => `${d} : ${n}`).join(' · ');
  };
  out.push('', '## Communes manquantes (aperçu)');
  for (const [label, test] of [
    ['Loyers ANIL', (c) => c.loyers.app != null],
    ['Population', (c) => c.pop != null],
    ['Revenu médian', (c) => c.revenu != null],
    ['Taxe foncière', (c) => c.tfpb != null],
    ['Carburants', (c) => c.carburant?.gazole != null],
  ]) {
    const l = missing(test);
    if (!l.length) { out.push(`- **${label}** : aucune`); continue; }
    out.push(`- **${label}** (${fmt(l.length)}) — par département : ${byDepCount(l)}`, `  - ${sample(l)}`);
  }
  const s = dvf.stats;
  out.push('', '## DVF : détail du filtrage',
    `Années retenues : ${dvf.annees.join(' et ')} ; évolution mesurée depuis ${dvf.debut?.join(' et ') ?? '— (moins de quatre années complètes)'} ; séries annuelles ${dvf.toutes.join(', ')}. Mutations lues : ${fmt(s.mutations)} ; ventes retenues : ${fmt(s.retenues)}.`,
    `Exclusions : nature autre que vente ${fmt(s.exclu_nature)} · sans logement ${fmt(s.exclu_sans_logement)} · plusieurs logements ${fmt(s.exclu_multi_logements)} · avec local d'activité ${fmt(s.exclu_activite)} · incomplètes ${fmt(s.exclu_incomplet)} · surface hors bornes ${fmt(s.exclu_surface)} · prix au m² hors bornes ${fmt(s.exclu_prix)}.`,
    `Ventes dont le code commune n'existe pas en géographie 2025 (non rattachées) : ${fmt(s.codes_non_rattaches)} — codes : ${Object.entries(s.exemples_non_rattaches).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([c, n]) => `${c} (${n})`).join(', ')}. Mutations non contiguës dans le fichier : ${fmt(s.mutations_non_contigues)}.`,
    '', `Carburants : prix au ${carb.date}, relevés postérieurs au ${carb.limite} uniquement. REI : millésime ${rei.annee}. Filosofi : niveau de vie médian France métropolitaine ${fmt(filosofi.france)} €/an.`);
  return out.join('\n');
}

function buildTests(communes, codes, meta) {
  const ex = { salaire: 2000, surfaceApp: 45, surfaceMai: 90, km: 1000, conso: 6.5, panierBase: 1000 };
  const out = ['# Communes test', '',
    `Exemple de calcul (paramètres d'illustration, à valider) : salaire net ${fmt(ex.salaire)} €/mois, appartement de ${ex.surfaceApp} m² (indicateur T1-T2) ou maison de ${ex.surfaceMai} m², ${fmt(ex.km)} km/mois en voiture à ${fmt(ex.conso, 1)} L/100 km (gazole), **panier hors logement et carburant de ${fmt(ex.panierBase)} €/mois au niveau de prix de la province** (valeur provisoire, à fixer).`, ''];
  const zones = meta.panier.zones;
  const head = ['', ...codes.map((code) => communes.find((c) => c.code === code)?.nom ?? code)];
  const lines = [];
  const add = (label, fn) => lines.push([label, ...codes.map((code) => { const c = communes.find((x) => x.code === code); return c ? fn(c) : 'introuvable'; })]);
  const frag = (l) => (l ? (l.fragile.length ? `oui (${l.fragile.join(', ')})` : 'non') : '—');
  const niveau = { c: 'commune', e: 'EPCI', m: 'maille' };
  add('Code Insee', (c) => c.code);
  add('Département', (c) => c.dep);
  add('Population 2023', (c) => fmt(c.pop));
  add('Zone panier', (c) => zones[c.zone].libelle);
  add('Coefficient panier', (c) => `+${fmt(zones[c.zone].ecart_pct, 1)} % (réf. ${zones[c.zone].reference === 'province' ? 'province' : 'métropole'})`);
  for (const [k, lab] of [['app', 'appartement'], ['app12', 'appart. T1-T2'], ['app3', 'appart. T3+'], ['mai', 'maison']]) {
    add(`Loyer ${lab} (€/m² cc)`, (c) => (c.loyers[k] ? `${fmt(c.loyers[k].pred, 2)} [${fmt(c.loyers[k].lwr, 1)} – ${fmt(c.loyers[k].upr, 1)}]` : 'donnée indisponible'));
    add(`  R² · obs. · niveau`, (c) => (c.loyers[k] ? `${fmt(c.loyers[k].r2, 2)} · ${fmt(c.loyers[k].nbobs)} · ${niveau[c.loyers[k].niveau]}` : '—'));
    add(`  estimation fragile`, (c) => frag(c.loyers[k]));
  }
  add('Prix achat appartement (€/m², médiane)', (c) => (c.achat.app.med ? `${fmt(c.achat.app.med)} (${fmt(c.achat.app.n)} ventes)` : `donnée indisponible (${c.achat.app.n} ventes)`));
  add('Prix achat maison (€/m², médiane)', (c) => (c.achat.mai.med ? `${fmt(c.achat.mai.med)} (${fmt(c.achat.mai.n)} ventes)` : `donnée indisponible (${c.achat.mai.n} ventes)`));
  add('Prix médian appartement vendu (€)', (c) => (c.achat.app.prix != null ? `${fmt(c.achat.app.prix)} (surface médiane ${fmt(c.achat.app.surf)} m²)` : 'donnée indisponible'));
  add('Prix médian maison vendue (€)', (c) => (c.achat.mai.prix != null ? `${fmt(c.achat.mai.prix)} (surface médiane ${fmt(c.achat.mai.surf)} m²)` : 'donnée indisponible'));
  add('Salaire net moyen EQTP (€/mois)', (c) => (c.salaire != null ? `${fmt(c.salaire)} (commune)` : c.salaireEpci != null ? `donnée indisponible ; intercommunalité : ${fmt(c.salaireEpci)}` : 'donnée indisponible'));
  add('Niveau de vie médian (€/an)', (c) => (c.revenu != null ? fmt(c.revenu) : `donnée indisponible${c.revenuNote ? ' — ' + c.revenuNote : ''}`));
  add('Gazole (€/L, médiane dép.)', (c) => fmt(c.carburant?.gazole, 3));
  add('SP95-E10 (€/L, médiane dép.)', (c) => (c.carburant?.e10 != null ? fmt(c.carburant.e10, 3) : 'donnée indisponible'));
  add('SP95 (€/L, médiane dép.)', (c) => (c.carburant?.sp95 != null ? fmt(c.carburant.sp95, 3) : 'donnée indisponible'));
  add('TFPB taux communal (%)', (c) => (c.tfpb ? fmt(c.tfpb.commune, 2) : 'donnée indisponible'));
  add('TFPB toutes collectivités (%)', (c) => (c.tfpb ? fmt(c.tfpb.total, 2) : 'donnée indisponible'));
  // Calcul d'exemple
  const calc = (c, type) => {
    const l = type === 'app' ? c.loyers.app12 : c.loyers.mai;
    if (!l || c.carburant?.gazole == null) return null;
    const loyer = l.pred * (type === 'app' ? ex.surfaceApp : ex.surfaceMai);
    const carbu = (ex.km * ex.conso) / 100 * c.carburant.gazole;
    const pan = ex.panierBase * (1 + zones[c.zone].ecart_pct / 100);
    return { loyer, carbu, pan, rav: ex.salaire - loyer - carbu - pan };
  };
  add(`Loyer estimé ${ex.surfaceApp} m² appart. (€/mois)`, (c) => fmt(calc(c, 'app')?.loyer));
  add(`Loyer estimé ${ex.surfaceMai} m² maison (€/mois)`, (c) => fmt(calc(c, 'mai')?.loyer));
  add('Carburant (€/mois)', (c) => fmt(calc(c, 'app')?.carbu));
  add('Panier ajusté (€/mois)', (c) => fmt(calc(c, 'app')?.pan));
  add('**Reste à vivre, appartement**', (c) => `**${fmt(calc(c, 'app')?.rav)} €**`);
  add('**Reste à vivre, maison**', (c) => `**${fmt(calc(c, 'mai')?.rav)} €**`);
  out.push(`| ${head.join(' | ')} |`, `|${head.map((_, i) => (i ? '---:' : '---')).join('|')}|`);
  for (const l of lines) out.push(`| ${l.join(' | ')} |`);
  return out.join('\n');
}

async function listSizes(dir) {
  const files = (await fsp.readdir(dir, { recursive: true, withFileTypes: true }))
    .filter((e) => e.isFile())
    .map((e) => path.join(e.parentPath ?? e.path, e.name));
  const zlib = await import('node:zlib');
  const groups = new Map();
  let total = 0, totalGz = 0;
  for (const f of files) {
    const buf = await fsp.readFile(f);
    const gz = zlib.gzipSync(buf, { level: 9 }).length;
    const rel = path.relative(dir, f);
    const g = rel.includes('/') ? rel.split('/').slice(0, -1).join('/') + '/*' : rel;
    const cur = groups.get(g) ?? { n: 0, size: 0, gz: 0, max: 0 };
    cur.n++; cur.size += buf.length; cur.gz += gz; cur.max = Math.max(cur.max, buf.length);
    groups.set(g, cur);
    total += buf.length; totalGz += gz;
  }
  const out = ['# Fichiers produits (public/data)', '', '| Fichier(s) | Nombre | Taille | gzip | Plus gros fichier |', '|---|---:|---:|---:|---:|'];
  for (const [g, s] of [...groups].sort()) out.push(`| ${g} | ${s.n} | ${humanSize(s.size)} | ${humanSize(s.gz)} | ${humanSize(s.max)} |`);
  out.push(`| **Total** | ${files.length} | ${humanSize(total)} | ${humanSize(totalGz)} | |`);
  return out.join('\n');
}

main().catch((e) => {
  console.error('\n✖ Échec du build des données :', e.message);
  console.error(e.stack);
  process.exit(1);
});
