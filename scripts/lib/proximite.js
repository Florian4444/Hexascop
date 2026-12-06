// Recherche du point le plus proche (distance à vol d'oiseau) à l'aide d'une grille régulière en degrés.

const R = 6371; // rayon terrestre moyen (km)
const rad = Math.PI / 180;

/** Distance du grand cercle entre deux points [lon, lat], en km. */
export function distanceKm(lon1, lat1, lon2, lat2) {
  const dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

/**
 * Index de points [{lon, lat, ...}] ; plusProche(lon, lat) renvoie { point, km } ou null au-delà de maxKm.
 * Les anneaux de cellules sont parcourus jusqu'à ce qu'aucune cellule plus lointaine ne puisse faire mieux.
 */
export function indexPoints(points, { cellule = 0.1, maxKm = 400 } = {}) {
  const grille = new Map();
  const cle = (i, j) => i * 100000 + j;
  for (const p of points) {
    if (!Number.isFinite(p.lon) || !Number.isFinite(p.lat)) continue;
    const k = cle(Math.floor(p.lon / cellule), Math.floor(p.lat / cellule));
    if (!grille.has(k)) grille.set(k, []);
    grille.get(k).push(p);
  }
  const kmParCelluleLat = cellule * 111.19;
  return {
    taille: points.length,
    plusProche(lon, lat) {
      if (!grille.size || lon == null || lat == null) return null;
      const ci = Math.floor(lon / cellule), cj = Math.floor(lat / cellule);
      // Une cellule en longitude est plus étroite qu'en latitude : on borne par la plus petite des deux.
      const kmParCellule = Math.min(kmParCelluleLat, kmParCelluleLat * Math.cos(Math.min(89, Math.abs(lat) + cellule) * rad));
      let best = null, bestKm = Infinity;
      const maxAnneau = Math.ceil(maxKm / kmParCellule) + 1;
      for (let r = 0; r <= maxAnneau; r++) {
        // Tout point d'un anneau r est au moins à (r - 1) cellules du point de départ.
        if (best && (r - 1) * kmParCellule > bestKm) break;
        for (let i = ci - r; i <= ci + r; i++) {
          for (let j = cj - r; j <= cj + r; j++) {
            if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r) continue;
            const l = grille.get(cle(i, j));
            if (!l) continue;
            for (const p of l) {
              const d = distanceKm(lon, lat, p.lon, p.lat);
              if (d < bestKm) { bestKm = d; best = p; }
            }
          }
        }
      }
      return best && bestKm <= maxKm ? { point: best, km: bestKm } : null;
    },
  };
}
