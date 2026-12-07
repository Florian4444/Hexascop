// Info-bulle au survol (ou à l'appui sur écran tactile).
import type { Detail } from './calc';
import type { F, Niveau } from './map';
import { agregats, encodage, grille, INDICATEURS_IRIS } from './vue-carte';
import type { ProprietesIris } from './data';
import { surfaceHex } from './hexagones';
import { couleurEcart } from './scale';
import { toHex } from './oklch';
import { euros, eurosSigne, eurM2, entier } from './format';
import { etat, colonnesPretes, detailCommune, detailDepartement, esc, nomDep, HORS_DVF, raisonHorsDvf } from './etat';
import { INDICATEURS } from './indicateurs';
import { $, mobile } from './dom';
import { centileCourant, classes, valeurs, valeurs2, selectionActive, estompee, classeChoisie, classeUnite } from './filtres';
import { marquerClasse } from './legende';
import { rangAnnee, type Indicateur } from './indicateurs';

/** Nom court de l'indicateur, avec l'année du curseur temporel s'il y en a une. */
const court = (ind: Indicateur) => `${ind.court}${ind.id === 'achat' && rangAnnee() >= 0 ? ` en ${etat.annee}` : ''}`;

const NIV = ['bas', 'moyen', 'élevé'];
/** Carte bivariée : les deux valeurs et leur case de la grille. */
function blocBiv(ind: Indicateur, ind2: Indicateur, rgb: [number, number, number], k: number, v: number | null, v2: number | null): string {
  return `<div class="ecart biv-info"><span class="pastille" style="background:${toHex(rgb)}"></span>${k < 0 ? 'Croisement non calculable (donnée indisponible)'
    : `${esc(court(ind))} ${NIV[Math.floor(k / 3)]}, ${esc(ind2.court.toLowerCase())} ${NIV[k % 3]}`}</div>
    <dl><dt>${esc(court(ind))}</dt><dd>${ind.fmt(v)}</dd><dt>${esc(ind2.court)}</dt><dd>${ind2.fmt(v2)}</dd></dl>`;
}

// ——— Info-bulle ———
function placer(el: HTMLElement, x: number, y: number) {
  el.hidden = false;
  if (mobile()) return;
  const w = el.offsetWidth, h = el.offsetHeight;
  el.style.left = `${Math.min(x, window.innerWidth - w - 30)}px`;
  el.style.top = `${Math.min(y, window.innerHeight - h - 30)}px`;
}

/** Sur grand écran, une fiche commune ouverte à droite suffit : le survol de la carte n'affiche plus d'info-bulle. */
const ficheOuverte = () => !mobile() && document.body.classList.contains('tiroir-ouvert') && $('tiroir').classList.contains('tiroir-fiche');

