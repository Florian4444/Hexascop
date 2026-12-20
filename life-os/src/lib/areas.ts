import type { AreaId } from '../db/schema';

// Domaines de vie. L'ordre suit la palette catégorielle validée (violet, orange, aqua, bleu, magenta, jaune) :
// chaque domaine garde toujours sa couleur, quel que soit le filtre affiché.
export const AREAS: { id: AreaId; label: string; slot: number }[] = [
  { id: 'personal', label: 'Personnel', slot: 1 },
  { id: 'work', label: 'Travail', slot: 2 },
  { id: 'health', label: 'Santé', slot: 3 },
  { id: 'learning', label: 'Apprentissage', slot: 4 },
  { id: 'relations', label: 'Relations', slot: 5 },
  { id: 'finance', label: 'Finances', slot: 6 },
];

export const areaById = Object.fromEntries(AREAS.map((a) => [a.id, a])) as Record<AreaId, (typeof AREAS)[number]>;
export const areaColor = (id: AreaId): string => `var(--series-${areaById[id]?.slot ?? 1})`;
export const areaLabel = (id: AreaId): string => areaById[id]?.label ?? id;

export const PRIORITIES = [
  { id: 'high', label: 'Haute' },
  { id: 'medium', label: 'Moyenne' },
  { id: 'low', label: 'Basse' },
] as const;
