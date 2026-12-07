// Mise à jour d'ensemble après un changement de réglage, d'indicateur ou de référence.
import { assurerColonnes, colonnesPretes, detailDepartement, ecartRef, nomDep, etat, trajetsPrets } from './etat';
import { chargerTrajets } from './travail';
import { carte, depFeatures, communeFeatures, calculerRavs, calculerReference, encodage, majUnites, ravs, majAgregats, majIris } from './vue-carte';
import { majLegende } from './legende';
import { majResume, majChampTravail } from './reglages';
import { rafraichirTiroir } from './tiroir';
import { calculerFiltres, colonnesFiltres, uniteEstompee, estompee, filtreActif, selectionActive } from './filtres';
import { chargerGroupes, TOUS_GROUPES } from './data';
import { synchroniserUrl } from './adresse';

/** Recalcule toute la carte (paramètres, indicateur ou référence modifiés). */
export function majValeurs() {
  // Indicateur ou mode de salaire dont les colonnes ne sont pas encore là : la carte garde son état
  // précédent le temps du téléchargement, puis se met à jour.
  if (!colonnesPretes()) {
    assurerColonnes().then(majValeurs, (e) => console.error(e));
    return;
  }
  // Lieu de travail choisi : ses temps de trajet d'abord.
  if (etat.communes && !trajetsPrets()) {
    chargerTrajets(etat.travail!.code).then(() => { majChampTravail(); majValeurs(); });
    return;
  }
  // Critères de recherche venus de l'adresse : leurs colonnes sont chargées d'abord.
  if (filtreActif() && etat.communes && !colonnesFiltres()) chargerGroupes(etat.communes, TOUS_GROUPES).then(majValeurs, (e) => console.error(e));
  const t0 = performance.now();
  calculerRavs();
  calculerReference();
  calculerFiltres(ravs);
  const { ind, ind2, couleur } = encodage();
  for (const f of depFeatures) {
    const code = f.properties.code;
    const r = detailDepartement(code)?.rav ?? null;
    const v = ind.departement(code);
    const v2 = ind2?.departement(code) ?? null;
    f.properties.u = { code, nom: nomDep(code), rav: r, ecart: ecartRef(r), fragile: null, rgb: couleur(r, v, v2), estompe: uniteEstompee('departement', code, r, v, v2) };
  }
  majUnites(communeFeatures);
  majAgregats();
  majIris();
  carte.refresh();
  majLegende();
  majResume();
  rafraichirTiroir();
  performance.measure('ccvi:maj', { start: t0 });
}

/** Critères de recherche modifiés : nouvelles communes retenues, sans recalculer les restes à vivre. */
export function majFiltres() {
  calculerFiltres(ravs);
  majEstompe();
  rafraichirTiroir();
  synchroniserUrl();
}

/** Classe choisie dans la légende (ou critères) modifiée : seules les communes estompées changent. */
export function majEstompe() {
  const actif = selectionActive();
  const { ind, ind2 } = encodage();
  for (const f of depFeatures) {
    const u = f.properties.u;
    if (u) u.estompe = uniteEstompee('departement', u.code, u.rav, ind.departement(u.code), ind2?.departement(u.code) ?? null);
  }
  for (const f of communeFeatures) {
    const u = f.properties.u;
    const i = u ? etat.idx.get(u.code) : undefined;
    if (u && i != null) u.estompe = actif && estompee(i);
  }
  majAgregats();
  majIris();
  carte.refresh();
  majLegende();
}
