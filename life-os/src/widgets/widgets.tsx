import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowRight, Bot, CalendarClock, CheckCircle2, Droplets, Flame, Moon, NotebookPen, Sparkles, Target, TrendingUp, Zap,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { db } from '../db/db';
import { saveHealth, saveJournal, toggleHabit } from '../db/repo';
import { TaskEditor, TaskRow } from '../components/editors';
import { BarChart } from '../components/charts';
import { Card, ENERGY, Empty, Progress, Rating, Ring, useToast } from '../components/ui';
import { useEditors } from '../components/layout';
import { insights } from '../lib/coach';
import { fmt, fmtShort, fmtWeekday, lastDays, range, shiftKey, weekStart } from '../lib/dates';
import { goalProgress, horizonLabel } from '../lib/goals';
import { currentStreak, isDue } from '../lib/habits';
import { useSnapshot, useToday } from '../lib/hooks';
import { usePrefs } from '../lib/settings';
import { activeDays, dayScore, dayScores, doneByHabit, regularityStreak } from '../lib/stats';
import type { Task } from '../db/schema';

const more = (to: string, label = 'Tout voir') => <Link to={to} className="btn ghost sm">{label}<ArrowRight size={14} /></Link>;

export function ProgressWidget() {
  const s = useSnapshot();
  const today = useToday();
  if (!s) return <Card title="Progression du jour" icon={<TrendingUp size={16} />} />;
  const sc = dayScore(s, doneByHabit(s.habitLogs), today);
  const pct = sc.score === null ? 0 : sc.score;
  const msg = sc.score === null ? 'Rien de prévu pour l\'instant : ajoutez une tâche ou une habitude.'
    : pct >= 1 ? 'Journée bouclée. Bravo !' : pct >= 0.6 ? 'Belle lancée, continuez.' : pct > 0 ? 'C\'est parti, un pas après l\'autre.' : 'Commencez par la plus petite action.';
  return (
    <Card title="Progression du jour" icon={<TrendingUp size={16} />} className="hero">
      <div className="row gap-24">
        <Ring value={pct} size={128}>
          <div className="hero-number" style={{ fontSize: 32 }}>{sc.score === null ? '–' : `${Math.round(pct * 100)}%`}</div>
        </Ring>
        <div className="col gap-12 grow">
          <div className="stat"><span className="label">Tâches</span><span className="value" style={{ fontSize: 20 }}>{sc.tasksDone}<span className="faint">/{sc.tasksTotal}</span></span></div>
          <div className="stat"><span className="label">Habitudes</span><span className="value" style={{ fontSize: 20 }}>{sc.habitsDone}<span className="faint">/{sc.habitsDue}</span></span></div>
        </div>
      </div>
      <p className="small muted mt-16">{msg}</p>
    </Card>
  );
}

export function TasksWidget() {
  const today = useToday();
  const [edit, setEdit] = useState<Task | null>(null);
  const { open } = useEditors();
  const tasks = useLiveQuery(() => db.tasks.where('date').equals(today).toArray(), [today]);
  const upcoming = (tasks ?? []).filter((t) => !t.done && t.kind === 'task')
    .sort((a, b) => (a.start ?? '99').localeCompare(b.start ?? '99') || a.order - b.order).slice(0, 6);
  return (
    <Card title="Tâches à venir" icon={<CheckCircle2 size={16} />} actions={more('/today')}>
      {upcoming.length ? (
        <div className="list">{upcoming.map((t) => <TaskRow key={t.id} task={t} onEdit={() => setEdit(t)} />)}</div>
      ) : (
        <Empty title={tasks?.some((t) => t.kind === 'task') ? 'Tout est fait pour aujourd\'hui' : 'Aucune tâche aujourd\'hui'}
          action={<button className="btn sm" onClick={() => open({ kind: 'task' })}>Ajouter une tâche</button>} />
      )}
      {edit && <TaskEditor task={edit} onClose={() => setEdit(null)} />}
    </Card>
  );
}

