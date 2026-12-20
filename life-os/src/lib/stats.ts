import type {
  AreaId, DayKey, Goal, Habit, HabitLog, HealthEntry, JournalEntry, Task, TimeLog,
} from '../db/schema';
import { AREAS } from './areas';
import { lastDays, range, shiftKey, todayKey, weekStart } from './dates';
import { goalProgress } from './goals';
import { completionRate, isDue } from './habits';

// Statistiques calculées uniquement à partir des données saisies. Une valeur sans donnée vaut null, jamais 0 inventé.

export interface Snapshot {
  tasks: Task[];
  goals: Goal[];
  habits: Habit[];
  habitLogs: HabitLog[];
  health: HealthEntry[];
  timeLogs: TimeLog[];
  journal: JournalEntry[];
}

export function doneByHabit(logs: HabitLog[]): Map<string, Set<DayKey>> {
  const m = new Map<string, Set<DayKey>>();
  for (const l of logs) {
    if (!l.done) continue;
    if (!m.has(l.habitId)) m.set(l.habitId, new Set());
    m.get(l.habitId)!.add(l.date);
  }
  return m;
}

export const activeHabits = (habits: Habit[]) => habits.filter((h) => !h.archived).sort((a, b) => a.order - b.order);

export interface DayScore {
  date: DayKey;
  tasksDone: number;
  tasksTotal: number;
  habitsDone: number;
  habitsDue: number;
  score: number | null; // 0-1, null si rien n'était prévu
}

/** Progression d'une journée : tâches terminées + habitudes faites, sur ce qui était prévu. */
export function dayScore(s: Pick<Snapshot, 'tasks' | 'habits'>, done: Map<string, Set<DayKey>>, date: DayKey): DayScore {
  const tasks = s.tasks.filter((t) => t.date === date && t.kind === 'task');
  const tasksDone = tasks.filter((t) => t.done).length;
  let habitsDue = 0;
  let habitsDone = 0;
  for (const h of activeHabits(s.habits)) {
    const created = new Date(h.createdAt);
    const createdKey = `${created.getFullYear()}-${String(created.getMonth() + 1).padStart(2, '0')}-${String(created.getDate()).padStart(2, '0')}`;
    if (createdKey > date) continue;
    const isDone = done.get(h.id)?.has(date) ?? false;
    // Une habitude « n fois par semaine » ne compte dans la journée que si elle y est faite.
    if (h.frequency.type === 'weekly') {
      if (isDone) { habitsDue++; habitsDone++; }
      continue;
    }
    if (!isDue(h, date)) continue;
    habitsDue++;
    if (isDone) habitsDone++;
  }
  const total = tasks.length + habitsDue;
  return {
    date, tasksDone, tasksTotal: tasks.length, habitsDone, habitsDue,
    score: total ? (tasksDone + habitsDone) / total : null,
  };
}

export function dayScores(s: Snapshot, days: DayKey[]): DayScore[] {
  const done = doneByHabit(s.habitLogs);
  return days.map((d) => dayScore(s, done, d));
}

/** Jours où au moins une action a été enregistrée (tâche terminée, habitude, journal ou santé). */
export function activeDays(s: Snapshot): Set<DayKey> {
  const set = new Set<DayKey>();
  for (const l of s.habitLogs) if (l.done) set.add(l.date);
  for (const t of s.tasks) if (t.done && t.doneAt) set.add(keyOf(t.doneAt));
  for (const j of s.journal) if (j.content || j.wins || j.lessons || j.gratitude) set.add(j.date);
  for (const h of s.health) set.add(h.date);
  return set;
}

/** Compteur de régularité : jours actifs consécutifs jusqu'à aujourd'hui (aujourd'hui vide ne casse pas la série). */
export function regularityStreak(active: Set<DayKey>, today: DayKey = todayKey()): number {
  let d = active.has(today) ? today : shiftKey(today, -1);
  let n = 0;
  while (active.has(d)) {
    n++;
    d = shiftKey(d, -1);
  }
  return n;
}

