// Comparateur côte à côte de deux à quatre communes, sur la même échelle ; la première sert de référence.
import { etat, detailCommune, ecartRef, esc, nomDep } from './etat';
import { cascade, domaineCascade } from './fiche';
import { couleurEcart } from './scale';
import { toHex } from './oklch';
import { euros, eurosSigne, eurM2, entier, pct, INDISPO } from './format';
import { csv, nomFichier, texteReglages, NOTES_SOURCES, type Cellule } from './export';
import { nomRegion } from './regions';
import type { DetailCommune } from './data';

export const MAX_COMPARES = 4;
export const LETTRES = ['A', 'B', 'C', 'D'];

const n1 = (v: number) => v.toLocaleString('fr-FR', { maximumFractionDigits: 1 });
type Nature = 'cout' | 'gain' | 'qualitatif';
/** Ligne du tableau : libellé, unité (pour l'export), valeur par commune, format, nature de l'écart. */
interface Ligne { lib: string; u: string; v: (number | null)[]; f: (v: number | null) => string; n: Nature; util?: boolean }

function lignesComparees(liste: number[], det: (DetailCommune | null)[]): Ligne[] {
  const c = etat.communes!;
  const p = etat.params;
  const ds = liste.map((i) => detailCommune(i));
  const prixM2 = (v: number | null) => (v == null ? INDISPO : `${entier(v)} €/m²`);
  const prixVotre = (i: number) => { const m2 = p.logement === 'mai' ? c.pm[i] : c.pa[i]; return m2 == null ? null : Math.round((m2 * p.surface) / 1000) * 1000; };
  const col = <T,>(k: keyof typeof c) => liste.map((i) => ((c[k] as unknown as (T | null)[] | undefined)?.[i] ?? null));
  const L = (lib: string, u: string, v: (number | null)[], f: Ligne['f'], n: Nature, util = false): Ligne => ({ lib, u, v, f, n, util });
  return [
    ...(p.salaireMode === 'local' ? [L('Salaire moyen local', '€/mois', ds.map((d) => d.salaire), euros, 'gain')] : []),
    ...(p.impot ? [L('Impôt sur le revenu estimé', '€/mois', ds.map((d) => d.impot), euros, 'cout')] : []),
    L('Loyer estimé', '€/mois', ds.map((d) => d.loyer), euros, 'cout'),
    L('Loyer au m²', '€/m²', ds.map((d) => d.loyerM2), (v) => eurM2(v), 'cout'),
    ...(p.aides ? [L('Aides au logement estimées', '€/mois', ds.map((d) => d.aides), euros, 'gain')] : []),
    ...(etat.travail ? [L(`Trajet vers ${etat.travail.nom} (voiture)`, 'min', ds.map((d) => d.trajet?.min ?? null),
      (v) => (v == null ? `plus de ${etat.trajets?.limite ?? 60} min` : `${entier(v)} min`), 'cout')] : []),
    L('Carburant', '€/mois', ds.map((d) => d.carbu), euros, 'cout'),
    L('Dépenses courantes', '€/mois', ds.map((d) => d.panier), euros, 'cout'),
    L('Reste à vivre', '€/mois', ds.map((d) => d.rav), euros, 'gain', true),
    L('Prix de vente appartements', '€/m²', col('pa'), prixM2, 'cout'),
    L('Prix de vente maisons', '€/m²', col('pm'), prixM2, 'cout'),
    L(`Prix d’${p.logement === 'mai' ? 'une maison' : 'un appartement'} de ${p.surface} m²`, '€', liste.map(prixVotre), euros, 'cout'),
    L('Niveau de vie médian (an)', '€/an', col('rev'), euros, 'gain'),
    ...(p.salaireMode === 'local' ? [] : [L('Salaire net moyen local', '€/mois', col('sal'), euros, 'gain')]),
    L('Taux de chômage', '%', col('cho'), (v) => (v == null ? INDISPO : pct(v, 1)), 'cout'),
    L('Accès aux médecins généralistes', 'consultations/an/hab.', col('apl'), (v) => (v == null ? INDISPO : v.toLocaleString('fr-FR', { maximumFractionDigits: 1 })), 'gain'),
    L('Particules fines PM2,5', 'µg/m³', col('pf'), (v) => (v == null ? INDISPO : `${n1(v)} µg/m³`), 'cout'),
    L('Eau conforme (physico-chimie)', '%', col('eau'), (v) => (v == null ? INDISPO : pct(v, 1)), 'gain'),
    L('Prix de l’eau potable', '€/m³', col('pxe'), (v) => (v == null ? INDISPO : `${v.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €/m³`), 'cout'),
    L('Cambriolages de logement', '‰ logements', col('cam'), (v) => (v == null ? INDISPO : `${n1(v)} ‰`), 'cout'),
    L('Violences physiques hors famille', '‰ hab.', col('vio'), (v) => (v == null ? INDISPO : `${n1(v)} ‰`), 'cout'),
    L('Logements classés F ou G (DPE)', '%', col('dpe'), (v) => (v == null ? INDISPO : pct(v, 1)), 'cout'),
    L('Température moyenne (1976-2005)', '°C', col('tmo'), (v) => (v == null ? INDISPO : `${n1(v)} °C`), 'qualitatif'),
    L('Borne de recharge la plus proche', 'km', col('irv'), (v) => (v == null ? INDISPO : v === 0 ? 'dans la commune' : `${n1(v)} km`), 'cout'),
    L('Gare la plus proche', 'km', col('gar'), (v) => (v == null ? INDISPO : `${v.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} km`), 'cout'),
    L('Zonage A/B/C', '', col('zabc'), (v) => (v == null ? INDISPO : etat.meta.sources.zonage_abc?.zones?.[v] ?? INDISPO), 'qualitatif'),
    L('Zone tendue', '', col('zt'), (v) => (v == null ? INDISPO : v ? 'oui' : 'non'), 'qualitatif'),
    L('Encadrement des loyers', '', col('enc'), (v) => (v == null ? INDISPO : ['non', 'oui', 'en partie'][v]), 'qualitatif'),
    L('Taxe foncière, taux total', '%', det.map((d) => d?.tf?.total ?? null), (v) => (v == null ? INDISPO : pct(v, 2)), 'cout'),
  ];
}

