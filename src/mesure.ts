// Mesure d'audience proportionnée (GoatCounter, sans cookie ni script tiers).
//
// Ce qui est envoyé : la page vue (chemin, sans paramètres), le site d'origine, la taille d'écran, et des
// événements d'usage nommés (« fiche-ouverte/recherche », « lieu-suivi/habite »…). Jamais de salaire, de
// composition du ménage, d'adresse ni de texte saisi : les réglages restent sur l'appareil.
//
// Retour des visiteurs (J1, J7, J30) sans identifiant : le navigateur garde seulement la date de sa première visite
// (effacée au bout de 13 mois) et envoie, une fois par jour, le nombre de jours écoulés depuis (« retour/j7 »).
// Les taux de retour se lisent ensuite par simple comptage dans le tableau de bord.
//
// Désactivée : en développement, sans code GoatCounter configuré, pour les robots, si le navigateur demande de ne
// pas être suivi (Do Not Track, Global Privacy Control), ou si l'utilisateur la refuse (Méthode et sources).

const CODE = (import.meta.env.PUBLIC_GOATCOUNTER as string | undefined)?.trim() || '';
const CLE_PREMIERE = 'hx-premiere-visite';
const CLE_DERNIERE = 'hx-derniere-visite';
const CLE_REFUS = 'hx-mesure-refusee';
const CLE_RETOURS = 'hx-retours-envoyes';
/** Durée de vie maximale des repères de mesure (recommandation CNIL : 13 mois). */
const TREIZE_MOIS_MS = 395 * 86_400_000;

const lire = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const ecrire = (k: string, v: string | null) => {
  try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* stockage indisponible */ }
};

/** Date du jour (heure locale), AAAA-MM-JJ. */
export function jourLocal(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
/** Jours entiers entre deux dates AAAA-MM-JJ. */
export function joursEntre(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);
}

/** Événements de retour à envoyer pour une visite, d'après la première et la dernière visite connues. */
export function evenementsRetour(premiere: string | null, derniere: string | null, aujourdhui: string, dejaEnvoyes: string[]): { evenements: string[]; envoyes: string[] } {
  if (!premiere) return { evenements: ['retour/nouveau'], envoyes: [] };
  if (derniere === aujourdhui) return { evenements: [], envoyes: dejaEnvoyes };
  const j = joursEntre(premiere, aujourdhui);
  const evenements: string[] = [];
  const envoyes = [...dejaEnvoyes];
  // Retour exactement à J1, J7, J30 (définition classique), et une seule fois « revenu dans les 7 / 30 jours ».
  if (j === 1 || j === 7 || j === 30) evenements.push(`retour/j${j}`);
  for (const [n, nom] of [[7, 'retour/dans-7-jours'], [30, 'retour/dans-30-jours']] as const) {
    if (j >= 1 && j <= n && !envoyes.includes(nom)) { evenements.push(nom); envoyes.push(nom); }
  }
  evenements.push(j < 7 ? 'visite/semaine-1' : j < 30 ? 'visite/mois-1' : j < 90 ? 'visite/mois-2-3' : 'visite/plus-de-3-mois');
  return { evenements, envoyes };
}

function mesureAutorisee(): boolean {
  if (!CODE || import.meta.env.DEV) return false;
  if (['localhost', '127.0.0.1', ''].includes(location.hostname)) return false;
  const n = navigator as Navigator & { globalPrivacyControl?: boolean };
  if (n.webdriver || n.doNotTrack === '1' || n.globalPrivacyControl) return false;
  return lire(CLE_REFUS) !== '1';
}

/** Mesure refusée par l'utilisateur. */
export const mesureRefusee = () => lire(CLE_REFUS) === '1';
/** Refuse ou accepte la mesure d'audience (efface alors les repères locaux). */
export function refuserMesure(refus: boolean) {
  ecrire(CLE_REFUS, refus ? '1' : null);
  if (refus) for (const k of [CLE_PREMIERE, CLE_DERNIERE, CLE_RETOURS]) ecrire(k, null);
}
/** Mesure possible sur ce site (code configuré). */
export const mesureConfiguree = () => !!CODE;

function envoyer(chemin: string, evenement: boolean, titre = '') {
  if (!mesureAutorisee()) return;
  const q = new URLSearchParams({ p: chemin, s: `${screen.width},${screen.height},${Math.round(devicePixelRatio || 1)}`, rnd: Math.random().toString(36).slice(2) });
  if (evenement) q.set('e', 'true');
  if (titre) q.set('t', titre);
  // Site d'origine seulement pour une page vue, sans le chemin de la page d'origine.
  if (!evenement && document.referrer) {
    try { const r = new URL(document.referrer); if (r.host !== location.host) q.set('r', r.origin); } catch { /* adresse invalide */ }
  }
  const url = `https://${CODE}.goatcounter.com/count?${q}`;
  if (!navigator.sendBeacon?.(url)) { const img = new Image(); img.src = url; }
}

/** Événement d'usage : nom court en kebab-case, avec éventuellement une précision (« fiche-ouverte/recherche »). */
export function evenement(nom: string) {
  envoyer(nom, true);
}

let demarree = false;
/** Page vue et repères de retour : à appeler une fois au chargement de chaque page. */
export function demarrerMesure() {
  if (demarree) return;
  demarree = true;
  if (!mesureAutorisee()) return;
  const chemin = location.pathname;
  envoyer(chemin, false, document.title);
  const aujourdhui = jourLocal();
  let premiere = lire(CLE_PREMIERE);
  // Repère plus vieux que 13 mois : la visite compte comme une première visite.
  if (premiere && Date.now() - Date.parse(`${premiere}T12:00:00Z`) > TREIZE_MOIS_MS) premiere = null;
  const envoyesAvant = premiere ? (lire(CLE_RETOURS) ?? '').split(',').filter(Boolean) : [];
  const { evenements, envoyes } = evenementsRetour(premiere, lire(CLE_DERNIERE), aujourdhui, envoyesAvant);
  for (const e of evenements) evenement(e);
  if (!premiere) ecrire(CLE_PREMIERE, aujourdhui);
  ecrire(CLE_DERNIERE, aujourdhui);
  ecrire(CLE_RETOURS, envoyes.join(',') || null);
  // Durée de la visite, par tranches (une seule fois, quand la page est quittée ou masquée).
  const t0 = performance.now();
  let fini = false;
  const finir = () => {
    if (fini) return;
    fini = true;
    const s = (performance.now() - t0) / 1000;
    evenement(`duree/${s < 30 ? 'moins-30s' : s < 120 ? '30s-2min' : s < 300 ? '2-5min' : s < 900 ? '5-15min' : 'plus-15min'}`);
  };
  addEventListener('pagehide', finir);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') finir(); });
}
