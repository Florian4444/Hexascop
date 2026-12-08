// En premier : reprise des réglages venus de l'ancienne adresse du site, avant toute lecture du stockage local.
import './reprise';
import '@fontsource-variable/fraunces';
import '@fontsource-variable/inter';
import './styles.css';
import { chargerGroupes, loadMeta, loadDepartements, loadDepShapes, loadCommunes } from './data';
import { SEUIL_ZOOM_COMMUNES, fondDeSecours, type F } from './map';
import { etat, groupesRequis } from './etat';
import { construireIndex } from './recherche';
import { lireUrl } from './url';
import { $ } from './dom';
import { carte, depFeatures, depBbox, bbox, chargerCommunesVisibles, margesCarte, choisirNiveau } from './vue-carte';
import { majValeurs, majFiltres } from './maj';
import { construireReglages, majHautOutils, majChampTravail } from './reglages';
import { choisirTravail } from './travail';
import { construireOutils, construireOutremer } from './outils';
import { brancherLegende, majLegende } from './legende';
import { brancherTiroir, ouvrirFiche, ouvrirTiroir, rafraichirTiroir, tiroir } from './tiroir';
import { appliquerIndicateur, appliquerVue, synchroniserUrl, revenirAuDepart, sansEcrireUrl } from './adresse';
import { lireFiltre, filtreEnTexte } from './filtres';
import { lirePoids, poidsEnTexte } from './indices';
import { demarrerMesure, evenement } from './mesure';
import { surChangement, habite, mesLieux } from './lieux';

