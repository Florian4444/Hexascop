import type { Priority, Task } from '../db/schema';
import { toHHMM, toMinutes } from './dates';

// Planification de la journée : place les tâches sans horaire dans les créneaux libres,
// par ordre de priorité, sans jamais déplacer un événement ou une tâche déjà horodatée.

const RANK: Record<Priority, number> = { high: 0, medium: 1, low: 2 };

export interface PlanOptions {
  dayStart: string; // HH:mm
  dayEnd: string; // HH:mm
  notBefore?: number; // minutes depuis minuit (ex. maintenant)
  buffer?: number; // minutes de respiration entre deux blocs
}

export interface Slot {
  start: number;
  end: number;
}

export function busySlots(tasks: Pick<Task, 'start' | 'duration'>[]): Slot[] {
  return tasks
    .filter((t) => t.start)
    .map((t) => ({ start: toMinutes(t.start!), end: toMinutes(t.start!) + Math.max(5, t.duration || 30) }))
    .sort((a, b) => a.start - b.start);
}

export function freeSlots(busy: Slot[], from: number, to: number): Slot[] {
  const out: Slot[] = [];
  let cursor = from;
  for (const b of busy) {
    if (b.end <= cursor) continue;
    if (b.start > cursor) out.push({ start: cursor, end: Math.min(b.start, to) });
    cursor = Math.max(cursor, b.end);
    if (cursor >= to) break;
  }
  if (cursor < to) out.push({ start: cursor, end: to });
  return out.filter((s) => s.end - s.start >= 5);
}

/** Propose un horaire pour chaque tâche non faite et sans horaire. Renvoie id → HH:mm, et les tâches qui ne tiennent pas. */
export function planDay(tasks: Task[], opts: PlanOptions): { placed: Record<string, string>; overflow: string[] } {
  const buffer = opts.buffer ?? 10;
  const from = Math.max(toMinutes(opts.dayStart), roundUp(opts.notBefore ?? 0));
  const to = toMinutes(opts.dayEnd);
  const fixed = tasks.filter((t) => t.start && !(t.done && t.kind === 'task'));
  const busy = busySlots(fixed).map((s) => ({ start: s.start, end: s.end + buffer }));
  const pending = tasks
    .filter((t) => !t.start && !t.done && t.kind === 'task')
    .sort((a, b) => RANK[a.priority] - RANK[b.priority] || a.order - b.order);

  const placed: Record<string, string> = {};
  const overflow: string[] = [];
  let free = freeSlots(busy, from, to);
  for (const t of pending) {
    const need = Math.max(5, t.duration || 30);
    const slot = free.find((s) => s.end - s.start >= need);
    if (!slot) {
      overflow.push(t.id);
      continue;
    }
    placed[t.id] = toHHMM(slot.start);
    busy.push({ start: slot.start, end: slot.start + need + buffer });
    busy.sort((a, b) => a.start - b.start);
    free = freeSlots(busy, from, to);
  }
  return { placed, overflow };
}

function roundUp(min: number, step = 15): number {
  return Math.ceil(min / step) * step;
}

/** Minutes planifiées vs disponibles sur la journée (charge). */
export function dayLoad(tasks: Task[], dayStart: string, dayEnd: string): { planned: number; available: number } {
  const planned = tasks.filter((t) => !t.done || t.kind === 'event').reduce((s, t) => s + (t.duration || 0), 0);
  return { planned, available: toMinutes(dayEnd) - toMinutes(dayStart) };
}

/** Chevauchements entre éléments horodatés (pour avertir l'utilisateur). */
export function overlaps(tasks: Task[]): [string, string][] {
  const timed = tasks.filter((t) => t.start).sort((a, b) => a.start!.localeCompare(b.start!));
  const out: [string, string][] = [];
  for (let i = 0; i < timed.length; i++) {
    const endI = toMinutes(timed[i].start!) + (timed[i].duration || 30);
    for (let j = i + 1; j < timed.length; j++) {
      if (toMinutes(timed[j].start!) >= endI) break;
      out.push([timed[i].id, timed[j].id]);
    }
  }
  return out;
}