export function keyOf(ts: number): DayKey {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function mean(xs: (number | null | undefined)[]): number | null {
  const v = xs.filter((x): x is number => typeof x === 'number' && !Number.isNaN(x));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

/** Taux de réalisation des objectifs : terminés / (terminés + échus non terminés). */
export function goalStats(goals: Goal[], today: DayKey = todayKey()) {
  const done = goals.filter((g) => g.status === 'done');
  const active = goals.filter((g) => g.status === 'active');
  const overdue = active.filter((g) => g.targetDate && g.targetDate < today);
  const decided = done.length + overdue.length;
  return {
    done: done.length,
    active: active.length,
    overdue: overdue.length,
    rate: decided ? done.length / decided : null,
    avgProgress: mean(active.map(goalProgress)),
  };
}

export interface HabitRank {
  habit: Habit;
  rate: number | null;
  done: number;
  expected: number;
}

export function habitRanking(s: Snapshot, days = 30, today: DayKey = todayKey()): HabitRank[] {
  const done = doneByHabit(s.habitLogs);
  const from = shiftKey(today, -(days - 1));
  return activeHabits(s.habits)
    .map((h) => ({ habit: h, ...completionRate(h, done.get(h.id) ?? new Set(), from, today, today) }))
    .sort((a, b) => (b.rate ?? -1) - (a.rate ?? -1));
}

/** Score moyen par semaine (lundi → dimanche) sur les `weeks` dernières semaines. */
export function weeklyScores(s: Snapshot, weeks = 12, today: DayKey = todayKey()) {
  const done = doneByHabit(s.habitLogs);
  const out: { week: DayKey; score: number | null; tasksDone: number; habitsDone: number }[] = [];
  const current = weekStart(today);
  for (let i = weeks - 1; i >= 0; i--) {
    const w = shiftKey(current, -7 * i);
    const days = range(w, shiftKey(w, 6)).filter((d) => d <= today);
    const scores = days.map((d) => dayScore(s, done, d));
    const totals = scores.reduce(
      (a, x) => ({ done: a.done + x.tasksDone + x.habitsDone, total: a.total + x.tasksTotal + x.habitsDue,
        t: a.t + x.tasksDone, h: a.h + x.habitsDone }),
      { done: 0, total: 0, t: 0, h: 0 },
    );
    out.push({ week: w, score: totals.total ? totals.done / totals.total : null, tasksDone: totals.t, habitsDone: totals.h });
  }
  return out;
}

/** Temps déclaré par domaine (journal de temps) sur la période. */
export function timeByArea(logs: TimeLog[], from: DayKey, to: DayKey): { area: AreaId; minutes: number }[] {
  const m = new Map<AreaId, number>();
  for (const l of logs) if (l.date >= from && l.date <= to) m.set(l.area, (m.get(l.area) ?? 0) + l.minutes);
  return AREAS.map((a) => ({ area: a.id, minutes: m.get(a.id) ?? 0 })).filter((x) => x.minutes > 0);
}

/** Progrès par domaine : moyenne des taux disponibles (tâches, habitudes, objectifs). */
export function progressByArea(s: Snapshot, days = 30, today: DayKey = todayKey()) {
  const from = shiftKey(today, -(days - 1));
  const done = doneByHabit(s.habitLogs);
  return AREAS.map((a) => {
    const tasks = s.tasks.filter((t) => t.area === a.id && t.kind === 'task' && t.date && t.date >= from && t.date <= today);
    const taskRate = tasks.length ? tasks.filter((t) => t.done).length / tasks.length : null;
    const habits = activeHabits(s.habits).filter((h) => h.area === a.id);
    let hd = 0;
    let he = 0;
    for (const h of habits) {
      const r = completionRate(h, done.get(h.id) ?? new Set(), from, today, today);
      hd += r.done;
      he += r.expected;
    }
    const habitRate = he ? hd / he : null;
    const goals = s.goals.filter((g) => g.area === a.id && g.status !== 'archived');
    const goalRate = goals.length ? (mean(goals.map(goalProgress)) ?? 0) / 100 : null;
    return { area: a.id, label: a.label, taskRate, habitRate, goalRate, score: mean([taskRate, habitRate, goalRate]), tasks: tasks.length, habits: habits.length, goals: goals.length };
  });
}

/** Série santé sur les n derniers jours (valeurs manquantes = null). */
export function healthSeries(health: HealthEntry[], days: number, today: DayKey = todayKey()) {
  const byDate = new Map(health.map((h) => [h.date, h]));
  return lastDays(days, today).map((d) => ({ date: d, entry: byDate.get(d) ?? null }));
}
