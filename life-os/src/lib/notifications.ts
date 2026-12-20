import { db } from '../db/db';
import { getPrefs } from './settings';
import { nowMinutes, toMinutes, todayKey } from './dates';
import { isDue } from './habits';

// Rappels locaux : vérifiés toutes les 30 s tant que l'application est ouverte (onglet ou application installée).
// Des notifications application fermée demanderaient un serveur de push : prévu en phase 3.

const WINDOW = 5; // minutes de tolérance après l'heure prévue

export function notificationsSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export async function askPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (!notificationsSupported()) return 'unsupported';
  return Notification.requestPermission();
}

async function show(title: string, body: string, tag: string) {
  const reg = await navigator.serviceWorker?.getRegistration?.();
  if (reg) await reg.showNotification(title, { body, tag, icon: './icon.svg' });
  else new Notification(title, { body, tag, icon: './icon.svg' });
}

function firedStore(day: string) {
  const key = `lifeos.fired.${day}`;
  const set = new Set<string>(JSON.parse(localStorage.getItem(key) || '[]'));
  return {
    has: (id: string) => set.has(id),
    add: (id: string) => {
      set.add(id);
      localStorage.setItem(key, JSON.stringify([...set]));
    },
  };
}

const inWindow = (at: number, now: number) => now >= at && now < at + WINDOW;

export async function checkReminders(): Promise<void> {
  if (!notificationsSupported() || Notification.permission !== 'granted') return;
  const prefs = await getPrefs();
  const n = prefs.notifications;
  if (!n.enabled) return;
  const day = todayKey();
  const now = nowMinutes();
  const fired = firedStore(day);
  const fire = async (id: string, title: string, body: string) => {
    if (fired.has(id)) return;
    fired.add(id);
    await show(title, body, id);
  };
  if (n.planning && inWindow(toMinutes(n.planning), now)) {
    const count = await db.tasks.where('date').equals(day).filter((t) => !t.done).count();
    await fire('planning', 'Planifier ma journée', count ? `${count} élément(s) prévus aujourd'hui.` : 'Rien de prévu pour l\'instant : définissez vos 3 priorités.');
  }
  if (n.journal && inWindow(toMinutes(n.journal), now)) {
    await fire('journal', 'Bilan de la journée', 'Trois minutes pour noter une réussite, un apprentissage et la priorité de demain.');
  }
  if (n.habits) {
    const habits = await db.habits.filter((h) => !h.archived && !!h.reminderTime).toArray();
    for (const h of habits) {
      if (!isDue(h, day) || !inWindow(toMinutes(h.reminderTime!), now)) continue;
      const done = await db.habitLogs.get(`${h.id}|${day}`);
      if (!done?.done) await fire(`habit-${h.id}`, `${h.icon} ${h.name}`, 'C\'est le moment de votre habitude.');
    }
  }
  if (n.tasks) {
    const tasks = await db.tasks.where('date').equals(day).filter((t) => !t.done && !!t.start && t.reminder != null).toArray();
    for (const t of tasks) {
      const at = toMinutes(t.start!) - (t.reminder ?? 0);
      if (inWindow(at, now)) await fire(`task-${t.id}`, t.title, t.reminder ? `Dans ${t.reminder} min (${t.start}).` : `Maintenant (${t.start}).`);
    }
  }
}
