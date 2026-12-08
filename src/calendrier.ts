// Calendrier des données : rythme de publication et prochaine publication attendue (sans jamais l'annoncer comme certaine).
export type Rythme = 'continue' | 'mensuelle' | 'trimestrielle' | 'semestrielle' | 'annuelle';
export interface EntreeCalendrier { rythme: Rythme; mois: number[]; note?: string }

export const LIB_RYTHME: Record<Rythme, string> = {
  continue: 'En continu (reprise chaque lundi)',
  mensuelle: 'Chaque mois',
  trimestrielle: 'Chaque trimestre',
  semestrielle: 'Deux fois par an',
  annuelle: 'Une fois par an',
};

const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

/** Prochain mois habituel de publication (à partir du mois courant inclus), ou null s'il n'est pas régulier. */
export function prochainMois(e: EntreeCalendrier, aujourdhui: Date): { annee: number; mois: number } | null {
  if (!e.mois.length) return null;
  const a = aujourdhui.getFullYear(), m = aujourdhui.getMonth() + 1;
  const tries = [...e.mois].sort((x, y) => x - y);
  const suivant = tries.find((x) => x >= m);
  return suivant != null ? { annee: a, mois: suivant } : { annee: a + 1, mois: tries[0] };
}

/** Texte de la prochaine publication attendue. */
export function prochainePublication(e: EntreeCalendrier, aujourdhui: Date): string {
  if (e.rythme === 'continue') return 'Au fil de l’eau';
  if (e.rythme === 'mensuelle') return 'Le mois prochain';
  const p = prochainMois(e, aujourdhui);
  if (!p) return 'Date non annoncée';
  const courant = p.annee === aujourdhui.getFullYear() && p.mois === aujourdhui.getMonth() + 1;
  return `${courant ? 'Ce mois-ci, ' : 'Habituellement en '}${MOIS[p.mois - 1]} ${p.annee}`;
}

/** Date au format « 8 décembre 2026 » (UTC : la date d'un fichier ne dépend pas du fuseau du lecteur). */
export function dateLongue(iso: string): string {
  const [a, m, j] = iso.slice(0, 10).split('-').map(Number);
  return `${j === 1 ? '1er' : j} ${MOIS[m - 1]} ${a}`;
}
