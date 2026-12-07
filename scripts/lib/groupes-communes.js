// Colonnes communales publiées à part et chargées à la demande par le site (src/data.ts, GROUPES) :
// le fichier principal ne garde que ce qu'il faut pour la carte du reste à vivre.
export const GROUPES = {
  ventes: ['pa', 'pm', 'pva', 'pvm', 'eva', 'evm', 'nva', 'nvm'], // DVF : indicateurs Immobilier, fiche, comparateur
  revenus: ['rev'], // niveau de vie Filosofi
  salaires: ['sal', 'salx'], // salaire des emplois locaux : indicateur et mode « emplois locaux »
  appartements: ['la', 'fa'], // loyer appartement toutes typologies : page Méthode
  marche: ['zabc', 'zt', 'enc'], // zonage A/B/C, zone tendue, encadrement des loyers : fiche, comparateur
  territoire: ['rs', 'vac', 'prop', 'hlm', 'cho', 'ice', 'eve', 'evp'], // recensement : logement, emploi, population
  cadre: ['apl', 'fib', 'cat', 'jtc', 'rad', 'gar', 'tc'], // services, risques, mobilité : indicateurs et fiche
  epci: ['ep'], // intercommunalité de rattachement : carte par intercommunalité
  series: ['sva', 'svm'], // prix médians DVF par année : curseur temporel
  typologie: ['typ'], // famille de communes : carte, fiche
  vie: ['pf', 'no2', 'tmo', 'gel', 'eau', 'pxe', 'cam', 'vio', 'dpe', 'con', 'cre', 'irv'], // cadre de vie (3.9) : indicateurs, fiche
};

/** Sépare l'objet communes complet en fichier principal + un fichier par groupe. */
export function decouper(core) {
  const base = { ...core, champs: { ...core.champs } };
  const n = core.cs.length;
  const fichiers = {};
  for (const [nom, cols] of Object.entries(GROUPES)) {
    const g = { v: core.v, n };
    for (const k of cols) {
      if (!Array.isArray(core[k]) || core[k].length !== n) throw new Error(`colonne ${k} absente ou de mauvaise longueur`);
      g[k] = core[k];
      delete base[k];
    }
    fichiers[`communes-${nom}.json`] = g;
  }
  base.groupes = Object.fromEntries(Object.entries(GROUPES).map(([nom, cols]) => [nom, { fichier: `communes-${nom}.json`, colonnes: cols }]));
  return { base, fichiers };
}
