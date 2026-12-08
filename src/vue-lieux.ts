// Panneau « Mes lieux » : les communes suivies, leurs chiffres avec vos réglages, et les derniers changements
// réellement repérés dans leurs données (historique publié par scripts/historiser.js).
import { etat, esc, nomDep, detailCommune } from './etat';
import { lieuxTries, libelleRole, ROLES, MAX_LIEUX, type Lieu } from './lieux';
import { loadChangements, loadJournal, type ChangementCommune, type Journal } from './data';
import { ravs } from './vue-carte';
import { euros, eurosSigne } from './format';

const nf = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });
const dateFr = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

/** Une ligne de changement, en clair : « Loyer d'un appartement T1-T2 : 12,4 → 13,1 €/m² (+5,6 %), repéré le … ». */
export function texteChangement(c: ChangementCommune, j: Journal): string {
  const col = j.colonnes[c.col];
  const unite = col?.unite ?? '';
  // Espaces insécables : ni « % » ni l'unité seuls en début de ligne.
  const pct = c.pct == null ? '' : ` (${c.pct > 0 ? '+' : c.pct < 0 ? '−' : ''}${nf.format(Math.abs(c.pct))}\u00a0%)`;
  return `${esc(col?.libelle ?? c.col)}\u00a0: ${nf.format(c.avant)} → ${nf.format(c.apres)}\u00a0${esc(unite)}${pct}, repéré le ${dateFr(c.le)}`;
}

/** Changements connus de chaque lieu (null : historique pas encore publié). */
let etatHisto: { journal: Journal | null; parCode: Map<string, ChangementCommune[]>; parDep: Map<string, ChangementCommune[]> } | null = null;
let chargement: Promise<void> | null = null;
/** Charge le journal et les changements des départements des lieux suivis ; `apres` est appelé quand c'est prêt. */
export function chargerHistorique(lieux: readonly Lieu[], apres: () => void) {
  const deps = [...new Set(lieux.map((l) => etat.communes?.dep[etat.idx.get(l.code) ?? -1]).filter((d): d is string => !!d))];
  const deja = etatHisto && deps.every((d) => etatHisto!.parDep.has(d));
  if (deja || chargement) return;
  chargement = (async () => {
    const journal = await loadJournal();
    const fichiers = journal ? await Promise.all(deps.map((d) => loadChangements(d))) : [];
    const parCode = new Map<string, ChangementCommune[]>();
    const parDep = new Map<string, ChangementCommune[]>();
    deps.forEach((d, k) => {
      const f = fichiers[k];
      parDep.set(d, f?.departement ?? []);
      for (const [code, l] of Object.entries(f?.communes ?? {})) parCode.set(code, l);
    });
    etatHisto = { journal, parCode, parDep };
  })().finally(() => { chargement = null; apres(); });
}

function blocChangements(l: Lieu, i: number): string {
  if (!etatHisto) return '<p class="note">Changements repérés : chargement…</p>';
  const j = etatHisto.journal;
  if (!j) return '<p class="note">L’historique des données sera disponible après la prochaine mise à jour.</p>';
  const lc = etatHisto.parCode.get(l.code) ?? [];
  const dep = etat.communes!.dep[i];
  const carbu = (etatHisto.parDep.get(dep) ?? []).filter((c) => c.col === (etat.params.carburant === 'e10' ? 'e10' : 'gazole')).slice(0, 1);
  const lignes = [...lc.slice(0, 4), ...carbu.map((c) => ({ ...c, depLib: true }))];
  if (!lignes.length) return `<p class="note">Aucun changement significatif repéré dans ses données depuis le début du suivi (${dateFr(j.debut)}).</p>`;
  return `<ul class="changements">${lignes.map((c) => `<li>${texteChangement(c, j)}${'depLib' in c ? ' <span class="sous-val">médiane du département</span>' : ''}</li>`).join('')}</ul>`;
}

export function renduLieux(): string {
  const lieux = lieuxTries();
  const c = etat.communes!;
  const ref = etat.reference.rav;
  const tete = `<header class="fiche-tete"><p class="surtitre">Suivi · sur cet appareil</p><h2 id="tiroir-titre" tabindex="-1">Mes lieux</h2></header>`;
  if (!lieux.length) {
    return `${tete}
      <p>Suivez les communes qui comptent pour vous : où vous habitez, où vous aimeriez vivre, où vit votre famille.</p>
      <p>Hexascop les garde côte à côte avec vos réglages et vous montre ce qui change réellement dans leurs données, édition après édition. Rien n’est inventé : sans nouvelle donnée, rien ne change.</p>
      <p class="note">Ouvrez une commune (recherche ou carte), puis choisissez « ☆ Suivre ». La liste reste sur cet appareil ; aucun compte n’est nécessaire.</p>`;
  }
  const cartes = lieux.map((l) => {
    const i = etat.idx.get(l.code);
    if (i == null) return `<li class="lieu"><b>${esc(l.nom)}</b> <span class="sous-val">commune introuvable dans les données actuelles (fusion ?)</span>
      <button type="button" class="lien" data-action="retirer-lieu" data-code="${l.code}">retirer</button></li>`;
    const r = Number.isNaN(ravs[i]) ? null : ravs[i];
    const d = detailCommune(i);
    const ecart = r != null && ref != null && l.role !== 'habite' ? ` <span class="sous-val">(${eurosSigne(r - ref)} ${etat.chezMoi ? 'par rapport à chez moi' : 'par rapport à la référence'})</span>` : '';
    return `<li class="lieu">
      <div class="lieu-tete"><button type="button" class="lien lieu-nom" data-i="${i}">${esc(l.nom)}</button>
        <span class="sous-val">${esc(nomDep(c.dep[i]))} · ${c.pop[i] != null ? `${new Intl.NumberFormat('fr-FR').format(c.pop[i]!)} hab.` : 'population indisponible'}</span></div>
      <label class="visuel-masque" for="role-${l.code}">Lien avec ${esc(l.nom)}</label>
      <select id="role-${l.code}" data-role-code="${l.code}">${ROLES.map(([k, lib]) => `<option value="${k}" ${k === l.role ? 'selected' : ''}>${lib}</option>`).join('')}</select>
      <p class="lieu-chiffres">Reste à vivre <b>${euros(r)}</b>${ecart} · loyer ${euros(d.loyer)}</p>
      ${blocChangements(l, i)}
      <button type="button" class="lien" data-action="retirer-lieu" data-code="${l.code}">Ne plus suivre</button>
    </li>`;
  }).join('');
  const comparables = lieux.filter((l) => etat.idx.has(l.code));
  return `${tete}
    <p class="note">${lieux.length} lieu${lieux.length > 1 ? 'x' : ''} sur ${MAX_LIEUX} · chiffres calculés avec vos réglages. Seuls les écarts qui dépassent les seuils publiés dans la méthode sont signalés.</p>
    <ul class="lieux">${cartes}</ul>
    ${comparables.length >= 2 ? `<div class="actions"><button type="button" class="bouton" data-action="comparer-lieux">Comparer ${comparables.length > 4 ? 'les 4 premiers' : 'mes lieux'}</button></div>` : ''}
    <p class="note">Liste gardée sur cet appareil seulement (navigation privée : effacée à la fermeture). <a href="${import.meta.env.BASE_URL.replace(/\/?$/, '/')}confidentialite/">Confidentialité</a>.</p>`;
}
export { libelleRole };
