import {
  addDays, differenceInCalendarDays, format, getISODay, parseISO, startOfISOWeek,
} from 'date-fns';
import { fr } from 'date-fns/locale';
import type { DayKey } from '../db/schema';

export const dayKey = (d: Date = new Date()): DayKey => format(d, 'yyyy-MM-dd');
export const fromKey = (k: DayKey): Date => parseISO(k);
export const todayKey = (): DayKey => dayKey(new Date());
export const shiftKey = (k: DayKey, n: number): DayKey => dayKey(addDays(fromKey(k), n));
export const isoDay = (k: DayKey): number => getISODay(fromKey(k)); // 1 lundi … 7 dimanche
export const weekStart = (k: DayKey): DayKey => dayKey(startOfISOWeek(fromKey(k)));
export const daysBetween = (a: DayKey, b: DayKey): number => differenceInCalendarDays(fromKey(b), fromKey(a));

/** Liste des clés jour de `from` à `to` inclus. */
export function range(from: DayKey, to: DayKey): DayKey[] {
  const n = daysBetween(from, to);
  const out: DayKey[] = [];
  for (let i = 0; i <= n; i++) out.push(shiftKey(from, i));
  return out;
}

/** Les `n` derniers jours, se terminant par `end` inclus. */
export const lastDays = (n: number, end: DayKey = todayKey()): DayKey[] => range(shiftKey(end, -(n - 1)), end);

export const fmt = (k: DayKey, pattern: string): string => format(fromKey(k), pattern, { locale: fr });
export const fmtLong = (k: DayKey): string => cap(fmt(k, 'EEEE d MMMM yyyy'));
export const fmtShort = (k: DayKey): string => fmt(k, 'd MMM');
export const fmtWeekday = (k: DayKey): string => cap(fmt(k, 'EEE'));
export const fmtTime = (ts: number): string => format(ts, 'HH:mm');
export const fmtDateTime = (ts: number): string => format(ts, "d MMM yyyy 'à' HH:mm", { locale: fr });

export function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + (m || 0);
}

export function toHHMM(min: number): string {
  const h = Math.floor(min / 60) % 24;
  const m = Math.round(min % 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function nowMinutes(): number {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
}

export function greeting(d = new Date()): string {
  const h = d.getHours();
  if (h < 5) return 'Bonne nuit';
  if (h < 12) return 'Bonjour';
  if (h < 18) return 'Bon après-midi';
  return 'Bonsoir';
}

export function durationLabel(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
}
