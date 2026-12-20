import type { DayKey, Task } from '../db/schema';
import type { Prefs } from './settings';
import { fmtLong, lastDays, shiftKey, todayKey, weekStart, range, isoDay } from './dates';
import { goalProgress } from './goals';
import {
  type Snapshot, activeDays, dayScores, habitRanking, mean,
} from './stats';

// Coach local : règles transparentes appliquées aux seules données enregistrées.
// Chaque conseil cite les chiffres sur lesquels il s'appuie ; sans données suffisantes, il le dit.

export type Tone = 'positive' | 'attention' | 'info';

export interface Insight {
  id: string;
  tone: Tone;
  title: string;
  detail: string;
  basis: string; // données utilisées, affichées à l'utilisateur
  action?: { label: string; to: string };
}

const pct = (x: number) => `${Math.round(x * 100)} %`;
const one = (x: number) => x.toLocaleString('fr-FR', { maximumFractionDigits: 1 });

export function dataCoverage(s: Snapshot, days = 14, today: DayKey = todayKey()) {
  const window = new Set(lastDays(days, today));
  const active = [...activeDays(s)].filter((d) => window.has(d)).length;
  return { days, active };
}

export function insights(s: Snapshot, prefs: Pick<Prefs, 'goals'>, today: DayKey = todayKey()): Insight[] {
  const out: Insight[] = [];
  const cov = dataCoverage(s, 14, today);
  if (cov.active < 3) {
    out.push({
      id: 'coverage', tone: 'info', title: 'Pas encore assez de données pour une analyse fiable',
      detail: "Je n'analyse que ce que vous enregistrez ici. Cochez vos habitudes, terminez des tâches et renseignez sommeil et énergie quelques jours : les recommandations apparaîtront d'elles-mêmes.",
      basis: `${cov.active} jour(s) avec des données sur les 14 derniers.`,
      action: { label: 'Saisir ma journée', to: '/health' },
    });
  }

  // Habitudes : la plus fragile et la plus solide sur 14 jours.
  const ranking = habitRanking(s, 14, today).filter((r) => r.rate !== null && r.expected >= 4);
  if (ranking.length) {
    const best = ranking[0];
    const worst = ranking[ranking.length - 1];
    if (best.rate! >= 0.8) {
      out.push({
        id: 'habit-best', tone: 'positive', title: `« ${best.habit.name} » est bien ancrée`,
        detail: 'Cette régularité est un bon point d\'appui : greffez-y une nouvelle habitude juste après (« après X, je fais Y »).',
        basis: `${best.done} fois sur ${best.expected} attendues en 14 jours (${pct(best.rate!)}).`,
      });
    }
    if (worst !== best && worst.rate! < 0.5) {
      out.push({
        id: 'habit-worst', tone: 'attention', title: `« ${worst.habit.name} » décroche`,
        detail: 'Réduisez la barre plutôt que de forcer : une version de 2 minutes, ou une fréquence plus basse que vous tiendrez à coup sûr.',
        basis: `${worst.done} fois sur ${worst.expected} attendues en 14 jours (${pct(worst.rate!)}).`,
        action: { label: 'Ajuster l\'habitude', to: '/habits' },
      });
    }
  }

  // Tâches : taux de réalisation et surcharge sur 7 jours.
  const week = lastDays(7, today);
  const tasks7 = s.tasks.filter((t) => t.kind === 'task' && t.date && week.includes(t.date) && t.date < today);
  if (tasks7.length >= 5) {
    const rate = tasks7.filter((t) => t.done).length / tasks7.length;
    const perDay = tasks7.length / 6;
    if (rate < 0.6) {
      out.push({
        id: 'tasks-overload', tone: 'attention', title: 'Vos journées sont plus chargées que ce que vous réalisez',
        detail: `Planifiez environ ${Math.max(1, Math.round(perDay * rate))} tâches par jour et gardez les autres en réserve : terminer ce qui est prévu motive davantage que tout prévoir.`,
        basis: `${tasks7.filter((t) => t.done).length} tâches terminées sur ${tasks7.length} prévues ces 6 derniers jours (${pct(rate)}).`,
        action: { label: 'Organiser ma semaine', to: '/coach?tab=week' },
      });
    } else if (rate >= 0.85) {
      out.push({
        id: 'tasks-good', tone: 'positive', title: 'Vous tenez vos engagements',
        detail: 'Votre planification est réaliste. Vous pouvez réserver un bloc par jour à l\'objectif qui compte le plus.',
        basis: `${pct(rate)} des tâches prévues ces 6 derniers jours sont terminées.`,
      });
    }
  }
  const overdue = s.tasks.filter((t) => t.kind === 'task' && !t.done && t.date && t.date < today);
  if (overdue.length) {
    out.push({
      id: 'tasks-overdue', tone: 'attention', title: `${overdue.length} tâche${overdue.length > 1 ? 's' : ''} en retard`,
      detail: 'Pour chacune, décidez : la replanifier, la déléguer ou la supprimer. Une liste en retard pèse plus qu\'elle ne sert.',
      basis: `Tâches non terminées dont la date est passée.`,
      action: { label: 'Voir aujourd\'hui', to: '/today' },
    });
  }

  // Sommeil et énergie.
  const health7 = s.health.filter((h) => week.includes(h.date));
  const sleep7 = health7.map((h) => h.sleepHours).filter((x): x is number => typeof x === 'number');
  if (sleep7.length >= 4) {
    const avg = mean(sleep7)!;
    const goal = prefs.goals.sleep;
    if (avg < goal - 0.5) {
      out.push({
        id: 'sleep-low', tone: 'attention', title: 'Sommeil en dessous de votre objectif',
        detail: 'Fixez une heure de coucher et un rappel 30 minutes avant ; avancer le coucher de 15 minutes par semaine est plus tenable qu\'un grand changement.',
        basis: `Moyenne ${one(avg)} h sur ${sleep7.length} nuits saisies, objectif ${goal} h.`,
        action: { label: 'Suivi du sommeil', to: '/health' },
      });
    } else {
      out.push({
        id: 'sleep-ok', tone: 'positive', title: 'Sommeil conforme à votre objectif',
        detail: 'Gardez des horaires réguliers, y compris le week-end.',
        basis: `Moyenne ${one(avg)} h sur ${sleep7.length} nuits saisies, objectif ${goal} h.`,
      });
    }
  }
  // Lien sommeil → énergie sur 30 jours, seulement avec assez de points de chaque côté.
  const health30 = s.health.filter((h) => h.date >= shiftKey(today, -29));
  const withBoth = health30.filter((h) => typeof h.sleepHours === 'number' && typeof h.energy === 'number');
  const rested = withBoth.filter((h) => h.sleepHours! >= prefs.goals.sleep);
  const short = withBoth.filter((h) => h.sleepHours! < prefs.goals.sleep);
  if (rested.length >= 3 && short.length >= 3) {
    const eR = mean(rested.map((h) => h.energy))!;
    const eS = mean(short.map((h) => h.energy))!;
    if (eR - eS >= 0.5) {
      out.push({
        id: 'sleep-energy', tone: 'info', title: 'Votre énergie suit votre sommeil',
        detail: 'Dans vos données, les jours où vous dormez assez, votre énergie est nettement plus haute. C\'est un levier concret à protéger.',
        basis: `Énergie moyenne ${one(eR)}/5 après ≥ ${prefs.goals.sleep} h (${rested.length} jours) contre ${one(eS)}/5 sinon (${short.length} jours). Corrélation observée, pas une preuve de cause.`,
      });
    }
  }
  const energy7 = health7.map((h) => h.energy).filter((x): x is number => typeof x === 'number');
  if (energy7.length >= 4 && mean(energy7)! <= 2.5) {
    out.push({
      id: 'energy-low', tone: 'attention', title: 'Énergie basse cette semaine',
      detail: 'Allégez les journées à venir : placez une seule tâche exigeante le matin et gardez des pauses réelles.',
      basis: `Énergie moyenne ${one(mean(energy7)!)}/5 sur ${energy7.length} jours saisis.`,
    });
  }
  const water7 = health7.map((h) => h.waterGlasses).filter((x): x is number => typeof x === 'number');
  if (water7.length >= 4 && mean(water7)! < prefs.goals.water * 0.75) {
    out.push({
      id: 'water-low', tone: 'info', title: 'Hydratation à renforcer',
      detail: 'Associez un verre d\'eau à des moments fixes : réveil, chaque repas, retour à la maison.',
      basis: `${one(mean(water7)!)} verres par jour en moyenne (${water7.length} jours saisis), objectif ${prefs.goals.water}.`,
    });
  }

  // Objectifs.
  const active = s.goals.filter((g) => g.status === 'active');
  const noSteps = active.filter((g) => !g.steps.length && g.horizon !== 'day');
  if (noSteps.length) {
    out.push({
      id: 'goals-steps', tone: 'info', title: `${noSteps.length} objectif${noSteps.length > 1 ? 's' : ''} sans étapes`,
      detail: `Décomposez « ${noSteps[0].title} » en 3 à 5 étapes concrètes : la prochaine action devient évidente.`,
      basis: 'Objectifs actifs (hors quotidiens) sans aucune étape définie.',
      action: { label: 'Mes objectifs', to: '/goals' },
    });
  }
  const atRisk = active.filter((g) => g.targetDate && g.targetDate >= today && g.targetDate <= shiftKey(today, 14) && goalProgress(g) < 50);
  for (const g of atRisk.slice(0, 2)) {
    out.push({
      id: `goal-risk-${g.id}`, tone: 'attention', title: `« ${g.title} » arrive à échéance`,
      detail: 'Bloquez un créneau dédié cette semaine, ou décalez l\'échéance honnêtement : les deux valent mieux qu\'un objectif subi.',
      basis: `Échéance le ${fmtLong(g.targetDate!)}, avancement ${goalProgress(g)} %.`,
      action: { label: 'Voir l\'objectif', to: '/goals' },
    });
  }
  const stale = active.filter((g) => Date.now() - g.updatedAt > 14 * 86400000);
  if (stale.length) {
    out.push({
      id: 'goals-stale', tone: 'info', title: `${stale.length} objectif${stale.length > 1 ? 's' : ''} sans mouvement depuis 2 semaines`,
      detail: 'Est-il toujours prioritaire ? Si oui, planifiez une étape ; sinon, archivez-le pour alléger votre attention.',
      basis: `Exemple : « ${stale[0].title} ».`,
      action: { label: 'Mes objectifs', to: '/goals' },
    });
  }
  const highShare = s.tasks.filter((t) => t.kind === 'task' && !t.done && t.date && t.date >= today);
  if (highShare.length >= 6) {
    const h = highShare.filter((t) => t.priority === 'high').length / highShare.length;
    if (h > 0.5) {
      out.push({
        id: 'priorities', tone: 'info', title: 'Trop de priorités hautes',
        detail: 'Quand tout est prioritaire, rien ne l\'est. Gardez au plus 3 priorités hautes par jour.',
        basis: `${pct(h)} des ${highShare.length} tâches à venir sont en priorité haute.`,
      });
    }
  }

  // Journal.
  const j7 = s.journal.filter((j) => week.includes(j.date) && (j.content || j.wins || j.lessons)).length;
  if (cov.active >= 3 && j7 <= 1) {
    out.push({
      id: 'journal', tone: 'info', title: 'Prenez 3 minutes pour votre bilan du soir',
      detail: 'Trois lignes suffisent : une réussite, un apprentissage, une priorité pour demain.',
      basis: `${j7} entrée(s) de journal ces 7 derniers jours.`,
      action: { label: 'Ouvrir le journal', to: '/journal' },
    });
  }

  const order: Record<Tone, number> = { attention: 0, info: 1, positive: 2 };
  return out.sort((a, b) => order[a.tone] - order[b.tone]);
}

