import '@fontsource-variable/fraunces';
import '@fontsource-variable/inter';
import './styles.css';
import type { Geometry } from 'geojson';
import { loadMeta, loadDepartements, loadDepShapes, loadCommunes, loadCommuneShapes, loadDetail, type DetailCommune } from './data';
import { fragilite, type Params, type Detail } from './calc';
import { Carte, SEUIL_ZOOM_COMMUNES, VUE_FRANCE, type F } from './map';
import { classesLegende, couleurEcart, couleurSeq, hauteur, BORNES, ECHELLE, SEQ } from './scale';
import { toHex } from './oklch';
import { euros, eurosSigne, eurM2, entier } from './format';
import { etat, detailCommune, detailDepartement, ecartRef, esc, nomDep, type IndicateurId, type Mode } from './etat';
import { INDICATEURS, bornesIndicateur, optionsIndicateurs } from './indicateurs';
import { brancherRecherche, construireIndex } from './recherche';
import { renduFiche } from './fiche';
import { renduComparateur } from './comparateur';
import { renduClassements, optionsClassement } from './classements';
import { renduMethode } from './methode';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const mobile = () => window.innerWidth < 720;

let depFeatures: F[] = [];
let communeFeatures: F[] = [];
const depBbox = new Map<string, [number, number, number, number]>();
const depsCharges = new Set<string>();

