// Images à partager, dessinées dans le navigateur (aucun serveur) : fiche d'une commune ou comparaison.
// Chaque image porte ses hypothèses, la date et les sources : un chiffre partagé ne doit pas perdre son contexte.
import { etat, contexteFiche, detailCommune, nomDep } from './etat';
import { libelleMenage, type Detail } from './calc';
import { loadDetail } from './data';
import { fourchetteRav } from './fiche';
import { euros, eurosSigne, entier } from './format';
import { cheminCommune, racine } from './commun';
import { telecharger, nomFichier } from './export';

export type Format = 'portrait' | 'paysage';
const TAILLES: Record<Format, [number, number]> = { portrait: [1080, 1350], paysage: [1200, 630] };

const C = { nuit: '#0a1428', surface: '#111e38', trait: '#22324f', encre: '#eef1f7', encre2: '#a3afc6', encre3: '#7d8aa5', accent: '#f2c14e', bleu: '#5aa9e6', orange: '#e8834f' };
const TITRE = '"Fraunces Variable", Georgia, serif';
const TEXTE = '"Inter Variable", system-ui, sans-serif';
const SOURCES = [
  'Loyers : Estimations ANIL, à partir des données du Groupe SeLoger et de leboncoin.',
  'Prix de vente DVF (DGFiP, Etalab) · Revenus Filosofi et écarts de prix Insee · Carburants : prix-carburants.gouv.fr · Fiscalité : REI (DGFiP).',
];

/** Hypothèses du calcul en une phrase : elles accompagnent toujours le chiffre. */
function hypotheses(): string {
  const p = etat.params;
  const couple = p.menage === 'couple';
  const sal = p.salaireMode === 'local' ? 'salaire moyen local' : `${euros(p.salaire + (couple ? p.salaire2 : 0))} net par mois`;
  const menage = libelleMenage(p);
  return `Pour ${menage === 'personne seule' ? 'une' : 'un'} ${menage}, ${sal}, locataire d’${p.logement === 'app' ? 'un appartement' : 'une maison'} de ${p.surface} m², ${entier(p.km)} km de voiture par mois, impôt ${p.impot ? 'déduit' : 'non déduit'}, aides au logement ${p.aides ? 'comptées' : 'non comptées'}.`;
}

function lignes(ctx: CanvasRenderingContext2D, texte: string, largeur: number): string[] {
  const mots = texte.split(' ');
  const out: string[] = [];
  let l = '';
  for (const m of mots) {
    const essai = l ? `${l} ${m}` : m;
    if (ctx.measureText(essai).width > largeur && l) { out.push(l); l = m; } else l = essai;
  }
  if (l) out.push(l);
  return out;
}
/** Écrit un paragraphe ; renvoie l'ordonnée sous la dernière ligne. */
function paragraphe(ctx: CanvasRenderingContext2D, texte: string, x: number, y: number, largeur: number, interligne: number, max = 99): number {
  const ls = lignes(ctx, texte, largeur);
  ls.slice(0, max).forEach((l, k) => ctx.fillText(k === max - 1 && ls.length > max ? `${l.replace(/\s*\S+$/, '')}…` : l, x, y + k * interligne));
  return y + Math.min(ls.length, max) * interligne;
}
/** Réduit la police jusqu'à ce que le texte tienne sur une ligne. */
function ajuster(ctx: CanvasRenderingContext2D, texte: string, police: (px: number) => string, px: number, largeur: number): number {
  while (px > 24) { ctx.font = police(px); if (ctx.measureText(texte).width <= largeur) break; px -= 4; }
  return px;
}

async function toile(format: Format) {
  await Promise.all([document.fonts?.load(`600 80px ${TITRE}`), document.fonts?.load(`600 40px ${TEXTE}`), document.fonts?.load(`400 24px ${TEXTE}`)].map((p) => p?.catch(() => undefined)));
  const [W, H] = TAILLES[format];
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d')!;
  ctx.fillStyle = C.nuit; ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = 'alphabetic';
  return { cv, ctx, W, H };
}

function entete(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.fillStyle = C.accent; ctx.font = `700 22px ${TEXTE}`;
  ctx.fillText('HEXASCOP · COMBIEN COÛTE LA VIE ICI ?', x, y);
}