/* ---------- Bilan hebdomadaire ---------- */

export function weekSnapshot(s: Snapshot, week: DayKey, today: DayKey = todayKey()) {
  const days = range(week, shiftKey(week, 6)).filter((d) => d <= today);
  const scores = dayScores(s, days);
  const tasks = s.tasks.filter((t) => t.kind === 'task' && t.date && days.includes(t.date));
  const health = s.health.filter((h) => days.includes(h.date));
  const hd = scores.reduce((a, x) => a + x.habitsDone, 0);
  const he = scores.reduce((a, x) => a + x.habitsDue, 0);
  const goalsDone = s.goals.filter((g) => g.completedAt && g.completedAt >= +new Date(`${week}T00:00`) && g.completedAt < +new Date(`${shiftKey(week, 7)}T00:00`)).length;
  const steps = s.goals.flatMap((g) => g.steps).filter((st) => st.doneAt && st.doneAt >= +new Date(`${week}T00:00`) && st.doneAt < +new Date(`${shiftKey(week, 7)}T00:00`)).length;
  return {
    days: days.length,
    tasksDone: tasks.filter((t) => t.done).length,
    tasksTotal: tasks.length,
    habitRate: he ? hd / he : null,
    habitsDone: hd,
    sleep: mean(health.map((h) => h.sleepHours)),
    energy: mean(health.map((h) => h.energy)),
    activity: health.reduce((a, h) => a + (h.activityMinutes ?? 0), 0),
    goalsDone,
    steps,
    journal: s.journal.filter((j) => days.includes(j.date) && (j.content || j.wins)).length,
  };
}

