import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle, CalendarRange, CheckCircle2, Info, MessageCircleQuestion, ShieldCheck, Sparkles, ThumbsUp,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { db } from '../db/db';
import { saveNote, saveReview, updateTask } from '../db/repo';
import { Page } from '../components/layout';
import { Card, Empty, Field, Tabs, useToast } from '../components/ui';
import {
  REVIEW_QUESTIONS, dataCoverage, insights, planWeek, reflectionQuestions, weekSnapshot,
} from '../lib/coach';
import { durationLabel, fmtLong, fmtShort, fmtWeekday, shiftKey, weekStart } from '../lib/dates';
import { useSnapshot, useToday } from '../lib/hooks';
import { usePrefs } from '../lib/settings';

type Tab = 'analysis' | 'review' | 'week' | 'reflect';

export default function Coach() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as Tab) || 'analysis';
  return (
    <Page title="Coach" sub="Recommandations tirées uniquement de vos données">
      <div className="notice" style={{ marginBottom: 16 }}>
        <ShieldCheck size={16} />
        <span>Ce coach fonctionne entièrement sur votre appareil, avec des règles transparentes : chaque conseil affiche les chiffres sur lesquels il repose. Il n'invente rien et ne voit que ce que vous avez saisi ici. Aucun service d'IA externe n'est contacté.</span>
      </div>
      <Tabs value={tab} onChange={(t) => setParams({ tab: t })} options={[
        { id: 'analysis', label: 'Analyse' }, { id: 'review', label: 'Bilan de la semaine' }, { id: 'week', label: 'Organiser ma semaine' }, { id: 'reflect', label: 'Questions de réflexion' },
      ]} />
      {tab === 'analysis' && <Analysis />}
      {tab === 'review' && <Review />}
      {tab === 'week' && <WeekPlan />}
      {tab === 'reflect' && <Reflect />}
    </Page>
  );
}

const TONE = {
  attention: { icon: AlertTriangle, label: 'Point d\'attention' },
  positive: { icon: ThumbsUp, label: 'Point fort' },
  info: { icon: Info, label: 'Suggestion' },
};

function Analysis() {
  const s = useSnapshot();
  const prefs = usePrefs();
  if (!s || !prefs) return null;
  const ins = insights(s, prefs);
  const cov = dataCoverage(s);
  return (
    <div className="split">
      <div className="col gap-12">
        {ins.map((i) => {
          const T = TONE[i.tone];
          return (
            <div key={i.id} className={`insight ${i.tone}`}>
              <span className="badge"><T.icon size={16} /></span>
              <div className="grow">
                <span className="tiny faint">{T.label}</span>
                <strong style={{ display: 'block' }}>{i.title}</strong>
                <p className="small muted mt-8">{i.detail}</p>
                <p className="basis"><Sparkles size={12} style={{ flex: 'none', marginTop: 2 }} />Basé sur : {i.basis}</p>
                {i.action && <Link to={i.action.to} className="btn sm mt-8">{i.action.label}</Link>}
              </div>
            </div>
          );
        })}
        {!ins.length && <div className="card"><Empty icon={<CheckCircle2 size={20} />} title="Aucun point d'attention">Vos données récentes ne montrent rien de particulier. Continuez ainsi.</Empty></div>}
      </div>
      <Card title="Données analysées">
        <div className="col gap-8 small">
          <span>{cov.active} jour(s) avec des données sur les {cov.days} derniers</span>
          <span>{s.habits.filter((h) => !h.archived).length} habitude(s) active(s), {s.habitLogs.length} coche(s)</span>
          <span>{s.tasks.length} tâche(s) et événement(s)</span>
          <span>{s.goals.filter((g) => g.status === 'active').length} objectif(s) actif(s)</span>
          <span>{s.health.length} saisie(s) santé</span>
          <span>{s.journal.length} page(s) de journal</span>
        </div>
        <p className="tiny faint mt-16">Plus vous saisissez régulièrement, plus les recommandations sont pertinentes. Une corrélation observée dans vos données n'est jamais présentée comme une cause.</p>
      </Card>
    </div>
  );
}