const carte = new Carte($('carte'), {
  onHover: (f, x, y, niveau) => afficherInfobulle(f, x, y, niveau),
  onClick: (f, niveau) => {
    if (niveau === 'departement') {
      const b = depBbox.get(f.properties.code);
      if (b) carte.flyTo([(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], 8);
    } else {
      const i = etat.idx.get(f.properties.code);
      if (i != null) ouvrirFiche(i, false);
    }
  },
  onView: (zoom, bounds) => { if (zoom >= SEUIL_ZOOM_COMMUNES - 0.4) chargerCommunesVisibles(bounds); },
});

// ——— Calculs ———
/** Reste à vivre de chaque commune pour les paramètres courants (NaN : indisponible), recalculé une fois par mise à jour. */
let ravs = new Float64Array(0);

function calculerRavs() {
  const c = etat.communes;
  if (!c) return;
  if (ravs.length !== c.code.length) ravs = new Float64Array(c.code.length);
  for (let i = 0; i < ravs.length; i++) ravs[i] = detailCommune(i).rav ?? NaN;
}

/** Médiane pondérée exacte. Tri natif d'un Float64Array dont chaque clé combine la valeur (au centime) et l'indice :
 *  bien plus rapide qu'un tri d'objets avec comparateur, sur 35 000 communes à chaque mouvement de curseur. */
function medianePonderee(v: ArrayLike<number>, w: ArrayLike<number | null>): number | null {
  const n = v.length;
  if (n >= 65536) throw new Error('medianePonderee : trop de valeurs');
  const cles = new Float64Array(n);
  let m = 0, tot = 0;
  for (let i = 0; i < n; i++) {
    const wi = w[i];
    if (!(wi! > 0) || Number.isNaN(v[i])) continue;
    cles[m++] = (Math.round(v[i] * 100) + 2 ** 30) * 65536 + i;
    tot += wi!;
  }
  if (!m) return null;
  const tri = cles.subarray(0, m).sort();
  let acc = 0;
  for (let k = 0; k < m; k++) {
    const i = tri[k] % 65536;
    acc += w[i]!;
    if (acc >= tot / 2) return v[i];
  }
  return null;
}

function calculerReference() {
  const c = etat.communes;
  if (etat.chezMoi && c && etat.idx.has(etat.chezMoi.code)) {
    const r = ravs[etat.idx.get(etat.chezMoi.code)!];
    etat.reference = { rav: Number.isNaN(r) ? null : r, libelle: etat.chezMoi.nom };
    return;
  }
  // Par défaut : la commune où vit le Français médian (pondération par la population).
  let rav: number | null;
  if (c) rav = medianePonderee(ravs, c.pop);
  else {
    const v = etat.deps.map((d) => detailDepartement(d.code)?.rav ?? NaN);
    rav = medianePonderee(v, etat.deps.map((d) => d.pop));
  }
  etat.reference = { rav, libelle: 'la commune du Français médian' };
}

/** Couleur et hauteur selon le mode (3D : reste à vivre ; 2D : indicateur choisi). */
function encodage() {
  const ind = INDICATEURS[etat.indicateur];
  const seq = etat.mode === '2d' && etat.indicateur !== 'rav';
  const bornes = seq ? bornesIndicateur(etat.indicateur) : [];
  return {
    ind,
    couleur: (rav: number | null, v: number | null) => (seq ? couleurSeq(v, bornes) : couleurEcart(ecartRef(rav))),
    h: (rav: number | null) => (etat.mode === '3d' ? hauteur(rav) : 0),
  };
}

/** Calcule u (valeurs, couleur, hauteur) pour des communes affichées. */
function majUnites(features: F[]) {
  const c = etat.communes;
  if (!c) return;
  const { ind, couleur, h } = encodage();
  for (const f of features) {
    const i = etat.idx.get(f.properties.code);
    if (i == null) { f.properties.u = undefined; continue; }
    const r = Number.isNaN(ravs[i]) ? null : ravs[i];
    const v = etat.mode === '2d' ? ind.commune(i) : r;
    f.properties.u = { code: c.code[i], nom: c.nom[i], rav: r, ecart: ecartRef(r), fragile: fragilite(i, c, etat.params), rgb: couleur(r, v), h: h(r) };
  }
}

/** Recalcule toute la carte (paramètres, mode, indicateur ou référence modifiés). */
function majValeurs(animer = true) {
  const t0 = performance.now();
  calculerRavs();
  calculerReference();
  const { ind, couleur, h } = encodage();
  for (const f of depFeatures) {
    const code = f.properties.code;
    const r = detailDepartement(code)?.rav ?? null;
    const v = etat.mode === '2d' ? ind.departement(code) : r;
    f.properties.u = { code, nom: nomDep(code), rav: r, ecart: ecartRef(r), fragile: null, rgb: couleur(r, v), h: h(r) };
  }
  majUnites(communeFeatures);
  carte.refresh(animer);
  majLegende();
  majResume();
  rafraichirTiroir();
  performance.measure('ccvi:maj', { start: t0 });
}

// ——— Chargement progressif des communes ———
async function chargerCommunesVisibles([w, s, e, n]: [number, number, number, number]) {
  if (!etat.communes) return;
  const visibles = [...depBbox].filter(([, b]) => b[0] < e && b[2] > w && b[1] < n && b[3] > s).map(([c]) => c);
  const nouveaux = visibles.filter((c) => !depsCharges.has(c));
  if (!nouveaux.length) return;
  nouveaux.forEach((c) => depsCharges.add(c));
  // Les départements demandés ensemble forment un seul calque (moins d'appels de dessin à chaque image).
  const fcs = await Promise.all(nouveaux.map((dep) => loadCommuneShapes(dep).catch(() => { depsCharges.delete(dep); return null; })));
  const f: F[] = [];
  for (const fc of fcs) if (fc) f.push(...(fc.features as unknown as F[]));
  majUnites(f);
  communeFeatures.push(...f);
  carte.ajouterCommunes(nouveaux.join('-'), f);
}

function bbox(g: Geometry): [number, number, number, number] {
  let w = 180, s = 90, e = -180, n = -90;
  const visit = (c: any) => {
    if (typeof c[0] === 'number') { w = Math.min(w, c[0]); e = Math.max(e, c[0]); s = Math.min(s, c[1]); n = Math.max(n, c[1]); }
    else c.forEach(visit);
  };
  visit((g as any).coordinates);
  return [w, s, e, n];
}

// ——— Réglages ———
function champNombre(id: keyof Params, label: string, unite: string, min: number, max: number, pas: number, aide?: string) {
  return `<div class="champ"><label for="${id}">${label}</label>
    <div class="saisie"><input type="number" id="${id}" name="${id}" min="${min}" max="${max}" step="${pas}" inputmode="decimal" value="${etat.params[id]}"><span class="unite">${unite}</span></div>
    ${aide ? `<p class="aide">${aide}</p>` : ''}</div>`;
}
function champCurseur(id: keyof Params, label: string, min: number, max: number, pas: number, fmt: (v: number) => string) {
  return `<div class="champ"><label for="${id}">${label} <output id="${id}-out">${fmt(etat.params[id] as number)}</output></label>
    <input type="range" id="${id}" name="${id}" min="${min}" max="${max}" step="${pas}" value="${etat.params[id]}"></div>`;
}
function bascule(id: keyof Params, label: string, options: [string, string][]) {
  return `<div class="champ"><span class="etiquette" id="${id}-l">${label}</span><div class="bascule" role="group" aria-labelledby="${id}-l" data-champ="${id}">
    ${options.map(([v, t]) => `<button type="button" data-valeur="${v}" aria-pressed="${etat.params[id] === v}">${t}</button>`).join('')}</div></div>`;
}

function construireReglages() {
  const form = $<HTMLFormElement>('reglages');
  const m2 = (v: number) => `${v} m²`;
  form.innerHTML = `
    ${bascule('salaireMode', 'Salaire pris en compte', [['perso', 'Mon salaire'], ['local', 'Salaire moyen du lieu']])}
    <div id="bloc-salaire">${champNombre('salaire', 'Votre salaire mensuel net', '€ / mois', 0, 50000, 50)}</div>
    <p class="aide" id="aide-salaire"></p>
    ${bascule('logement', 'Vous cherchez', [['app', 'Un appartement'], ['mai', 'Une maison']])}
    ${champCurseur('surface', 'Surface', 9, 250, 1, m2)}
    ${champCurseur('km', 'Kilomètres en voiture par mois', 0, 4000, 50, (v) => (v ? `${entier(v)} km` : 'aucun'))}
    <details class="avance"><summary>Hypothèses de calcul</summary><div>
      ${bascule('carburant', 'Carburant', [['gazole', 'Gazole'], ['e10', 'SP95-E10']])}
      ${champNombre('conso', 'Consommation', 'L / 100 km', 2, 20, 0.1)}
      ${champNombre('panierBase', 'Dépenses courantes (hors logement et carburant)', '€ / mois', 0, 10000, 10,
        'Valeur par défaut : dépenses d’une personne seule (Insee, Budget de famille 2017, hors loyer, charges et carburant), actualisées par l’indice des prix 2025. Ajustée ensuite selon la zone (Insee, écarts de prix 2022).')}
    </div></details>
    <div class="chezmoi" id="chezmoi"></div>`;

  form.addEventListener('input', (ev) => {
    const t = ev.target as HTMLInputElement;
    const k = t.name as keyof Params;
    if (!k) return;
    const v = Number(t.value);
    if (!Number.isFinite(v)) return;
    (etat.params as any)[k] = v;
    const out = document.getElementById(`${k}-out`);
    if (out) out.textContent = k === 'surface' ? `${v} m²` : v ? `${entier(v)} km` : 'aucun';
    planifierMaj(false);
  });
  form.addEventListener('click', (ev) => {
    const b = (ev.target as HTMLElement).closest('.bascule button') as HTMLButtonElement | null;
    if (!b) return;
    const groupe = b.parentElement!;
    const k = groupe.dataset.champ as keyof Params;
    (etat.params as any)[k] = b.dataset.valeur;
    groupe.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    if (k === 'salaireMode') majChampSalaire();
    if (k === 'logement') {
      // Surface type ANIL de chaque bien de référence
      const s = b.dataset.valeur === 'mai' ? 90 : 45;
      etat.params.surface = s;
      $<HTMLInputElement>('surface').value = String(s);
      $('surface-out').textContent = `${s} m²`;
    }
    planifierMaj(true);
  });
  form.addEventListener('submit', (e) => e.preventDefault());
  majChampSalaire();
  const poignee = $<HTMLButtonElement>('poignee');
  poignee.addEventListener('click', () => poignee.setAttribute('aria-expanded', String(poignee.getAttribute('aria-expanded') !== 'true')));
  if (mobile()) poignee.setAttribute('aria-expanded', 'false');
}

/** Hauteur occupée par l'en-tête et la barre d'outils : le panneau de réglages s'arrête en dessous. */
function majHautOutils() {
  const b = document.querySelector('.outils')!.getBoundingClientRect().bottom;
  document.documentElement.style.setProperty('--haut-outils', `${Math.ceil(b)}px`);
}

function majChampSalaire() {
  const local = etat.params.salaireMode === 'local';
  $('bloc-salaire').hidden = local;
  $('aide-salaire').textContent = local
    ? 'Chaque commune est calculée avec le salaire net mensuel moyen (équivalent temps plein) des emplois du privé qui y sont situés (Insee, Base Tous salariés). Sans valeur publiée pour la commune (secret statistique) : moyenne de l’intercommunalité, sinon du département, signalée comme telle.'
    : '';
}

let maj = 0;
let majAnimee = false;
/** Regroupe les saisies dans une mise à jour par image. animer = false pour les saisies continues (curseurs, chiffres). */
function planifierMaj(animer: boolean) {
  majAnimee ||= animer;
  cancelAnimationFrame(maj);
  maj = requestAnimationFrame(() => {
    localStorage.setItem('ccvi-params', JSON.stringify(etat.params));
    majValeurs(majAnimee);
    majAnimee = false;
  });
}

function majResume() {
  const p = etat.params;
  const type = p.logement === 'app' ? 'appartement' : 'maison';
  const sal = p.salaireMode === 'local' ? '<b>salaire moyen local</b>' : `<b>${euros(p.salaire)}</b> net`;
  $('resume').innerHTML = `${sal} · ${type} ${p.surface} m²${p.km ? ` · ${entier(p.km)} km` : ''}`;
  const avec = p.salaireMode === 'local' ? 'Avec <strong>le salaire moyen de chaque commune</strong>' : `Avec <strong>${euros(p.salaire)} net par mois</strong>`;
  $('dek').innerHTML = etat.mode === '3d'
    ? `${avec}, on ne vit pas de la même façon partout. La hauteur de chaque colonne montre ce qu’il vous reste chaque mois, une fois payés le loyer, le carburant et les dépenses courantes.`
    : `${avec}, on ne vit pas de la même façon partout. La carte à plat permet de comparer les communes indicateur par indicateur.`;
  requestAnimationFrame(majHautOutils);
  const cm = $('chezmoi');
  cm.innerHTML = etat.chezMoi
    ? `<span>Chez moi : <b>${esc(etat.chezMoi.nom)}</b></span><button type="button" class="lien" id="oublier">oublier</button>`
    : `<span>Astuce : ouvrez une commune et choisissez « C’est chez moi » pour comparer toute la carte à votre situation.</span>`;
  document.getElementById('oublier')?.addEventListener('click', () => definirChezMoi(null));
}

function definirChezMoi(c: { code: string; nom: string } | null) {
  etat.chezMoi = c;
  localStorage.setItem('ccvi-chezmoi', JSON.stringify(c));
  majValeurs();
}

// ——— Mode 3D / 2D et indicateur ———
function construireOutils() {
  const sel = $<HTMLSelectElement>('indicateur');
  sel.innerHTML = optionsIndicateurs(etat.indicateur);
  sel.addEventListener('change', () => { etat.indicateur = sel.value as IndicateurId; majValeurs(); });
  $('mode').addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (!b) return;
    definirMode(b.dataset.valeur as Mode);
  });
  brancherRecherche($<HTMLInputElement>('recherche'), $('suggestions'), (i) => ouvrirFiche(i, true));
  $('btn-classements').addEventListener('click', () => ouvrirTiroir({ type: 'classements' }));
  const ouvrirMethode = () => { $('methode-contenu').innerHTML = renduMethode(); $<HTMLDialogElement>('methode').showModal(); };
  $('btn-methode').addEventListener('click', ouvrirMethode);
  $('lien-methode').addEventListener('click', ouvrirMethode);
  $('methode-fermer').addEventListener('click', () => $<HTMLDialogElement>('methode').close());
  $('methode').addEventListener('click', (e) => { if (e.target === e.currentTarget) $<HTMLDialogElement>('methode').close(); });
}

