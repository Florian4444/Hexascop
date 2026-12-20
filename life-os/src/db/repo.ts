import { db } from './db';
import type {
  Book, DayKey, Goal, GoalStep, Habit, HealthEntry, HistoryEvent, JournalEntry, Learning, Note,
  Skill, Task, TimeLog, WeeklyReview,
} from './schema';
import { uid } from '../lib/id';
import { todayKey } from '../lib/dates';

// Toutes les écritures passent par ici : horodatage, cohérence et journal d'historique au même endroit.

const now = () => Date.now();

export async function log(e: Omit<HistoryEvent, 'id' | 'at'>): Promise<void> {
  await db.history.add({ ...e, at: now() });
}

/* ---------- Tâches et événements ---------- */

export async function createTask(p: Partial<Task> & { title: string }): Promise<string> {
  const date = p.date === undefined ? todayKey() : p.date;
  const max = await db.tasks.where('date').equals(date ?? '').count();
  const t: Task = {
    id: uid(), kind: 'task', start: null, duration: 30, priority: 'medium', area: 'personal',
    done: false, doneAt: null, order: max, reminder: null, goalId: null, notes: '',
    createdAt: now(), updatedAt: now(), ...p, date,
  };
  await db.tasks.add(t);
  await log({ entity: 'task', entityId: t.id, action: 'create', label: t.title });
  return t.id;
}

export async function updateTask(id: string, patch: Partial<Task>): Promise<void> {
  await db.tasks.update(id, { ...patch, updatedAt: now() });
}

export async function toggleTask(t: Task): Promise<void> {
  const done = !t.done;
  await db.tasks.update(t.id, { done, doneAt: done ? now() : null, updatedAt: now() });
  await log({ entity: 'task', entityId: t.id, action: done ? 'complete' : 'reopen', label: t.title });
}

export async function deleteTask(t: Task): Promise<void> {
  await db.tasks.delete(t.id);
  await log({ entity: 'task', entityId: t.id, action: 'delete', label: t.title });
}

export async function reorderTasks(ids: string[]): Promise<void> {
  await db.transaction('rw', db.tasks, async () => {
    for (let i = 0; i < ids.length; i++) await db.tasks.update(ids[i], { order: i });
  });
}

/* ---------- Objectifs ---------- */

export async function createGoal(p: Partial<Goal> & { title: string }): Promise<string> {
  const g: Goal = {
    id: uid(), area: 'personal', scope: 'personal', horizon: 'month', status: 'active', pinned: false,
    steps: [], manualProgress: 0, targetDate: null, description: '', createdAt: now(), updatedAt: now(),
    completedAt: null, ...p,
  };
  await db.goals.add(g);
  await log({ entity: 'goal', entityId: g.id, action: 'create', label: g.title });
  return g.id;
}

export async function updateGoal(id: string, patch: Partial<Goal>): Promise<void> {
  await db.goals.update(id, { ...patch, updatedAt: now() });
}

export async function setGoalStatus(g: Goal, status: Goal['status']): Promise<void> {
  await db.goals.update(g.id, { status, completedAt: status === 'done' ? now() : null, updatedAt: now() });
  await log({
    entity: 'goal', entityId: g.id, action: status === 'done' ? 'complete' : status === 'active' ? 'reopen' : 'update',
    label: status === 'archived' ? `${g.title} (archivé)` : g.title,
  });
}

export async function toggleStep(g: Goal, stepId: string): Promise<void> {
  const steps: GoalStep[] = g.steps.map((s) =>
    s.id === stepId ? { ...s, done: !s.done, doneAt: !s.done ? now() : null } : s);
  const step = steps.find((s) => s.id === stepId);
  await db.goals.update(g.id, { steps, updatedAt: now() });
  if (step?.done) await log({ entity: 'goal', entityId: g.id, action: 'update', label: `${g.title} · étape « ${step.title} » franchie` });
}

export async function deleteGoal(g: Goal): Promise<void> {
  await db.transaction('rw', [db.goals, db.tasks, db.history], async () => {
    await db.goals.delete(g.id);
    await db.tasks.where('goalId').equals(g.id).modify({ goalId: null });
    await log({ entity: 'goal', entityId: g.id, action: 'delete', label: g.title });
  });
}

/* ---------- Habitudes ---------- */

export async function createHabit(p: Partial<Habit> & { name: string }): Promise<string> {
  const order = await db.habits.count();
  const h: Habit = {
    id: uid(), icon: '✨', area: 'personal', frequency: { type: 'daily' }, reminderTime: null, archived: false,
    order, createdAt: now(), updatedAt: now(), ...p,
  };
  await db.habits.add(h);
  await log({ entity: 'habit', entityId: h.id, action: 'create', label: h.name });
  return h.id;
}

export async function updateHabit(id: string, patch: Partial<Habit>): Promise<void> {
  await db.habits.update(id, { ...patch, updatedAt: now() });
}

export async function toggleHabit(h: Habit, date: DayKey): Promise<void> {
  const id = `${h.id}|${date}`;
  const cur = await db.habitLogs.get(id);
  if (cur?.done) await db.habitLogs.delete(id);
  else {
    await db.habitLogs.put({ id, habitId: h.id, date, done: true, at: now() });
    await log({ entity: 'habit', entityId: h.id, action: 'complete', label: h.name });
  }
}

export async function deleteHabit(h: Habit): Promise<void> {
  await db.transaction('rw', [db.habits, db.habitLogs, db.history], async () => {
    await db.habits.delete(h.id);
    await db.habitLogs.where('habitId').equals(h.id).delete();
    await log({ entity: 'habit', entityId: h.id, action: 'delete', label: h.name });
  });
}