/** Pied : hypothèses, sources, date et adresse. Renvoie la hauteur occupée. */
function pied(ctx: CanvasRenderingContext2D, x: number, bas: number, largeur: number, adresse: string, compact: boolean) {
  const date = new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  const blocs = [
    { t: hypotheses(), f: `400 ${compact ? 17 : 21}px ${TEXTE}`, c: C.encre2 },
    { t: `Estimation à partir des données publiques, calculée le ${date}. ${SOURCES.join(' ')}`, f: `400 ${compact ? 14 : 16}px ${TEXTE}`, c: C.encre3 },
  ];
  const inter = compact ? 20 : 25;
  let h = 0;
  const hauteurs = blocs.map((b) => { ctx.font = b.f; const n = lignes(ctx, b.t, largeur).length; return n * inter; });
  h = hauteurs.reduce((a, b) => a + b, 0) + inter * 2.2;
  let y = bas - h;
  ctx.strokeStyle = C.trait; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y - inter * 0.6); ctx.lineTo(x + largeur, y - inter * 0.6); ctx.stroke();
  blocs.forEach((b, k) => { ctx.font = b.f; ctx.fillStyle = b.c; y = paragraphe(ctx, b.t, x, y + inter * 0.6, largeur, inter) + (k === 0 ? inter * 0.2 : 0); });
  ctx.font = `600 ${compact ? 17 : 20}px ${TEXTE}`; ctx.fillStyle = C.accent;
  ctx.fillText(adresse.replace(/^https?:\/\//, ''), x, bas);
  return h;
}

function chiffre(ctx: CanvasRenderingContext2D, x: number, y: number, etiquette: string, valeur: string, taille: number) {
  ctx.font = `500 ${Math.round(taille * 0.42)}px ${TEXTE}`; ctx.fillStyle = C.encre2; ctx.fillText(etiquette, x, y);
  ctx.font = `600 ${taille}px ${TEXTE}`; ctx.fillStyle = C.encre; ctx.fillText(valeur, x, y + taille * 1.15);
}

const indispo = 'indisponible';

/** Budget mensuel en barres (portrait) : d'où vient le reste à vivre. */
function budget(ctx: CanvasRenderingContext2D, d: Detail, x: number, y: number, largeur: number) {
  const postes: [string, number | null, 1 | -1][] = [
    [d.salaires && d.salaires.length > 1 ? 'Salaires nets' : 'Salaire net', d.salaire, 1],
    ['Impôt sur le revenu', d.impot, -1],
    ['Loyer', d.loyer, -1],
    ['Aides au logement', d.aides, 1],
    ['Carburant', d.carbu, -1],
    ['Dépenses courantes', d.panier, -1],
  ];
  const vus = postes.filter(([, v]) => v != null && Math.round(v) !== 0) as [string, number, 1 | -1][];
  if (!vus.length) return;
  const max = Math.max(...vus.map(([, v]) => Math.abs(v)));
  ctx.font = `500 17px ${TEXTE}`; ctx.fillStyle = C.encre2; ctx.fillText('VOTRE BUDGET MENSUEL ICI', x, y);
  const etiq = 260, val = 140, barre = largeur - etiq - val;
  vus.forEach(([lib, v, sens], k) => {
    const yy = y + 34 + k * 34;
    ctx.font = `400 20px ${TEXTE}`; ctx.fillStyle = C.encre2; ctx.fillText(lib, x, yy);
    ctx.fillStyle = sens > 0 ? C.bleu : C.orange; ctx.fillRect(x + etiq, yy - 14, Math.max(2, (Math.abs(v) / max) * barre), 14);
    ctx.font = `600 20px ${TEXTE}`; ctx.fillStyle = C.encre; ctx.textAlign = 'right';
    ctx.fillText(`${sens > 0 ? '+' : '−'}${euros(Math.abs(v))}`, x + largeur, yy); ctx.textAlign = 'left';
  });
}

/** Image de la fiche d'une commune. */
export async function imageCommune(i: number, format: Format): Promise<Blob> {
  const c = etat.communes!;
  const d: Detail = detailCommune(i);
  const det = await loadDetail(c.dep[i]).then((x) => x[c.code[i]] ?? null).catch(() => null);
  const fourchette = fourchetteRav(i, contexteFiche(), d, det?.l?.[d.indicateur]);
  const ecart = d.rav == null || etat.reference.rav == null ? null : d.rav - etat.reference.rav;
  const prixM2 = etat.params.logement === 'mai' ? c.pm[i] : c.pa[i];
  const { cv, ctx, W, H } = await toile(format);
  const m = format === 'portrait' ? 80 : 64;
  const portrait = format === 'portrait';
  entete(ctx, m, m + 10);

  // Tailles : le paysage (1200 × 630) est serré, tout y est plus petit.
  const T = portrait
    ? { nom: 96, sous: 26, ecart1: 48, avant: 90, etiq: 32, grand: 150, petit: 26, ligne: 46 }
    : { nom: 64, sous: 20, ecart1: 34, avant: 52, etiq: 22, grand: 96, petit: 19, ligne: 28 };

  // Nom et lieu
  const nomPx = ajuster(ctx, c.nom[i], (px) => `600 ${px}px ${TITRE}`, T.nom, portrait ? W - 2 * m : W * 0.55 - m);
  ctx.fillStyle = C.encre; ctx.font = `600 ${nomPx}px ${TITRE}`;
  let y = m + 30 + nomPx;
  ctx.fillText(c.nom[i], m, y);
  ctx.font = `400 ${T.sous}px ${TEXTE}`; ctx.fillStyle = C.encre2;
  y += T.ecart1;
  ctx.fillText(`${nomDep(c.dep[i])}${c.pop[i] != null ? ` · ${entier(c.pop[i])} habitants` : ''}`, m, y);

  // Reste à vivre
  y += T.avant;
  ctx.font = `500 ${T.etiq}px ${TEXTE}`; ctx.fillStyle = C.encre2;
  ctx.fillText(d.rav == null ? 'Reste à vivre' : 'Il vous resterait chaque mois', m, y);
  y += T.grand + 8;
  ctx.font = `600 ${T.grand}px ${TITRE}`; ctx.fillStyle = d.rav == null ? C.encre2 : d.rav < 0 ? C.orange : C.encre;
  ctx.fillText(d.rav == null ? 'non calculable' : euros(d.rav), m, y);
  ctx.font = `400 ${T.petit}px ${TEXTE}`; ctx.fillStyle = C.encre2;
  if (fourchette) { y += T.ligne + 4; ctx.fillText(`entre ${euros(fourchette[0])} et ${euros(fourchette[1])} selon l’incertitude du loyer estimé`, m, y); }
  if (ecart != null && etat.reference.libelle) {
    y += T.ligne;
    ctx.fillText(`${eurosSigne(ecart)} par rapport à ${etat.chezMoi && etat.chezMoi.code !== c.code[i] ? `chez moi (${etat.chezMoi.nom})` : 'la commune du Français médian'}`, m, y);
  }

  // Chiffres clés
  const cles: [string, string][] = [
    [`Loyer estimé, ${etat.params.surface} m²`, d.loyer == null ? indispo : `${euros(d.loyer)}/mois`],
    [`Prix de vente ${etat.params.logement === 'mai' ? 'maisons' : 'appartements'}`, prixM2 == null ? indispo : `${entier(prixM2)} €/m²`],
    ['Niveau de vie médian', c.rev?.[i] == null ? indispo : `${entier(c.rev[i]!)} €/an`],
  ];
  if (portrait) {
    y += 100;
    const col = (W - 2 * m) / 3;
    cles.forEach(([e, v], k) => chiffre(ctx, m + k * col, y, e, v, 40));
    budget(ctx, d, m, y + 110, W - 2 * m);
  } else {
    const x0 = W * 0.6;
    cles.forEach(([e, v], k) => chiffre(ctx, x0, m + 80 + k * 100, e, v, 36));
  }
  pied(ctx, m, H - m + 10, W - 2 * m, new URL(`${racine()}${cheminCommune(c.nom[i], c.code[i])}`, location.href).href, !portrait);
  return enBlob(cv);
}

/** Image d'une comparaison (jusqu'à quatre communes) : reste à vivre en barres. */
export async function imageComparaison(liste: number[], format: Format): Promise<Blob> {
  const c = etat.communes!;
  const valeurs = liste.map((i) => ({ i, rav: detailCommune(i).rav }));
  const { cv, ctx, W, H } = await toile(format);
  const portrait = format === 'portrait';
  const m = portrait ? 80 : 64;
  entete(ctx, m, m + 10);
  const titre = 'Où vous resterait-il le plus ?';
  const px = ajuster(ctx, titre, (n) => `600 ${n}px ${TITRE}`, portrait ? 72 : 56, W - 2 * m);
  ctx.fillStyle = C.encre; ctx.font = `600 ${px}px ${TITRE}`;
  let y = m + (portrait ? 100 : 80);
  ctx.fillText(titre, m, y);
  ctx.font = `400 ${portrait ? 26 : 21}px ${TEXTE}`; ctx.fillStyle = C.encre2;
  const largeur = W - 2 * m;
  y = paragraphe(ctx, 'Reste à vivre par mois, une fois payés l’impôt, le loyer, le carburant et les courses', m, y + (portrait ? 50 : 38), largeur, portrait ? 36 : 28) - (portrait ? 36 : 28);
  const max = Math.max(1, ...valeurs.map((v) => Math.abs(v.rav ?? 0)));
  const pas = portrait ? Math.min(190, 640 / Math.max(1, valeurs.length)) : 88;
  y += portrait ? 100 : 56;
  for (const { i, rav } of valeurs) {
    ctx.font = `600 ${portrait ? 36 : 28}px ${TEXTE}`; ctx.fillStyle = C.encre;
    ctx.fillText(c.nom[i], m, y);
    const val = rav == null ? 'non calculable' : euros(rav);
    ctx.textAlign = 'right'; ctx.fillText(val, m + largeur, y); ctx.textAlign = 'left';
    ctx.font = `400 ${portrait ? 22 : 18}px ${TEXTE}`; ctx.fillStyle = C.encre3;
    const d = detailCommune(i);
    const prix = etat.params.logement === 'mai' ? c.pm[i] : c.pa[i];
    ctx.fillText(portrait ? `${nomDep(c.dep[i])} · loyer ${d.loyer == null ? indispo : `${euros(d.loyer)}/mois`} · achat ${prix == null ? indispo : `${entier(prix)} €/m²`}` : nomDep(c.dep[i]), m, y + (portrait ? 34 : 26));
    const by = y + (portrait ? 54 : 38), bh = portrait ? 18 : 12;
    ctx.fillStyle = C.surface; ctx.fillRect(m, by, largeur, bh);
    if (rav != null) { ctx.fillStyle = rav < 0 ? C.orange : C.bleu; ctx.fillRect(m, by, (Math.abs(rav) / max) * largeur, bh); }
    y += pas;
  }
  // Le lien rouvre la comparaison (avec les réglages par défaut : ceux de l'image sont écrits dessus).
  pied(ctx, m, H - m + 10, largeur, new URL(`${racine()}?comparer=${liste.map((i) => c.code[i]).join(',')}`, location.href).href, !portrait);
  return enBlob(cv);
}

function enBlob(cv: HTMLCanvasElement): Promise<Blob> {
  return new Promise((ok, ko) => cv.toBlob((b) => (b ? ok(b) : ko(new Error('Image impossible à créer'))), 'image/png'));
}

/** Partage natif quand l'appareil sait partager un fichier (mobile), sinon téléchargement. */
export async function partagerImage(blob: Blob, nom: string, titre: string): Promise<'partage' | 'telecharge' | 'annule'> {
  const fichier = `hexascop-${nomFichier(nom)}.png`;
  const f = new File([blob], fichier, { type: 'image/png' });
  if (navigator.canShare?.({ files: [f] }) && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ files: [f], title: titre }); return 'partage'; } catch (e) { if ((e as Error).name === 'AbortError') return 'annule'; }
  }
  telecharger(fichier, blob, 'image/png');
  return 'telecharge';
}