function definirMode(m: Mode) {
  etat.mode = m;
  $('mode').querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.valeur === m)));
  $('indicateur').hidden = m === '3d';
  document.body.classList.toggle('mode-2d', m === '2d');
  majHautOutils();
  carte.setMode(m);
  majValeurs();
}

// ——— Légende : couleur et hauteur reliées ———
function majLegende() {
  const zoomCommunes = carte.zoom >= SEUIL_ZOOM_COMMUNES;
  const niveau = zoomCommunes ? 'commune' : 'département';
  const refTxt = `<div class="ref"><p>Référence : <b>${esc(etat.reference.libelle)}</b>, reste à vivre ${eurosSigne(etat.reference.rav)}.</p></div>`;
  if (etat.mode === '2d' && etat.indicateur !== 'rav') {
    const ind = INDICATEURS[etat.indicateur];
    const b = bornesIndicateur(etat.indicateur);
    const court = (v: number) => (ind.unite === '€/m²' && ind.pas < 1 ? new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(v)
      : ind.unite === '€' ? `${entier(v / 1000)}\u00a0k` : entier(v));
    $('legende').innerHTML = `
      <h2>Couleur : ${esc(ind.libelle())}</h2>
      <div class="barre seq" role="img" aria-label="Échelle de couleur séquentielle en ${SEQ.length} classes">${SEQ.map((c) => `<span style="background:${c}"></span>`).join('')}</div>
      <div class="graduations seq">${b.map((v) => `<span>${court(v)}</span>`).join('')}</div>
      <div class="poles"><span>Moins de ${court(b[0])}${ind.unite === '€' ? '€' : ` ${ind.unite}`}</span><span>${court(b[b.length - 1])}${ind.unite === '€' ? '€' : ''} et plus</span></div>
      <p class="pied leg-detail"><span class="indispo"></span>Donnée indisponible · classes par septiles des communes · vue par ${niveau}${etat.indicateur === 'salaire' ? '<br>Commune non publiée (secret statistique) : moyenne de son intercommunalité.' : ''}</p>
      ${boutonLegende()}`;
    return;
  }
  const cl = classesLegende();
  const echelle = zoomCommunes ? ECHELLE.commune : ECHELLE.departement;
  const pas = [500, 1000, 1500];
  const hMax = 54;
  const svg = `<svg width="92" height="${hMax + 16}" viewBox="0 0 92 ${hMax + 16}" aria-hidden="true">
    ${pas.map((v, k) => { const h = (v / 1500) * hMax; return `<rect x="${k * 30 + 4}" y="${hMax - h}" width="16" height="${h}" rx="2" fill="#5b6478"/><text x="${k * 30 + 12}" y="${hMax + 12}" fill="#a3afc6" font-size="9.5" text-anchor="middle">${entier(v)}</text>`; }).join('')}
  </svg>`;
  const hauteurs = etat.mode === '3d'
    ? `<div class="hauteurs">${svg}<p><b style="color:var(--encre)">Hauteur : reste à vivre</b> par mois. À plat : nul ou négatif.<br><span class="indispo"></span>Donnée indisponible<br><span style="color:var(--encre-3)">Vue par ${niveau} · 1 000 € = ${entier(echelle)} km</span></p></div>`
    : `<p class="pied"><span class="indispo"></span>Donnée indisponible · vue par ${niveau}</p>`;
  $('legende').innerHTML = `
    <h2>Couleur : écart de reste à vivre avec ${etat.chezMoi ? 'chez moi' : 'la référence'}</h2>
    <div class="barre" role="img" aria-label="Échelle de couleur divergente, de l’orange (plus cher) au bleu (moins cher)">${cl.map((c) => `<span style="background:${c.couleur}"></span>`).join('')}</div>
    <div class="graduations"><span>−${BORNES[4]} €</span><span>−${BORNES[2]}</span><span>±${BORNES[0]}</span><span>+${BORNES[2]}</span><span>+${BORNES[4]} €</span></div>
    <div class="poles"><span>◀ Plus cher${etat.chezMoi ? ' que chez moi' : ''}</span><span>Moins cher ▶</span></div>
    <div class="leg-detail">${hauteurs}${refTxt}</div>
    ${boutonLegende()}`;
}