function Review() {
  const s = useSnapshot();
  const today = useToday();
  const toast = useToast();
  // Le bilan porte sur la semaine en cours à partir du vendredi, sinon sur la semaine précédente.
  const dow = new Date().getDay();
  const defaultWeek = dow >= 5 || dow === 0 ? weekStart(today) : shiftKey(weekStart(today), -7);
  const [week, setWeek] = useState(defaultWeek);
  const existing = useLiveQuery(() => db.reviews.get(week), [week]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  useEffect(() => { setAnswers(existing?.answers ?? {}); }, [existing, week]);
  if (!s) return null;
  const snap = weekSnapshot(s, week, today);
  const n = (v: number | null, u = '') => (v === null ? '–' : `${v.toFixed(1).replace('.', ',')}${u}`);
  const tiles = [
    { label: 'Tâches terminées', value: `${snap.tasksDone}/${snap.tasksTotal}` },
    { label: 'Habitudes tenues', value: snap.habitRate === null ? '–' : `${Math.round(snap.habitRate * 100)} %` },
    { label: 'Sommeil moyen', value: n(snap.sleep, ' h') },
    { label: 'Énergie moyenne', value: n(snap.energy, '/5') },
    { label: 'Activité', value: durationLabel(snap.activity) },
    { label: 'Étapes franchies', value: String(snap.steps) },
    { label: 'Objectifs atteints', value: String(snap.goalsDone) },
    { label: 'Pages de journal', value: String(snap.journal) },
  ];
  return (
    <div className="col gap-16">
      <div className="row wrap gap-8">
        <span className="muted">Semaine du {fmtShort(week)} au {fmtShort(shiftKey(week, 6))}</span>
        <button className="btn sm" onClick={() => setWeek(shiftKey(week, -7))}>Semaine précédente</button>
        {week < weekStart(today) && <button className="btn sm" onClick={() => setWeek(shiftKey(week, 7))}>Semaine suivante</button>}
        {existing && <span className="chip good">Bilan enregistré</span>}
      </div>
      <div className="grid grid-4">
        {tiles.map((t) => <div className="card stat" key={t.label}><span className="label">{t.label}</span><span className="value" style={{ fontSize: 22 }}>{t.value}</span></div>)}
      </div>
      <Card title="Vos réponses">
        <div className="col gap-16">
          {REVIEW_QUESTIONS.map((q) => (
            <Field key={q.id} label={q.q}>
              <textarea className="textarea" style={{ minHeight: 70 }} value={answers[q.id] ?? ''} onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })} />
            </Field>
          ))}
          <div className="row">
            <button className="btn primary" onClick={async () => {
              await saveReview({ week, answers, snapshot: { tasksDone: snap.tasksDone, tasksTotal: snap.tasksTotal, habitRate: snap.habitRate ?? -1, sleep: snap.sleep ?? -1, energy: snap.energy ?? -1 } });
              toast('Bilan enregistré');
            }}>Enregistrer le bilan</button>
            <span className="tiny faint">Retrouvez vos bilans dans Développement › Réflexions et bilans.</span>
          </div>
        </div>
      </Card>
    </div>
  );
}

