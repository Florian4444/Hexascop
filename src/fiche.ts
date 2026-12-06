// Fiche commune : toutes les valeurs, la cascade du budget et le badge de fragilité.
import type { Detail } from './calc';
import type { DetailCommune, LoyerDetail } from './data';
import { etat, detailCommune, ecartRef, esc, HORS_DVF, raisonHorsDvf } from './etat';
import { euros, eurosSigne, eurM2, eurL, entier, pct, INDISPO } from './format';
import { couleurEcart } from './scale';
import { toHex } from './oklch';

const nf1 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
const nf2 = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export interface OptionsCascade {
  largeur: number;
  domaine?: [number, number];
  couleurRav: string;
  ref?: { rav: number | null; libelle: string } | null;
}

const dateCourte = (iso: string) => new Date(iso.slice(0, 10)).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
/** Période des relevés de carburant retenus, d'après les métadonnées. */
function periodeCarburant(): string {
  const s = etat.meta.sources.carburants;
  return s.depuis && s.date ? `relevés du ${dateCourte(s.depuis)} au ${dateCourte(s.date)}` : 'période indisponible';
}

/** Zonage A/B/C, zone tendue et encadrement des loyers d'une commune (listes officielles). */
export function marche(i: number) {
  const c = etat.communes!;
  const zones: string[] = etat.meta.sources.zonage_abc?.zones ?? [];
  return {
    zonage: c.zabc?.[i] != null ? zones[c.zabc[i]!] ?? null : null,
    tendue: c.zt ? c.zt[i] === 1 : null,
    encadrement: c.enc ? (['non', 'toute la commune', 'une partie de la commune'] as const)[c.enc[i]] ?? null : null,
  };
}

function blocMarche(i: number): string {
  const s = etat.meta.sources;
  const m = marche(i);
  const oui = (v: boolean | null) => (v == null ? INDISPO : v ? 'Oui' : 'Non');
  return `<section class="bloc">
    <h3>Règles du marché locatif <span class="discret">listes officielles</span></h3>
    <table class="valeurs"><tbody>
      <tr><th>Zonage A/B/C <span class="sous-val">tension du marché, de Abis (la plus forte) à C${s.zonage_abc?.vigueur ? ` ; en vigueur depuis le ${esc(s.zonage_abc.vigueur)}` : ''}</span></th><td>${m.zonage ?? INDISPO}</td></tr>
      <tr><th>Zone tendue <span class="sous-val">${m.tendue ? 'préavis d’un mois pour le locataire d’un logement vide' : 'liste du décret n° 2013-392 modifié'}</span></th><td>${oui(m.tendue)}</td></tr>
      <tr><th>Encadrement des loyers ${m.encadrement && m.encadrement !== 'non' ? '<span class="sous-val">loyer plafonné à l’aide de loyers de référence</span>' : ''}</th><td>${m.encadrement == null ? INDISPO : m.encadrement === 'non' ? 'Non' : m.encadrement === 'toute la commune' ? 'Oui' : 'Sur une partie de la commune'}</td></tr>
    </tbody></table>
    <p class="note">Le zonage A/B/C sert notamment aux plafonds du prêt à taux zéro et du logement intermédiaire.${m.encadrement && m.encadrement !== 'non' && s.encadrement?.page ? ` Loyers de référence et conditions : <a href="${esc(s.encadrement.page)}" target="_blank" rel="noopener">Service-Public.fr</a>.` : ''}</p>
  </section>`;
}

/** Bornes de l'axe d'une cascade (pour partager l'échelle entre deux communes). */
export function domaineCascade(d: Detail): [number, number] {
  const ref = etat.reference.rav;
  return [Math.min(0, d.rav ?? 0, ref ?? 0), Math.max(d.salaire ?? 0, ref ?? 0, 1)];
}

/**
 * Cascade horizontale : salaire, puis chaque dépense retranchée, puis le reste à vivre.
 * Barres fines arrondies, liaisons pointillées, valeurs en encre de texte.
 */
