// Adresse (URL) : écrit l'état courant et rouvre le panneau qu'elle décrit.
import { etat, assurerColonnes } from './etat';
import { ecrireUrl, type EtatUrl, type Vue } from './url';
import { $ } from './dom';
import { majValeurs } from './maj';
import { tiroir, ouvrirFiche, ouvrirTiroir, fermerTiroir } from './tiroir';

let appliqueUrl = false;
export function vueCourante(): Vue {
  const code = (i: number | null) => (i == null || !etat.communes ? null : etat.communes.code[i]);
  if (!tiroir) return { type: 'aucune' };
  if (tiroir.type === 'fiche') return { type: 'fiche', code: code(tiroir.i)! };
  if (tiroir.type === 'comparateur') return { type: 'comparateur', a: code(tiroir.a), b: code(tiroir.b) };
  return { type: tiroir.type };
}
/** Écrit l'état courant dans l'adresse ; `etape` ajoute une entrée à l'historique (bouton Retour). */
export function synchroniserUrl(etape = false) {
  if (appliqueUrl || !etat.communes) return;
  ecrireUrl(etat.params, etat.indicateur, vueCourante(), etape);
}
/** Ouvre le panneau décrit par l'adresse (au chargement, ou au retour arrière). */
export function appliquerVue(v: Vue, voler: boolean) {
  appliqueUrl = true;
  const i = (code: string | null) => (code == null ? null : etat.idx.get(code) ?? null);
  if (v.type === 'fiche' && i(v.code) != null) ouvrirFiche(i(v.code)!, voler);
  else if (v.type === 'comparateur' && i(v.a) != null) ouvrirTiroir({ type: 'comparateur', a: i(v.a), b: i(v.b) });
  else if (v.type === 'classements' || v.type === 'tableau') ouvrirTiroir({ type: v.type });
  else if (tiroir) fermerTiroir();
  appliqueUrl = false;
}
export async function appliquerIndicateur(u: EtatUrl) {
  const ind = u.indicateur ?? 'rav';
  if (ind === etat.indicateur) return;
  await assurerColonnes(ind);
  etat.indicateur = ind;
  $<HTMLSelectElement>('indicateur').value = ind;
  majValeurs();
}
