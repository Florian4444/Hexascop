// Fiche commune : toutes les valeurs, la cascade du budget et le badge de fragilité.
// Sans état global : la même fonction sert au tiroir de la carte et aux pages communes statiques.
import { calcCommune, capaciteAchat, libelleMenage, type Detail, type Params, type Trajet } from './calc';
import type { Communes, Departement, DetailCommune, LoyerDetail, Meta, SerieDvf } from './data';
import { esc, HORS_DVF, raisonHorsDvf, cheminCommune, racine } from './commun';
import { euros, eurosSigne, eurM2, eurL, entier, pct, INDISPO } from './format';
import { couleurEcart } from './scale';
import { toHex } from './oklch';
import { centile, type ColonneRang } from './rangs';
import { BAREME_DEPUIS } from './aides-logement';
import { lieu, ROLES } from './lieux';
import { menuPartage } from './partage-menu';

const nf1 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
const nf2 = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Ce dont la fiche a besoin : données, réglages, référence de comparaison. */
export interface ContexteFiche {
  c: Communes;
  meta: Meta;
  params: Params;
  dep: (code: string) => Departement | undefined;
  reference: { rav: number | null; libelle: string };
  chezMoi: { code: string; nom: string } | null;
  /** Centiles précalculés (île des pages communes, où une seule commune est chargée) ; sinon calculés sur les colonnes. */
  centiles?: Partial<Record<ColonneRang, number>>;
  /** Lieu de travail et trajet en voiture de chaque commune vers lui (carte seulement). */
  travail?: { code: string; nom: string } | null;
  trajet?: (i: number) => Trajet | null | undefined;
  /** Durée maximale des trajets calculés (minutes). */
  limiteTrajet?: number;
  /** false : sans les notes de méthode identiques pour toutes les communes (pages statiques, qui renvoient à la méthode). */
  notesFixes?: boolean;
}
/** Note de méthode commune à toutes les communes : omise des pages statiques (35 000 répétitions). */
const fixe = (ctx: Pick<ContexteFiche, 'notesFixes'>, html: string) => (ctx.notesFixes === false ? '' : html);

const SENS_RANG: Partial<Record<ColonneRang, [string, string]>> = {
  la12: ['plus cher', 'moins cher'], la3: ['plus cher', 'moins cher'], lm: ['plus cher', 'moins cher'], pa: ['plus cher', 'moins cher'], pm: ['plus cher', 'moins cher'],
  cat: ['plus', 'moins'], jtc: ['plus', 'moins'], gar: ['plus loin', 'plus près'], apl: ['meilleur', 'plus faible'],
};
/** Position nationale d'une valeur : petite jauge et phrase « plus élevé que dans 82 % des communes ». */
function position(ctx: ContexteFiche, k: ColonneRang, i: number): string {
  const p = ctx.centiles ? ctx.centiles[k] : centile(ctx.c[k], ctx.c[k]?.[i]);
  if (p == null) return '';
  const r = Math.round(p);
  const [haut, bas] = SENS_RANG[k] ?? ['plus élevé', 'plus bas'];
  return `<span class="pos" style="--p:${r}%">${r >= 50 ? `${haut} que dans ${r} %` : `${bas} que dans ${100 - r} %`} des communes</span>`;
}
export type NiveauTitre = 'h2' | 'h3';

export interface OptionsCascade {
  largeur: number;
  domaine?: [number, number];
  couleurRav: string;
  ref?: { rav: number | null; libelle: string } | null;
  /** Cadre seul (dimensions et description), dessiné ensuite par le script : pages statiques. */
  vide?: boolean;
}

