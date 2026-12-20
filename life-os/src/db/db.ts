import Dexie, { type EntityTable } from 'dexie';
import type {
  Book, Goal, Habit, HabitLog, HealthEntry, HistoryEvent, JournalEntry, Learning, Note,
  SettingRow, Skill, Task, TimeLog, WeeklyReview,
} from './schema';

// Base IndexedDB locale. Chaque montée de version doit garder les précédentes (migrations Dexie).
export class LifeDB extends Dexie {
  tasks!: EntityTable<Task, 'id'>;
  goals!: EntityTable<Goal, 'id'>;
  habits!: EntityTable<Habit, 'id'>;
  habitLogs!: EntityTable<HabitLog, 'id'>;
  health!: EntityTable<HealthEntry, 'date'>;
  timeLogs!: EntityTable<TimeLog, 'id'>;
  books!: EntityTable<Book, 'id'>;
  learnings!: EntityTable<Learning, 'id'>;
  skills!: EntityTable<Skill, 'id'>;
  notes!: EntityTable<Note, 'id'>;
  journal!: EntityTable<JournalEntry, 'date'>;
  reviews!: EntityTable<WeeklyReview, 'week'>;
  history!: EntityTable<HistoryEvent, 'id'>;
  settings!: EntityTable<SettingRow, 'key'>;

  constructor(name = 'life-os') {
    super(name);
    this.version(1).stores({
      tasks: 'id, date, done, kind, goalId, doneAt, area',
      goals: 'id, status, horizon, area, pinned, completedAt',
      habits: 'id, archived, order',
      habitLogs: 'id, habitId, date, [habitId+date]',
      health: 'date',
      timeLogs: 'id, date, area',
      books: 'id, status',
      learnings: 'id, status',
      skills: 'id, area',
      notes: 'id, kind, updatedAt, pinned',
      journal: 'date',
      reviews: 'week',
      history: '++id, at, entity',
      settings: 'key',
    });
  }
}

export const db = new LifeDB();

/** Tables sauvegardées et restaurées par l'export complet. */
export const BACKUP_TABLES = [
  'tasks', 'goals', 'habits', 'habitLogs', 'health', 'timeLogs', 'books', 'learnings',
  'skills', 'notes', 'journal', 'reviews', 'history', 'settings',
] as const;
export type BackupTable = (typeof BACKUP_TABLES)[number];
