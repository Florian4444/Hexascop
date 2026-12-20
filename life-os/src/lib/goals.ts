import type { Goal, Horizon } from '../db/schema';

export function goalProgress(g: Pick<Goal, 'steps' | 'manualProgress' | 'status'>): number {
  if (g.status === 'done') return 100;
  if (g.steps.length) return Math.round((g.steps.filter((s) => s.done).length / g.steps.length) * 100);
  return Math.max(0, Math.min(100, Math.round(g.manualProgress || 0)));
}

export const HORIZONS: { id: Horizon; label: string; short: string }[] = [
  { id: 'day', label: 'Quotidien', short: 'Jour' },
  { id: 'week', label: 'Hebdomadaire', short: 'Semaine' },
  { id: 'month', label: 'Mensuel', short: 'Mois' },
  { id: 'year', label: 'Annuel', short: 'Année' },
];
export const horizonLabel = (h: Horizon) => HORIZONS.find((x) => x.id === h)?.label ?? h;