const moisLong = (m: string) => new Date(`${m}-15`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
const dateCourte = (iso: string) => new Date(iso.slice(0, 10)).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
/** Période des relevés de carburant retenus, d'après les métadonnées. */
function periodeCarburant(meta: Meta): string {
  const s = meta.sources.carburants;
  return s.depuis && s.date ? `relevés du ${dateCourte(s.depuis)} au ${dateCourte(s.date)}` : 'période indisponible';
}

/** Zonage A/B/C, zone tendue et encadrement des loyers d'une commune (listes officielles). */
export function marche(i: number, ctx: Pick<ContexteFiche, 'c' | 'meta'>) {
  const c = ctx.c;
  const zones: string[] = ctx.meta.sources.zonage_abc?.zones ?? [];
  return {
    zonage: c.zabc?.[i] != null ? zones[c.zabc[i]!] ?? null : null,
    tendue: c.zt ? c.zt[i] === 1 : null,
    encadrement: c.enc ? (['non', 'toute la commune', 'une partie de la commune'] as const)[c.enc[i]] ?? null : null,
  };
}

function blocMarche(i: number, ctx: ContexteFiche, h: NiveauTitre): string {
  const s = ctx.meta.sources;
  const m = marche(i, ctx);
  const oui = (v: boolean | null) => (v == null ? INDISPO : v ? 'Oui' : 'Non');
  return `<section class="bloc">
    <${h}>Règles du marché locatif <span class="discret">listes officielles</span></${h}>
    <table class="valeurs"><tbody>
      <tr><th>Zonage A/B/C <span class="sous-val">tension du marché, de Abis (la plus forte) à C${s.zonage_abc?.vigueur ? ` ; en vigueur depuis le ${esc(s.zonage_abc.vigueur)}` : ''}</span></th><td>${m.zonage ?? INDISPO}</td></tr>
      <tr><th>Zone tendue <span class="sous-val">${m.tendue ? 'préavis d’un mois pour le locataire d’un logement vide' : 'liste du décret n° 2013-392 modifié'}</span></th><td>${oui(m.tendue)}</td></tr>
      <tr><th>Encadrement des loyers ${m.encadrement && m.encadrement !== 'non' ? '<span class="sous-val">loyer plafonné à l’aide de loyers de référence</span>' : ''}</th><td>${m.encadrement == null ? INDISPO : m.encadrement === 'non' ? 'Non' : m.encadrement === 'toute la commune' ? 'Oui' : 'Sur une partie de la commune'}</td></tr>
    </tbody></table>
    ${(() => { const lien = m.encadrement && m.encadrement !== 'non' && s.encadrement?.page ? ` Loyers de référence et conditions : <a href="${esc(s.encadrement.page)}" target="_blank" rel="noopener">Service-Public.fr</a>.` : '';
      const txt = (ctx.notesFixes === false ? '' : 'Le zonage A/B/C sert notamment aux plafonds du prêt à taux zéro et du logement intermédiaire.') + lien;
      return txt ? `<p class="note">${txt.trim()}</p>` : ''; })()}
  </section>`;
}

/** Bornes de l'axe d'une cascade (pour partager l'échelle entre deux communes). */
export function domaineCascade(d: Detail, ref: number | null): [number, number] {
  return [Math.min(0, d.rav ?? 0, ref ?? 0), Math.max(d.salaire ?? 0, ref ?? 0, 1)];
}

/** Sous-titre de la ligne « Aides au logement » de la cascade. */
export function sousAides(d: Detail): string {
  if (d.aides == null) return d.aidesRaison ?? 'non estimées';
  const a = d.aidesDetail;
  if (!a) return 'moyenne des zones du département';
  if (d.aides === 0) return a.degressivite === 0 ? 'loyer trop élevé : aucune aide' : 'ressources trop élevées';
  return `${libelleZones(d)}${a.degressivite < 1 ? ', réduites (loyer élevé)' : ''}`;
}

/** « zone 2 », ou « zones 2 et 3 » pour une commune nouvelle à cheval sur plusieurs zones. */
const libelleZones = (d: Detail) => (d.zonesApl && d.zonesApl.length > 1 ? `zones ${d.zonesApl.join(' et ')}` : `zone ${d.zoneApl}`);

/** Ce qui manque au reste à vivre, en clair. */
export function libelleManque(d: Detail): string {
  return d.manque.map((m) => (m === 'loyer' ? 'estimation de loyer' : m === 'carburant' ? 'prix du carburant' : m === 'trajet' ? 'temps de trajet (lieu de travail trop loin)'
    : m === 'salaire' ? 'salaire' : m === 'aides' ? `aides au logement (${d.aidesRaison ?? 'non estimées'})` : 'niveau de prix')).join(', ');
}

/**
 * Cascade horizontale : salaire, puis chaque dépense retranchée, puis le reste à vivre.
 * Barres fines arrondies, liaisons pointillées, valeurs en encre de texte.
 */
export function cascade(d: Detail, p: Params, o: OptionsCascade): string {
  const salaire = d.salaire;
  const W = o.largeur;
  const gauche = Math.min(146, W * 0.42), droite = 64, ligne = 36, haut = 6;
  const [min, max] = o.domaine ?? domaineCascade(d, o.ref?.rav ?? null);
  const plotW = W - gauche - droite - 8;
  // Coordonnées arrondies au dixième : le SVG est répété dans 35 000 pages statiques.
  const x = (v: number) => Math.round((gauche + ((v - min) / (max - min || 1)) * plotW) * 10) / 10;
  const etapes: { lib: string; sous?: string; de: number | null; a: number | null; val: number | null; type: 'base' | 'dep' | 'aide' | 'rav' }[] = [];
  let cumul: number | null = salaire;
  const deux = (d.salaires?.length ?? 0) > 1;
  etapes.push({
    lib: d.salaireSource === 'perso' || d.salaireSource == null ? (deux ? 'Salaires nets' : 'Salaire net') : deux ? 'Salaires moyens locaux' : 'Salaire moyen local',
    sous: d.salaireSource === 'commune' ? 'emplois de la commune' : d.salaireSource === 'epci' ? 'moyenne de l’intercommunalité' : d.salaireSource === 'departement' ? 'moyenne du département' : d.salaireSource == null && p.salaireMode === 'local' ? 'non publié ici' : undefined,
    de: salaire == null ? null : 0, a: salaire, val: salaire, type: 'base' });
  const retire = (lib: string, sous: string, v: number | null) => {
    const de = cumul;
    const a = cumul != null && v != null ? cumul - v : null;
    etapes.push({ lib, sous, de, a, val: v == null ? null : -v, type: 'dep' });
    cumul = a;
  };
  if (p.impot) retire('Impôt sur le revenu', `estimé, ${libelleMenage(p)}`, d.impot);
  retire('Loyer', d.loyerM2 != null ? `${p.surface} m² × ${nf1.format(d.loyerM2)} €` : 'estimation absente', d.loyer);
  // Aides au logement : ligne omise quand elles sont nulles (détail dans l'onglet Budget).
  if (p.aides && d.aides !== 0) {
    const v = d.aides;
    const de = cumul;
    const a = cumul != null && v != null ? cumul + v : null;
    etapes.push({ lib: 'Aides au logement', sous: sousAides(d), de, a, val: v, type: 'aide' });
    cumul = a;
  }
  retire('Carburant', d.trajet === null ? 'trajet trop long, non calculé' : d.kmMois ? `${entier(d.kmMois)} km${d.kmTrajets ? ` dont ${entier(d.kmTrajets)} de trajets` : ''}, ${d.carbuLibelle}` : 'pas de voiture', d.carbu);
  retire('Dépenses courantes', d.panierCoef != null ? `zone ${d.panierCoef >= 1 ? '+' : ''}${nf1.format((d.panierCoef - 1) * 100)} %${d.uc !== 1 ? `, × ${nf1.format(d.uc)} UC` : ''}` : '', d.panier);
  etapes.push({ lib: 'Reste à vivre', de: 0, a: d.rav, val: d.rav, type: 'rav' });

  const H = haut + etapes.length * ligne + 16;
  let svg = `<svg class="cascade" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Décomposition du budget mensuel : ${etapes.map((e) => `${e.lib} ${e.val == null ? INDISPO : euros(e.val)}`).join(', ')}"${o.vide ? ' data-vide' : ''}>`;
  if (o.vide) return svg + '</svg>';
  svg += `<path class="axe" d="M${x(0)} ${haut - 2}V${H - 4}"/>`;
  // Liaisons pointillées entre barres : un seul chemin (le SVG est répété dans 35 000 pages statiques).
  let liaisons = '';
  etapes.forEach((e, k) => {
    const y = haut + k * ligne;
    const yb = y + 15;
    svg += `<text x="0" y="${y + 13}" class="lib">${e.lib}</text>`;
    if (e.sous) svg += `<text x="0" y="${y + 26}" class="sous">${esc(e.sous)}</text>`;
    if (e.de != null && e.a != null) {
      const x0 = x(Math.min(e.de, e.a)), x1 = x(Math.max(e.de, e.a));
      const w = Math.round(Math.max(x1 - x0, 1.5) * 10) / 10;
      svg += e.type === 'rav' ? `<rect x="${x0}" y="${yb - 7}" width="${w}" height="14" rx="3" fill="${o.couleurRav}"/>`
        : `<rect class="${e.type === 'dep' ? 'd' : 'b'}" x="${x0}" y="${yb - 7}" width="${w}" height="14" rx="3"/>`;
      if (k < etapes.length - 1 && e.a != null) liaisons += `M${x(e.a)} ${yb + 7}v${ligne - 14}`;
    } else if (e.val == null) {
      // Montant inconnu ; un montant connu mais placé après une étape inconnue n'a simplement pas de barre.
      svg += `<text x="${gauche + 2}" y="${yb + 4}" class="indispo">${INDISPO}</text>`;
    }
    svg += `<text x="${W}" y="${yb + 4}" class="${e.type === 'rav' ? 'val fort' : 'val'}">${e.val == null ? '—' : e.type === 'dep' || e.type === 'aide' ? eurosSigne(e.val) : euros(e.val)}</text>`;
  });
  if (liaisons) svg += `<path class="liaison" d="${liaisons}"/>`;
  const ref = o.ref;
  if (ref && ref.rav != null && d.rav != null) {
    const y = haut + (etapes.length - 1) * ligne;
    const xr = x(ref.rav);
    svg += `<line x1="${xr}" x2="${xr}" y1="${y + 6}" y2="${y + 25}" stroke="#eef1f7" stroke-width="1.5"/>`;
    svg += `<text x="${xr}" y="${y + 36}" class="sous" text-anchor="${xr > W - droite - 30 ? 'end' : xr < gauche + 30 ? 'start' : 'middle'}">${esc(ref.libelle)} ${eurosSigne(ref.rav)}</text>`;
  }
  return svg + '</svg>';
}

const NIVEAU: Record<string, string> = { c: 'commune', e: 'intercommunalité', m: 'maille de communes voisines' };
const LIB_LOYER: Record<string, string> = { app12: 'Appartement T1-T2', app3: 'Appartement T3 et plus', mai: 'Maison', app: 'Appartement (tous)' };

function fragiliteTexte(meta: Meta, l: LoyerDetail | null | undefined, bits: number | null): string[] {
  if (!l || !bits) return [];
  const s = meta.sources.loyers.fragilite;
  const out: string[] = [];
  if (bits & 1) out.push(`modèle peu explicatif (R² ajusté ${nf2.format(l[3])}, seuil ${nf1.format(s.r2_min)})`);
  if (bits & 2) out.push(`peu d’annonces dans la commune (${entier(l[4])}, seuil ${s.nbobs_min})`);
  if (bits & 4) out.push(`intervalle de prédiction large (${nf1.format(l[1])} à ${nf1.format(l[2])} €/m²)`);
  return out;
}

/** Reste à vivre aux deux bornes du loyer estimé (loyer haut, loyer bas), si l'intervalle est connu et s'écarte du calcul central. */
export function fourchetteRav(i: number, ctx: ContexteFiche, d: Detail, l: LoyerDetail | null | undefined): [number, number] | null {
  if (d.rav == null || !l || l[1] == null || l[2] == null || !(l[2] > l[1])) return null;
  const { c, meta, params: p } = ctx;
  const dep = ctx.dep(c.dep[i]);
  const bas = calcCommune(i, c, dep, meta, p, ctx.trajet?.(i), l[2]).rav;
  const haut = calcCommune(i, c, dep, meta, p, ctx.trajet?.(i), l[1]).rav;
  if (bas == null || haut == null || Math.round(haut - bas) < 10) return null;
  return [bas, haut];
}

/** Valeurs calculées communes à toutes les parties de la fiche. */
function preparer(i: number, det: DetailCommune | null, ctx: ContexteFiche) {
  const { c, meta, params: p } = ctx;
  const dep = ctx.dep(c.dep[i]);
  const d = calcCommune(i, c, dep, meta, p, ctx.trajet?.(i));
  const ecart = d.rav == null || ctx.reference.rav == null ? null : d.rav - ctx.reference.rav;
  const couleur = toHex(couleurEcart(ecart));
  const estChezMoi = ctx.chezMoi?.code === c.code[i];
  const refLib = ctx.chezMoi && !estChezMoi ? 'chez moi' : 'la référence';
  return { c, meta, p, dep, d, ecart, couleur, estChezMoi, refLib, det };
}

/** Phrase de synthèse, alerte de fragilité et cascade du budget. */
export function syntheseFiche(i: number, det: DetailCommune | null, ctx: ContexteFiche, { largeur = 340, ecart: avecEcart = true, graphiqueVide = false }: { largeur?: number; ecart?: boolean; graphiqueVide?: boolean } = {}): string {
  const { c, meta, p, d, ecart, couleur, estChezMoi, refLib } = preparer(i, det, ctx);
  const fa = d.indicateur === 'mai' ? c.fm[i] : d.indicateur === 'app12' ? c.fa12[i] : c.fa3[i];
  const lUse = det?.l?.[d.indicateur];
  const raisons = fragiliteTexte(meta, lUse, fa);
  const fort = !!(fa && fa & 5);

  const badge = raisons.length
    ? `<div class="alerte ${fort ? 'fort' : ''}"><span class="badge ${fort ? 'fort' : ''}">${fort ? 'Estimation fragile' : 'Estimation à prendre avec prudence'}</span>
       <p>Loyer ${LIB_LOYER[d.indicateur].toLowerCase()} : ${raisons.join(' ; ')}.</p></div>` : '';

  // Fourchette : le même calcul aux deux bornes de l'intervalle de prédiction du loyer (ANIL, 95 %).
  const fourchette = fourchetteRav(i, ctx, d, lUse);
  const phrase = d.rav == null
    ? `<p class="phrase">Reste à vivre non calculable : ${libelleManque(d)} indisponible${d.manque.length > 1 ? 's' : ''}.</p>`
    : `<p class="phrase">Il vous resterait <strong>${euros(d.rav)}</strong> par mois.</p>
       ${fourchette ? `<p class="fourchette">Entre ${euros(fourchette[0])} et ${euros(fourchette[1])} selon la marge d’incertitude du loyer estimé (${nf1.format(lUse![1])} à ${nf1.format(lUse![2])}\u00a0€/m²).</p>` : ''}
       ${!avecEcart ? '' : `<p class="ecart"><span class="pastille" style="background:${couleur}"></span>${estChezMoi ? 'C’est votre « chez moi » : la référence de la carte.' : ecart == null ? 'Écart non calculable' : `${eurosSigne(ecart)} par mois par rapport à ${refLib === 'chez moi' ? `chez moi (${esc(ctx.chezMoi!.nom)})` : 'la commune du Français médian'}`}</p>`}`;

  // Lieu de travail (carte) : trajet en voiture depuis cette commune.
  const tr = ctx.travail && d.trajet !== undefined
    ? `<p class="trajet-fiche">${d.trajet === null ? `Lieu de travail (${esc(ctx.travail.nom)}) à plus de ${ctx.limiteTrajet ?? 60} minutes en voiture : trajet non calculé.`
      : d.trajet.min < 1 && d.trajet.km < 1 ? `Vous travaillez dans la commune (${esc(ctx.travail.nom)}) : pas de trajet compté.`
      : `Trajet vers ${esc(ctx.travail.nom)} : <strong>${entier(d.trajet.min)} min</strong> en voiture sans embouteillages, ${entier(d.trajet.km)} km. Aller-retour ${entier(p.jours)} jour${p.jours > 1 ? 's' : ''} par mois : ${entier(d.kmTrajets)} km${d.carbuPrix != null ? `, soit ${euros((d.kmTrajets * p.conso * d.carbuPrix) / 100)} de carburant` : ''}.`}</p>` : '';

  return `
  ${phrase}
  ${badge}
  ${tr}
  <figure class="bloc">
    <figcaption>Votre budget mensuel ici</figcaption>
    ${cascade(d, ctx.params, { largeur, couleurRav: couleur, vide: graphiqueVide, ref: estChezMoi || !avecEcart ? null : { rav: ctx.reference.rav, libelle: refLib === 'chez moi' ? 'chez moi' : 'référence' } })}
  </figure>`;
}

/** Petite courbe d'une série annuelle DVF [année, médiane au m², ventes] (au moins deux années publiées). */
export function courbe(serie: SerieDvf | null | undefined): string {
  const pts = (serie ?? []).filter((p): p is [number, number, number] => p[1] != null);
  if (pts.length < 2 || !serie) return '';
  const W = 96, H = 26, m = 3;
  const a0 = serie[0][0], a1 = serie[serie.length - 1][0];
  const vs = pts.map((p) => p[1]);
  const min = Math.min(...vs), max = Math.max(...vs);
  const x = (a: number) => Math.round((m + ((a - a0) / (a1 - a0 || 1)) * (W - 2 * m)) * 10) / 10;
  const y = (v: number) => Math.round((H - m - ((v - min) / (max - min || 1)) * (H - 2 * m)) * 10) / 10;
  const d = pts.map((p, k) => `${k ? 'L' : 'M'}${x(p[0])} ${y(p[1])}`).join('');
  const der = pts[pts.length - 1];
  return `<svg class="courbe" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Prix médian au m² : ${pts.map((p) => `${p[0]} ${entier(p[1])} €`).join(', ')}"><path d="${d}"/><circle cx="${x(der[0])}" cy="${y(der[1])}" r="2.5"/></svg>`;
}

/** Thèmes de la fiche, dans l'ordre d'affichage. */
export const THEMES = [
  ['logement', 'Logement'], ['budget', 'Budget'], ['emploi', 'Emploi'], ['services', 'Services'], ['cadre', 'Cadre de vie'], ['risques', 'Risques'], ['mobilite', 'Mobilité'],
] as const;
export type Theme = typeof THEMES[number][0];
/** Regroupe les sections par thème (un conteneur par thème, sans titre : le sommaire ou les onglets les nomment). */
function grouperThemes(sections: Record<Theme, string[]>): string {
  return THEMES.map(([id]) => {
    const html = sections[id].filter(Boolean).join('');
    return html ? `<div class="theme" id="theme-${id}" data-theme="${id}">${html}</div>` : '';
  }).join('');
}

/** Sections de détail, groupées par thème : logement, budget, emploi, services, risques, mobilité. */
export function sectionsFiche(i: number, det: DetailCommune | null, ctx: ContexteFiche, h: NiveauTitre = 'h3'): string {
  const { c, meta, p, dep, d } = preparer(i, det, ctx);
  const lUse = det?.l?.[d.indicateur];
  // Loyers : les trois biens types ANIL
  const ligneLoyer = (k: 'app12' | 'app3' | 'mai') => {
    const l = det?.l?.[k];
    const bits = k === 'mai' ? c.fm[i] : k === 'app12' ? c.fa12[i] : c.fa3[i];
    const util = k === d.indicateur;
    if (!l) return `<tr class="${util ? 'util' : ''}"><th>${LIB_LOYER[k]}</th><td>${INDISPO}</td></tr>`;
    return `<tr class="${util ? 'util' : ''}"><th>${LIB_LOYER[k]}${util ? ' <span class="tag">utilisé</span>' : ''}</th>
      <td class="nowrap">${bits ? `<span class="marque ${bits & 5 ? 'fort' : ''}" title="${fragiliteTexte(meta, l, bits).join(' ; ')}">fragile</span> ` : ''}${eurM2(l[0])}
      <span class="sous-val">${nf1.format(l[1])} à ${nf1.format(l[2])} · ${entier(l[4])} annonce${l[4] > 1 ? 's' : ''}</span>${util ? position(ctx, k === 'mai' ? 'lm' : k === 'app12' ? 'la12' : 'la3', i) : ''}</td></tr>`;
  };
  const niveauLoyer = lUse ? NIVEAU[lUse[5]] ?? lUse[5] : null;

  const periode = (a: number[] | undefined) => (a?.length ? a.join('-') : '');
  const evol = (v: number | null | undefined, n: number | null | undefined) => v == null ? INDISPO
    : `${v > 0 ? '+' : v < 0 ? '−' : ''}${nf1.format(Math.abs(v))} %${n != null && n < 30 ? ' <span class="sous-val">peu de ventes : à prendre avec prudence</span>' : ''}`;
  const parAn = (n: number | null | undefined) => (n ? `${nf1.format(n / (meta.sources.achat.annees.length || 1))}` : INDISPO);
  const achat = (med: number | null, n: number | undefined) =>
    med != null ? `${entier(med)} €/m² <span class="sous-val">${entier(n ?? 0)} ventes</span>`
      : `${INDISPO}${n != null ? ` <span class="sous-val">${entier(n)} vente${n > 1 ? "s" : ""} (minimum ${meta.sources.achat.min_ventes})</span>` : ""}`;

  const zoneId = c.zones[c.z[i]];
  const zone = meta.panier.zones[zoneId];
  const rf = meta.revenu_france;
  const rev = c.rev[i];
  const carb = dep?.carburant;
  const tf = det?.tf;


  const sLoyer = `<section class="bloc">
    <${h}>Loyer d’annonce <span class="discret">charges comprises, 2025</span></${h}>
    <table class="valeurs"><tbody>${ligneLoyer('app12')}${ligneLoyer('app3')}${ligneLoyer('mai')}</tbody></table>
    ${ctx.notesFixes === false ? (niveauLoyer ? `<p class="note">Estimation calculée au niveau : ${niveauLoyer}.</p>` : '')
      : `<p class="note">Intervalle de prédiction à 95 % et nombre d’annonces dans la commune.${niveauLoyer ? ` Estimation calculée au niveau : ${niveauLoyer}.` : ''} Seuil T1-T2 / T3 et plus : ${55} m².</p>`}
  </section>`;

  const sMarche = blocMarche(i, ctx, h);

  const sAchat = `<section class="bloc">
    <${h}>Acheter ici <span class="discret">ventes DVF ${meta.sources.achat.annees.join('-')}, médianes</span></${h}>
    ${HORS_DVF.has(c.dep[i]) ? `<p class="note">${raisonHorsDvf(c.dep[i])} Les prix de vente y sont indisponibles.</p>` : `<table class="valeurs immo"><thead><tr><td></td><th scope="col">Appartements</th><th scope="col">Maisons</th></tr></thead><tbody>
      <tr><th>Prix au m²</th><td>${achat(c.pa[i], det?.v?.app)}${position(ctx, 'pa', i)}</td><td>${achat(c.pm[i], det?.v?.mai)}${position(ctx, 'pm', i)}</td></tr>
      <tr><th>Prix d’un bien vendu</th><td>${c.pva[i] != null ? euros(c.pva[i]) : INDISPO}</td><td>${c.pvm[i] != null ? euros(c.pvm[i]) : INDISPO}</td></tr>
      <tr><th>Surface vendue</th><td>${det?.v?.sa != null ? `${entier(det.v.sa)} m²` : INDISPO}</td><td>${det?.v?.sm != null ? `${entier(det.v.sm)} m²` : INDISPO}</td></tr>
      ${c.eva ? `<tr><th>Évolution du prix au m² <span class="sous-val">${periode(meta.sources.achat.debut)} → ${periode(meta.sources.achat.annees)}</span></th><td>${evol(c.eva[i], c.nva[i])}</td><td>${evol(c.evm[i], c.nvm[i])}</td></tr>
      <tr><th>Ventes par an</th><td>${parAn(c.nva[i])}</td><td>${parAn(c.nvm[i])}</td></tr>` : ''}
      ${(() => { const ca = courbe(det?.v?.ea), cm = courbe(det?.v?.em); return ca || cm ? `<tr><th>Prix au m² par année <span class="sous-val">${meta.sources.achat.toutes?.length ? `${meta.sources.achat.toutes[0]}-${meta.sources.achat.toutes[meta.sources.achat.toutes.length - 1]}` : ''}, années d’au moins ${meta.sources.achat.min_ventes} ventes</span></th><td>${ca}</td><td>${cm}</td></tr>` : ''; })()}
    </tbody></table>
    ${(() => {
      const m2 = p.logement === 'mai' ? c.pm[i] : c.pa[i];
      if (m2 == null) return `<p class="note">Prix pour votre logement non calculable : moins de ${meta.sources.achat.min_ventes} ventes ${p.logement === 'mai' ? 'de maisons' : 'd’appartements'} dans la commune sur la période.</p>`;
      const prix = m2 * p.surface;
      const deux = (d.salaires?.length ?? 0) > 1;
      const ans = d.salaire != null && d.salaire > 0 ? prix / (d.salaire * 12) : null;
      const cap = capaciteAchat(d.salaire, p, meta.credit);
      const cr = meta.credit;
      return `<p class="achat-votre">${p.logement === 'mai' ? 'Une maison' : 'Un appartement'} de ${p.surface} m² ici : environ <strong>${euros(Math.round(prix / 1000) * 1000)}</strong>${ans != null ? `, soit <strong>${nf1.format(ans)} années</strong> ${p.salaireMode === 'local' ? `de salaire${deux ? 's' : ''} net${deux ? 's' : ''} moyen${deux ? 's' : ''} local${deux ? 'aux' : ''}` : deux ? 'de vos salaires nets' : 'de votre salaire net'}` : ''}.</p>
        ${cap ? `<p class="achat-votre">Avec ${deux ? 'vos revenus' : 'votre revenu'}, vous pourriez emprunter environ <strong>${euros(Math.round(cap.emprunt / 1000) * 1000)}</strong>${p.apport > 0 ? ` (budget de ${euros(Math.round(cap.budget / 1000) * 1000)} avec l’apport)` : ''} : de quoi acheter <strong>${entier(cap.budget / m2)} m²</strong> ${p.logement === 'mai' ? 'de maison' : 'd’appartement'} ici.</p>
        <p class="note">Mensualité de ${euros(cap.mensualite)} (35 % des revenus nets) sur ${cap.duree} ans au taux moyen de ${nf2.format(cap.taux)} % (crédits nouveaux à l’habitat, ${moisLong(cr!.mois)}, Banque de France), règle du Haut Conseil de stabilité financière. Assurance emprunteur, frais de notaire et de garantie non déduits : le budget réel est plus faible.</p>`
          : `<p class="note">Capacité d’emprunt non calculable : ${d.salaire == null ? 'revenus indisponibles' : 'taux des crédits à l’habitat indisponible'}.</p>`}
        ${fixe(ctx, `<p class="note">Estimation = surface × prix médian au m², hors frais de notaire. Le prix médian d’un bien et sa surface médiane sont calculés séparément : leur rapport ne donne pas le prix au m².</p>`)}`;
    })()}`}
  </section>`;

  const sRevenus = `<section class="bloc">
    <${h}>Salaires et revenus</${h}>
    <table class="valeurs"><tbody>
      <tr><th>Salaire net mensuel moyen <span class="sous-val">équivalent temps plein, emplois du privé situés dans la commune, ${meta.sources.salaires?.annee ?? ''}</span></th><td>${c.sal[i] != null ? euros(c.sal[i]) + position(ctx, 'sal', i) : `${INDISPO}<span class="sous-val">non publié pour la commune (secret statistique)</span>`}</td></tr>
      ${c.sal[i] == null && det?.ep?.[2] != null ? `<tr><th>Moyenne de l’intercommunalité <span class="sous-val">${esc(det.ep[1] ?? det.ep[0])}</span></th><td>${euros(det.ep[2])}</td></tr>` : ''}
      ${c.sal[i] == null && det?.ep?.[2] == null && dep?.salaire != null ? `<tr><th>Moyenne du département</th><td>${euros(dep.salaire)}</td></tr>` : ''}
      ${meta.salaire_france != null ? `<tr><th>Moyenne France</th><td>${euros(meta.salaire_france)}</td></tr>` : ''}
      ${(() => { const ref = c.sal[i] ?? c.salx[i] ?? null; return ref != null && p.salaireMode === 'perso' ? `<tr><th>Votre salaire par rapport à la moyenne locale</th><td>${eurosSigne(p.salaire - ref)}</td></tr>` : ''; })()}
      <tr><th>Niveau de vie médian des habitants <span class="sous-val">Filosofi 2023, par unité de consommation</span></th><td >${rev != null ? `${euros(rev)} par an <span class="discret">(${euros(rev / 12)} par mois)</span>${position(ctx, 'rev', i)}` : INDISPO}</td></tr>
      ${rev != null && rf ? `<tr><th>Écart à la médiane nationale</th><td >${eurosSigne(rev - rf)} par an <span class="discret">(médiane France métropolitaine ${euros(rf)})</span></td></tr>` : ''}
    </tbody></table>
    ${det?.rn ? `<p class="note">${esc(det.rn)}</p>` : rev == null ? `<p class="note">Filosofi ne publie pas de valeur pour cette commune (secret statistique ou territoire non couvert).</p>` : ''}
  </section>`;

  const [sLogements, sEmploi] = blocTerritoire(i, det, ctx, h);
  const vie = blocVie(i, det, ctx, h);
  const [sServices, sRisques, sMobilite] = blocCadre(i, det, ctx, h, vie);

  const sCarburant = `<section class="bloc">
    <${h}>Carburant <span class="discret">prix médian du département, ${periodeCarburant(meta)}</span></${h}>
    <table class="valeurs"><tbody>
      <tr><th>Gazole</th><td >${eurL(carb?.gazole ?? null)}${carb?.gazole_n ? ` <span class="discret">(${entier(carb.gazole_n)} stations)</span>` : ''}</td></tr>
      <tr><th>SP95-E10</th><td >${carb?.e10 != null ? eurL(carb.e10) : carb?.sp95 != null ? `${INDISPO} <span class="discret">(SP95 : ${eurL(carb.sp95)})</span>` : INDISPO}${carb?.e10_n ? ` <span class="discret">(${entier(carb.e10_n)} stations)</span>` : ''}</td></tr>
    </tbody></table>
  </section>`;

  const sDepenses = `<section class="bloc">
    <${h}>Dépenses courantes <span class="discret">écarts de prix Insee 2022</span></${h}>
    <table class="valeurs"><tbody>
      <tr><th>Zone de prix</th><td >${zone ? esc(zone.libelle) : INDISPO}</td></tr>
      <tr><th>Écart de prix hors loyers</th><td >${zone ? `${zone.ecart_pct > 0 ? '+' : ''}${pct(zone.ecart_pct)} <span class="discret">par rapport à ${zone.reference === 'province' ? 'la province' : 'la France métropolitaine'}</span>` : INDISPO}</td></tr>
      <tr><th>Montant retenu</th><td >${euros(d.panier)} <span class="discret">(base ${euros(p.panierBase)} pour une personne seule${d.uc !== 1 ? `, × ${nf1.format(d.uc)} unités de consommation` : ''})</span></td></tr>
    </tbody></table>
  </section>`;

  // Aides au logement : détail du calcul, même quand elles ne sont pas comptées dans le reste à vivre.
  const da = p.aides ? d : calcCommune(i, c, dep, meta, { ...p, aides: true }, ctx.trajet?.(i));
  const al = da.aidesDetail;
  const sAides = `<section class="bloc">
    <${h}>Aides au logement <span class="discret">estimation, barème du ${dateCourte(BAREME_DEPUIS)}</span></${h}>
    ${al && da.aides === 0 ? `<p>Aucune aide estimée pour ce ménage : ${sousAides(da)} <span class="discret">(${euros(al.ressources)} de ressources annuelles retenues, ${libelleZones(da)})</span>.</p>`
    : al ? `<table class="valeurs"><tbody>
      <tr><th>Aide mensuelle estimée <span class="sous-val">${esc(libelleMenage(p))}, locataire du parc privé</span></th><td><strong>${euros(da.aides)}</strong>${p.aides ? '' : ' <span class="discret">(non comptée : réglage désactivé)</span>'}</td></tr>
      <tr><th>Zone des aides au logement</th><td>${libelleZones(da)}${da.zonesApl && da.zonesApl.length > 1 ? ' <span class="discret">(même montant dans chacune)</span>' : ''}</td></tr>
      <tr><th>Ressources annuelles retenues <span class="sous-val">salaires imposables moins 10 %, centaine supérieure</span></th><td>${euros(al.ressources)}</td></tr>
      <tr><th>Loyer pris en compte <span class="sous-val">plafonné à ${euros(al.plafond)} dans cette zone</span></th><td>${euros(al.loyerRetenu)}</td></tr>
      <tr><th>Forfait de charges</th><td>${euros(al.charges)}</td></tr>
      <tr><th>Participation personnelle <span class="sous-val">part minimale et part liée aux ressources</span></th><td>${euros(al.participation)}</td></tr>
      ${al.degressivite < 1 ? `<tr><th>Réduction pour loyer élevé</th><td>${al.degressivite === 0 ? 'aide supprimée' : `aide × ${nf2.format(al.degressivite)}`}</td></tr>` : ''}
    </tbody></table>` : `<p>${INDISPO} : ${esc(da.aidesRaison ?? (da.loyer == null ? 'estimation de loyer absente' : 'salaire inconnu'))}.</p>`}
    ${fixe(ctx, `<p class="note">Allocation de logement estimée selon le barème national (loyer plafonné selon la zone, forfait de charges, participation selon les ressources, réduction au-delà d’un loyer élevé, 5 € de minoration et CRDS), pour un logement non meublé, des salaires perçus depuis au moins un an et sans autre revenu. Le loyer estimé comprend les charges : il est retenu tel quel pour la réduction liée au loyer, ce qui peut minorer un peu l’aide. Montant exact : <a href="https://www.service-public.gouv.fr/particuliers/vosdroits/F12006" rel="noopener">simulateur officiel</a>.</p>`)}
  </section>`;

  const sTaxe = `<section class="bloc">
    <${h}>Taxe foncière <span class="discret">indicatif, ${meta.sources.taxe_fonciere.annee}</span></${h}>
    <table class="valeurs"><tbody>
      <tr><th>Taux communal</th><td >${tf?.commune != null ? pct(tf.commune, 2) : INDISPO}</td></tr>
      <tr><th>Taux toutes collectivités</th><td >${tf?.total != null ? pct(tf.total, 2) : INDISPO}</td></tr>
    </tbody></table>
    ${fixe(ctx, `<p class="note">Non comptée dans le reste à vivre : son montant dépend de la valeur locative cadastrale du logement, inconnue ici. Elle concerne les propriétaires.</p>`)}
  </section>`;
  return grouperThemes({ logement: [sLoyer, sMarche, sAchat, sLogements, vie.logement], budget: [sRevenus, sAides, sDepenses, sCarburant, sTaxe], emploi: [sEmploi, vie.emploi], services: [sServices], cadre: vie.cadre, risques: [sRisques], mobilite: [sMobilite] });
}

const SECTEURS = ['Agriculture', 'Industrie', 'Construction', 'Commerce, transports et services', 'Administration, enseignement, santé, action sociale'];
const pc = (v: number | null | undefined, signe = false) => (v == null ? INDISPO : `${signe && v > 0 ? '+' : v < 0 ? '−' : ''}${nf1.format(Math.abs(v))} %`);

/** Logement et emploi d'après le recensement, avec la valeur de la France entière en regard. */
function blocTerritoire(i: number, det: DetailCommune | null, ctx: ContexteFiche, h: NiveauTitre): [string, string] {
  const { c, meta } = ctx;
  if (!c.cho) return ['', ''];
  const r = det?.rp;
  const fr = meta.recensement_france;
  const src = meta.sources.recensement;
  if (!src) return ['', ''];
  const ligne = (lib: string, sous: string, v: string, france?: string) =>
    `<tr><th>${lib}${sous ? ` <span class="sous-val">${sous}</span>` : ''}</th><td>${v}${france ? ` <span class="sous-val">France : ${france}</span>` : ''}</td></tr>`;
  const periode = src.precedent ? `${src.precedent}-${src.annee}` : '';
  const note = r?.note ? `<p class="note">${esc(r.note)}.</p>` : '';
  const sect = r?.sect?.length ? r.sect : null;
  return [
  `<section class="bloc">
    <${h}>Logements <span class="discret">recensement ${src.annee}</span></${h}>
    <table class="valeurs"><tbody>
      ${ligne('Logements', 'dont résidences principales', r ? `${entier(r.log)} <span class="sous-val">${entier(r.rp)}</span>` : INDISPO)}
      ${ligne('Propriétaires', 'part des résidences principales', pc(c.prop[i]), pc(fr?.part_prop))}
      ${ligne('Locataires', 'dont parc social (HLM)', r?.loc != null ? `${pc(r.loc)} <span class="sous-val">dont ${pc(c.hlm[i])}</span>` : pc(null), fr ? `${pc(fr.part_loc)}, dont ${pc(fr.part_hlm)}` : undefined)}
      ${ligne('Résidences secondaires', 'part des logements', pc(c.rs[i]), pc(fr?.part_rs))}
      ${ligne('Logements vacants', 'part des logements', pc(c.vac[i]), pc(fr?.part_vac))}
    </tbody></table>
    ${note}
  </section>`,

  `<section class="bloc">
    <${h}>Emploi et population <span class="discret">recensement ${src.annee}</span></${h}>
    <table class="valeurs"><tbody>
      ${ligne('Population', periode ? `évolution annuelle ${periode}` : '', r?.pop != null ? `${entier(r.pop)} <span class="sous-val">${c.evp[i] != null ? `${c.evp[i]! > 0 ? '+' : c.evp[i]! < 0 ? '−' : ''}${nf2.format(Math.abs(c.evp[i]!))} % par an` : INDISPO}</span>` : INDISPO, fr?.evol_pop_an != null ? `${fr.evol_pop_an > 0 ? '+' : ''}${nf2.format(fr.evol_pop_an)} % par an` : undefined)}
      ${ligne('Taux de chômage', '15-64 ans, au sens du recensement', pc(c.cho[i]) + position(ctx, 'cho', i), pc(fr?.chomage))}
      ${ligne('Emplois dans la commune', periode ? `évolution ${periode}` : '', r?.emp != null ? `${entier(r.emp)} <span class="sous-val">${pc(c.eve[i], true)}</span>` : INDISPO, fr ? pc(fr.evol_emplois, true) : undefined)}
      ${ligne('Concentration d’emploi', 'emplois pour 100 actifs occupés résidents', c.ice[i] != null ? nf1.format(c.ice[i]!) : INDISPO, fr?.concentration != null ? nf1.format(fr.concentration) : undefined)}
      ${r?.ici != null ? ligne('Actifs travaillant dans la commune', 'parmi les actifs occupés qui y résident', pc(r.ici), pc(fr?.part_travail_ici)) : ''}
    </tbody></table>
    ${sect ? `<p class="note">Emplois par secteur : ${sect.map((v: number | null, k: number) => `${SECTEURS[k].toLowerCase()} ${pc(v)}`).join(' · ')}.</p>` : ''}
    ${fixe(ctx, `<p class="note">Chômage déclaré au recensement, différent du taux de chômage au sens du BIT.</p>`)}
  </section>`];
}

/** Équipements de la BPE, dans l'ordre de meta.sources.bpe.equipements : libellé, féminin. */
const EQUIP: Record<string, [string, boolean]> = {
  medecin: ['Médecin généraliste', false], pharmacie: ['Pharmacie', true], supermarche: ['Supermarché ou hypermarché', false],
  boulangerie: ['Boulangerie', true], ecole: ['École maternelle ou élémentaire', true], college: ['Collège', false],
  lycee: ['Lycée', false], poste: ['Bureau, agence ou relais de poste', false], urgences: ['Service d’urgences', false],
};
const RADON = ['', 'faible', 'faible, mais des facteurs géologiques peuvent faciliter sa remontée', 'significatif'];
const dateLongue = (d: string) => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const jours = (v: number | null | undefined) => (v == null ? INDISPO : `${entier(v)} jour${v >= 2 ? 's' : ''}`);
/** Gares hors des horaires publiés : Corse, outre-mer ; Île-de-France si les horaires du RER et du Transilien manquent. */
export function raisonSansGare(dep: string, avecIdf = true): string | null {
  if (dep.startsWith('97')) return 'pas de réseau ferré SNCF outre-mer';
  if (dep === '2A' || dep === '2B') return 'les Chemins de fer de la Corse ne figurent pas dans les horaires SNCF publiés';
  if (!avecIdf && ['75', '77', '78', '91', '92', '93', '94', '95'].includes(dep)) return 'horaires du RER et du Transilien indisponibles';
  return null;
}
/** Lignes du RER et du Transilien d'une gare (« ABD », « HK ») : « RER A, B, D », « Transilien H, K ». */
export function lignesGare(l: string | undefined): string {
  if (!l) return '';
  const rer = [...l].filter((x) => x <= 'E'), tr = [...l].filter((x) => x > 'E');
  return [rer.length ? `RER ${rer.join(', ')}` : '', tr.length ? `Transilien ${tr.join(', ')}` : ''].filter(Boolean).join(' · ');
}

/** Services du quotidien, risques et climat, mobilité. */
function blocCadre(i: number, det: DetailCommune | null, ctx: ContexteFiche, h: NiveauTitre, vie: Vie): [string, string, string] {
  const { c, meta } = ctx;
  const s = meta.sources;
  if (!c.apl || !s.bpe) return ['', '', ''];
  const fr = meta.services_france;
  const ligne = (lib: string, sous: string, v: string) => `<tr><th>${lib}${sous ? ` <span class="sous-val">${sous}</span>` : ''}</th><td>${v}</td></tr>`;
  const apl = c.apl[i];
  const eq = det?.eq;
  const equip = (s.bpe.equipements as string[]).map((k, n) => {
    const [lib, fem] = EQUIP[k] ?? [k, false];
    const nb = eq?.[2 * n], d = eq?.[2 * n + 1];
    const v = nb == null ? INDISPO : nb > 0 ? entier(nb) : `aucun${fem ? 'e' : ''}${d != null ? ` <span class="sous-val">${fem ? 'la' : 'le'} plus proche à ${nf1.format(d)} km</span>` : ''}`;
    return `<tr><th>${lib}</th><td>${v}</td></tr>`;
  }).join('');
  const cn = det?.cn;
  const nCat = c.cat[i];
  const ch = det?.ch;
  const ga = det?.ga;
  const sansGare = raisonSansGare(c.dep[i], !!s.gares_idf);
  const lg = lignesGare(ga?.[3]);
  const tr = det?.rp?.tr;
  const trF = meta.recensement_france?.transports;
  const fourchette = ch?.[3] != null && ch?.[4] != null ? `fourchette ${entier(ch[3])} à ${entier(ch[4])}` : '';
  return [
  `<section class="bloc">
    <${h}>Services du quotidien <span class="discret">équipements ${s.bpe.annee}, à vol d’oiseau depuis le centre de la commune</span></${h}>
    <table class="valeurs"><tbody>
      ${ligne('Accès aux médecins généralistes', `consultations accessibles par habitant et par an (APL ${s.apl?.annee ?? ''})`, apl != null ? `${nf1.format(apl)}${apl < (s.apl?.seuil_sous_dense ?? 2.5) ? ' <span class="sous-val">zone sous-dense</span>' : ''}${fr?.apl != null ? ` <span class="sous-val">France : ${nf1.format(fr.apl)}</span>` : ''}${position(ctx, 'apl', i)}` : INDISPO)}
      ${ligne('Fibre optique', `locaux raccordables, ${esc(s.fibre?.trimestre ?? '')}`, `${pc(c.fib[i])}${fr?.fibre != null ? ` <span class="sous-val">France : ${pc(fr.fibre)}</span>` : ''}`)}
      ${equip}
    </tbody></table>
    ${fixe(ctx, `<p class="note">Nombre dans la commune ; à défaut, distance au plus proche. Sous ${nf1.format(s.apl?.seuil_sous_dense ?? 2.5)} consultations par an et par habitant : zone sous-dense (DREES).</p>`)}
  </section>`,

  `<section class="bloc">
    <${h}>Risques et climat</${h}>
    <table class="valeurs"><tbody>
      ${ligne('Arrêtés de catastrophe naturelle', `depuis ${s.catnat?.premier ?? 1982}${cn?.[4] ? `, dernier en ${cn[4]}` : ''}`, nCat != null ? `${entier(nCat)}${cn && nCat > 0 ? ` <span class="sous-val">${([[cn[0], 'inondation'], [cn[1], 'sécheresse (argiles)'], [cn[2], 'mouvement de terrain'], [cn[3], 'autre']] as [number, string][]).filter(([n]) => n > 0).map(([n, l]) => `${entier(n)} ${n >= 2 && l !== 'sécheresse (argiles)' ? l.replace(/^(\S+)/, '$1s') : l}`).join(', ')}</span>` : ''}${position(ctx, 'cat', i)}` : INDISPO)}
      ${ligne('Potentiel radon', 'gaz radioactif naturel issu du sous-sol', c.rad[i] != null ? `Catégorie ${c.rad[i]} <span class="sous-val">${RADON[c.rad[i]!]}</span>` : INDISPO)}
      ${ligne('Jours très chauds par an', `vers 2050${fourchette ? ` (${fourchette})` : ''}`, ch?.[2] != null ? `${jours(ch[2])} <span class="sous-val">${jours(ch[0])} en 1976-2005, ${jours(ch[5])} vers 2100</span>${position(ctx, 'jtc', i)}` : INDISPO)}
      ${vie.risques}
    </tbody></table>
    ${fixe(ctx, `<p class="note">Un arrêté reconnaît un événement indemnisé, pas le risque actuel. Jours très chauds : projections Météo-France, au moins 35 °C dans l’Hexagone.</p>`)}
  </section>`,

  `<section class="bloc">
    <${h}>Mobilité</${h}>
    <table class="valeurs"><tbody>
      ${ligne('Gare desservie la plus proche', ga ? `${entier(ga[2])} train${ga[2] >= 2 ? 's' : ''} par jour, un mardi type` : '', ga ? `${esc(ga[0])} <span class="sous-val">à ${nf1.format(ga[1])} km${lg ? `, ${lg}` : ''}</span>${position(ctx, 'gar', i)}` : `${INDISPO}${sansGare ? `<span class="sous-val">${sansGare}</span>` : ''}`)}
      ${ligne('Travail en voiture', `mode principal des actifs, recensement ${s.recensement?.annee ?? ''}`, `${pc(tr?.[4])}${trF ? ` <span class="sous-val">France : ${pc(trF[4])}</span>` : ''}`)}
      ${ligne('Travail en transports en commun', '', `${pc(c.tc[i])}${trF ? ` <span class="sous-val">France : ${pc(trF[5])}</span>` : ''}`)}
      ${ligne('Travail à vélo ou à pied', '', `${tr?.[1] != null && tr?.[2] != null ? pc(tr[1] + tr[2]) : INDISPO}${trF?.[1] != null && trF?.[2] != null ? ` <span class="sous-val">France : ${pc(trF[1] + trF[2])}</span>` : ''}`)}
      ${vie.mobilite}
    </tbody></table>
    ${fixe(ctx, `<p class="note">Trains qui s’arrêtent en gare, dans les deux sens, horaires SNCF${s.gares?.jour ? ` du mardi ${dateLongue(s.gares.jour)}` : ''}${s.gares_idf?.mardis?.length ? ` et, pour le RER et le Transilien, d’Île-de-France Mobilités (médiane des mardis du ${dateLongue(s.gares_idf.mardis[0])} au ${dateLongue(s.gares_idf.mardis.at(-1))})` : ''}.</p>`)}
  </section>`];
}

/** Lignes et sections du cadre de vie (groupe « vie ») : courtes, car répétées dans 35 000 pages. */
interface Vie { cadre: string[]; risques: string; mobilite: string; logement: string; emploi: string }
const SOUS = (t: string) => (t ? ` <span class="sous-val">${t}</span>` : '');
const unite = (v: number | null | undefined, u: string, f = nf1) => (v == null ? INDISPO : `${f.format(v)} ${u}`);
function blocVie(i: number, det: DetailCommune | null, ctx: ContexteFiche, h: NiveauTitre): Vie {
  const { c, meta } = ctx;
  const s = meta.sources, cv = det?.cv, fr = meta.vie_france;
  const vide: Vie = { cadre: [], risques: '', mobilite: '', logement: '', emploi: '' };
  if (!cv || !fr || !s.delinquance) return vide;
  const tr = (lib: string, sous: string, v: string) => `<tr><th>${lib}${SOUS(sous)}</th><td>${v}</td></tr>`;
  const pop = c.pop[i];
  const parMille = (n: number | null) => (n != null && pop ? (n / pop) * 1000 : null);
  const frs = (v: number | null | undefined, u: string) => (v == null ? '' : `France : ${nf1.format(v)} ${u}`);
  const mille = (v: number | null, f: number | null) => [v != null ? `${nf1.format(v)} pour 1 000 hab.` : '', f != null ? `France : ${nf1.format(f)}` : ''].filter(Boolean).join(' ; ');
  // Air : pollution de fond, repères de l'OMS.
  const air = (v: number | null | undefined, k: 'pf' | 'no2', oms: number) =>
    v == null ? INDISPO : `${nf1.format(v)} µg/m³${SOUS(`${frs(fr[k], 'µg/m³')} ; repère OMS : ${oms}`)}`;
  const conf = (v: number | null | undefined, f: number | null) => (v == null ? INDISPO : `${nf1.format(v)} %${SOUS(frs(f, '%'))}`);
  const px = cv.px;
  const prix = px?.[0] == null ? INDISPO
    : `${nf2.format(px[0] + (px[1] ?? 0))} €/m³${SOUS(px[1] != null ? `eau potable ${nf2.format(px[0])} + assainissement collectif ${nf2.format(px[1])}` : 'eau potable seule, assainissement collectif indisponible')}`;
  const sAir = `<section class="bloc">
    <${h}>Air et eau du robinet</${h}>
    <table class="valeurs"><tbody>
      ${tr('Particules fines PM2,5', `moyenne ${s.air?.annee ?? ''}`, air(cv.air?.[0], 'pf', 5))}
      ${tr('Dioxyde d’azote', `moyenne ${s.air?.annee ?? ''}`, air(cv.air?.[1], 'no2', 10))}
      ${tr('Eau conforme : bactériologie', `prélèvements ${s.eau?.annee ?? ''}`, conf(cv.eau?.[0], fr.eaub))}
      ${tr('Eau conforme : physico-chimie', '', conf(cv.eau?.[1], fr.eau))}
      ${tr('Prix de l’eau', `TTC, base 120 m³ par an${s.prix_eau?.annee ? `, au 1er janvier ${s.prix_eau.annee + 1}` : ''}`, prix)}
    </tbody></table>
    ${fixe(ctx, `<p class="note">Air : pollution de fond modélisée (Hexagone), hors abords des grands axes. Prix : moyenne des services de la commune.</p>`)}
  </section>`;
  const ind = s.delinquance.indicateurs as [string, string][];
  const delits = ind.map(([k, lib], n) => {
    const v = cv.de?.[n];
    const val = v === 'nd' ? `non diffusé${SOUS('peu de faits, secret statistique')}` : v == null ? INDISPO : `${nf1.format(v)} ‰${SOUS(frs(fr.delits[n], '‰'))}`;
    return tr(lib, k === 'cam' ? 'pour 1 000 logements' : 'pour 1 000 habitants', val);
  }).join('');
  const sDelits = `<section class="bloc">
    <${h}>Délinquance enregistrée <span class="discret">${s.delinquance.annee}</span></${h}>
    <table class="valeurs"><tbody>${delits}</tbody></table>
    ${fixe(ctx, `<p class="note">Faits constatés par la police et la gendarmerie, au lieu de commission : une hausse peut venir de plaintes plus nombreuses.</p>`)}
  </section>`;
  const tm = cv.tm, gel = cv.gel;
  const risques = (tm?.[0] != null ? tr('Température moyenne', 'climat 1976-2005', `${unite(tm[0], '°C')}${SOUS(tm[1] != null ? `${nf1.format(tm[1])} °C vers 2050` : '')}`) : '')
    + (gel?.[0] != null ? tr('Jours de gel par an', 'climat 1976-2005', `${jours(gel[0])}${SOUS(gel[1] != null ? `${jours(gel[1])} vers 2050` : '')}`) : '');
  const [pdc, km] = cv.bo;
  const mobilite = tr('Bornes de recharge', 'points de charge publics', pdc ? entier(pdc) : km == null ? INDISPO : pdc === 0 ? `aucune${SOUS(`la plus proche à ${nf1.format(km)} km`)}` : `la plus proche à ${nf1.format(km)} km`);
  const dpe = cv.dpe, min = s.dpe?.min ?? 30;
  const lo = cv.lo, rlo = parMille(lo);
  const logement = `<section class="bloc">
    <${h}>Énergie et construction</${h}>
    <table class="valeurs"><tbody>
      ${tr('Logements classés F ou G', dpe ? `${entier(dpe[0])} DPE depuis juillet 2021` : 'DPE depuis juillet 2021', dpe && dpe[0] >= min && dpe[1] != null ? `${unite(dpe[1], '%')}${SOUS(frs(fr.dpe, '%'))}` : `${INDISPO}${dpe ? SOUS(`moins de ${min} diagnostics`) : ''}`)}
      ${tr('Logements commencés par an', s.construction ? `moyenne ${s.construction.debut}-${s.construction.fin}` : '', lo == null ? INDISPO : `${entier(lo)}${SOUS(mille(rlo, fr.con))}`)}
    </tbody></table>
  </section>`;
  const cr = cv.cr, rcr = parMille(cr);
  const emploi = `<section class="bloc">
    <${h}>Créations d’entreprises <span class="discret">${s.creations?.annee ?? ''}, micro-entreprises comprises</span></${h}>
    <table class="valeurs"><tbody>
      ${tr('Entreprises créées', '', cr == null ? INDISPO : `${entier(cr)}${SOUS(mille(rcr, fr.cre))}`)}
    </tbody></table>
  </section>`;
  return { cadre: [sAir, sDelits], risques, mobilite, logement, emploi };
}

/** Contenu HTML de la fiche d'une commune dans le tiroir de la carte. */
export function renduFiche(i: number, det: DetailCommune | null, ctx: ContexteFiche, extras: [id: string, lib: string, html: string][] = []): string {
  const { c, dep } = preparer(i, det, ctx);
  const suivi = lieu(c.code[i]);
  // Suivre, comparer, partager : en tête, visibles dès l'ouverture (le tiroir mobile s'ouvre à mi-hauteur).
  return `
  <header class="fiche-tete">
    <p class="surtitre">${esc(dep?.nom ?? c.dep[i])} · ${c.pop[i] != null ? `${entier(c.pop[i])} habitants` : 'population indisponible'}</p>
    <h2 id="tiroir-titre" tabindex="-1">${esc(c.nom[i])}</h2>
  </header>
  <div class="actions">
    <button type="button" class="bouton ${suivi ? 'actif' : ''}" data-action="suivre" aria-pressed="${!!suivi}" title="${suivi ? 'Ne plus suivre cette commune' : 'Ajouter à Mes lieux'}">${suivi ? '★ Suivie' : '☆ Suivre'}</button>
    <button type="button" class="bouton" data-action="comparer">Comparer avec…</button>
    ${menuPartage('fiche-partage-statut')}
  </div>
  ${suivi ? `<div class="puces roles" role="group" aria-label="Votre lien avec ${esc(c.nom[i])}">${ROLES.map(([k, lib]) => `<button type="button" class="puce" data-action="role" data-role="${k}" aria-pressed="${suivi.role === k}">${lib}</button>`).join('')}</div>
    <p class="note">${suivi.role === 'habite' ? 'Votre commune : toute la carte est comparée à elle.' : 'Dans Mes lieux, avec les changements repérés dans ses données.'}</p>` : ''}
  ${syntheseFiche(i, det, ctx)}

  <div class="onglets" role="tablist" aria-label="Thèmes de la fiche">${[...THEMES, ...extras].map(([id, lib]) => `<button type="button" role="tab" id="onglet-${id}" data-theme="${id}" aria-controls="theme-${id}">${lib}</button>`).join('')}</div>
  ${sectionsFiche(i, det, ctx)}${extras.map(([id, , html]) => `<div class="theme" id="theme-${id}" data-theme="${id}">${html}</div>`).join('')}
  <p class="note code">Code Insee ${c.code[i]} · <a href="${racine()}${cheminCommune(c.nom[i], c.code[i])}">page de la commune</a>${ctx.meta.genere_le ? ` · données vérifiées le ${dateLongue(ctx.meta.genere_le)} (<a href="${racine()}calendrier/">calendrier</a>)` : ''}</p>`;
}
