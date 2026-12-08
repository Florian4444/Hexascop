// Reprise des réglages après un changement d'adresse du site.
// Le stockage local est propre à chaque adresse : sans cela, un visiteur redirigé depuis l'ancienne adresse
// perdrait ses réglages, sa commune « chez moi », ses communes suivies et son refus de la mesure d'audience.
// La page de redirection de l'ancienne adresse les recopie dans le lien, après « # » (partie jamais envoyée
// aux serveurs) ; ce module les range dans le stockage local de la nouvelle adresse, puis efface le lien.
// À importer en premier : etat.ts lit le stockage local dès son chargement.

/** Préfixe du lien de reprise : #reprise=<JSON encodé>. */
export const PREFIXE_REPRISE = '#reprise=';
const TAILLE_MAX = 20_000;

const objet = (v: string) => { const o = JSON.parse(v); return o !== null && typeof o === 'object' && !Array.isArray(o); };
const objetOuNul = (v: string) => JSON.parse(v) === null || objet(v);
const date = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);

/** Clés reprises et validation de leur valeur : une valeur invalide est ignorée, jamais enregistrée. */
export const CLES_REPRISES: Record<string, (v: string) => boolean> = {
  'ccvi-params': objet,
  'ccvi-travail': objetOuNul,
  'ccvi-chezmoi': objetOuNul,
  'hx-lieux': (v) => Array.isArray(JSON.parse(v)),
  'hx-mesure-refusee': (v) => v === '1',
  'hx-premiere-visite': date,
  'hx-derniere-visite': date,
  'hx-retours-envoyes': (v) => /^[\w,-]{0,500}$/.test(v),
};

/**
 * Lit un fragment de reprise et range les valeurs valides dans le stockage.
 * Ne remplace jamais une valeur déjà présente à la nouvelle adresse. Renvoie les clés enregistrées.
 */
export function reprendre(fragment: string, stockage: Pick<Storage, 'getItem' | 'setItem'>): string[] {
  if (!fragment.startsWith(PREFIXE_REPRISE) || fragment.length > TAILLE_MAX) return [];
  let donnees: unknown;
  try { donnees = JSON.parse(decodeURIComponent(fragment.slice(PREFIXE_REPRISE.length))); } catch { return []; }
  if (donnees === null || typeof donnees !== 'object' || Array.isArray(donnees)) return [];
  const repris: string[] = [];
  for (const [cle, valide] of Object.entries(CLES_REPRISES)) {
    const v = (donnees as Record<string, unknown>)[cle];
    if (typeof v !== 'string') continue;
    try {
      if (!valide(v) || stockage.getItem(cle) !== null) continue;
      stockage.setItem(cle, v);
      repris.push(cle);
    } catch { /* valeur illisible ou stockage indisponible : ignorée */ }
  }
  return repris;
}

if (typeof location !== 'undefined' && location.hash.startsWith(PREFIXE_REPRISE)) {
  try { reprendre(location.hash, localStorage); } catch { /* stockage indisponible */ }
  // Le lien affiché et partagé ne garde pas les réglages.
  history.replaceState(history.state, '', `${location.pathname}${location.search}`);
}