export function afficherInfobulle(f: F | null, x: number, y: number, niveau: Niveau) {
  const el = $('infobulle');
  if (!f || !f.properties.u || !colonnesPretes() || ficheOuverte()) { el.hidden = true; marquerClasse(null); return; }
  const u = f.properties.u;
  if (niveau === 'region' || niveau === 'epci' || niveau === 'hexagone') {
    // Région, intercommunalité : moyenne des communes (des départements pour une région) pondérée par la population.
    const a = agregats[niveau].get(u.code);
    if (!a) { el.hidden = true; return; }
    const ind = INDICATEURS[etat.indicateur];
    const en2d = etat.indicateur !== 'rav';
    const ind2 = encodage().ind2;
    const k = classeUnite(a.rav, a.v, a.v2);
    el.innerHTML = `<h3>${esc(u.nom)}</h3>
      <p class="sous">${niveau === 'region' ? 'Région' : niveau === 'hexagone' ? `Hexagone d’environ ${entier(surfaceHex(grille?.km ?? 0))} km²` : a.n > 1 ? 'Intercommunalité' : 'Commune sans intercommunalité'} · ${entier(a.n)} ${niveau === 'region' ? `département${a.n > 1 ? 's' : ''}` : `commune${a.n > 1 ? 's' : ''}`} · ${entier(a.pop)} hab.</p>
      ${ind2 ? blocBiv(ind, ind2, u.rgb, k, en2d ? a.v : a.rav, a.v2) : en2d ? `<div class="grand${ind.categoriel ? ' texte' : ''}">${esc(ind.fmt(a.v))}</div><div class="ecart"><span class="pastille" style="background:${toHex(u.rgb)}"></span>${esc(court(ind))}</div>`
        : `<div class="grand">${a.rav == null ? 'Donnée indisponible' : euros(a.rav)}</div>
           <div class="ecart"><span class="pastille" style="background:${toHex(couleurEcart(u.ecart))}"></span>${u.ecart == null ? 'Écart non calculable' : `${eurosSigne(u.ecart)} par mois par rapport à ${etat.chezMoi ? 'chez moi' : 'la référence'}`}</div>`}
      ${en2d && !(ind2?.id === 'rav') ? `<dl><dt>Reste à vivre</dt><dd>${euros(a.rav)}</dd></dl>` : ''}
      <p class="sous" style="margin:8px 0 0">${ind.categoriel ? 'Famille la plus répandue (en nombre de communes)' : `Moyenne ${niveau === 'region' ? 'des départements' : niveau === 'hexagone' ? 'des communes dont le centre est dans l’hexagone,' : 'des communes'} pondérée par la population`} · cliquez pour zoomer.</p>
      ${u.estompe ? `<p class="sous estompe-note">${classeChoisie != null ? 'Hors de la classe choisie, ou aucune commune retenue' : 'Aucune commune ne répond à vos critères'}</p>` : ''}`;
    marquerClasse(k);
    placer(el, x, y);
    return;
  }
  if (niveau === 'iris') {
    // Quartier IRIS : valeur du quartier, rappel de celle de la commune.
    const p = f.properties as unknown as ProprietesIris;
    const ind = INDICATEURS[etat.indicateur];
    const k = INDICATEURS_IRIS[etat.indicateur];
    const v = k != null ? p.v[k] ?? null : null;
    const i = etat.idx.get(p.m);
    const s = etat.meta.sources.iris;
    el.innerHTML = `<h3>${esc(p.n || p.code)}</h3>
      <p class="sous">Quartier IRIS de ${esc(i != null ? etat.communes!.nom[i] : p.m)}${p.v[5] != null ? ` · ${entier(p.v[5])} hab.` : ''}</p>
      <div class="grand">${v == null ? 'Donnée indisponible' : esc(ind.fmt(v))}</div>
      <div class="ecart"><span class="pastille" style="background:${toHex(u.rgb)}"></span>${esc(court(ind))}</div>
      ${i != null ? `<p class="sous">Ensemble de la commune : ${esc(ind.fmt(ind.commune(i)))}</p>` : ''}
      <p class="sous" style="margin:8px 0 0">${k === 0 ? `Filosofi ${s?.filosofi ?? ''}${v == null ? ', non diffusé pour les quartiers peu peuplés' : ''}` : `Recensement ${s?.recensement ?? ''}`} · cliquez pour la fiche de la commune.</p>`;
    marquerClasse(null);
    placer(el, x, y);
    return;
  }
  let d: Detail | null = null;
  let sous = '';
  let val2d: number | null = null;
  let codeDep = '';
  let position = '';
  let classe = -1;
  let val2: number | null = null;
  const ind = INDICATEURS[etat.indicateur];
  const ind2 = encodage().ind2;
  if (niveau === 'departement') {
    d = detailDepartement(u.code);
    codeDep = u.code;
    val2d = ind.departement(u.code);
    val2 = ind2?.departement(u.code) ?? null;
    sous = `Département ${u.code} · ${ind.categoriel ? 'famille la plus répandue (en nombre de communes)' : 'moyenne des communes pondérée par la population'} · cliquez pour zoomer`;
    classe = classeUnite(u.rav, val2d, val2);
  } else if (etat.communes) {
    const c = etat.communes;
    const i = etat.idx.get(u.code)!;
    d = detailCommune(i);
    codeDep = c.dep[i];
    val2d = ind.commune(i);
    val2 = ind2 && i < valeurs2.length && !Number.isNaN(valeurs2[i]) ? valeurs2[i] : null;
    sous = `${esc(nomDep(c.dep[i]))} · ${c.pop[i] != null ? `${entier(c.pop[i])} hab.` : 'population indisponible'}`;
    classe = classes[i] ?? -1;
    // Position nationale de la commune pour l'indicateur affiché, et valeur de son département.
    // (Temps de trajet : pas de position nationale, la valeur ne concerne que le voisinage du lieu de travail.)
    const p = !ind.categoriel && etat.indicateur !== 'trajet' && i < valeurs.length && !Number.isNaN(valeurs[i]) ? centileCourant(valeurs[i]) : null;
    const vDep = ind.departement(c.dep[i]);
    position = `${p != null ? `<p class="position"><span class="pos" style="--p:${Math.round(p)}%">${esc(court(ind))} : au-dessus de ${Math.round(p)} % des communes</span></p>` : ''}
      ${vDep != null ? `<p class="sous">${ind.categoriel ? 'Famille la plus répandue du département' : 'Moyenne du département'} : ${etat.indicateur === 'rav' ? euros(vDep) : esc(ind.fmt(vDep))}</p>` : ''}
      ${selectionActive() && estompee(i) ? `<p class="sous estompe-note">${classeChoisie != null && classes[i] !== classeChoisie ? 'Hors de la classe choisie dans la légende' : 'Ne répond pas à vos critères de recherche'}</p>` : ''}`;
  }
  if (!d) return;
  const frag = u.fragile ?? 0;
  const badge = niveau === 'commune' && frag
    ? `<span class="badge ${frag & 5 ? 'fort' : ''}">Estimation de loyer fragile${frag & 5 ? '' : ' (peu d’annonces)'}</span>` : '';
  const en2d = etat.indicateur !== 'rav';
  const tete = ind2 ? `<div class="grand">${en2d ? ind.fmt(val2d) : d.rav == null ? 'Donnée indisponible' : euros(d.rav)}</div>${blocBiv(ind, ind2, u.rgb, classe, en2d ? val2d : d.rav, val2)}`
    : en2d
    ? `<div class="grand${ind.categoriel ? ' texte' : ''}">${esc(ind.fmt(val2d))}</div><div class="ecart"><span class="pastille" style="background:${toHex(u.rgb)}"></span>${esc(court(ind))}${etat.indicateur === 'salaire' && niveau === 'commune' && etat.communes && etat.communes.sal[etat.idx.get(u.code)!] == null && val2d != null ? ' (moyenne de l’intercommunalité)' : ''}</div>`
    : `<div class="grand">${d.rav == null ? 'Donnée indisponible' : euros(d.rav)}</div>
       <div class="ecart"><span class="pastille" style="background:${toHex(couleurEcart(u.ecart))}"></span>${u.ecart == null ? (d.trajet === null && etat.travail ? `À plus de ${etat.trajets?.limite ?? 60} min de ${esc(etat.travail.nom)} (lieu de travail) : trajet non calculé` : d.manque.includes('aides') ? `Aides au logement non estimées : ${esc(d.aidesRaison ?? 'donnée indisponible')}` : 'Écart non calculable') : `${eurosSigne(u.ecart)} par mois par rapport à ${etat.chezMoi ? 'chez moi' : 'la référence'}`}</div>`;
  el.innerHTML = `<h3>${esc(u.nom)}</h3><p class="sous">${sous}</p>
    ${tete}
    ${position}
    ${en2d && ind.dvf && val2d == null && HORS_DVF.has(codeDep) ? `<p class="sous" style="margin:6px 0 0">${raisonHorsDvf(codeDep)}</p>` : ''}
    <dl>
      ${en2d && ind2?.id !== 'rav' ? `<dt>Reste à vivre</dt><dd>${euros(d.rav)}</dd>` : ''}
      ${etat.params.salaireMode === 'local' ? `<dt>Salaire moyen${d.salaireSource === 'departement' ? ' (département)' : d.salaireSource === 'epci' ? ' (intercommunalité)' : ''}</dt><dd>${euros(d.salaire)}</dd>` : ''}
      ${etat.params.impot ? `<dt>Impôt sur le revenu</dt><dd>${euros(d.impot)}</dd>` : ''}
      ${etat.params.aides && d.aides !== 0 ? `<dt>Aides au logement</dt><dd>${d.aides == null ? 'non estimées' : eurosSigne(d.aides)}</dd>` : ''}
      <dt>Loyer ${d.indicateur === 'mai' ? 'maison' : d.indicateur === 'app12' ? 'T1-T2' : 'T3 et +'}</dt><dd>${d.loyer == null ? 'donnée indisponible' : `${euros(d.loyer)} <span style="color:var(--encre-3)">(${eurM2(d.loyerM2)})</span>`}</dd>
      <dt>Carburant${d.kmMois ? ` (${d.carbuLibelle})` : ''}</dt><dd>${d.trajet === null ? `trajet de plus de ${etat.trajets?.limite ?? 60} min` : euros(d.carbu)}</dd>
      <dt>Dépenses courantes</dt><dd>${euros(d.panier)}</dd>
    </dl>${badge}
    ${niveau === 'commune' ? `<p class="sous" style="margin:8px 0 0">Cliquez pour ouvrir la fiche.</p>` : ''}`;
  marquerClasse(classe);
  placer(el, x, y);
}
