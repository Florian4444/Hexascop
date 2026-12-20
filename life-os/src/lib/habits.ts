import type { DayKey, Habit } from '../db/schema';
import { dayKey, isoDay, range, shiftKey, todayKey, weekStart } from './dates';

// Logique pure des habitudes : échéances, séries, taux de régularité. Testée dans tests/habits.test.ts.

export function isDue(habit: Pick<Habit, 'frequency'>, day: DayKey): boolean {
  const f = habit.frequency;
  if (f.type === 'daily' || f.type === 'weekly') return true;
  return f.days.includes(isoDay(day));
}

export function frequencyLabel(habit: Pick<Habit, 'frequency'>): string {
  const f = habit.frequency;
  if (f.type === 'daily') return 'Tous les jours';
  if (f.type === 'weekly') return `${f.times} fois par semaine`;
  const names = ['', 'lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'];
  if (f.days.length === 5 && [1, 2, 3, 4, 5].every((d) => f.days.includes(d))) return 'En semaine';
  return [...f.days].sort().map((d) => names[d]).join(', ');
}

const startKey = (habit: Pick<Habit, 'createdAt'>): DayKey => dayKey(new Date(habit.createdAt));

/**
 * Série en cours. Habitudes quotidiennes ou à jours fixes : jours dus consécutifs réalisés.
 * Aujourd'hui non encore coché ne casse pas la série (la journée n'est pas finie).
 * Habitudes « n fois par semaine » : semaines consécutives où l'objectif est atteint.
 */
export function currentStreak(habit: Habit, done: Set<DayKey>, today: DayKey = todayKey()): number {
  const first = startKey(habit);
  if (habit.frequency.type === 'weekly') {
    const times = habit.frequency.times;
    let week = weekStart(today);
    let n = 0;
    const countWeek = (w: DayKey) => range(w, shiftKey(w, 6)).filter((d) => done.has(d)).length;
    if (countWeek(week) >= times) n++;
    week = shiftKey(week, -7);
    while (shiftKey(week, 6) >= first && countWeek(week) >= times) {
      n++;
      week = shiftKey(week, -7);
    }
    return n;
  }
  let n = 0;
  let d = today;
  if (isDue(habit, d) && !done.has(d)) d = shiftKey(d, -1);
  while (d >= first || done.has(d)) {
    if (isDue(habit, d)) {
      if (!done.has(d)) break;
      n++;
    }
    d = shiftKey(d, -1);
    if (n > 3650) break;
  }
  return n;
}

/** Meilleure série depuis la création (même unité que currentStreak). */
export function bestStreak(habit: Habit, done: Set<DayKey>, today: DayKey = todayKey()): number {
  const sorted = [...done].sort();
  const first = sorted[0] && sorted[0] < startKey(habit) ? sorted[0] : startKey(habit);
  if (first > today) return 0;
  if (habit.frequency.type === 'weekly') {
    const times = habit.frequency.times;
    let best = 0;
    let run = 0;
    for (let w = weekStart(first); w <= today; w = shiftKey(w, 7)) {
      const c = range(w, shiftKey(w, 6)).filter((d) => done.has(d)).length;
      if (c >= times) best = Math.max(best, ++run);
      else if (shiftKey(w, 6) < today) run = 0;
    }
    return best;
  }
  let best = 0;
  let run = 0;
  for (const d of range(first, today)) {
    if (!isDue(habit, d)) continue;
    if (done.has(d)) best = Math.max(best, ++run);
    else if (d < today) run = 0;
  }
  return best;
}

/**
 * Taux de régularité sur une période : réalisés / attendus.
 * Les jours antérieurs à la création de l'habitude ne comptent pas ; aujourd'hui compte seulement s'il est fait.
 */
export function completionRate(
  habit: Habit, done: Set<DayKey>, from: DayKey, to: DayKey, today: DayKey = todayKey(),
): { done: number; expected: number; rate: number | null } {
  const start = from < startKey(habit) ? startKey(habit) : from;
  if (start > to) return { done: 0, expected: 0, rate: null };
  if (habit.frequency.type === 'weekly') {
    const times = habit.frequency.times;
    let d = 0;
    let e = 0;
    for (let w = weekStart(start); w <= to; w = shiftKey(w, 7)) {
      const days = range(w, shiftKey(w, 6)).filter((x) => x >= start && x <= to);
      const c = days.filter((x) => done.has(x)).length;
      if (!days.length) continue;
      // Semaine terminée : objectif au prorata des jours couverts. Semaine en cours : seul ce qui est fait compte.
      const finished = shiftKey(w, 6) < today;
      const exp = finished ? Math.max(1, Math.round((times * days.length) / 7)) : Math.min(c, times);
      d += Math.min(c, exp);
      e += exp;
    }
    return { done: d, expected: e, rate: e ? Math.min(1, d / e) : null };
  }
  let d = 0;
  let e = 0;
  for (const day of range(start, to)) {
    if (!isDue(habit, day)) continue;
    if (day === today && !done.has(day)) continue;
    if (day > today) continue;
    e++;
    if (done.has(day)) d++;
  }
  return { done: d, expected: e, rate: e ? d / e : null };
}

export type DayStatus = 'done' | 'missed' | 'rest' | 'pending' | 'future' | 'before';

export function dayStatus(habit: Habit, done: Set<DayKey>, day: DayKey, today: DayKey = todayKey()): DayStatus {
  if (done.has(day)) return 'done';
  if (day > today) return 'future';
  if (day < startKey(habit)) return 'before';
  if (!isDue(habit, day) || habit.frequency.type === 'weekly') return 'rest';
  if (day === today) return 'pending';
  return 'missed';
}
