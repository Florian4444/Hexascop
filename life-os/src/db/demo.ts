import { db } from './db';
import type { Goal, Habit, HabitLog, HealthEntry, JournalEntry, Task, TimeLog } from './schema';
import { uid } from '../lib/id';
import { fromKey, lastDays, shiftKey, todayKey } from '../lib/dates';
import { isDue } from '../lib/habits';

// Données d'exemple, à la demande uniquement, pour découvrir l'application.
// Elles sont signalées partout par un bandeau et s'effacent en un clic (Réglages).

function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

export async function loadDemo(): Promise<void> {
  const r = rng(42);
  const today = todayKey();
  const days = lastDays(42, today);
  const t0 = +fromKey(days[0]);
  const at = (d: string, h = 20) => +fromKey(d) + h * 3600000;

  const habits: Habit[] = [
    { name: 'Méditer 10 min', icon: '🧘', area: 'health', frequency: { type: 'daily' }, reminderTime: '07:30' },
    { name: 'Lire 20 pages', icon: '📖', area: 'learning', frequency: { type: 'daily' }, reminderTime: '21:00' },
    { name: 'Sport', icon: '🏃', area: 'health', frequency: { type: 'weekly', times: 3 } },
    { name: 'Pas d\'écran après 22 h', icon: '🌙', area: 'personal', frequency: { type: 'daily' } },
    { name: 'Point budget', icon: '💶', area: 'finance', frequency: { type: 'weekdays', days: [7] } },
  ].map((h, i) => ({ id: uid(), archived: false, order: i, createdAt: t0, updatedAt: t0, reminderTime: null, ...h }) as Habit);
  const success = [0.85, 0.7, 0.5, 0.45, 0.9];
  const logs: HabitLog[] = [];
  for (const d of days) {
    habits.forEach((h, i) => {
      if (d === today && r() < 0.5) return;
      const p = h.frequency.type === 'weekly' ? 0.45 : success[i];
      if ((isDue(h, d) || h.frequency.type === 'weekly') && r() < p) logs.push({ id: `${h.id}|${d}`, habitId: h.id, date: d, done: true, at: at(d) });
    });
  }

  const health: HealthEntry[] = [];
  for (const d of days) {
    if (d === today || r() < 0.12) continue;
    const sleep = Math.round((6 + r() * 2.6) * 2) / 2;
    health.push({
      date: d, sleepHours: sleep, sleepQuality: Math.min(5, Math.max(1, Math.round(sleep - 4 + r()))),
      activityMinutes: r() < 0.35 ? 0 : Math.round(15 + r() * 60), activityType: r() < 0.5 ? 'Marche' : 'Course',
      waterGlasses: Math.round(4 + r() * 5), energy: Math.min(5, Math.max(1, Math.round(sleep - 4.2 + r() * 1.6))),
      mood: Math.min(5, Math.max(1, Math.round(2.5 + r() * 2.5))), note: '', updatedAt: at(d, 22),
    });
  }

  const goalsData: Partial<Goal>[] = [
    { title: 'Courir un semi-marathon', area: 'health', scope: 'personal', horizon: 'year', pinned: true, targetDate: shiftKey(today, 120),
      steps: ['Courir 3 fois par semaine', 'Tenir 10 km sans pause', 'Tenir 15 km', 'S\'inscrire à une course'].map((t, i) => ({ id: uid(), title: t, done: i < 2, doneAt: i < 2 ? at(days[10 + i * 8]) : null })) },
    { title: 'Lancer mon portfolio en ligne', area: 'work', scope: 'professional', horizon: 'month', pinned: true, targetDate: shiftKey(today, 10),
      steps: ['Choisir 5 projets', 'Rédiger les textes', 'Maquette', 'Mise en ligne'].map((t, i) => ({ id: uid(), title: t, done: i < 1, doneAt: i < 1 ? at(days[30]) : null })) },
    { title: 'Lire 24 livres cette année', area: 'learning', scope: 'personal', horizon: 'year', pinned: true, manualProgress: 38, steps: [] },
    { title: 'Épargner 3 000 €', area: 'finance', scope: 'personal', horizon: 'year', manualProgress: 55, steps: [] },
    { title: 'Appeler mes grands-parents', area: 'relations', scope: 'personal', horizon: 'week', steps: [], status: 'done', completedAt: at(days[38]) },
  ];
  const goals: Goal[] = goalsData.map((g) => ({
    id: uid(), title: '', description: '', area: 'personal', scope: 'personal', horizon: 'month', status: 'active', pinned: false,
    steps: [], manualProgress: 0, targetDate: null, createdAt: t0, updatedAt: at(days[36]), completedAt: null, ...g,
  }) as Goal);

  const pool: [string, Task['area'], Task['priority'], number][] = [
    ['Répondre aux mails importants', 'work', 'medium', 30], ['Préparer la réunion d\'équipe', 'work', 'high', 45],
    ['Séance de course', 'health', 'medium', 45], ['Courses de la semaine', 'personal', 'low', 40],
    ['Revoir le budget du mois', 'finance', 'medium', 30], ['Cours en ligne : module suivant', 'learning', 'medium', 60],
    ['Appeler un ami', 'relations', 'low', 20], ['Rédiger le rapport trimestriel', 'work', 'high', 90],
    ['Rangement du bureau', 'personal', 'low', 25], ['Travailler sur le portfolio', 'work', 'high', 60],
  ];
  const tasks: Task[] = [];
  const mk = (d: string | null, i: number, extra: Partial<Task> = {}): Task => {
    const [title, area, priority, duration] = pool[i % pool.length];
    return { id: uid(), title, kind: 'task', date: d, start: null, duration, priority, area, goalId: null, notes: '', done: false, doneAt: null, order: tasks.length, reminder: null, createdAt: t0, updatedAt: t0, ...extra };
  };
  for (const d of days.slice(-21)) {
    if (d >= today) continue;
    const n = 3 + Math.floor(r() * 3);
    for (let k = 0; k < n; k++) {
      const done = r() < 0.72;
      // Une tâche non faite est en général reportée : seules quelques-unes restent en retard.
      if (!done && d < shiftKey(today, -3) && r() < 0.85) continue;
      tasks.push(mk(d, Math.floor(r() * pool.length), { done, doneAt: done ? at(d, 9 + k * 2) : null }));
    }
  }
  tasks.push(
    mk(today, 1, { start: '09:30', priority: 'high' }),
    mk(today, 9, { goalId: goals[1].id }),
    mk(today, 0, { done: true, doneAt: Date.now() - 3600000, start: '08:30' }),
    mk(today, 5),
    mk(today, 6, { start: '18:30' }),
    { ...mk(today, 0), title: 'Dîner d\'anniversaire de Léa', kind: 'event', start: '20:00', duration: 120, area: 'relations', priority: 'high' },
    { ...mk(shiftKey(today, 2), 0), title: 'Rendez-vous médecin', kind: 'event', start: '11:00', duration: 45, area: 'health', priority: 'high' },
    mk(shiftKey(today, 1), 7), mk(null, 8), mk(null, 4), mk(shiftKey(today, -2), 3),
  );

  const journal: JournalEntry[] = days.filter((d) => d < today && r() < 0.5).map((d) => ({
    date: d,
    content: ['Journée dense mais productive. J\'ai avancé sur ce qui comptait.', 'Fatigué ce matin, mieux après la marche du midi.', 'Bonne discussion avec l\'équipe sur les priorités du trimestre.', 'Journée calme. J\'ai pris le temps de lire et de cuisiner.'][Math.floor(r() * 4)],
    wins: ['Rapport bouclé', 'Séance de sport faite malgré la pluie', 'Inbox à zéro', '30 pages lues'][Math.floor(r() * 4)],
    lessons: ['Commencer par la tâche la plus difficile', 'Couper les notifications en concentration', 'Dire non plus tôt'][Math.floor(r() * 3)],
    gratitude: 'Un bon repas partagé', tomorrow: 'Avancer le portfolio', mood: 2 + Math.floor(r() * 4), rating: 2 + Math.floor(r() * 4), updatedAt: at(d, 22),
  }));

  const timeLogs: TimeLog[] = [];
  for (const d of days.slice(-14)) {
    if (d >= today) continue;
    for (const [area, label, base] of [['work', 'Travail profond', 240], ['learning', 'Formation', 40], ['health', 'Sport', 35], ['relations', 'Famille et amis', 60], ['personal', 'Loisirs', 70]] as const) {
      if (r() < 0.25) continue;
      timeLogs.push({ id: uid(), date: d, area, label, minutes: Math.round(base * (0.5 + r())), createdAt: at(d) });
    }
  }

  await db.transaction('rw', [db.habits, db.habitLogs, db.health, db.goals, db.tasks, db.journal, db.timeLogs, db.books, db.learnings, db.skills, db.notes], async () => {
    await db.habits.bulkAdd(habits);
    await db.habitLogs.bulkAdd(logs);
    await db.health.bulkAdd(health);
    await db.goals.bulkAdd(goals);
    await db.tasks.bulkAdd(tasks);
    await db.journal.bulkAdd(journal);
    await db.timeLogs.bulkAdd(timeLogs);
    await db.books.bulkAdd([
      { id: uid(), title: 'Atomic Habits', author: 'James Clear', status: 'done', pages: 320, currentPage: 320, rating: 5, startedAt: days[2], finishedAt: days[20], notes: 'Systèmes > objectifs. S\'améliorer de 1 % par jour.', createdAt: t0, updatedAt: t0 },
      { id: uid(), title: 'Deep Work', author: 'Cal Newport', status: 'reading', pages: 300, currentPage: 140, startedAt: days[25], createdAt: t0, updatedAt: t0 },
      { id: uid(), title: 'Le Mythe de Sisyphe', author: 'Albert Camus', status: 'toread', pages: 190, createdAt: t0, updatedAt: t0 },
    ]);
    await db.learnings.bulkAdd([
      { id: uid(), title: 'Design d\'interfaces', provider: 'Formation en ligne', status: 'inprogress', progress: 60, startedAt: days[5], createdAt: t0, updatedAt: t0 },
      { id: uid(), title: 'Anglais professionnel', provider: 'Cours du soir', status: 'planned', progress: 0, createdAt: t0, updatedAt: t0 },
    ]);
    await db.skills.bulkAdd([
      { id: uid(), name: 'Prise de parole', area: 'work', level: 3, target: 4, history: [{ date: days[0], level: 2 }, { date: days[28], level: 3 }], createdAt: t0, updatedAt: t0 },
      { id: uid(), name: 'Course à pied', area: 'health', level: 2, target: 4, history: [{ date: days[0], level: 2 }], createdAt: t0, updatedAt: t0 },
      { id: uid(), name: 'Figma', area: 'learning', level: 3, target: 5, history: [{ date: days[0], level: 2 }, { date: days[30], level: 3 }], createdAt: t0, updatedAt: t0 },
    ]);
    await db.notes.bulkAdd([
      { id: uid(), kind: 'idea', title: 'Newsletter mensuelle', body: 'Partager chaque mois 3 lectures et 1 apprentissage.', tags: ['projet'], pinned: true, createdAt: at(days[30]), updatedAt: at(days[30]) },
      { id: uid(), kind: 'reflection', title: 'Bilan du mois', body: 'Plus régulier sur le sport. Le soir reste le moment fragile : trop d\'écrans.', tags: ['bilan'], pinned: false, createdAt: at(days[35]), updatedAt: at(days[35]) },
      { id: uid(), kind: 'note', title: 'Citation', body: '« Nous sommes ce que nous faisons de manière répétée. »', tags: ['citation'], pinned: false, createdAt: at(days[12]), updatedAt: at(days[12]) },
    ]);
  });
}
