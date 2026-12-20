import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';

export type WidgetId =
  | 'progress' | 'tasks' | 'goals' | 'habits' | 'wellbeing' | 'week' | 'streak' | 'journal' | 'coach' | 'events';

export const WIDGETS: { id: WidgetId; label: string; wide?: boolean }[] = [
  { id: 'progress', label: 'Progression du jour' },
  { id: 'tasks', label: 'Tâches à venir' },
  { id: 'habits', label: 'Habitudes du jour' },
  { id: 'goals', label: 'Objectifs prioritaires' },
  { id: 'wellbeing', label: 'Sommeil et énergie' },
  { id: 'week', label: 'Progression hebdomadaire', wide: true },
  { id: 'streak', label: 'Compteur de régularité' },
  { id: 'events', label: 'Événements importants' },
  { id: 'journal', label: 'Journal' },
  { id: 'coach', label: 'Coach' },
];

export interface Prefs {
  name: string;
  onboarded: boolean;
  demo: boolean;
  theme: 'dark' | 'light';
  dayStart: string;
  dayEnd: string;
  goals: { sleep: number; water: number; activity: number };
  widgets: { id: WidgetId; visible: boolean }[];
  notifications: {
    enabled: boolean;
    planning: string | null; // rappel de planification du matin
    journal: string | null; // rappel du bilan du soir
    habits: boolean; // rappels définis sur chaque habitude
    tasks: boolean; // rappels définis sur chaque tâche ou événement
  };
  lock: { enabled: boolean; salt?: string; hash?: string; autoLockMin: number };
  lastBackupAt: number | null;
}

export const DEFAULT_PREFS: Prefs = {
  name: '',
  onboarded: false,
  demo: false,
  theme: 'dark',
  dayStart: '08:00',
  dayEnd: '20:00',
  goals: { sleep: 8, water: 8, activity: 30 },
  widgets: WIDGETS.map((w) => ({ id: w.id, visible: true })),
  notifications: { enabled: false, planning: '08:30', journal: '21:30', habits: true, tasks: true },
  lock: { enabled: false, autoLockMin: 10 },
  lastBackupAt: null,
};

/** Fusionne les préférences enregistrées avec les valeurs par défaut (nouveaux widgets inclus). */
export function normalizePrefs(raw: Partial<Prefs> | undefined): Prefs {
  const p = { ...DEFAULT_PREFS, ...(raw ?? {}) } as Prefs;
  p.goals = { ...DEFAULT_PREFS.goals, ...(raw?.goals ?? {}) };
  p.notifications = { ...DEFAULT_PREFS.notifications, ...(raw?.notifications ?? {}) };
  p.lock = { ...DEFAULT_PREFS.lock, ...(raw?.lock ?? {}) };
  const known = new Set(WIDGETS.map((w) => w.id));
  const saved = (raw?.widgets ?? []).filter((w) => known.has(w.id));
  const missing = WIDGETS.filter((w) => !saved.some((s) => s.id === w.id)).map((w) => ({ id: w.id, visible: true }));
  p.widgets = [...saved, ...missing];
  return p;
}

export async function getPrefs(): Promise<Prefs> {
  const row = await db.settings.get('prefs');
  return normalizePrefs(row?.value as Partial<Prefs> | undefined);
}

export async function setPrefs(patch: Partial<Prefs>): Promise<void> {
  const cur = await getPrefs();
  await db.settings.put({ key: 'prefs', value: { ...cur, ...patch } });
}

export function usePrefs(): Prefs | undefined {
  return useLiveQuery(async () => getPrefs(), []);
}
