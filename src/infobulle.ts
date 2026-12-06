// Info-bulle au survol (ou à l'appui sur écran tactile).
import type { Detail } from './calc';
import type { F, Niveau } from './map';
import { agregats } from './vue-carte';
import { couleurEcart } from './scale';
import { toHex } from './oklch';
import { euros, eurosSigne, eurM2, entier } from './format';
import { etat, colonnesPretes, detailCommune, detailDepartement, esc, nomDep, HORS_DVF, raisonHorsDvf } from './etat';
import { INDICATEURS } from './indicateurs';
import { $, mobile } from './dom';
import { centileCourant, classes, valeurs, selectionActive, estompee, classeChoisie } from './filtres';
import { marquerClasse } from './legende';
import { classeEcart, classeSeq } from './scale';
import { bornesIndicateur } from './indicateurs';

// ——— Info-bulle ———
function placer(el: HTMLElement, x: number, y: number) {
  el.hidden = false;
  if (mobile()) return;
  const w = el.offsetWidth, h = el.offsetHeight;
  el.style.left = `${Math.min(x, window.innerWidth - w - 30)}px`;
  el.style.top = `${Math.min(y, window.innerHeight - h - 30)}px`;
}

export function afficherInfobulle(f: F | null, x: number, y: number, niveau: Niveau) {
  const el = $('infobulle');
  if (!f || !f.properties.u || !colonnesPretes()) { el.hidden = true; marquerClasse(null); return; }
  const u = f.properties.u;
  if (niveau === 'region' || niveau === 'epci') {
    // Région, intercommunalité : moyenne des communes (des départements pour une région) pondérée par la population.
    const a = agregats[niveau].get(u.code);
    if (!a) { el.hidden = true; return; }
    const ind = INDICATEURS[etat.indicateur];
    const en2d = etat.indicateur !== 'rav';
    el.innerHTML = `<h3>${esc(u.nom)}</h3>
      <p class="sous">${niveau === 'region' ? 'Région' : a.n > 1 ? 'Intercommunalité' : 'Commune sans intercommunalité'} · ${entier(a.n)} ${niveau === 'region' ? `département${a.n > 1 ? 's' : ''}` : `commune${a.n > 1 ? 's' : ''}`} · ${entier(a.pop)} hab.</p>
      ${en2d ? `<div class="grand">${ind.fmt(a.v)}</div><div class="ecart"><span class="pastille" style="background:${toHex(u.rgb)}"></span>${esc(ind.court)}</div>`
        : `<div class="grand">${a.rav == null ? 'Donnée indisponible' : euros(a.rav)}</div>
           <div class="ecart"><span class="pastille" style="background:${toHex(couleurEcart(u.ecart))}"></span>${u.ecart == null ? 'Écart non calculable' : `${eurosSigne(u.ecart)} par mois par rapport à ${etat.chezMoi ? 'chez moi' : 'la référence'}`}</div>`}
      ${en2d ? `<dl><dt>Reste à vivre</dt><dd>${euros(a.rav)}</dd></dl>` : ''}
      <p class="sous" style="margin:8px 0 0">Moyenne ${niveau === 'region' ? 'des départements' : 'des communes'} pondérée par la population · cliquez pour zoomer.</p>
      ${u.estompe ? `<p class="sous estompe-note">${classeChoisie != null ? 'Hors de la classe choisie, ou aucune commune retenue' : 'Aucune commune ne répond à vos critères'}</p>` : ''}`;
    marquerClasse(etat.indicateur === 'rav' ? classeEcart(u.ecart) : classeSeq(a.v, bornesIndicateur(etat.indicateur)));
    placer(el, x, y);
    return;
  }
  let d: Detail | null = null;
  let sous = '';
  let val2d: number | null = null;
  let codeDep = '';
  let position = '';
  let classe = -1;
  const ind = INDICATEURS[etat.indicateur];
  if (niveau === 'departement') {
    d = detailDepartement(u.code);
    codeDep = u.code;
    val2d = ind.departement(u.code);
    sous = `Département ${u.code} · moyenne des communes pondérée par la population · cliquez pour zoomer`;
    classe = etat.indicateur === 'rav' ? classeEcart(u.ecart) : classeSeq(val2d, bornesIndicateur(etat.indicateur));
  } else if (etat.communes) {
    const c = etat.communes;
    const i = etat.idx.get(u.code)!;
    d = detailCommune(i);
    codeDep = c.dep[i];
    val2d = ind.commune(i);
    sous = `${esc(nomDep(c.dep[i]))} · ${c.pop[i] != null ? `${entier(c.pop[i])} hab.` : 'population indisponible'}`;
    classe = classes[i] ?? -1;
    // Position nationale de la commune pour l'indicateur affiché, et valeur de son département.
    const p = i < valeurs.length && !Number.isNaN(valeurs[i]) ? centileCourant(valeurs[i]) : null;
    const vDep = ind.departement(c.dep[i]);
    position = `${p != null ? `<p class="position"><span class="pos" style="--p:${Math.round(p)}%">${esc(ind.court)} : au-dessus de ${Math.round(p)} % des communes</span></p>` : ''}
      ${vDep != null ? `<p class="sous">Moyenne du département : ${etat.indicateur === 'rav' ? euros(vDep) : ind.fmt(vDep)}</p>` : ''}
      ${selectionActive() && estompee(i) ? `<p class="sous estompe-note">${classeChoisie != null && classes[i] !== classeChoisie ? 'Hors de la classe choisie dans la légende' : 'Ne répond pas à vos critères de recherche'}</p>` : ''}`;
  }
  if (!d) return;
  const frag = u.fragile ?? 0;
  const badge = niveau === 'commune' && frag
    ? `<span class="badge ${frag & 5 ? 'fort' : ''}">Estimation de loyer fragile${frag & 5 ? '' : ' (peu d’annonces)'}</span>` : '';
  const en2d = etat.indicateur !== 'rav';
  const tete = en2d
    ? `<div class="grand">${ind.fmt(val2d)}</div><div class="ecart"><span class="pastille" style="background:${toHex(u.rgb)}"></span>${esc(ind.court)}${etat.indicateur === 'salaire' && niveau === 'commune' && etat.communes && etat.communes.sal[etat.idx.get(u.code)!] == null && val2d != null ? ' (moyenne de l’intercommunalité)' : ''}</div>`
    : `<div class="grand">${d.rav == null ? 'Donnée indisponible' : euros(d.rav)}</div>
       <div class="ecart"><span class="pastille" style="background:${toHex(couleurEcart(u.ecart))}"></span>${u.ecart == null ? 'Écart non calculable' : `${eurosSigne(u.ecart)} par mois par rapport à ${etat.chezMoi ? 'chez moi' : 'la référence'}`}</div>`;
  el.innerHTML = `<h3>${esc(u.nom)}</h3><p class="sous">${sous}</p>
    ${tete}
    ${position}
    ${en2d && ind.dvf && val2d == null && HORS_DVF.has(codeDep) ? `<p class="sous" style="margin:6px 0 0">${raisonHorsDvf(codeDep)}</p>` : ''}
    <dl>
      ${en2d ? `<dt>Reste à vivre</dt><dd>${euros(d.rav)}</dd>` : ''}
      ${etat.params.salaireMode === 'local' ? `<dt>Salaire moyen${d.salaireSource === 'departement' ? ' (département)' : d.salaireSource === 'epci' ? ' (intercommunalité)' : ''}</dt><dd>${euros(d.salaire)}</dd>` : ''}
      ${etat.params.impot ? `<dt>Impôt sur le revenu</dt><dd>${euros(d.impot)}</dd>` : ''}
      <dt>Loyer ${d.indicateur === 'mai' ? 'maison' : d.indicateur === 'app12' ? 'T1-T2' : 'T3 et +'}</dt><dd>${d.loyer == null ? 'donnée indisponible' : `${euros(d.loyer)} <span style="color:var(--encre-3)">(${eurM2(d.loyerM2)})</span>`}</dd>
      <dt>Carburant${etat.params.km ? ` (${d.carbuLibelle})` : ''}</dt><dd>${euros(d.carbu)}</dd>
      <dt>Dépenses courantes</dt><dd>${euros(d.panier)}</dd>
    </dl>${badge}
    ${niveau === 'commune' ? `<p class="sous" style="margin:8px 0 0">Cliquez pour ouvrir la fiche.</p>` : ''}`;
  marquerClasse(classe);
  placer(el, x, y);
}
