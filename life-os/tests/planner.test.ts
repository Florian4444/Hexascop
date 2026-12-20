import { describe, expect, it } from 'vitest';
import type { Task } from '../src/db/schema';
import { freeSlots, overlaps, planDay } from '../src/lib/planner';
import { planWeek } from '../src/lib/coach';

let n = 0;
const task = (p: Partial<Task>): Task => ({
  id: `t${n++}`, title: 'x', kind: 'task', date: '2026-12-20', start: null, duration: 30, priority: 'medium', area: 'work',
  done: false, order: n, createdAt: 0, updatedAt: 0, ...p,
});

describe('planification', () => {
  it('créneaux libres autour des blocs occupés', () => {
    expect(freeSlots([{ start: 600, end: 660 }], 540, 720)).toEqual([{ start: 540, end: 600 }, { start: 660, end: 720 }]);
  });

  it('place les priorités hautes d\'abord, sans toucher aux horaires fixes', () => {
    const ev = task({ kind: 'event', start: '09:00', duration: 60 });
    const low = task({ priority: 'low', duration: 30 });
    const high = task({ priority: 'high', duration: 60 });
    const { placed, overflow } = planDay([ev, low, high], { dayStart: '08:00', dayEnd: '12:00', buffer: 0 });
    expect(placed[high.id]).toBe('08:00');
    expect(placed[low.id]).toBe('10:00');
    expect(placed[ev.id]).toBeUndefined();
    expect(overflow).toEqual([]);
  });

  it('signale ce qui ne tient pas', () => {
    const big = task({ duration: 300 });
    const { overflow } = planDay([big], { dayStart: '08:00', dayEnd: '10:00' });
    expect(overflow).toEqual([big.id]);
  });

  it('détecte les chevauchements', () => {
    const a = task({ start: '09:00', duration: 60 });
    const b = task({ start: '09:30' });
    const c = task({ start: '11:00' });
    expect(overlaps([a, b, c])).toEqual([[a.id, b.id]]);
  });

  it('organise la semaine sans dépasser la capacité', () => {
    const today = '2026-12-17'; // jeudi → jeu, ven, sam, dim
    const tasks = [
      task({ date: null, duration: 120, priority: 'high' }),
      task({ date: '2026-12-10', duration: 120 }), // en retard
      task({ date: null, duration: 500 }), // trop gros
      task({ date: '2026-12-17', duration: 200 }), // déjà planifiée aujourd'hui
    ];
    const { moves, left } = planWeek(tasks, 240, today);
    expect(moves).toHaveLength(2);
    expect(moves.every((m) => m.to >= today && m.to <= '2026-12-20')).toBe(true);
    expect(moves.find((m) => m.to === today)).toBeUndefined();
    expect(left).toHaveLength(1);
  });
});
