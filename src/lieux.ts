// « Mes lieux » : les communes que l'on suit, chacune avec un rôle (j'habite, je vise, ma famille…).
// Enregistrées sur l'appareil seulement (localStorage), sans compte. La commune « J'habite » est le « chez moi »
// historique : la référence de couleur de la carte. Module sans dépendance à la carte : il sert aussi aux pages
// communes statiques.

export type Role = 'habite' | 'vise' | 'travail' | 'famille' | 'coeur';
export interface Lieu {
  code: string;
  nom: string;
  role: Role;
  /** Date d'ajout (AAAA-MM-JJ). */
  ajoute: string;
}

export const ROLES: [Role, string, string][] = [
  ['habite', 'J’habite ici', 'référence de la carte : chaque commune est comparée à celle-ci'],
  ['vise', 'Je vise', 'commune où vous envisagez de vivre'],
  ['travail', 'J’y travaille', ''],
  ['famille', 'Ma famille', 'proches, parents'],
  ['coeur', 'Coup de cœur', 'curiosité, vacances, souvenir'],
];
export const libelleRole = (r: Role) => ROLES.find(([k]) => k === r)?.[1] ?? r;
export const MAX_LIEUX = 12;

const CLE = 'hx-lieux';
/** Ancienne clé du « chez moi » (une seule commune), reprise une fois puis tenue à jour pour les versions précédentes. */
const CLE_CHEZMOI = 'ccvi-chezmoi';

const jour = () => new Date().toISOString().slice(0, 10);
const lireJson = <T>(k: string, defaut: T): T => { try { const v = localStorage.getItem(k); return v == null ? defaut : JSON.parse(v) as T; } catch { return defaut; } };

/** Lieux valides d'une valeur lue (données d'une autre version, modifiées à la main…). */
export function nettoyer(v: unknown): Lieu[] {
  if (!Array.isArray(v)) return [];
  const vus = new Set<string>();
  const out: Lieu[] = [];
  let habite = false;
  for (const x of v) {
    if (!x || typeof x.code !== 'string' || !/^[0-9AB]{5}$/.test(x.code) || typeof x.nom !== 'string' || vus.has(x.code)) continue;
    let role: Role = ROLES.some(([k]) => k === x.role) ? x.role : 'coeur';
    // Une seule commune « J'habite » : la première l'emporte.
    if (role === 'habite') { if (habite) role = 'coeur'; habite = true; }
    vus.add(x.code);
    out.push({ code: x.code, nom: x.nom, role, ajoute: typeof x.ajoute === 'string' ? x.ajoute : jour() });
    if (out.length >= MAX_LIEUX) break;
  }
  return out;
}

let lieux: Lieu[] = (() => {
  const brut = lireJson<unknown>(CLE, null);
  if (brut != null) return nettoyer(brut);
  // Première fois : le « chez moi » enregistré devient le lieu « J'habite ».
  const cm = lireJson<{ code: string; nom: string } | null>(CLE_CHEZMOI, null);
  return cm ? nettoyer([{ ...cm, role: 'habite', ajoute: jour() }]) : [];
})();

const abonnes = new Set<() => void>();
/** Appelé à chaque changement de la liste (ici ou dans un autre onglet). */
export function surChangement(f: () => void) { abonnes.add(f); }

function enregistrer() {
  try {
    localStorage.setItem(CLE, JSON.stringify(lieux));
    const h = habite();
    if (h) localStorage.setItem(CLE_CHEZMOI, JSON.stringify({ code: h.code, nom: h.nom }));
    else localStorage.removeItem(CLE_CHEZMOI);
  } catch { /* stockage indisponible : la liste vaut pour cette visite */ }
  for (const f of abonnes) f();
}
// Liste modifiée dans un autre onglet (page commune ouverte à côté de la carte, par exemple).
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== CLE) return;
    lieux = nettoyer(lireJson<unknown>(CLE, []));
    for (const f of abonnes) f();
  });
}

export const mesLieux = (): readonly Lieu[] => lieux;
export const lieu = (code: string) => lieux.find((l) => l.code === code) ?? null;
export const habite = () => lieux.find((l) => l.role === 'habite') ?? null;

/**
 * Suit une commune avec un rôle, ou change son rôle. « J'habite » est unique : l'ancienne commune passe en « Coup de cœur ».
 * Retourne false si la liste est pleine.
 */
export function suivre(code: string, nom: string, role: Role): boolean {
  const existant = lieu(code);
  if (!existant && lieux.length >= MAX_LIEUX) return false;
  if (role === 'habite') for (const l of lieux) if (l.role === 'habite' && l.code !== code) l.role = 'coeur';
  if (existant) existant.role = role;
  else lieux.push({ code, nom, role, ajoute: jour() });
  enregistrer();
  return true;
}
export function retirer(code: string) {
  lieux = lieux.filter((l) => l.code !== code);
  enregistrer();
}
/** Ordre d'affichage : j'habite, puis les autres rôles, puis l'ordre d'ajout. */
export function lieuxTries(): Lieu[] {
  const rang = (r: Role) => ROLES.findIndex(([k]) => k === r);
  return lieux.map((l, k) => ({ l, k })).sort((a, b) => rang(a.l.role) - rang(b.l.role) || a.k - b.k).map((x) => x.l);
}
