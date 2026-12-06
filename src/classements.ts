// Classements des communes, filtrables par taille.
import { etat, esc, nomDep, type IndicateurId } from './etat';
import { INDICATEURS, optionsIndicateurs } from './indicateurs';
import { fragilite } from './calc';
import { entier } from './format';

export const TAILLES: [string, number, number][] = [
  ['Toutes', 0, Infinity],
  ['Moins de 2 000 hab.', 0, 2000],
  ['2 000 à 20 000', 2000, 20000],
  ['20 000 à 100 000', 20000, 100000],
  ['Plus de 100 000', 100000, Infinity],
];

export const optionsClassement = { indicateur: 'rav' as IndicateurId, ordre: 'haut' as 'haut' | 'bas', taille: 0, sansFragiles: false };

const LIB_ORDRE: Record<IndicateurId, [string, string]> = {
  rav: ['Où il reste le plus', 'Où il reste le moins'],
  loyer: ['Loyers les plus chers', 'Loyers les moins chers'],
  achat: ['Prix les plus élevés', 'Prix les plus bas'],
  revenu: ['Niveau de vie le plus élevé', 'Niveau de vie le plus bas'],
  bien: ['Biens les plus chers', 'Biens les moins chers'],
  votrebien: ['Où votre logement coûte le plus', 'Où votre logement coûte le moins'],
  salaire: ['Salaires les plus élevés', 'Salaires les plus bas'],
  surfaceachat: ['Où vous achetez le plus grand', 'Où vous achetez le plus petit'],
  annees: ['Où il faut le plus d’années de revenus', 'Où il en faut le moins'],
  evolution: ['Plus fortes hausses de prix', 'Plus fortes baisses de prix'],
  ventes: ['Marchés les plus actifs', 'Marchés les moins actifs'],
  chomage: ['Chômage le plus élevé', 'Chômage le plus bas'],
  emplois: ['Plus d’emplois que d’actifs', 'Moins d’emplois que d’actifs'],
  evolemploi: ['Emploi en plus forte hausse', 'Emploi en plus forte baisse'],
  evolpop: ['Population en plus forte hausse', 'Population en plus forte baisse'],
  proprietaires: ['Le plus de propriétaires', 'Le moins de propriétaires'],
  sociaux: ['Le plus de logements sociaux', 'Le moins de logements sociaux'],
  residsec: ['Le plus de résidences secondaires', 'Le moins de résidences secondaires'],
  vacants: ['Le plus de logements vacants', 'Le moins de logements vacants'],
  medecins: ['Meilleur accès aux médecins', 'Accès aux médecins le plus faible'],
  fibre: ['Le mieux équipées en fibre', 'Le moins équipées en fibre'],
  catnat: ['Le plus d’arrêtés de catastrophe naturelle', 'Le moins d’arrêtés de catastrophe naturelle'],
  chaleur: ['Le plus de jours très chauds en 2050', 'Le moins de jours très chauds en 2050'],
  gare: ['Les plus éloignées d’une gare', 'Les plus proches d’une gare'],
  transports: ['Le plus d’actifs en transports en commun', 'Le moins d’actifs en transports en commun'],
};

export function renduClassements(): string {
  const c = etat.communes!;
  const o = optionsClassement;
  const ind = INDICATEURS[o.indicateur];
  const [, pmin, pmax] = TAILLES[o.taille];
  const lignes: { i: number; v: number; f: number }[] = [];
  let dansTaille = 0, sansDonnee = 0, fragilesExclues = 0;
  for (let i = 0; i < c.code.length; i++) {
    const pop = c.pop[i];
    if (o.taille && (pop == null || pop < pmin || pop >= pmax)) continue;
    dansTaille++;
    // Salaires : seules les communes publiées sont classées (pas la valeur de repli de l'intercommunalité).
    const v = o.indicateur === 'salaire' ? c.sal[i] : ind.commune(i);
    if (v == null) { sansDonnee++; continue; }
    const f = o.indicateur === 'rav' || o.indicateur === 'loyer' ? fragilite(i, c, etat.params) ?? 0 : 0;
    if (o.sansFragiles && f) { fragilesExclues++; continue; }
    lignes.push({ i, v, f });
  }
  lignes.sort((a, b) => (o.ordre === 'haut' ? b.v - a.v : a.v - b.v));
  const top = lignes.slice(0, 30);
  const vmax = Math.max(...top.map((l) => Math.abs(l.v)), 1);
  const peutFragile = o.indicateur === 'rav' || o.indicateur === 'loyer';

  return `<header class="fiche-tete"><p class="surtitre">Classements</p><h2 id="tiroir-titre" tabindex="-1">${LIB_ORDRE[o.indicateur][o.ordre === 'haut' ? 0 : 1]}</h2></header>
  <div class="cls-options">
    <label class="champ"><span class="etiquette">Indicateur</span>
      <select data-opt="indicateur">${optionsIndicateurs(o.indicateur)}</select></label>
    <div class="bascule" role="group" aria-label="Ordre" data-opt="ordre">
      <button type="button" data-valeur="haut" aria-pressed="${o.ordre === 'haut'}">${LIB_ORDRE[o.indicateur][0]}</button>
      <button type="button" data-valeur="bas" aria-pressed="${o.ordre === 'bas'}">${LIB_ORDRE[o.indicateur][1]}</button>
    </div>
    <div class="puces" role="group" aria-label="Taille de commune" data-opt="taille">
      ${TAILLES.map(([l], k) => `<button type="button" data-valeur="${k}" aria-pressed="${k === o.taille}">${l}</button>`).join('')}
    </div>
    ${peutFragile ? `<label class="case"><input type="checkbox" data-opt="sansFragiles" ${o.sansFragiles ? 'checked' : ''}> Exclure les estimations de loyer fragiles</label>` : ''}
  </div>
  <p class="note">${ind.libelle()}.</p>
  <ol class="classement">
    ${top.map((l, k) => `<li><button type="button" data-i="${l.i}">
      <span class="rang">${k + 1}</span>
      <span class="nom">${esc(c.nom[l.i])}<span class="info">${esc(nomDep(c.dep[l.i]))} · ${c.pop[l.i] != null ? `${entier(c.pop[l.i])} hab.` : ''}${l.f ? ` · <span class="marque ${l.f & 5 ? 'fort' : ''}">fragile</span>` : ''}</span></span>
      <span class="val">${ind.fmt(l.v)}</span>
      <span class="jauge" aria-hidden="true"><span style="width:${(Math.max(0, l.v) / vmax) * 100}%"></span></span>
    </button></li>`).join('')}
  </ol>
  <p class="note">${entier(lignes.length)} communes classées sur ${entier(dansTaille)}${o.taille ? ' de cette taille' : ''}${sansDonnee ? ` · ${entier(sansDonnee)} sans donnée (non classées)` : ''}${fragilesExclues ? ` · ${entier(fragilesExclues)} estimations fragiles exclues` : ''}. Les arrondissements de Paris, Lyon et Marseille sont classés comme des communes.</p>`;
}
