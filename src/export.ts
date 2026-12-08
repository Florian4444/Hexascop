// Export des tableaux en CSV (séparateur point-virgule, virgule décimale, UTF-8 avec BOM : s'ouvre tel quel dans un tableur français).
import { libelleMenage, type Params } from './calc';

export type Cellule = string | number | boolean | null | undefined;

const texte = (v: Cellule): string => {
  if (v == null || (typeof v === 'number' && !Number.isFinite(v))) return '';
  if (typeof v === 'number') return String(Math.round(v * 100) / 100).replace('.', ',');
  if (typeof v === 'boolean') return v ? 'oui' : 'non';
  return v;
};
const cellule = (v: Cellule) => { const s = texte(v); return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

/** Tableau puis, après une ligne vide, les notes (sources, réglages, signification des cellules vides). */
export function csv(lignes: Cellule[][], notes: string[] = []): string {
  return '﻿' + [...lignes.map((l) => l.map(cellule).join(';')), ...(notes.length ? ['', ...notes.map(cellule)] : [])].join('\r\n') + '\r\n';
}

export function telecharger(nom: string, contenu: BlobPart, type = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([contenu], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nom;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Nom de fichier sans accents ni espaces. */
export const nomFichier = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Réglages du calcul, en une phrase. */
export function texteReglages(p: Params): string {
  const couple = p.menage === 'couple';
  const sal = p.salaireMode === 'local'
    ? 'salaire net moyen des emplois de chaque commune'
    : `${p.salaire + (couple ? p.salaire2 : 0)} € net par mois`;
  return `Réglages : ${sal} ; ménage ${libelleMenage(p)} ; ${p.logement === 'app' ? 'appartement' : 'maison'} de ${p.surface} m² ; ${p.km} km par mois ; impôt sur le revenu ${p.impot ? 'déduit' : 'non déduit'} ; aides au logement ${p.aides ? 'ajoutées' : 'non comptées'}.`;
}

export const NOTES_SOURCES = [
  'Cellule vide : donnée indisponible.',
  'Loyers : Estimations ANIL, à partir des données du Groupe SeLoger et de leboncoin.',
  'Prix de vente : DVF (DGFiP, Etalab). Revenus : Filosofi (Insee). Salaires : Base Tous salariés (Insee). Écarts de prix : Insee. Carburants : prix-carburants.gouv.fr. Fiscalité : REI (DGFiP). Recensement : Insee.',
];