// Sur mobile, la légende se replie : titre, barre de couleurs et pôles restent visibles, le détail se déplie.
let legendeOuverte = false;
const boutonLegende = () =>
  `<button type="button" class="legende-bascule" id="legende-bascule" aria-expanded="${legendeOuverte}" aria-controls="legende">${legendeOuverte ? 'Moins de détails' : 'Hauteur, référence et détails'}</button>`;
function brancherLegende() {
  $('legende').addEventListener('click', (e) => {
    if (!(e.target as HTMLElement).closest('#legende-bascule')) return;
    legendeOuverte = !legendeOuverte;
    $('legende').classList.toggle('ouverte', legendeOuverte);
    majLegende();
  });
}

// ——— Info-bulle ———
function afficherInfobulle(f: F | null, x: number, y: number, niveau: 'departement' | 'commune') {
  const el = $('infobulle');
  if (!f || !f.properties.u) { el.hidden = true; return; }
  const u = f.properties.u;
  let d: Detail | null = null;
  let sous = '';
  let val2d: number | null = null;
  const ind = INDICATEURS[etat.indicateur];
  if (niveau === 'departement') {
    d = detailDepartement(u.code);
    val2d = ind.departement(u.code);
    sous = `Département ${u.code} · moyenne des communes pondérée par la population · cliquez pour zoomer`;
  } else if (etat.communes) {
    const c = etat.communes;
    const i = etat.idx.get(u.code)!;
    d = detailCommune(i);
    val2d = ind.commune(i);
    sous = `${esc(nomDep(c.dep[i]))} · ${c.pop[i] != null ? `${entier(c.pop[i])} hab.` : 'population indisponible'}`;
  }
  if (!d) return;
  const frag = u.fragile ?? 0;
  const badge = niveau === 'commune' && frag
    ? `<span class="badge ${frag & 5 ? 'fort' : ''}">Estimation de loyer fragile${frag & 5 ? '' : ' (peu d’annonces)'}</span>` : '';
  const en2d = etat.mode === '2d' && etat.indicateur !== 'rav';
  const tete = en2d
    ? `<div class="grand">${ind.fmt(val2d)}</div><div class="ecart"><span class="pastille" style="background:${toHex(u.rgb)}"></span>${esc(ind.court)}${etat.indicateur === 'salaire' && niveau === 'commune' && etat.communes && etat.communes.sal[etat.idx.get(u.code)!] == null && val2d != null ? ' (moyenne de l’intercommunalité)' : ''}</div>`
    : `<div class="grand">${d.rav == null ? 'Donnée indisponible' : euros(d.rav)}</div>
       <div class="ecart"><span class="pastille" style="background:${toHex(couleurEcart(u.ecart))}"></span>${u.ecart == null ? 'Écart non calculable' : `${eurosSigne(u.ecart)} par mois par rapport à ${etat.chezMoi ? 'chez moi' : 'la référence'}`}</div>`;
  el.innerHTML = `<h3>${esc(u.nom)}</h3><p class="sous">${sous}</p>
    ${tete}
    <dl>
      ${en2d ? `<dt>Reste à vivre</dt><dd>${euros(d.rav)}</dd>` : ''}
      ${etat.params.salaireMode === 'local' ? `<dt>Salaire moyen${d.salaireSource === 'departement' ? ' (département)' : d.salaireSource === 'epci' ? ' (intercommunalité)' : ''}</dt><dd>${euros(d.salaire)}</dd>` : ''}
      <dt>Loyer ${d.indicateur === 'mai' ? 'maison' : d.indicateur === 'app12' ? 'T1-T2' : 'T3 et +'}</dt><dd>${d.loyer == null ? 'donnée indisponible' : `${euros(d.loyer)} <span style="color:var(--encre-3)">(${eurM2(d.loyerM2)})</span>`}</dd>
      <dt>Carburant${etat.params.km ? ` (${d.carbuLibelle})` : ''}</dt><dd>${euros(d.carbu)}</dd>
      <dt>Dépenses courantes</dt><dd>${euros(d.panier)}</dd>
    </dl>${badge}
    ${niveau === 'commune' ? `<p class="sous" style="margin:8px 0 0">Cliquez pour ouvrir la fiche.</p>` : ''}`;
  el.hidden = false;
  if (mobile()) return;
  const w = el.offsetWidth, h = el.offsetHeight;
  el.style.left = `${Math.min(x, window.innerWidth - w - 30)}px`;
  el.style.top = `${Math.min(y, window.innerHeight - h - 30)}px`;
}

