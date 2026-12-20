import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../src/db/db';
import { createGoal, createHabit, createTask, toggleHabit, toggleTask } from '../src/db/repo';
import { exportAll, importAll, validateBackup, wipeAll } from '../src/db/backup';
import { insights } from '../src/lib/coach';
import { goalStats, regularityStreak } from '../src/lib/stats';
import { todayKey } from '../src/lib/dates';

const snapshot = async () => ({
  tasks: await db.tasks.toArray(), goals: await db.goals.toArray(), habits: await db.habits.toArray(),
  habitLogs: await db.habitLogs.toArray(), health: await db.health.toArray(), timeLogs: await db.timeLogs.toArray(),
  journal: await db.journal.toArray(),
});

describe('données', () => {
  beforeEach(() => wipeAll());

  it('sauvegarde et restauration à l\'identique', async () => {
    const id = await createTask({ title: 'Écrire' });
    await toggleTask((await db.tasks.get(id))!);
    const h = await createHabit({ name: 'Lire' });
    await toggleHabit((await db.habits.get(h))!, todayKey());
    await createGoal({ title: 'Objectif' });
    const backup = await exportAll();
    const json = JSON.parse(JSON.stringify(backup));
    await wipeAll();
    expect(await db.tasks.count()).toBe(0);
    await importAll(validateBackup(json));
    expect((await db.tasks.get(id))?.done).toBe(true);
    expect(await db.habitLogs.count()).toBe(1);
    expect(await db.goals.count()).toBe(1);
  });

  it('refuse un fichier étranger', () => {
    expect(() => validateBackup({ hello: 1 })).toThrow();
    expect(() => validateBackup({ format: 'life-os-backup', version: 1, data: { pirate: [] } })).toThrow();
  });

  it('le coach n\'invente rien sans données', async () => {
    const ins = insights(await snapshot(), { goals: { sleep: 8, water: 8, activity: 30 } });
    expect(ins.map((i) => i.id)).toEqual(['coverage']);
  });

  it('régularité et objectifs', async () => {
    expect(regularityStreak(new Set(['2026-12-18', '2026-12-19']), '2026-12-20')).toBe(2);
    expect(regularityStreak(new Set(['2026-12-18']), '2026-12-20')).toBe(0);
    await createGoal({ title: 'A', status: 'done' });
    await createGoal({ title: 'B', targetDate: '2000-01-01' });
    await createGoal({ title: 'C' });
    const g = goalStats(await db.goals.toArray());
    expect(g.rate).toBe(0.5);
    expect(g.active).toBe(2);
  });
});