/** Écart à la référence (première commune), coloré comme la carte : bleu si favorable, orange sinon. */
function ecart(l: Ligne, k: number): string {
  const va = l.v[0], vb = l.v[k];
  if (va == null || vb == null || l.n === 'qualitatif') return '';
  const dd = vb - va;
  if (Math.abs(dd) < 0.005) return '';
  // Écart de deux taux : en points de pourcentage.
  const txt = l.f === euros ? eurosSigne(dd)
    : l.u === '%' ? `${dd > 0 ? '+' : '−'}${Math.abs(dd).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} pt`
    : `${dd > 0 ? '+' : '−'}${l.f(Math.abs(dd))}`;
  const sens = (dd > 0) === (l.n === 'gain') ? 'plus' : 'moins';
  return `<span class="diff ${sens}">${txt}</span>`;
}

function verdict(liste: number[], ravs: (number | null)[]): string {
  const c = etat.communes!;
  const p = etat.params;
  if (ravs.some((r) => r == null)) return `<p class="phrase">Comparaison incomplète : au moins une commune n’a pas toutes les données.</p>`;
  const r = ravs as number[];
  const qui = p.salaireMode === 'local' ? 'avec le salaire moyen local, il resterait' : 'il vous resterait';
  if (liste.length === 2) {
    const diff = r[1] - r[0];
    if (Math.abs(diff) < 1) return `<p class="phrase">Avec vos paramètres, le reste à vivre est le même dans les deux communes.</p>`;
    return `<p class="phrase">À <strong>${esc(c.nom[liste[1]])}</strong>, ${qui} <strong>${euros(Math.abs(diff))} ${diff > 0 ? 'de plus' : 'de moins'}</strong> par mois qu’à ${esc(c.nom[liste[0]])}, soit ${euros(Math.abs(diff) * 12)} par an.</p>`;
  }
  const ordre = liste.map((i, k) => ({ i, v: r[k] })).sort((a, b) => b.v - a.v);
  const haut = ordre[0], bas = ordre[ordre.length - 1];
  if (haut.v - bas.v < 1) return `<p class="phrase">Avec vos paramètres, le reste à vivre est le même dans ces communes.</p>`;
  return `<p class="phrase">C’est à <strong>${esc(c.nom[haut.i])}</strong> que le reste à vivre est le plus élevé (${euros(haut.v)} par mois) et à <strong>${esc(c.nom[bas.i])}</strong> qu’il est le plus faible : <strong>${euros(haut.v - bas.v)}</strong> d’écart par mois, soit ${euros((haut.v - bas.v) * 12)} par an.</p>`;
}