export function EventsWidget() {
  const today = useToday();
  const events = useLiveQuery(() => db.tasks.where('date').between(today, shiftKey(today, 14), true, true).filter((t) => t.kind === 'event').toArray(), [today]);
  const sorted = (events ?? []).sort((a, b) => (a.date! + (a.start ?? '')).localeCompare(b.date! + (b.start ?? ''))).slice(0, 5);
  return (
    <Card title="Événements importants" icon={<CalendarClock size={16} />} actions={more('/calendar', 'Calendrier')}>
      {sorted.length ? (
        <div className="list">
          {sorted.map((e) => (
            <div className="item" key={e.id}>
              <div style={{ width: 44, textAlign: 'center', flex: 'none' }}>
                <div className="tiny faint">{e.date === today ? 'Auj.' : fmtWeekday(e.date!)}</div>
                <div style={{ fontWeight: 650 }}>{fmt(e.date!, 'd')}</div>
              </div>
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="ellipsis" style={{ fontWeight: 500 }}>{e.title}</div>
                <div className="tiny faint">{e.start ?? 'Journée'} · {fmtShort(e.date!)}</div>
              </div>
            </div>
          ))}
        </div>
      ) : <Empty title="Rien d'important dans les 14 prochains jours" />}
    </Card>
  );
}

export function HabitsWidget() {
  const today = useToday();
  const toast = useToast();
  const { open } = useEditors();
  const habits = useLiveQuery(() => db.habits.filter((h) => !h.archived).sortBy('order'), []);
  const logs = useLiveQuery(() => db.habitLogs.toArray(), []);
  if (!habits || !logs) return <Card title="Habitudes du jour" icon={<Flame size={16} />} />;
  const done = doneByHabit(logs);
  const due = habits.filter((h) => isDue(h, today));
  return (
    <Card title="Habitudes du jour" icon={<Flame size={16} />} actions={more('/habits')}>
      {due.length ? (
        <div className="col gap-4">
          {due.map((h) => {
            const on = done.get(h.id)?.has(today) ?? false;
            const streak = currentStreak(h, done.get(h.id) ?? new Set(), today);
            return (
              <button key={h.id} className={`habit-tile ${on ? 'on' : ''}`} style={{ padding: '8px 10px' }} aria-pressed={on}
                onClick={async () => { await toggleHabit(h, today); if (!on) toast(`${h.icon} ${h.name} : fait !`); }}>
                <span className="emoji" style={{ width: 34, height: 34, fontSize: 18 }}>{h.icon}</span>
                <span className="grow ellipsis" style={{ fontWeight: 500 }}>{h.name}</span>
                {streak > 0 && <span className="flame"><Flame size={13} />{streak}</span>}
                <span className={`check round ${on ? 'on' : ''}`} aria-hidden><CheckCircle2 size={13} /></span>
              </button>
            );
          })}
        </div>
      ) : <Empty title="Aucune habitude prévue aujourd'hui" action={<button className="btn sm" onClick={() => open({ kind: 'habit' })}>Créer une habitude</button>} />}
    </Card>
  );
}

