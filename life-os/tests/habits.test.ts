import { describe, expect, it } from 'vitest';
import type { Habit } from '../src/db/schema';
import { bestStreak, completionRate, currentStreak, dayStatus, isDue } from '../src/lib/habits';

const created = +new Date('2026-12-01T08:00');
const habit = (frequency: Habit['frequency']): Habit => ({
  id: 'h', name: 'H', icon: '✨', area: 'health', frequency, archived: false, order: 0, createdAt: created, updatedAt: created,
});
const set = (...d: string[]) => new Set(d);

describe('habitudes', () => {
  it('échéance selon les jours ISO', () => {
    const h = habit({ type: 'weekdays', days: [1, 3] });
    expect(isDue(h, '2026-12-14')).toBe(true); // lundi
    expect(isDue(h, '2026-12-15')).toBe(false); // mardi
  });

  it('série quotidienne : aujourd\'hui non coché ne casse pas la série', () => {
    const h = habit({ type: 'daily' });
    const done = set('2026-12-17', '2026-12-18', '2026-12-19');
    expect(currentStreak(h, done, '2026-12-20')).toBe(3);
    done.add('2026-12-20');
    expect(currentStreak(h, done, '2026-12-20')).toBe(4);
    expect(currentStreak(h, set('2026-12-17', '2026-12-18'), '2026-12-20')).toBe(0);
  });

  it('série à jours fixes : les jours de repos ne cassent rien', () => {
    const h = habit({ type: 'weekdays', days: [1, 3, 5] });
    // lun 14, mer 16, ven 18 faits ; on est dimanche 20
    expect(currentStreak(h, set('2026-12-14', '2026-12-16', '2026-12-18'), '2026-12-20')).toBe(3);
  });

  it('série hebdomadaire en semaines', () => {
    const h = habit({ type: 'weekly', times: 2 });
    const done = set('2026-12-01', '2026-12-03', '2026-12-08', '2026-12-10', '2026-12-15', '2026-12-16');
    expect(currentStreak(h, done, '2026-12-20')).toBe(3);
    expect(bestStreak(h, done, '2026-12-20')).toBe(3);
  });

  it('meilleure série', () => {
    const h = habit({ type: 'daily' });
    const done = set('2026-12-01', '2026-12-02', '2026-12-03', '2026-12-05');
    expect(bestStreak(h, done, '2026-12-06')).toBe(3);
  });

  it('taux : ignore avant création et aujourd\'hui non fait', () => {
    const h = habit({ type: 'daily' });
    const r = completionRate(h, set('2026-12-01', '2026-12-02'), '2026-11-20', '2026-12-04', '2026-12-04');
    expect(r.expected).toBe(3); // 1, 2, 3 décembre
    expect(r.done).toBe(2);
    expect(dayStatus(h, set(), '2026-12-03', '2026-12-04')).toBe('missed');
    expect(dayStatus(h, set(), '2026-12-04', '2026-12-04')).toBe('pending');
    expect(dayStatus(h, set(), '2026-11-30', '2026-12-04')).toBe('before');
  });

  it('taux hebdomadaire : semaine en cours sans pénalité', () => {
    const h = habit({ type: 'weekly', times: 3 });
    // semaine du 30/11 (création le 1er) : 6 jours couverts → objectif 3 ; faits 2
    const r = completionRate(h, set('2026-12-01', '2026-12-02'), '2026-12-01', '2026-12-08', '2026-12-08');
    expect(r.expected).toBe(3);
    expect(r.done).toBe(2);
  });
});