export const REVIEW_QUESTIONS: { id: string; q: string }[] = [
  { id: 'wins', q: 'Quelles sont vos trois plus belles réussites de la semaine ?' },
  { id: 'hard', q: 'Qu\'est-ce qui a été difficile, et qu\'est-ce que cela vous apprend ?' },
  { id: 'energy', q: 'Qu\'est-ce qui vous a donné de l\'énergie ? Qu\'est-ce qui vous en a pris ?' },
  { id: 'stop', q: 'Que voulez-vous arrêter ou faire moins la semaine prochaine ?' },
  { id: 'focus', q: 'Quelle est LA priorité de la semaine prochaine ?' },
];

/** Questions de réflexion choisies selon les données (sans données : questions générales). */
export function reflectionQuestions(ins: Insight[], seed = isoDay(todayKey())): string[] {
  const ids = new Set(ins.map((i) => i.id));
  const qs: string[] = [];
  if (ids.has('habit-worst')) qs.push('Qu\'est-ce qui rend cette habitude difficile à tenir en ce moment : le moment, l\'effort, ou l\'envie ?');
  if (ids.has('tasks-overload')) qs.push('Si vous ne pouviez faire que trois choses demain, lesquelles feraient la plus grande différence ?');
  if (ids.has('sleep-low') || ids.has('energy-low')) qs.push('Qu\'êtes-vous prêt à retirer de vos soirées pour mieux récupérer ?');
  if (ids.has('goals-stale')) qs.push('Cet objectif vous tient-il encore à cœur, ou le poursuivez-vous par habitude ?');
  if (ids.has('tasks-good') || ids.has('habit-best')) qs.push('Qu\'est-ce qui a rendu cette régularité possible, et comment l\'appliquer ailleurs ?');
  const general = [
    'De quoi êtes-vous le plus fier depuis le début du mois ?',
    'Quelle petite action, répétée chaque jour, changerait le plus votre année ?',
    'À quoi ressemblerait une semaine idéale, concrètement ?',
    'Quelle conversation repoussez-vous en ce moment ?',
    'Qu\'avez-vous appris sur vous-même cette semaine ?',
    'Où passez-vous du temps qui ne compte pas vraiment pour vous ?',
    'Qui aimeriez-vous remercier cette semaine, et pourquoi ?',
  ];
  for (let i = 0; qs.length < 4; i++) qs.push(general[(seed + i) % general.length]);
  return qs.slice(0, 4);
}