// ——— Tiroir : fiche, comparateur, classements ———
type ContenuTiroir = { type: 'fiche'; i: number } | { type: 'comparateur'; a: number | null; b: number | null } | { type: 'classements' };
let tiroir: ContenuTiroir | null = null;
let jetonFiche = 0;

/** Sur mobile, le tiroir s'ouvre à mi-hauteur (la commune reste visible au-dessus) et se déplie par sa poignée. */
let tiroirDeplie = false;
function deplierTiroir(v: boolean) {
  tiroirDeplie = v;
  $('tiroir').classList.toggle('deplie', v);
  const p = $('tiroir-poignee');
  p.setAttribute('aria-expanded', String(v));
  p.querySelector('span')!.textContent = v ? 'Réduire le panneau' : 'Agrandir le panneau';
}

function ouvrirTiroir(c: ContenuTiroir) {
  tiroir = c;
  const el = $('tiroir');
  el.hidden = false;
  el.className = `tiroir tiroir-${c.type}`;
  // Classements et comparateur se lisent mieux en grand ; la fiche s'ouvre à mi-hauteur.
  deplierTiroir(c.type !== 'fiche');
  document.body.classList.add('tiroir-ouvert');
  document.body.classList.toggle('tiroir-large', c.type === 'comparateur');
  $('infobulle').hidden = true;
  rafraichirTiroir(true);
  carte.map.setPadding(margesCarte());
}