export function cascade(d: Detail, o: OptionsCascade): string {
  const salaire = d.salaire;
  const W = o.largeur;
  const gauche = Math.min(146, W * 0.42), droite = 64, ligne = 36, haut = 6;
  const [min, max] = o.domaine ?? domaineCascade(d);
  const plotW = W - gauche - droite - 8;
  const x = (v: number) => gauche + ((v - min) / (max - min || 1)) * plotW;
  const etapes: { lib: string; sous?: string; de: number | null; a: number | null; val: number | null; type: 'base' | 'dep' | 'rav' }[] = [];
  let cumul: number | null = salaire;
  etapes.push({
    lib: d.salaireSource === 'perso' || d.salaireSource == null ? 'Salaire net' : 'Salaire moyen local',
    sous: d.salaireSource === 'commune' ? 'emplois de la commune' : d.salaireSource === 'epci' ? 'moyenne de l’intercommunalité' : d.salaireSource === 'departement' ? 'moyenne du département' : d.salaireSource == null && etat.params.salaireMode === 'local' ? 'non publié ici' : undefined,
    de: salaire == null ? null : 0, a: salaire, val: salaire, type: 'base' });
  const retire = (lib: string, sous: string, v: number | null) => {
    const de = cumul;
    const a = cumul != null && v != null ? cumul - v : null;
    etapes.push({ lib, sous, de, a, val: v == null ? null : -v, type: 'dep' });
    cumul = a;
  };
  const p = etat.params;
  if (p.impot) retire('Impôt sur le revenu', 'estimé, personne seule', d.impot);
  retire('Loyer', d.loyerM2 != null ? `${p.surface} m² × ${nf1.format(d.loyerM2)} €` : 'estimation absente', d.loyer);
  retire('Carburant', p.km ? `${entier(p.km)} km, ${d.carbuLibelle}` : 'pas de voiture', d.carbu);
  retire('Dépenses courantes', d.panierCoef != null ? `ajustées ${d.panierCoef >= 1 ? '+' : ''}${nf1.format((d.panierCoef - 1) * 100)} % (zone)` : '', d.panier);
  etapes.push({ lib: 'Reste à vivre', de: 0, a: d.rav, val: d.rav, type: 'rav' });

  const H = haut + etapes.length * ligne + 16;
  let svg = `<svg class="cascade" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Décomposition du budget mensuel : ${etapes.map((e) => `${e.lib} ${e.val == null ? INDISPO : euros(e.val)}`).join(', ')}">`;
  svg += `<line x1="${x(0)}" x2="${x(0)}" y1="${haut - 2}" y2="${H - 4}" stroke="#3a4866" stroke-width="1"/>`;
  etapes.forEach((e, k) => {
    const y = haut + k * ligne;
    const yb = y + 15;
    svg += `<text x="0" y="${y + 13}" class="lib">${e.lib}</text>`;
    if (e.sous) svg += `<text x="0" y="${y + 26}" class="sous">${esc(e.sous)}</text>`;
    if (e.de != null && e.a != null) {
      const x0 = x(Math.min(e.de, e.a)), x1 = x(Math.max(e.de, e.a));
      const fill = e.type === 'base' ? '#8d9ab3' : e.type === 'dep' ? '#4c5874' : o.couleurRav;
      const w = Math.max(x1 - x0, 1.5);
      svg += `<rect x="${x0}" y="${yb - 7}" width="${w}" height="14" rx="3" fill="${fill}"/>`;
      // liaison vers la ligne suivante
      if (k < etapes.length - 1 && e.a != null) svg += `<line x1="${x(e.a)}" x2="${x(e.a)}" y1="${yb + 7}" y2="${yb + ligne - 7}" stroke="#6f7d98" stroke-dasharray="2 2"/>`;
    } else {
      svg += `<text x="${gauche + 2}" y="${yb + 4}" class="indispo">${INDISPO}</text>`;
    }
    svg += `<text x="${W}" y="${yb + 4}" class="val ${e.type === 'rav' ? 'fort' : ''}" text-anchor="end">${e.val == null ? '—' : e.type === 'dep' ? eurosSigne(e.val) : euros(e.val)}</text>`;
  });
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

function fragiliteTexte(l: LoyerDetail | null | undefined, bits: number | null): string[] {
  if (!l || !bits) return [];
  const s = etat.meta.sources.loyers.fragilite;
  const out: string[] = [];
  if (bits & 1) out.push(`modèle peu explicatif (R² ajusté ${nf2.format(l[3])}, seuil ${nf1.format(s.r2_min)})`);
  if (bits & 2) out.push(`peu d’annonces dans la commune (${entier(l[4])}, seuil ${s.nbobs_min})`);
  if (bits & 4) out.push(`intervalle de prédiction large (${nf1.format(l[1])} à ${nf1.format(l[2])} €/m²)`);
  return out;
}

/** Contenu HTML de la fiche d'une commune. */
export function renduFiche(i: number, det: DetailCommune | null): string {
  const c = etat.communes!;
  const p = etat.params;
  const d = detailCommune(i);
  const ecart = ecartRef(d.rav);
  const couleur = toHex(couleurEcart(ecart));
  const dep = etat.depByCode.get(c.dep[i]);
  const fa = d.indicateur === 'mai' ? c.fm[i] : d.indicateur === 'app12' ? c.fa12[i] : c.fa3[i];
  const lUse = det?.l?.[d.indicateur];
  const raisons = fragiliteTexte(lUse, fa);
  const fort = !!(fa && fa & 5);
  const estChezMoi = etat.chezMoi?.code === c.code[i];
  const refLib = etat.chezMoi && !estChezMoi ? 'chez moi' : 'la référence';

  const badge = raisons.length
    ? `<div class="alerte ${fort ? 'fort' : ''}"><span class="badge ${fort ? 'fort' : ''}">${fort ? 'Estimation fragile' : 'Estimation à prendre avec prudence'}</span>
       <p>Loyer ${LIB_LOYER[d.indicateur].toLowerCase()} : ${raisons.join(' ; ')}.</p></div>` : '';

  const phrase = d.rav == null
    ? `<p class="phrase">Reste à vivre non calculable : ${d.manque.map((m) => (m === 'loyer' ? 'estimation de loyer' : m === 'carburant' ? 'prix du carburant' : 'niveau de prix')).join(', ')} indisponible.</p>`
    : `<p class="phrase">Il vous resterait <strong>${euros(d.rav)}</strong> par mois.</p>
       <p class="ecart"><span class="pastille" style="background:${couleur}"></span>${estChezMoi ? 'C’est votre « chez moi » : la référence de la carte.' : ecart == null ? 'Écart non calculable' : `${eurosSigne(ecart)} par mois par rapport à ${refLib === 'chez moi' ? `chez moi (${esc(etat.chezMoi!.nom)})` : 'la commune du Français médian'}`}</p>`;

  // Loyers : les trois biens types ANIL
  const ligneLoyer = (k: 'app12' | 'app3' | 'mai') => {
    const l = det?.l?.[k];
    const bits = k === 'mai' ? c.fm[i] : k === 'app12' ? c.fa12[i] : c.fa3[i];
    const util = k === d.indicateur;
    if (!l) return `<tr class="${util ? 'util' : ''}"><th>${LIB_LOYER[k]}</th><td>${INDISPO}</td></tr>`;
    return `<tr class="${util ? 'util' : ''}"><th>${LIB_LOYER[k]}${util ? ' <span class="tag">utilisé</span>' : ''}</th>
      <td class="nowrap">${bits ? `<span class="marque ${bits & 5 ? 'fort' : ''}" title="${fragiliteTexte(l, bits).join(' ; ')}">fragile</span> ` : ''}${eurM2(l[0])}
      <span class="sous-val">${nf1.format(l[1])} à ${nf1.format(l[2])} · ${entier(l[4])} annonces</span></td></tr>`;
  };
  const niveauLoyer = lUse ? NIVEAU[lUse[5]] ?? lUse[5] : null;

  const achat = (med: number | null, n: number | undefined) =>
    med != null ? `${entier(med)} €/m² <span class="sous-val">${entier(n ?? 0)} ventes</span>`
      : `${INDISPO}${n != null ? ` <span class="sous-val">${entier(n)} vente${n > 1 ? "s" : ""} (minimum ${etat.meta.sources.achat.min_ventes})</span>` : ""}`;

  const zoneId = c.zones[c.z[i]];
  const zone = etat.meta.panier.zones[zoneId];
  const rf = etat.meta.revenu_france;
  const rev = c.rev[i];
  const carb = dep?.carburant;
  const tf = det?.tf;

  return `
  <header class="fiche-tete">
    <p class="surtitre">${esc(dep?.nom ?? c.dep[i])} · ${c.pop[i] != null ? `${entier(c.pop[i])} habitants` : 'population indisponible'}</p>
    <h2 id="tiroir-titre" tabindex="-1">${esc(c.nom[i])}</h2>
  </header>
  ${phrase}
  ${badge}
  <figure class="bloc">
    <figcaption>Votre budget mensuel ici</figcaption>
    ${cascade(d, { largeur: 340, couleurRav: couleur, ref: estChezMoi ? null : { rav: etat.reference.rav, libelle: refLib === 'chez moi' ? 'chez moi' : 'référence' } })}
  </figure>
  <div class="actions">
    <button type="button" class="bouton ${estChezMoi ? 'actif' : ''}" data-action="chezmoi" aria-pressed="${estChezMoi}">${estChezMoi ? '✓ Chez moi' : 'C’est chez moi'}</button>
    <button type="button" class="bouton" data-action="comparer">Comparer avec…</button>
  </div>

  <section class="bloc">
    <h3>Loyer d’annonce <span class="discret">charges comprises, 2025</span></h3>
    <table class="valeurs"><tbody>${ligneLoyer('app12')}${ligneLoyer('app3')}${ligneLoyer('mai')}</tbody></table>
    <p class="note">Intervalle de prédiction à 95 % et nombre d’annonces dans la commune.${niveauLoyer ? ` Estimation calculée au niveau : ${niveauLoyer}.` : ''} Seuil T1-T2 / T3 et plus : ${55} m².</p>
  </section>

  ${blocMarche(i)}

  <section class="bloc">
    <h3>Acheter ici <span class="discret">ventes DVF ${etat.meta.sources.achat.annees.join('-')}, médianes</span></h3>
    ${HORS_DVF.has(c.dep[i]) ? `<p class="note">${raisonHorsDvf(c.dep[i])} Les prix de vente y sont indisponibles.</p>` : `<table class="valeurs immo"><thead><tr><th></th><th>Appartements</th><th>Maisons</th></tr></thead><tbody>
      <tr><th>Prix au m²</th><td>${achat(c.pa[i], det?.v?.app)}</td><td>${achat(c.pm[i], det?.v?.mai)}</td></tr>
      <tr><th>Prix d’un bien vendu</th><td>${c.pva[i] != null ? euros(c.pva[i]) : INDISPO}</td><td>${c.pvm[i] != null ? euros(c.pvm[i]) : INDISPO}</td></tr>
      <tr><th>Surface vendue</th><td>${det?.v?.sa != null ? `${entier(det.v.sa)} m²` : INDISPO}</td><td>${det?.v?.sm != null ? `${entier(det.v.sm)} m²` : INDISPO}</td></tr>
    </tbody></table>
    ${(() => {
      const m2 = p.logement === 'mai' ? c.pm[i] : c.pa[i];
      if (m2 == null) return `<p class="note">Prix pour votre logement non calculable : moins de ${etat.meta.sources.achat.min_ventes} ventes de ${p.logement === 'mai' ? 'maisons' : 'appartements'} dans la commune sur la période.</p>`;
      const prix = m2 * p.surface;
      const ans = d.salaire != null && d.salaire > 0 ? prix / (d.salaire * 12) : null;
      return `<p class="achat-votre">${p.logement === 'mai' ? 'Une maison' : 'Un appartement'} de ${p.surface} m² ici : environ <strong>${euros(Math.round(prix / 1000) * 1000)}</strong>${ans != null ? `, soit <strong>${nf1.format(ans)} années</strong> ${p.salaireMode === 'local' ? 'de salaire net moyen local' : 'de votre salaire net'}` : ''}.</p>
        <p class="note">Estimation = surface × prix médian au m², hors frais de notaire. Le prix médian d’un bien et sa surface médiane sont calculés séparément : leur rapport ne donne pas le prix au m².</p>`;
    })()}`}
  </section>

  <section class="bloc">
    <h3>Salaires et revenus</h3>
    <table class="valeurs"><tbody>
      <tr><th>Salaire net mensuel moyen <span class="sous-val">équivalent temps plein, emplois du privé situés dans la commune, ${etat.meta.sources.salaires?.annee ?? ''}</span></th><td>${c.sal[i] != null ? euros(c.sal[i]) : `${INDISPO}<span class="sous-val">non publié pour la commune (secret statistique)</span>`}</td></tr>
      ${c.sal[i] == null && det?.ep?.[2] != null ? `<tr><th>Moyenne de l’intercommunalité <span class="sous-val">${esc(det.ep[1] ?? det.ep[0])}</span></th><td>${euros(det.ep[2])}</td></tr>` : ''}
      ${c.sal[i] == null && det?.ep?.[2] == null && dep?.salaire != null ? `<tr><th>Moyenne du département</th><td>${euros(dep.salaire)}</td></tr>` : ''}
      ${etat.meta.salaire_france != null ? `<tr><th>Moyenne France</th><td>${euros(etat.meta.salaire_france)}</td></tr>` : ''}
      ${(() => { const ref = c.sal[i] ?? c.salx[i] ?? null; return ref != null && p.salaireMode === 'perso' ? `<tr><th>Votre salaire par rapport à la moyenne locale</th><td>${eurosSigne(p.salaire - ref)}</td></tr>` : ''; })()}
      <tr><th>Niveau de vie médian des habitants <span class="sous-val">Filosofi 2023, par unité de consommation</span></th><td >${rev != null ? `${euros(rev)} par an <span class="discret">(${euros(rev / 12)} par mois)</span>` : INDISPO}</td></tr>
      ${rev != null && rf ? `<tr><th>Écart à la médiane nationale</th><td >${eurosSigne(rev - rf)} par an <span class="discret">(médiane France métropolitaine ${euros(rf)})</span></td></tr>` : ''}
    </tbody></table>
    ${det?.rn ? `<p class="note">${esc(det.rn)}</p>` : rev == null ? `<p class="note">Filosofi ne publie pas de valeur pour cette commune (secret statistique ou territoire non couvert).</p>` : ''}
  </section>

  <section class="bloc">
    <h3>Carburant <span class="discret">prix médian du département, ${periodeCarburant()}</span></h3>
    <table class="valeurs"><tbody>
      <tr><th>Gazole</th><td >${eurL(carb?.gazole ?? null)}${carb?.gazole_n ? ` <span class="discret">(${entier(carb.gazole_n)} stations)</span>` : ''}</td></tr>
      <tr><th>SP95-E10</th><td >${carb?.e10 != null ? eurL(carb.e10) : carb?.sp95 != null ? `${INDISPO} <span class="discret">(SP95 : ${eurL(carb.sp95)})</span>` : INDISPO}${carb?.e10_n ? ` <span class="discret">(${entier(carb.e10_n)} stations)</span>` : ''}</td></tr>
    </tbody></table>
  </section>

  <section class="bloc">
    <h3>Dépenses courantes <span class="discret">écarts de prix Insee 2022</span></h3>
    <table class="valeurs"><tbody>
      <tr><th>Zone de prix</th><td >${zone ? esc(zone.libelle) : INDISPO}</td></tr>
      <tr><th>Écart de prix hors loyers</th><td >${zone ? `${zone.ecart_pct > 0 ? '+' : ''}${pct(zone.ecart_pct)} <span class="discret">par rapport à ${zone.reference === 'province' ? 'la province' : 'la France métropolitaine'}</span>` : INDISPO}</td></tr>
      <tr><th>Montant retenu</th><td >${euros(d.panier)} <span class="discret">(base ${euros(p.panierBase)})</span></td></tr>
    </tbody></table>
  </section>

  <section class="bloc">
    <h3>Taxe foncière <span class="discret">indicatif, ${etat.meta.sources.taxe_fonciere.annee}</span></h3>
    <table class="valeurs"><tbody>
      <tr><th>Taux communal</th><td >${tf?.commune != null ? pct(tf.commune, 2) : INDISPO}</td></tr>
      <tr><th>Taux toutes collectivités</th><td >${tf?.total != null ? pct(tf.total, 2) : INDISPO}</td></tr>
    </tbody></table>
    <p class="note">Non comptée dans le reste à vivre : son montant dépend de la valeur locative cadastrale du logement, inconnue ici. Elle concerne les propriétaires.</p>
  </section>
  <p class="note code">Code Insee ${c.code[i]}</p>`;
}
