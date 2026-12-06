// Formats français : 1 234 €, 12,5 €/m².
const nf0 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const nf2 = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nf3 = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 3, maximumFractionDigits: 3 });

export const INDISPO = 'donnée indisponible';

export const euros = (v: number | null | undefined) => (v == null ? INDISPO : `${nf0.format(Math.round(v) || 0)} €`);
export const eurosSigne = (v: number | null | undefined) =>
  v == null ? INDISPO : `${v > 0 ? '+' : v < 0 ? '−' : ''}${nf0.format(Math.abs(Math.round(v)))} €`;
export const eurM2 = (v: number | null | undefined, d = 1) => (v == null ? INDISPO : `${(d === 2 ? nf2 : nf1).format(v)} €/m²`);
export const eurL = (v: number | null | undefined) => (v == null ? INDISPO : `${nf3.format(v)} €/L`);
export const entier = (v: number | null | undefined) => (v == null ? INDISPO : nf0.format(v));
export const pct = (v: number | null | undefined, d = 1) => (v == null ? INDISPO : `${(d === 2 ? nf2 : nf1).format(v)} %`);
