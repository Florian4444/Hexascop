// Éléments purs partagés par la carte (navigateur) et les pages statiques (compilation Astro) :
// aucun accès au DOM ni au stockage local ici.
import type { Params } from './calc';

export const DEFAUTS: Params = {
  menage: 'seul', enfants: 0, salaire: 2500, salaire2: 2500, salaireMode: 'perso', logement: 'app', surface: 45, km: 0, jours: 18,
  carburant: 'gazole', conso: 6.5, panierBase: 1367, impot: true, aides: true, apport: 0, duree: 25,
};

/** Départements absents de DVF : Alsace-Moselle (livre foncier, géré à part) et Mayotte. */
export const HORS_DVF = new Set(['57', '67', '68', '976']);
export const raisonHorsDvf = (dep: string) =>
  dep === '976' ? 'Mayotte n’est pas couverte par les données de ventes DVF.' : 'L’Alsace-Moselle n’est pas couverte par les données de ventes DVF : la publicité foncière y relève du livre foncier, géré à part.';

/** Échappe le texte inséré dans le HTML (noms de communes, saisies). */
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** « Saint-Étienne-du-Rouvray » → « saint-etienne-du-rouvray ». */
export const slugifier = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/œ/g, 'oe').replace(/æ/g, 'ae').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
/** Adresse d'une page commune, relative à la racine du site : le code Insee garantit l'unicité. */
export const cheminCommune = (nom: string, code: string) => `commune/${slugifier(nom)}-${code.toLowerCase()}/`;
export const cheminDepartement = (nom: string, code: string) => `departement/${code.toLowerCase()}-${slugifier(nom)}/`;
/** Racine du site (BASE_URL avec barre finale, quelle que soit la configuration). */
export const racine = () => import.meta.env.BASE_URL.replace(/\/?$/, '/');
/** Retire l'indentation du HTML produit par les gabarits de chaîne (pages statiques : 35 000 fois). */
export const compact = (html: string) => html.replace(/\s*\n\s*/g, ' ').trim();