export function GoalsWidget() {
  const goals = useLiveQuery(() => db.goals.where('status').equals('active').toArray(), []);
  const { open } = useEditors();
  const list = (goals ?? []).sort((a, b) => Number(b.pinned) - Number(a.pinned) || (a.targetDate ?? '9').localeCompare(b.targetDate ?? '9')).slice(0, 4);
  return (
    <Card title="Objectifs prioritaires" icon={<Target size={16} />} actions={more('/goals')}>
      {list.length ? (
        <div className="col gap-16">
          {list.map((g) => {
            const p = goalProgress(g);
            return (
              <Link to={`/goals?open=${g.id}`} key={g.id} className="col gap-4">
                <div className="row between"><span className="ellipsis" style={{ fontWeight: 500 }}>{g.title}</span><span className="small muted tabular">{p} %</span></div>
                <Progress value={p} thin />
                <span className="tiny faint">{horizonLabel(g.horizon)}{g.targetDate ? ` · échéance ${fmtShort(g.targetDate)}` : ''}{g.steps.length ? ` · ${g.steps.filter((s) => s.done).length}/${g.steps.length} étapes` : ''}</span>
              </Link>
            );
          })}
        </div>
      ) : <Empty title="Aucun objectif actif" action={<button className="btn sm" onClick={() => open({ kind: 'goal' })}>Définir un objectif</button>} />}
    </Card>
  );
}

export function WellbeingWidget() {
  const today = useToday();
  const prefs = usePrefs();
  const entry = useLiveQuery(() => db.health.get(today), [today]);
  const last = useLiveQuery(() => db.health.where('date').below(today).reverse().first(), [today]);
  const sleep = entry?.sleepHours ?? null;
  return (
    <Card title="Sommeil et énergie" icon={<Zap size={16} />} actions={more('/health', 'Saisir')}>
      <div className="grid grid-2">
        <div className="stat">
          <span className="label row gap-4"><Moon size={13} />Nuit dernière</span>
          <span className="value">{sleep !== null ? `${String(sleep).replace('.', ',')} h` : '–'}</span>
          <span className="hint">{sleep === null ? (last?.sleepHours ? `Dernière saisie : ${String(last.sleepHours).replace('.', ',')} h` : 'Non renseigné') : `Objectif ${prefs?.goals.sleep ?? 8} h`}</span>
        </div>
        <div className="stat">
          <span className="label row gap-4"><Droplets size={13} />Hydratation</span>
          <div className="row">
            <span className="value">{entry?.waterGlasses ?? 0}<span className="faint" style={{ fontSize: 15 }}>/{prefs?.goals.water ?? 8}</span></span>
            <button className="btn sm" onClick={() => saveHealth(today, { waterGlasses: (entry?.waterGlasses ?? 0) + 1 })} aria-label="Ajouter un verre d'eau">+1 verre</button>
          </div>
        </div>
      </div>
      <div className="mt-16">
        <span className="small muted">Énergie du jour</span>
        <div className="mt-8"><Rating small value={entry?.energy} icons={ENERGY} labels={['Épuisé', 'Fatigué', 'Correct', 'En forme', 'Plein d\'énergie']} onChange={(energy) => saveHealth(today, { energy })} /></div>
      </div>
    </Card>
  );
}

export function WeekWidget() {
  const s = useSnapshot();
  const today = useToday();
  if (!s) return <Card title="Progression hebdomadaire" />;
  const w = weekStart(today);
  const days = range(w, shiftKey(w, 6));
  const scores = dayScores(s, days);
  const past = scores.filter((x) => x.date <= today && x.score !== null);
  const avg = past.length ? past.reduce((a, x) => a + x.score!, 0) / past.length : null;
  const tasks = scores.reduce((a, x) => a + x.tasksDone, 0);
  const habits = scores.reduce((a, x) => a + x.habitsDone, 0);
  return (
    <Card title="Progression hebdomadaire" icon={<TrendingUp size={16} />} actions={more('/analytics', 'Statistiques')}>
      <div className="row gap-24 wrap" style={{ marginBottom: 8 }}>
        <div className="stat"><span className="label">Score moyen</span><span className="value">{avg === null ? '–' : `${Math.round(avg * 100)} %`}</span></div>
        <div className="stat"><span className="label">Tâches terminées</span><span className="value">{tasks}</span></div>
        <div className="stat"><span className="label">Habitudes tenues</span><span className="value">{habits}</span></div>
      </div>
      <BarChart height={150} max={100} format={(v) => `${Math.round(v)} %`}
        data={scores.map((x) => ({ label: fmtWeekday(x.date), full: fmt(x.date, 'EEEE d MMMM'), value: x.date > today || x.score === null ? null : Math.round(x.score * 100) }))} />
    </Card>
  );
}

