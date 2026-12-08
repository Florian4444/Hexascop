// Île interactive des pages communes : recalcule le budget avec les réglages du visiteur, sans charger la carte.
// Les réglages sont partagés avec la carte (même clé de stockage local).
import './reprise';
import type { Params } from './calc';
import { loadMeta, loadDetail, type DetailCommune, type Meta } from './data';
import { DEFAUTS } from './commun';
import { syntheseFiche, sectionsFiche, type ContexteFiche } from './fiche';
import type { DonneesIle } from './serveur/donnees';

/** Champs du simulateur (valeurs remplies ensuite par remplir()). */
const CHAMPS = `<label>Ménage<select name="menage"><option value="seul">Seul</option><option value="couple">En couple</option></select></label>
<label>Enfants à charge<input name="enfants" type="number" inputmode="numeric" min="0" max="8" step="1"></label>
<label>Salaire net mensuel (€)<input name="salaire" type="number" inputmode="numeric" min="0" max="50000" step="50"></label>
<label class="sim-conjoint" hidden>Salaire net du conjoint (€)<input name="salaire2" type="number" inputmode="numeric" min="0" max="50000" step="50"></label>
<label>Salaire pris en compte<select name="salaireMode"><option value="perso">Le mien</option><option value="local">Salaire moyen local</option></select></label>
<label>Logement<select name="logement"><option value="app">Appartement</option><option value="mai">Maison</option></select></label>
<label>Surface (m²)<input name="surface" type="number" inputmode="numeric" min="9" max="250" step="1"></label>
<label>Km en voiture par mois<input name="km" type="number" inputmode="numeric" min="0" max="4000" step="50"></label>
<label>Carburant<select name="carburant"><option value="gazole">Gazole</option><option value="e10">SP95-E10</option></select></label>
<label>Apport pour acheter (€)<input name="apport" type="number" inputmode="numeric" min="0" max="5000000" step="1000"></label>
<label>Durée du crédit (ans)<input name="duree" type="number" inputmode="numeric" min="5" max="25" step="1"></label>
<label class="case"><input name="impot" type="checkbox"> Déduire l’impôt sur le revenu</label>
<label class="case"><input name="aides" type="checkbox"> Ajouter les aides au logement</label>`;

const CLE = 'ccvi-params';
const brut = document.getElementById('donnees-commune')?.textContent;
const form = document.getElementById('simulateur') as HTMLFormElement | null;
const zone = form?.querySelector<HTMLFieldSetElement>('.sim-champs[data-attente]');
if (zone && form) {
  zone.insertAdjacentHTML('beforeend', CHAMPS);
  zone.removeAttribute('data-attente');
  // Valeurs affichées tout de suite (réglages enregistrés, sinon par défaut), avant le chargement des données.
  const init: Record<string, unknown> = { ...DEFAUTS, ...(() => { try { return JSON.parse(localStorage.getItem(CLE) ?? '{}'); } catch { return {}; } })() };
  for (const el of Array.from(form.elements) as HTMLInputElement[]) {
    if (!el.name || !(el.name in init)) continue;
    if (el.type === 'checkbox') el.checked = Boolean(init[el.name]); else el.value = String(init[el.name]);
  }
}
if (brut && form) loadMeta().then((meta) => demarrer(JSON.parse(brut) as DonneesIle, meta, form)).catch((e) => {
  console.error(e);
  const p = document.createElement('p');
  p.className = 'note';
  p.setAttribute('role', 'alert');
  p.textContent = 'Le simulateur n’a pas pu charger ses données : les valeurs affichées sont celles des réglages par défaut.';
  form.append(p);
  form.querySelector('fieldset')!.disabled = true;
});

