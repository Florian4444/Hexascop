// Adresse (URL) : écrit l'état courant et rouvre le panneau qu'elle décrit.
import { etat, assurerColonnes } from './etat';
import { ecrireUrl, type EtatUrl, type Vue } from './url';
import { $ } from './dom';
import { tiroir, ouvrirFiche, ouvrirTiroir, fermerTiroir } from './tiroir';
import { filtreEnTexte, lireFiltre, choisirClasse } from './filtres';
import { majValeurs, majFiltres } from './maj';
import { carte, choisirNiveau } from './vue-carte';
import { poidsEnTexte } from './indices';

let appliqueUrl = false;
export function vueCourante(): Vue {
  const code = (i: number | null) => (i == null || !etat.communes ? null : etat.communes.code[i]);
  if (!tiroir) return { type: 'aucune' };
  if (tiroir.type === 'fiche') return { type: 'fiche', code: code(tiroir.i)! };
  if (tiroir.type === 'comparateur') return { type: 'comparateur', codes: tiroir.liste.map((i) => code(i)!) };
  return { type: tiroir.type };
}
/** Écrit l'état courant dans l'adresse ; `etape` ajoute une entrée à l'historique (bouton Retour). */
export function synchroniserUrl(etape = false) {
  if (appliqueUrl || !etat.communes) return;
  ecrireUrl(etat.params, etat.indicateur, vueCourante(), etape, filtreEnTexte(), etat.niveau, etat.annee, etat.croiser, poidsEnTexte(), etat.travail?.code ?? '');
}
/** Ouvre le panneau décrit par l'adresse (au chargement, ou au retour arrière). */
export function appliquerVue(v: Vue, voler: boolean) {
  const avant = appliqueUrl;
  appliqueUrl = true;
  const i = (code: string | null) => (code == null ? null : etat.idx.get(code) ?? null);
  if (v.type === 'fiche' && i(v.code) != null) ouvrirFiche(i(v.code)!, voler);
  else if (v.type === 'comparateur') {
    const liste = [...new Set(v.codes.map(i).filter((x): x is number => x != null))];
    if (liste.length) ouvrirTiroir({ type: 'comparateur', liste });
    else if (tiroir) fermerTiroir();
  }
  else if (v.type === 'classements' || v.type === 'tableau' || v.type === 'trouver' || v.type === 'lieux' || v.type === 'catalogue') ouvrirTiroir({ type: v.type });
  else if (tiroir) fermerTiroir();
  appliqueUrl = avant;
}
/** Applique plusieurs changements sans réécrire l'adresse à chaque étape (retour arrière, retour au départ). */
export async function sansEcrireUrl(etapes: () => Promise<void> | void) {
  const avant = appliqueUrl;
  appliqueUrl = true;
  try { await etapes(); } finally { appliqueUrl = avant; }
}
export async function appliquerIndicateur(u: EtatUrl) {
  const ind = u.indicateur ?? 'rav';
  if (ind === etat.indicateur && u.annee === etat.annee && u.croiser === etat.croiser) return;
  await assurerColonnes(ind, etat.params.salaireMode, u.croiser, u.annee);
  etat.indicateur = ind;
  etat.annee = u.annee;
  etat.croiser = u.croiser;
  $<HTMLSelectElement>('indicateur').value = ind;
  majValeurs();
}

/**
 * Retour à la vue de départ (lien « Hexascop ») : panneau fermé, reste à vivre sans croisement ni année, sans filtre
 * ni classe choisie, carte automatique cadrée sur la France. Les réglages personnels (salaire, ménage, logement,
 * kilomètres, lieu de travail, « chez moi ») sont gardés.
 */
export async function revenirAuDepart() {
  $('infobulle').hidden = true;
  const r = $<HTMLInputElement>('recherche');
  r.value = '';
  $('suggestions').hidden = true;
  // Adresse écrite une seule fois, à la fin, comme nouvelle étape : le bouton Retour rend la vue quittée.
  await sansEcrireUrl(async () => {
    appliquerVue({ type: 'aucune' }, false);
    lireFiltre(null);
    choisirClasse(null);
    if (etat.niveau !== 'auto') await choisirNiveau('auto', () => undefined);
    await appliquerIndicateur({ indicateur: null, annee: null, croiser: null } as EtatUrl);
    majValeurs();
    majFiltres();
  });
  carte.cadrerFrance();
  synchroniserUrl(true);
}
