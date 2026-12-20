import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { db } from '../db/db';
import type { Snapshot } from './stats';
import { todayKey } from './dates';

/** Instantané réactif de toutes les données utiles aux statistiques et au coach. */
export function useSnapshot(): Snapshot | undefined {
  return useLiveQuery(async () => {
    const [tasks, goals, habits, habitLogs, health, timeLogs, journal] = await Promise.all([
      db.tasks.toArray(), db.goals.toArray(), db.habits.toArray(), db.habitLogs.toArray(),
      db.health.toArray(), db.timeLogs.toArray(), db.journal.toArray(),
    ]);
    return { tasks, goals, habits, habitLogs, health, timeLogs, journal };
  }, []);
}

/** Clé du jour courant, mise à jour au passage de minuit. */
export function useToday(): string {
  const [k, setK] = useState(todayKey());
  useEffect(() => {
    const id = setInterval(() => setK(todayKey()), 30000);
    return () => clearInterval(id);
  }, []);
  return k;
}

export function useMediaQuery(q: string): boolean {
  const [m, setM] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const on = () => setM(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [q]);
  return m;
}
