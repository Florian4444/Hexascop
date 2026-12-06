// Régions (code officiel géographique de l'Insee) : les départements des données portent leur code de région.
export const REGIONS: Record<string, string> = {
  '84': 'Auvergne-Rhône-Alpes', '27': 'Bourgogne-Franche-Comté', '53': 'Bretagne', '24': 'Centre-Val de Loire',
  '94': 'Corse', '44': 'Grand Est', '32': 'Hauts-de-France', '11': 'Île-de-France', '28': 'Normandie',
  '75': 'Nouvelle-Aquitaine', '76': 'Occitanie', '52': 'Pays de la Loire', '93': 'Provence-Alpes-Côte d’Azur',
  '01': 'Guadeloupe', '02': 'Martinique', '03': 'Guyane', '04': 'La Réunion', '06': 'Mayotte',
};
export const nomRegion = (code: string | undefined) => (code ? REGIONS[code] ?? code : '');
/** Régions triées par nom (métropole puis outre-mer). */
export const REGIONS_TRIEES = Object.entries(REGIONS).sort(([a, na], [b, nb]) =>
  (Number(a) < 10 ? 1 : 0) - (Number(b) < 10 ? 1 : 0) || na.localeCompare(nb, 'fr'));