/* ---------- Santé, énergie, temps ---------- */

export async function saveHealth(date: DayKey, patch: Partial<HealthEntry>): Promise<void> {
  const cur = await db.health.get(date);
  await db.health.put({ ...(cur ?? { date }), ...patch, date, updatedAt: now() });
}

export async function addTimeLog(p: Omit<TimeLog, 'id' | 'createdAt'>): Promise<void> {
  await db.timeLogs.add({ ...p, id: uid(), createdAt: now() });
}

export async function deleteTimeLog(id: string): Promise<void> {
  await db.timeLogs.delete(id);
}

/* ---------- Développement personnel ---------- */

export async function saveBook(p: Partial<Book> & { title: string }, id?: string): Promise<void> {
  if (id) {
    const prev = await db.books.get(id);
    await db.books.update(id, { ...p, updatedAt: now() });
    if (prev && prev.status !== 'done' && p.status === 'done') await log({ entity: 'book', entityId: id, action: 'complete', label: p.title });
    return;
  }
  const b: Book = { id: uid(), status: 'toread', createdAt: now(), updatedAt: now(), ...p };
  await db.books.add(b);
  await log({ entity: 'book', entityId: b.id, action: b.status === 'done' ? 'complete' : 'create', label: b.title });
}

export async function deleteBook(b: Book): Promise<void> {
  await db.books.delete(b.id);
  await log({ entity: 'book', entityId: b.id, action: 'delete', label: b.title });
}

export async function saveLearning(p: Partial<Learning> & { title: string }, id?: string): Promise<void> {
  if (id) {
    const prev = await db.learnings.get(id);
    await db.learnings.update(id, { ...p, updatedAt: now() });
    if (prev && prev.status !== 'done' && p.status === 'done') await log({ entity: 'learning', entityId: id, action: 'complete', label: p.title });
    return;
  }
  const l: Learning = { id: uid(), status: 'planned', progress: 0, createdAt: now(), updatedAt: now(), ...p };
  await db.learnings.add(l);
  await log({ entity: 'learning', entityId: l.id, action: 'create', label: l.title });
}

export async function deleteLearning(l: Learning): Promise<void> {
  await db.learnings.delete(l.id);
  await log({ entity: 'learning', entityId: l.id, action: 'delete', label: l.title });
}

export async function saveSkill(p: Partial<Skill> & { name: string }, id?: string): Promise<void> {
  if (id) {
    const prev = await db.skills.get(id);
    const history = prev ? [...prev.history] : [];
    if (prev && p.level !== undefined && p.level !== prev.level) {
      history.push({ date: todayKey(), level: p.level });
      await log({ entity: 'skill', entityId: id, action: 'update', label: `${p.name} : niveau ${prev.level} → ${p.level}` });
    }
    await db.skills.update(id, { ...p, history, updatedAt: now() });
    return;
  }
  const level = p.level ?? 1;
  const s: Skill = {
    id: uid(), area: 'learning', level, target: 4, history: [{ date: todayKey(), level }],
    createdAt: now(), updatedAt: now(), ...p,
  };
  await db.skills.add(s);
  await log({ entity: 'skill', entityId: s.id, action: 'create', label: s.name });
}

export async function deleteSkill(s: Skill): Promise<void> {
  await db.skills.delete(s.id);
  await log({ entity: 'skill', entityId: s.id, action: 'delete', label: s.name });
}

/* ---------- Notes, idées, réflexions ---------- */

export async function saveNote(p: Partial<Note> & { kind: Note['kind'] }, id?: string): Promise<string> {
  if (id) {
    await db.notes.update(id, { ...p, updatedAt: now() });
    return id;
  }
  const n: Note = { id: uid(), title: '', body: '', tags: [], pinned: false, createdAt: now(), updatedAt: now(), ...p };
  await db.notes.add(n);
  await log({ entity: 'note', entityId: n.id, action: 'create', label: n.title || 'Note sans titre' });
  return n.id;
}

export async function deleteNote(n: Note): Promise<void> {
  await db.notes.delete(n.id);
  await log({ entity: 'note', entityId: n.id, action: 'delete', label: n.title || 'Note sans titre' });
}

/* ---------- Journal et bilans ---------- */

export const EMPTY_JOURNAL = (date: DayKey): JournalEntry => ({
  date, content: '', wins: '', lessons: '', gratitude: '', tomorrow: '', mood: null, rating: null, updatedAt: 0,
});

export async function saveJournal(date: DayKey, patch: Partial<JournalEntry>): Promise<void> {
  const cur = (await db.journal.get(date)) ?? EMPTY_JOURNAL(date);
  const isNew = !cur.updatedAt;
  await db.journal.put({ ...cur, ...patch, date, updatedAt: now() });
  if (isNew) await log({ entity: 'journal', entityId: date, action: 'create', label: `Journal du ${date}` });
}

export async function deleteJournal(date: DayKey): Promise<void> {
  await db.journal.delete(date);
  await log({ entity: 'journal', entityId: date, action: 'delete', label: `Journal du ${date}` });
}

export async function saveReview(r: Omit<WeeklyReview, 'createdAt' | 'updatedAt'>): Promise<void> {
  const cur = await db.reviews.get(r.week);
  await db.reviews.put({ ...r, createdAt: cur?.createdAt ?? now(), updatedAt: now() });
  if (!cur) await log({ entity: 'review', entityId: r.week, action: 'create', label: `Bilan de la semaine du ${r.week}` });
}
