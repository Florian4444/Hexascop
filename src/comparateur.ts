// Comparateur côte à côte de deux communes, sur la même échelle.
import { etat, detailCommune, ecartRef, esc, nomDep } from './etat';
import { cascade, domaineCascade } from './fiche';
import { couleurEcart } from './scale';
import { toHex } from './oklch';
import { euros, eurosSigne, eurM2, entier, pct, INDISPO } from './format';
import type { DetailCommune } from './data';


export function renduComparateur(a: number | null, b: number | null, largeur: number, det: [DetailCommune | null, DetailCommune | null] = [null, null]): string {
  const c = etat.communes!;
  const p = etat.params;
  const champ = (cote: 'a' | 'b', i: number | null) => `
    <div class="cmp-champ">
      <label for="cmp-${cote}">${cote === 'a' ? 'Commune A' : 'Commune B'}</label>
      <div class="recherche"><input id="cmp-${cote}" type="search" placeholder="Nom de la commune" value="${i != null ? esc(c.nom[i]) : ''}" autocomplete="off" spellcheck="false">
      <ul id="cmp-${cote}-liste" class="suggestions" hidden></ul></div>
    </div>`;

  let corps = '';
  if (a != null && b != null) {
    const da = detailCommune(a), db = detailCommune(b);
    const dom: [number, number] = [
      Math.min(domaineCascade(da, etat.reference.rav)[0], domaineCascade(db, etat.reference.rav)[0]),
      Math.max(domaineCascade(da, etat.reference.rav)[1], domaineCascade(db, etat.reference.rav)[1]),
    ];
    const colW = largeur >= 560 ? Math.floor((largeur - 24) / 2) : largeur;
    const col = (i: number, d: typeof da) => `
      <div class="cmp-col">
        <h3>${esc(c.nom[i])}</h3>
        <p class="surtitre">${esc(nomDep(c.dep[i]))} · ${c.pop[i] != null ? `${entier(c.pop[i])} hab.` : 'population indisponible'}</p>
        <p class="grand">${d.rav == null ? INDISPO : euros(d.rav)}</p>
        ${cascade(d, p, { largeur: colW, domaine: dom, couleurRav: toHex(couleurEcart(ecartRef(d.rav))), ref: null })}
      </div>`;
    const diff = da.rav != null && db.rav != null ? db.rav - da.rav : null;
    const verdict = diff == null
      ? `<p class="phrase">Comparaison incomplète : une des deux communes n’a pas toutes les données.</p>`
      : Math.abs(diff) < 1
        ? `<p class="phrase">Avec vos paramètres, le reste à vivre est le même dans les deux communes.</p>`
        : `<p class="phrase">À <strong>${esc(c.nom[b])}</strong>, ${p.salaireMode === 'local' ? 'avec le salaire moyen local, il resterait' : 'il vous resterait'} <strong>${euros(Math.abs(diff))} ${diff > 0 ? 'de plus' : 'de moins'}</strong> par mois qu’à ${esc(c.nom[a])}, soit ${euros(Math.abs(diff) * 12)} par an.</p>`;

    const prixVotre = (i: number) => { const m2 = p.logement === 'mai' ? c.pm[i] : c.pa[i]; return m2 == null ? null : Math.round((m2 * p.surface) / 1000) * 1000; };
    type Ligne = [string, number | null, number | null, (v: number | null) => string, boolean?, 'qualitatif'?];
    const lignes: Ligne[] = [
      ...(p.salaireMode === 'local' ? [['Salaire moyen local', da.salaire, db.salaire, euros] as Ligne] : []),
      ...(p.impot ? [['Impôt sur le revenu estimé', da.impot, db.impot, euros, true] as Ligne] : []),
      ['Loyer estimé', da.loyer, db.loyer, euros, true],
      ['Loyer au m²', da.loyerM2, db.loyerM2, (v) => eurM2(v), true],
      ['Carburant', da.carbu, db.carbu, euros, true],
      ['Dépenses courantes', da.panier, db.panier, euros, true],
      ['Reste à vivre', da.rav, db.rav, euros],
      ['Prix de vente appartements', c.pa[a], c.pa[b], (v) => (v == null ? INDISPO : `${entier(v)} €/m²`), true],
      ['Prix de vente maisons', c.pm[a], c.pm[b], (v) => (v == null ? INDISPO : `${entier(v)} €/m²`), true],
      [`Prix d’${p.logement === 'mai' ? 'une maison' : 'un appartement'} de ${p.surface} m²`, prixVotre(a), prixVotre(b), euros, true],
      ['Niveau de vie médian (an)', c.rev[a], c.rev[b], euros],
      ...(p.salaireMode === 'local' ? [] : [['Salaire net moyen local', c.sal[a], c.sal[b], euros] as Ligne]),
      ['Zonage A/B/C', c.zabc?.[a] ?? null, c.zabc?.[b] ?? null, (v) => (v == null ? INDISPO : etat.meta.sources.zonage_abc?.zones?.[v] ?? INDISPO), false, 'qualitatif'],
      ['Zone tendue', c.zt?.[a] ?? null, c.zt?.[b] ?? null, (v) => (v == null ? INDISPO : v ? 'oui' : 'non'), false, 'qualitatif'],
      ['Encadrement des loyers', c.enc?.[a] ?? null, c.enc?.[b] ?? null, (v) => (v == null ? INDISPO : ['non', 'oui', 'en partie'][v]), false, 'qualitatif'],
      ['Taxe foncière, taux total', det[0]?.tf?.total ?? null, det[1]?.tf?.total ?? null, (v) => (v == null ? INDISPO : pct(v, 2)), true],
    ];
    const fmtDiff = (l: Ligne) => {
      const [, va, vb, f, cout, nature] = l;
      if (va == null || vb == null || nature === 'qualitatif') return '<td class="discret">—</td>';
      const dd = vb - va;
      const txt = f === euros ? eurosSigne(dd) : f(Math.abs(dd)).replace(/^/, dd > 0 ? '+' : dd < 0 ? '−' : '');
      // Pour une dépense, une hausse est défavorable (coût) ; pour le reste à vivre ou le revenu, favorable.
      const sens = Math.abs(dd) < 0.005 ? '' : (dd > 0) !== !!cout ? 'plus' : 'moins';
      return `<td class="diff ${sens}">${txt}</td>`;
    };
    corps = `${verdict}
      <div class="cmp-cols">${col(a, da)}${col(b, db)}</div>
      <table class="valeurs cmp-table">
        <thead><tr><th></th><th>${esc(c.nom[a])}</th><th>${esc(c.nom[b])}</th><th>B − A</th></tr></thead>
        <tbody>${lignes.map((l) => `<tr class="${l[0] === 'Reste à vivre' ? 'util' : ''}"><th>${l[0]}</th><td>${l[3](l[1])}</td><td>${l[3](l[2])}</td>${fmtDiff(l)}</tr>`).join('')}</tbody>
      </table>
      <p class="note">${p.salaireMode === 'local' ? 'Chaque commune avec son salaire net moyen local' : 'Même salaire'}, même logement (${p.logement === 'app' ? 'appartement' : 'maison'} de ${p.surface} m²) et mêmes kilomètres dans les deux communes. Les cascades partagent la même échelle. Écarts en bleu lorsqu’ils sont favorables à B (comme sur la carte), en orange lorsqu’ils lui sont défavorables.</p>`;
  } else {
    corps = `<p class="note">Choisissez deux communes. Astuce : la commune ouverte et votre « chez moi » sont proposées par défaut.</p>`;
  }
  return `<header class="fiche-tete"><p class="surtitre">Comparateur</p><h2 id="tiroir-titre" tabindex="-1">${p.salaireMode === 'local' ? 'Deux communes, chacune son salaire' : 'Deux communes, même salaire'}</h2></header>
    <div class="cmp-champs">${champ('a', a)}<button type="button" class="bouton petit" data-action="inverser" aria-label="Inverser A et B" title="Inverser">⇄</button>${champ('b', b)}</div>
    ${corps}`;
}