function fermerTiroir() {
  tiroir = null;
  $('tiroir').hidden = true;
  document.body.classList.remove('tiroir-ouvert', 'tiroir-large');
  carte.setSelection([]);
  carte.map.setPadding(margesCarte());
}

function largeurTiroir() {
  const contenu = $('tiroir-contenu');
  return Math.max(280, Math.min(contenu.clientWidth || 360, 760));
}

async function rafraichirTiroir(focus = false) {
  if (!tiroir || !etat.communes) return;
  const zone = $('tiroir-contenu');
  const scroll = zone.parentElement!.scrollTop;
  if (tiroir.type === 'fiche') {
    const i = tiroir.i;
    const jeton = ++jetonFiche;
    const dep = etat.communes.dep[i];
    zone.innerHTML = renduFiche(i, null);
    const det = await loadDetail(dep).catch(() => null);
    if (jeton !== jetonFiche || !tiroir || tiroir.type !== 'fiche') return;
    zone.innerHTML = renduFiche(i, det?.[etat.communes.code[i]] ?? null);
    carte.setSelection([etat.communes.code[i]]);
  } else if (tiroir.type === 'comparateur') {
    const t = tiroir;
    const c = etat.communes;
    const jeton = ++jetonFiche;
    const det = await Promise.all([t.a, t.b].map((i) => (i == null ? null
      : loadDetail(c.dep[i]).then((d) => d[c.code[i]] ?? null).catch(() => null)))) as [DetailCommune | null, DetailCommune | null];
    if (jeton !== jetonFiche || tiroir !== t) return;
    zone.innerHTML = renduComparateur(t.a, t.b, largeurTiroir(), det);
    brancherRecherche($<HTMLInputElement>('cmp-a'), $('cmp-a-liste'), (i) => { t.a = i; rafraichirTiroir(); });
    brancherRecherche($<HTMLInputElement>('cmp-b'), $('cmp-b-liste'), (i) => { t.b = i; rafraichirTiroir(); });
    carte.setSelection([t.a, t.b].filter((x): x is number => x != null).map((x) => etat.communes!.code[x]));
    if (focus && t.b == null) $<HTMLInputElement>('cmp-b').focus();
  } else {
    zone.innerHTML = renduClassements();
    carte.setSelection([]);
  }
  zone.parentElement!.scrollTop = focus ? 0 : scroll;
  if (focus && !(tiroir.type === 'comparateur' && tiroir.b == null)) ($('tiroir-titre') as HTMLElement | null)?.focus({ preventScroll: true });
}