// ——— Démarrage ———
async function demarrer() {
  demarrerMesure();
  // L'adresse prime sur les réglages enregistrés : un lien partagé s'ouvre tel qu'il a été copié.
  const depuisUrl = lireUrl();
  Object.assign(etat.params, depuisUrl.params);
  if (depuisUrl.indicateur) etat.indicateur = depuisUrl.indicateur;
  etat.annee = depuisUrl.annee;
  etat.croiser = depuisUrl.croiser;
  lireFiltre(depuisUrl.filtre);
  lirePoids(depuisUrl.poids);
  etat.niveau = depuisUrl.niveau;
  construireReglages();
  construireOutremer();
  construireOutils();
  brancherTiroir();
  brancherLegende();
  // Mes lieux : compteur de la barre d'outils, et la commune « J'habite » comme référence de la carte.
  const compteur = () => {
    const n = mesLieux().length;
    for (const id of ['compteur-lieux', 'compteur-outils']) { const el = $(id); el.textContent = String(n); el.hidden = n === 0; }
  };
  compteur();
  surChangement(() => {
    compteur();
    const h = habite();
    const avant = etat.chezMoi?.code ?? null;
    etat.chezMoi = h ? { code: h.code, nom: h.nom } : null;
    if (!etat.communes) return;
    if ((h?.code ?? null) !== avant) majValeurs();
    else rafraichirTiroir();
  });
  const [m, d, shapes] = await Promise.all([loadMeta(), loadDepartements(), loadDepShapes(), carte.init()]);
  etat.meta = m;
  if (!localStorage.getItem('ccvi-params') && depuisUrl.params.panierBase == null) etat.params.panierBase = m.panier.base_par_defaut.valeur_mensuelle_eur;
  $<HTMLInputElement>('panierBase').value = String(etat.params.panierBase);
  etat.deps = d;
  etat.depByCode = new Map(d.map((x) => [x.code, x]));
  depFeatures.push(...(shapes.features as unknown as F[]));
  for (const f of depFeatures) depBbox.set(f.properties.code, bbox(f.geometry));
  window.addEventListener('resize', () => { majHautOutils(); carte.map.setPadding(margesCarte()); });
  carte.setDepartements(depFeatures);
  if (etat.niveau === 'region') await choisirNiveau('region', () => undefined).catch((e) => { console.error(e); etat.niveau = 'auto'; });
  majValeurs();
  // Marges calculées une fois l'en-tête et la légende remplis (sur mobile, la carte se place en dessous).
  majHautOutils();
  carte.map.setPadding(margesCarte());
  carte.cadrerFrance(false);
  $('chargement').classList.add('fini');
  setTimeout(() => { $('chargement').hidden = true; }, 450);
  // Fond de carte injoignable : la carte s'affiche sur un fond uni, on le dit sans bloquer.
  if (fondDeSecours) {
    evenement('erreur/fond-de-carte');
    const avis = $('avis-fond');
    avis.textContent = 'Fond de carte indisponible (réseau ou bloqueur) : les noms de lieux sont masqués, les données restent consultables.';
    avis.hidden = false;
    setTimeout(() => { avis.hidden = true; }, 9000);
  }
  requestAnimationFrame(() => requestAnimationFrame(() => performance.mark('ccvi:carte-prete')));
  carte.map.on('zoomend', majLegende);
  // La vue tableau suit la zone affichée.
  carte.map.on('moveend', () => { if (tiroir?.type === 'tableau') rafraichirTiroir(); });
  // Une info-bulle laissée par un appui (écran tactile) ne doit pas survivre au déplacement de la carte.
  carte.map.on('movestart', () => { $('infobulle').hidden = true; });

  // Les communes (≈ 500 Ko compressés) arrivent après le premier affichage.
  // Les colonnes propres à l'indicateur ou au mode de salaire demandés arrivent avec elles.
  const c = await loadCommunes();
  await chargerGroupes(c, groupesRequis(etat.indicateur, etat.params.salaireMode));
  etat.communes = c;
  etat.idx = new Map(c.code.map((x, i) => [x, i]));
  // Lieu de travail venu de l'adresse (prime sur celui enregistré), ou retiré s'il n'existe plus.
  if (depuisUrl.travail && etat.idx.has(depuisUrl.travail)) etat.travail = { code: depuisUrl.travail, nom: c.nom[etat.idx.get(depuisUrl.travail)!] };
  else if (etat.travail && !etat.idx.has(etat.travail.code)) etat.travail = null;
  majChampTravail();
  if (etat.niveau === 'epci' || etat.niveau === 'hexagone') await choisirNiveau(etat.niveau, () => undefined).catch((e) => { console.error(e); etat.niveau = 'auto'; carte.setMode('auto'); });
  else if (etat.niveau === 'departement') carte.setMode('departement');
  majValeurs();
  performance.mark('ccvi:communes-pretes');
  // Une saisie faite pendant le chargement reçoit maintenant ses suggestions ; index de recherche préparé au repos.
  const r = $<HTMLInputElement>('recherche');
  if (r.value && document.activeElement === r) r.dispatchEvent(new Event('input'));
  (window.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 200)))(() => construireIndex());
  if (carte.zoom >= SEUIL_ZOOM_COMMUNES - 0.4) chargerCommunesVisibles(carte.zoneUtile());
  appliquerVue(depuisUrl.vue, true);
  // Lien « méthode » des pages communes : la méthode s'ouvre directement.
  if (new URLSearchParams(location.search).has('methode')) $('btn-methode').click();
  // Lien vers la carte des trajets : la carte s'ouvre autour du lieu de travail (sauf fiche ouverte, qui centre déjà).
  const it = etat.travail ? etat.idx.get(etat.travail.code) : undefined;
  if (etat.indicateur === 'trajet' && it != null && depuisUrl.vue.type !== 'fiche' && c.x[it] != null && c.y[it] != null) carte.flyTo([c.x[it]!, c.y[it]!], 8.4);
  synchroniserUrl();
  // « Hexascop » : retour à la vue de départ sans recharger la page (clic du milieu ou Ctrl+clic : nouvel onglet).
  $('accueil').addEventListener('click', (e) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    revenirAuDepart().catch((err) => console.error(err));
  });
  // Retour arrière : l'adresse est déjà la bonne, elle n'est pas réécrite pendant qu'on rétablit la vue.
  window.addEventListener('popstate', () => {
    const u = lireUrl();
    sansEcrireUrl(async () => {
      if (u.filtre !== (filtreEnTexte() || null)) { lireFiltre(u.filtre); majFiltres(); }
      if ((u.poids ?? '') !== poidsEnTexte()) { lirePoids(u.poids); majValeurs(); }
      if (u.travail !== (etat.travail?.code ?? null)) choisirTravail(u.travail == null ? null : etat.idx.get(u.travail) ?? null, false);
      if (u.niveau !== etat.niveau) await choisirNiveau(u.niveau, majValeurs);
      await appliquerIndicateur(u);
      appliquerVue(u.vue, true);
    }).catch((e) => console.error(e));
  });
  if (import.meta.env.DEV || location.search.includes('mesure')) (window as any).__app = { etat, ouvrirFiche, ouvrirTiroir };
}

demarrer().catch((e) => {
  console.error(e);
  evenement('erreur/chargement');
  const ch = $('chargement');
  ch.hidden = false;
  ch.classList.remove('fini');
  ch.textContent = `Erreur de chargement : ${e.message}`;
});