function demarrer(d: DonneesIle, meta: Meta, form: HTMLFormElement) {
  const defauts: Params = { ...DEFAUTS, panierBase: meta.panier.base_par_defaut.valeur_mensuelle_eur };
  const lus = (() => { try { return JSON.parse(localStorage.getItem(CLE) ?? '{}') as Partial<Params>; } catch { return {}; } })();
  let params: Params = { ...defauts, ...lus };
  const resultat = document.getElementById('sim-resultat')!;
  const sections = document.getElementById('sections')!;
  const champ = <T extends HTMLInputElement | HTMLSelectElement>(n: string) => form.elements.namedItem(n) as T;
  const nombre = (n: string, min: number, max: number, defaut: number) => {
    const v = Number(champ<HTMLInputElement>(n).value.replace(',', '.'));
    return Number.isFinite(v) && v >= min && v <= max ? v : defaut;
  };

  const majVisibles = () => {
    champ<HTMLInputElement>('salaire').disabled = params.salaireMode === 'local';
    // En mode « salaire local », le conjoint perçoit lui aussi le salaire moyen local s'il travaille (salaire2 > 0).
    (form.querySelector('.sim-conjoint') as HTMLElement).hidden = params.menage !== 'couple';
    champ<HTMLInputElement>('salaire2').disabled = params.salaireMode === 'local';
  };
  const remplir = () => {
    champ<HTMLSelectElement>('menage').value = params.menage;
    champ<HTMLInputElement>('enfants').value = String(params.enfants);
    champ<HTMLInputElement>('salaire2').value = String(params.salaire2);
    champ<HTMLInputElement>('apport').value = String(params.apport);
    champ<HTMLInputElement>('duree').value = String(params.duree);
    champ<HTMLInputElement>('salaire').value = String(params.salaire);
    champ<HTMLSelectElement>('salaireMode').value = params.salaireMode;
    champ<HTMLSelectElement>('logement').value = params.logement;
    champ<HTMLInputElement>('surface').value = String(params.surface);
    champ<HTMLInputElement>('km').value = String(params.km);
    champ<HTMLSelectElement>('carburant').value = params.carburant;
    champ<HTMLInputElement>('impot').checked = params.impot;
    champ<HTMLInputElement>('aides').checked = params.aides;
    majVisibles();
  };
  const lire = (): Params => ({
    ...params,
    menage: champ<HTMLSelectElement>('menage').value === 'couple' ? 'couple' : 'seul',
    enfants: Math.round(nombre('enfants', 0, 8, params.enfants)),
    salaire: nombre('salaire', 0, 50_000, params.salaire),
    salaire2: nombre('salaire2', 0, 50_000, params.salaire2),
    apport: nombre('apport', 0, 5_000_000, params.apport),
    duree: Math.round(nombre('duree', 5, 25, params.duree)),
    salaireMode: champ<HTMLSelectElement>('salaireMode').value === 'local' ? 'local' : 'perso',
    logement: champ<HTMLSelectElement>('logement').value === 'mai' ? 'mai' : 'app',
    surface: nombre('surface', 9, 250, params.surface),
    km: nombre('km', 0, 4000, params.km),
    carburant: champ<HTMLSelectElement>('carburant').value === 'e10' ? 'e10' : 'gazole',
    impot: champ<HTMLInputElement>('impot').checked,
    aides: champ<HTMLInputElement>('aides').checked,
  });
  const parDefaut = (p: Params) => (Object.keys(defauts) as (keyof Params)[]).every((k) => p[k] === defauts[k]);
  // Détail de la commune (loyers, recensement, équipements…) : la page l'affiche déjà avec les réglages par défaut ;
  // il n'est chargé (fichier du département, mis en cache par le navigateur) que s'il faut recalculer la fiche.
  let det: DetailCommune | null | undefined;
  let demande = 0;
  const rendre = async () => {
    const n = ++demande;
    if (det === undefined) {
      try { det = (await loadDetail(d.c.dep[0]))[d.code] ?? null; } catch (e) { console.error(e); return; }
      if (n !== demande) return;
    }
    rendreAvec(det);
  };
  const rendreAvec = (det: DetailCommune | null) => {
    // L'écart à la référence (commune du Français médian) n'est connu que pour les réglages par défaut.
    const defaut = parDefaut(params);
    const ctx: ContexteFiche = { c: d.c, meta, params, dep: () => d.dep ?? undefined, reference: { rav: defaut ? d.reference : null, libelle: '' }, chezMoi: null, centiles: d.centiles, notesFixes: false };
    resultat.innerHTML = syntheseFiche(0, det, ctx, { largeur: Math.max(300, Math.min(resultat.clientWidth || 520, 560)), ecart: defaut });
    sections.innerHTML = sectionsFiche(0, det, ctx, 'h2');
    document.getElementById('sim-reinit')!.hidden = defaut;
  };

  remplir();
  // Graphique du budget : la page statique n'en contient que le cadre (dimensions et description), dessiné ici.
  const vide = resultat.querySelector('svg.cascade[data-vide]');
  if (vide && parDefaut(params)) {
    const ctx: ContexteFiche = { c: d.c, meta, params, dep: () => d.dep ?? undefined, reference: { rav: d.reference, libelle: '' }, chezMoi: null, centiles: d.centiles };
    const t = document.createElement('div');
    t.innerHTML = syntheseFiche(0, null, ctx, { largeur: 520 });
    const svg = t.querySelector('svg.cascade');
    if (svg) vide.replaceWith(svg);
  }
  // Réglages par défaut : la fiche statique est déjà juste, rien à recalculer.
  if (!parDefaut(params)) rendre();
  form.addEventListener('input', () => {
    params = lire();
    majVisibles();
    try { localStorage.setItem(CLE, JSON.stringify({ ...lus, ...params })); } catch { /* stockage indisponible */ }
    rendre();
  });
  form.addEventListener('submit', (e) => e.preventDefault());
  document.getElementById('sim-reinit')!.addEventListener('click', () => {
    params = { ...defauts };
    try { localStorage.setItem(CLE, JSON.stringify({ ...lus, ...params })); } catch { /* stockage indisponible */ }
    remplir();
    rendre();
  });
}