function ouvrirFiche(i: number, voler: boolean) {
  const c = etat.communes!;
  ouvrirTiroir({ type: 'fiche', i });
  if (voler && c.x[i] != null && c.y[i] != null) carte.flyTo([c.x[i]!, c.y[i]!], etat.mode === '3d' ? 9 : 9.6);
}

function brancherTiroir() {
  $('tiroir-fermer').addEventListener('click', fermerTiroir);
  // Poignée : un appui déplie ou réduit ; un glissé vers le haut déplie, vers le bas réduit puis ferme.
  const poignee = $('tiroir-poignee');
  let y0: number | null = null;
  poignee.addEventListener('pointerdown', (e) => { y0 = e.clientY; poignee.setPointerCapture(e.pointerId); });
  poignee.addEventListener('pointerup', (e) => {
    if (y0 == null) return;
    const dy = e.clientY - y0;
    y0 = null;
    if (Math.abs(dy) < 12) deplierTiroir(!tiroirDeplie);
    else if (dy < 0) deplierTiroir(true);
    else if (tiroirDeplie) deplierTiroir(false);
    else fermerTiroir();
  });
  poignee.addEventListener('pointercancel', () => { y0 = null; });
  poignee.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); deplierTiroir(!tiroirDeplie); } });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && tiroir && !$<HTMLDialogElement>('methode').open) fermerTiroir(); });
  const zone = $('tiroir-contenu');
  zone.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const action = (t.closest('[data-action]') as HTMLElement | null)?.dataset.action;
    const c = etat.communes!;
    if (tiroir?.type === 'fiche') {
      const i = tiroir.i;
      if (action === 'chezmoi') definirChezMoi(etat.chezMoi?.code === c.code[i] ? null : { code: c.code[i], nom: c.nom[i] });
      if (action === 'comparer') {
        const cm = etat.chezMoi ? etat.idx.get(etat.chezMoi.code) ?? null : null;
        ouvrirTiroir({ type: 'comparateur', a: cm != null && cm !== i ? cm : i, b: cm != null && cm !== i ? i : null });
      }
    } else if (tiroir?.type === 'comparateur') {
      if (action === 'inverser') { [tiroir.a, tiroir.b] = [tiroir.b, tiroir.a]; rafraichirTiroir(); }
    } else if (tiroir?.type === 'classements') {
      const li = t.closest('button[data-i]') as HTMLElement | null;
      if (li) { ouvrirFiche(Number(li.dataset.i), true); return; }
      const b = t.closest('[data-opt] button') as HTMLButtonElement | null;
      if (b) {
        const opt = (b.parentElement as HTMLElement).dataset.opt!;
        (optionsClassement as any)[opt] = opt === 'taille' ? Number(b.dataset.valeur) : b.dataset.valeur;
        rafraichirTiroir();
      }
    }
  });
  zone.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement | HTMLSelectElement;
    const opt = t.dataset.opt;
    if (!opt || tiroir?.type !== 'classements') return;
    (optionsClassement as any)[opt] = t instanceof HTMLInputElement && t.type === 'checkbox' ? t.checked : t.value;
    rafraichirTiroir();
  });
}