export function StreakWidget() {
  const s = useSnapshot();
  const today = useToday();
  if (!s) return <Card title="Régularité" />;
  const active = activeDays(s);
  const streak = regularityStreak(active, today);
  const days = lastDays(28, today);
  const count = days.filter((d) => active.has(d)).length;
  return (
    <Card title="Compteur de régularité" icon={<Flame size={16} />}>
      <div className="row gap-12" style={{ alignItems: 'baseline' }}>
        <span className="hero-number gradient-text">{streak}</span>
        <span className="muted">jour{streak > 1 ? 's' : ''} actif{streak > 1 ? 's' : ''} d'affilée</span>
      </div>
      <div className="heatmap mt-16" style={{ gridTemplateRows: 'repeat(1, 14px)', gridAutoFlow: 'column', gap: 4 }} aria-label={`${count} jours actifs sur les 28 derniers`}>
        {days.map((d) => <span key={d} className={`c ${active.has(d) ? 'h3' : ''}`} title={`${fmtShort(d)} : ${active.has(d) ? 'actif' : 'aucune action'}`} style={{ width: 'auto', minWidth: 6, height: 14 }} />)}
      </div>
      <p className="small muted mt-8">{count} jours actifs sur les 28 derniers. Un jour est actif dès qu'une tâche, une habitude, une saisie santé ou une page de journal est enregistrée.</p>
    </Card>
  );
}

export function JournalWidget() {
  const today = useToday();
  const toast = useToast();
  const entry = useLiveQuery(() => db.journal.get(today), [today]);
  const [text, setText] = useState('');
  const has = !!(entry?.content || entry?.wins);
  return (
    <Card title="Journal" icon={<NotebookPen size={16} />} actions={more(`/journal?date=${today}`, has ? 'Continuer' : 'Ouvrir')}>
      {has && <p className="small muted" style={{ marginBottom: 10, display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{entry!.content || entry!.wins}</p>}
      <textarea className="textarea" style={{ minHeight: 70 }} placeholder={has ? 'Ajouter une pensée…' : 'Comment se passe votre journée ?'} value={text} onChange={(e) => setText(e.target.value)} />
      <div className="row between mt-8">
        <span className="tiny faint">{has ? 'Ajouté à l\'entrée du jour' : 'Crée l\'entrée du jour'}</span>
        <button className="btn sm primary" disabled={!text.trim()} onClick={async () => {
          const add = text.trim();
          setText('');
          const content = entry?.content ? `${entry.content}\n\n${add}` : add;
          await saveJournal(today, { content });
          toast('Ajouté au journal');
        }}>Enregistrer</button>
      </div>
    </Card>
  );
}

export function CoachWidget() {
  const s = useSnapshot();
  const prefs = usePrefs();
  if (!s || !prefs) return <Card title="Coach" icon={<Bot size={16} />} />;
  const ins = insights(s, prefs);
  const top = ins[0];
  return (
    <Card title="Coach" icon={<Bot size={16} />} actions={more('/coach', 'Ouvrir')}>
      {top ? (
        <div className="col gap-8">
          <strong>{top.title}</strong>
          <p className="small muted">{top.detail}</p>
          <p className="tiny faint row top gap-4"><Sparkles size={12} style={{ flex: 'none', marginTop: 2 }} />{top.basis}</p>
          {ins.length > 1 && <span className="tiny faint">+ {ins.length - 1} autre{ins.length > 2 ? 's' : ''} recommandation{ins.length > 2 ? 's' : ''}</span>}
        </div>
      ) : <Empty title="Rien à signaler" >Vos données ne montrent aucun point d'attention pour l'instant.</Empty>}
    </Card>
  );
}