/* ---------- Organisation de la semaine ---------- */

const RANK = { high: 0, medium: 1, low: 2 } as const;

/**
 * Répartit les tâches non planifiées et en retard sur les jours restants de la semaine,
 * en remplissant d'abord les jours les moins chargés, sans dépasser la capacité quotidienne (minutes).
 */
export function planWeek(tasks: Task[], capacity: number, today: DayKey = todayKey()) {
  const end = shiftKey(weekStart(today), 6);
  const days = range(today, end);
  const load = new Map(days.map((d) => [d, 0]));
  for (const t of tasks) if (t.date && load.has(t.date) && !t.done) load.set(t.date, load.get(t.date)! + (t.duration || 30));
  const candidates = tasks
    .filter((t) => t.kind === 'task' && !t.done && (!t.date || t.date < today))
    .sort((a, b) => RANK[a.priority] - RANK[b.priority] || (a.date ?? '9').localeCompare(b.date ?? '9'));
  const moves: { task: Task; to: DayKey }[] = [];
  const left: Task[] = [];
  for (const t of candidates) {
    const need = t.duration || 30;
    const target = [...load.entries()].filter(([, m]) => m + need <= capacity).sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]))[0];
    if (!target) { left.push(t); continue; }
    load.set(target[0], target[1] + need);
    moves.push({ task: t, to: target[0] });
  }
  return { moves, left, load: [...load.entries()].map(([date, minutes]) => ({ date, minutes })) };
}