/** Marges de la carte : panneaux latéraux et tiroir ouvert. */
function margesCarte() {
  const w = window.innerWidth, h = window.innerHeight;
  if (mobile()) {
    // Sous la barre d'outils, et sous la légende quand elle est affichée (elle se masque quand le tiroir est ouvert).
    const haut = tiroir ? document.querySelector('.outils')!.getBoundingClientRect().bottom : $('legende').getBoundingClientRect().bottom;
    return { top: Math.round(haut + 12), bottom: tiroir ? Math.round(h * 0.5) : 90, left: 0, right: 0 };
  }
  const droite = tiroir ? (tiroir.type === 'comparateur' ? Math.min(600, w * 0.5) : 400) + 20 : Math.min(320, w * 0.22);
  return { top: 70, bottom: 60, left: Math.min(380, w * 0.26), right: droite };
}

// ——— Outre-mer ———
const OUTREMER: [string, [number, number], number][] = [
  ['France métropolitaine', VUE_FRANCE.center, VUE_FRANCE.zoom],
  ['Guadeloupe', [-61.55, 16.2], 8.6],
  ['Martinique', [-61.0, 14.65], 9],
  ['Guyane', [-53.1, 4.0], 6.6],
  ['La Réunion', [55.53, -21.13], 9],
  ['Mayotte', [45.15, -12.82], 9.6],
];
function construireOutremer() {
  const nav = $('outremer');
  // Boutons sur grand écran ; liste déroulante native sur mobile (cible tactile confortable, une seule ligne).
  nav.innerHTML = OUTREMER.map(([n], k) => `<button type="button" data-k="${k}">${n}</button>`).join('')
    + `<label class="visuel-masque" for="outremer-liste">Aller à</label><select id="outremer-liste">
      <option value="" selected disabled>Aller en outre-mer…</option>${OUTREMER.map(([n], k) => `<option value="${k}">${n}</option>`).join('')}</select>`;
  const aller = (k: number) => { const [, c, z] = OUTREMER[k]; carte.flyTo(c, z); };
  nav.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (b) aller(Number(b.dataset.k));
  });
  const liste = $<HTMLSelectElement>('outremer-liste');
  liste.addEventListener('change', () => { aller(Number(liste.value)); liste.selectedIndex = 0; });
}

// ——— Démarrage ———
async function demarrer() {
  construireReglages();
  construireOutremer();
  construireOutils();
  brancherTiroir();
  brancherLegende();
  const [m, d, shapes] = await Promise.all([loadMeta(), loadDepartements(), loadDepShapes(), carte.init()]);
  etat.meta = m;
  if (!localStorage.getItem('ccvi-params')) etat.params.panierBase = m.panier.base_par_defaut.valeur_mensuelle_eur;
  $<HTMLInputElement>('panierBase').value = String(etat.params.panierBase);
  etat.deps = d;
  etat.depByCode = new Map(d.map((x) => [x.code, x]));
  depFeatures = shapes.features as unknown as F[];
  for (const f of depFeatures) depBbox.set(f.properties.code, bbox(f.geometry));
  window.addEventListener('resize', () => { majHautOutils(); carte.map.setPadding(margesCarte()); });
  carte.setDepartements(depFeatures);
  majValeurs();
  // Marges calculées une fois l'en-tête et la légende remplis (sur mobile, la carte se place en dessous).
  majHautOutils();
  carte.map.setPadding(margesCarte());
  $('chargement').classList.add('fini');
  requestAnimationFrame(() => requestAnimationFrame(() => performance.mark('ccvi:carte-prete')));
  carte.map.on('zoomend', majLegende);
  // Une info-bulle laissée par un appui (écran tactile) ne doit pas survivre au déplacement de la carte.
  carte.map.on('movestart', () => { $('infobulle').hidden = true; });

  // Les communes (≈ 900 Ko compressés) arrivent après le premier affichage.
  const c = await loadCommunes();
  etat.communes = c;
  etat.idx = new Map(c.code.map((x, i) => [x, i]));
  majValeurs();
  performance.mark('ccvi:communes-pretes');
  // Une saisie faite pendant le chargement reçoit maintenant ses suggestions ; index de recherche préparé au repos.
  const r = $<HTMLInputElement>('recherche');
  if (r.value && document.activeElement === r) r.dispatchEvent(new Event('input'));
  (window.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 200)))(() => construireIndex());
  if (carte.zoom >= SEUIL_ZOOM_COMMUNES - 0.4) chargerCommunesVisibles(carte.zoneUtile());
  if (import.meta.env.DEV || location.search.includes('mesure')) (window as any).__app = { etat, ouvrirFiche, ouvrirTiroir, definirMode };
}

demarrer().catch((e) => {
  console.error(e);
  $('chargement').textContent = `Erreur de chargement : ${e.message}`;
});