function WeekPlan() {
  const s = useSnapshot();
  const prefs = usePrefs();
  const today = useToday();
  const toast = useToast();
  const [capacity, setCapacity] = useState(240);
  const [applied, setApplied] = useState(false);
  if (!s || !prefs) return null;
  const { moves, left, load } = planWeek(s.tasks, capacity, today);
  return (
    <div className="split">
      <Card title="Proposition" icon={<CalendarRange size={16} />}>
        <p className="small muted" style={{ marginBottom: 12 }}>
          Je répartis vos tâches non planifiées et en retard sur les jours restants de la semaine, priorités hautes d'abord, en remplissant les jours les moins chargés, sans dépasser la capacité que vous fixez.
        </p>
        <Field label={`Capacité par jour : ${durationLabel(capacity)} de tâches`}>
          <input type="range" min={60} max={600} step={30} value={capacity} onChange={(e) => { setCapacity(+e.target.value); setApplied(false); }} />
        </Field>
        {moves.length ? (
          <>
            <div className="list mt-16">
              {moves.map((m) => (
                <div className="item" key={m.task.id}>
                  <span className={`prio ${m.task.priority}`} />
                  <span className="grow ellipsis">{m.task.title}</span>
                  <span className="tiny faint">{m.task.date ? `en retard (${fmtShort(m.task.date)})` : 'non planifiée'}</span>
                  <span className="chip accent">{m.to === today ? 'Aujourd\'hui' : fmtWeekday(m.to)}</span>
                </div>
              ))}
            </div>
            <button className="btn primary mt-16" disabled={applied} onClick={async () => {
              for (const m of moves) await updateTask(m.task.id, { date: m.to, start: null });
              setApplied(true);
              toast(`${moves.length} tâche(s) planifiée(s)`);
            }}>Appliquer cette répartition</button>
          </>
        ) : <Empty icon={<CheckCircle2 size={20} />} title="Rien à répartir">Aucune tâche non planifiée ou en retard. Ajoutez-en depuis Aujourd'hui (sans date) pour les répartir ici.</Empty>}
        {!!left.length && <div className="notice mt-16"><AlertTriangle size={16} /><span>Ne tiennent pas cette semaine avec cette capacité : {left.map((t) => t.title).join(', ')}.</span></div>}
      </Card>
      <Card title="Charge des jours restants">
        <div className="col gap-8">
          {load.map((l) => (
            <div key={l.date} className="col gap-4">
              <div className="row between small"><span>{fmtLong(l.date)}</span><span className="muted tabular">{durationLabel(l.minutes)}</span></div>
              <div className="progress thin"><div style={{ width: `${Math.min(100, (l.minutes / capacity) * 100)}%` }} /></div>
            </div>
          ))}
        </div>
        <p className="tiny faint mt-16">Charge actuelle, avant application de la proposition. Les objectifs prioritaires méritent un créneau dédié : <Link to="/goals" style={{ textDecoration: 'underline' }}>voir mes objectifs</Link>.</p>
      </Card>
    </div>
  );
}

function Reflect() {
  const s = useSnapshot();
  const today = useToday();
  const prefs = usePrefs();
  const toast = useToast();
  const [answers, setAnswers] = useState<Record<number, string>>({});
  if (!s || !prefs) return null;
  const qs = reflectionQuestions(insights(s, prefs));
  return (
    <Card title="Prenez quelques minutes" icon={<MessageCircleQuestion size={16} />}>
      <p className="small muted" style={{ marginBottom: 16 }}>Questions choisies selon vos données récentes. Vos réponses sont enregistrées comme réflexions.</p>
      <div className="col gap-16">
        {qs.map((q, i) => (
          <Field key={q} label={q}>
            <textarea className="textarea" style={{ minHeight: 70 }} value={answers[i] ?? ''} onChange={(e) => setAnswers({ ...answers, [i]: e.target.value })} />
          </Field>
        ))}
        <button className="btn primary" style={{ alignSelf: 'flex-start' }} disabled={!Object.values(answers).some((a) => a.trim())} onClick={async () => {
          const body = qs.map((q, i) => (answers[i]?.trim() ? `${q}\n${answers[i].trim()}` : '')).filter(Boolean).join('\n\n');
          await saveNote({ kind: 'reflection', title: `Réflexion du ${fmtShort(today)}`, body, tags: ['coach'] });
          setAnswers({});
          toast('Réflexion enregistrée');
        }}>Enregistrer mes réponses</button>
      </div>
    </Card>
  );
}