export function renduComparateur(liste: number[], largeur: number, det: (DetailCommune | null)[] = []): string {
  const c = etat.communes!;
  const p = etat.params;
  const puces = liste.map((i, k) => `<li>
      <span class="cmp-lettre" aria-hidden="true">${LETTRES[k]}</span>
      <span class="cmp-nom">${esc(c.nom[i])}<span class="info">${esc(nomDep(c.dep[i]))}${k === 0 && liste.length > 1 ? ' · référence' : ''}</span></span>
      ${k > 0 ? `<button type="button" class="bouton petit" data-action="reference" data-k="${k}" aria-label="Prendre ${esc(c.nom[i])} comme référence">Référence</button>` : ''}
      <button type="button" class="bouton petit icone" data-action="retirer" data-k="${k}" aria-label="Retirer ${esc(c.nom[i])}">✕</button>
    </li>`).join('');
  const ajout = liste.length < MAX_COMPARES ? `<div class="cmp-champ">
      <label for="cmp-ajout">${liste.length ? 'Ajouter une commune' : 'Choisir une commune'} <span class="discret">(${liste.length} sur ${MAX_COMPARES})</span></label>
      <div class="recherche"><input id="cmp-ajout" type="search" placeholder="Nom de la commune" autocomplete="off" spellcheck="false">
      <ul id="cmp-ajout-liste" class="suggestions" hidden></ul></div>
    </div>` : `<p class="note">Quatre communes au plus : retirez-en une pour en ajouter une autre.</p>`;

  let corps: string;
  if (liste.length >= 2) {
    const ds = liste.map((i) => detailCommune(i));
    const doms = ds.map((d) => domaineCascade(d, etat.reference.rav));
    const dom: [number, number] = [Math.min(...doms.map((d) => d[0])), Math.max(...doms.map((d) => d[1]))];
    const colW = largeur >= 560 ? Math.floor((largeur - 24) / 2) : largeur;
    const colonne = (i: number, d: typeof ds[number], k: number) => `
      <div class="cmp-col">
        <h3><span class="cmp-lettre" aria-hidden="true">${LETTRES[k]}</span> ${esc(c.nom[i])}</h3>
        <p class="surtitre">${esc(nomDep(c.dep[i]))} · ${c.pop[i] != null ? `${entier(c.pop[i])} hab.` : 'population indisponible'}</p>
        <p class="grand">${d.rav == null ? INDISPO : euros(d.rav)}</p>
        ${cascade(d, p, { largeur: colW, domaine: dom, couleurRav: toHex(couleurEcart(ecartRef(d.rav))), ref: null })}
      </div>`;
    const lignes = lignesComparees(liste, det);
    corps = `${verdict(liste, ds.map((d) => d.rav))}
      <div class="cmp-cols">${liste.map((i, k) => colonne(i, ds[k], k)).join('')}</div>
      <div class="defile"><table class="valeurs cmp-table">
        <caption class="visuel-masque">Comparaison de ${liste.map((i) => esc(c.nom[i])).join(', ')} ; écarts par rapport à ${esc(c.nom[liste[0]])}</caption>
        <thead><tr><th scope="col"><span class="visuel-masque">Indicateur</span></th>${liste.map((i, k) => `<th scope="col"><span class="cmp-lettre" aria-hidden="true">${LETTRES[k]}</span> ${esc(c.nom[i])}</th>`).join('')}</tr></thead>
        <tbody>${lignes.map((l) => `<tr class="${l.util ? 'util' : ''}"><th scope="row">${l.lib}</th>${l.v.map((v, k) => `<td>${l.f(v)}${k ? ecart(l, k) : ''}</td>`).join('')}</tr>`).join('')}</tbody>
      </table></div>
      <p class="note">${p.salaireMode === 'local' ? 'Chaque commune avec son salaire net moyen local' : 'Même salaire'}, même logement (${p.logement === 'app' ? 'appartement' : 'maison'} de ${p.surface} m²) et mêmes kilomètres partout. Les cascades partagent la même échelle. Sous chaque valeur, l’écart avec ${esc(c.nom[liste[0]])} (référence) : en bleu lorsqu’il est favorable, en orange sinon, comme sur la carte.</p>
      <div class="actions-export">
        <button type="button" class="bouton petit" data-action="export-csv">Télécharger le tableau (CSV)</button>
        <button type="button" class="bouton petit" data-action="copier-lien">Copier le lien</button>
        <span class="note" role="status" id="cmp-statut"></span>
      </div>`;
  } else {
    corps = `<p class="note">Choisissez au moins deux communes, jusqu’à quatre. La première sert de référence pour les écarts.</p>`;
  }
  return `<header class="fiche-tete"><p class="surtitre">Comparateur</p><h2 id="tiroir-titre" tabindex="-1">${liste.length > 2 ? `${liste.length} communes` : 'Deux communes'}, ${p.salaireMode === 'local' ? 'chacune son salaire' : 'même salaire'}</h2></header>
    ${liste.length ? `<ol class="cmp-liste">${puces}</ol>` : ''}
    ${ajout}
    ${corps}`;
}

/** Tableau du comparateur au format CSV. */
export function csvComparateur(liste: number[], det: (DetailCommune | null)[]): { nom: string; contenu: string } {
  const c = etat.communes!;
  const lignes = lignesComparees(liste, det);
  const t: Cellule[][] = [
    ['Indicateur', 'Unité', ...liste.map((i) => c.nom[i])],
    ['Code commune (Insee)', '', ...liste.map((i) => c.code[i])],
    ['Département', '', ...liste.map((i) => nomDep(c.dep[i]))],
    ['Région', '', ...liste.map((i) => nomRegion(etat.depByCode.get(c.dep[i])?.reg))],
    ['Habitants', '', ...liste.map((i) => c.pop[i])],
    ...lignes.map((l) => [l.lib, l.u, ...l.v.map((v) => (l.n === 'qualitatif' ? (v == null ? null : l.f(v)) : v))]),
  ];
  return {
    nom: `hexascop-comparaison-${liste.map((i) => nomFichier(c.nom[i])).join('-')}.csv`,
    contenu: csv(t, [texteReglages(etat.params), ...NOTES_SOURCES, `Généré depuis Hexascop le ${new Date().toLocaleDateString('fr-FR')} : ${location.href}`]),
  };
}
