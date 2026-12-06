// Mise à jour d'ensemble après un changement de réglage, d'indicateur ou de référence.
import { assurerColonnes, colonnesPretes, detailDepartement, ecartRef, nomDep } from './etat';
import { carte, depFeatures, communeFeatures, calculerRavs, calculerReference, encodage, majUnites } from './vue-carte';
import { majLegende } from './legende';
import { majResume } from './reglages';
import { rafraichirTiroir } from './tiroir';

/** Recalcule toute la carte (paramètres, indicateur ou référence modifiés). */
export function majValeurs() {
  // Indicateur ou mode de salaire dont les colonnes ne sont pas encore là : la carte garde son état
  // précédent le temps du téléchargement, puis se met à jour.
  if (!colonnesPretes()) {
    assurerColonnes().then(majValeurs, (e) => console.error(e));
    return;
  }
  const t0 = performance.now();
  calculerRavs();
  calculerReference();
  const { ind, couleur } = encodage();
  for (const f of depFeatures) {
    const code = f.properties.code;
    const r = detailDepartement(code)?.rav ?? null;
    f.properties.u = { code, nom: nomDep(code), rav: r, ecart: ecartRef(r), fragile: null, rgb: couleur(r, ind.departement(code)) };
  }
  majUnites(communeFeatures);
  carte.refresh();
  majLegende();
  majResume();
  rafraichirTiroir();
  performance.measure('ccvi:maj', { start: t0 });
}
