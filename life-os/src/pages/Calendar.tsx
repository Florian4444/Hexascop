import { useLiveQuery } from 'dexie-react-hooks';
import { CalendarClock, ChevronLeft, ChevronRight, NotebookPen, Plus } from 'lucide-react';
import { addMonths, endOfMonth, endOfWeek, startOfMonth, startOfWeek } from 'date-fns';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { db } from '../db/db';
import type { Task } from '../db/schema';
import { TaskEditor, TaskRow } from '../components/editors';
import { Page, useEditors } from '../components/layout';
import { Card, Empty, Progress } from '../components/ui';
import { cap, dayKey, fmt, fmtLong, fromKey, range } from '../lib/dates';
import { useSnapshot, useToday } from '../lib/hooks';
import { dayScores } from '../lib/stats';

export default function CalendarPage() {
  const today = useToday();
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const [sel, setSel] = useState(today);
  const [edit, setEdit] = useState<Task | null>(null);
  const { open } = useEditors();
  const s = useSnapshot();
  const journalDates = useLiveQuery(async () => new Set((await db.journal.toArray()).filter((j) => j.content || j.wins).map((j) => j.date)), []);

  const from = dayKey(startOfWeek(startOfMonth(month), { weekStartsOn: 1 }));
  const to = dayKey(endOfWeek(endOfMonth(month), { weekStartsOn: 1 }));
  const days = range(from, to);
  const scores = useMemo(() => (s ? new Map(dayScores(s, days).map((x) => [x.date, x])) : new Map()), [s, from, to]); // eslint-disable-line react-hooks/exhaustive-deps
  const byDay = useMemo(() => {
    const m = new Map<string, Task[]>();
    for (const t of s?.tasks ?? []) if (t.date && t.date >= from && t.date <= to) m.set(t.date, [...(m.get(t.date) ?? []), t]);
    return m;
  }, [s, from, to]);
  const selTasks = (byDay.get(sel) ?? []).sort((a, b) => (a.start ?? '99').localeCompare(b.start ?? '99'));
  const selScore = scores.get(sel);

  return (
    <Page title="Calendrier" sub={cap(fmt(dayKey(month), 'MMMM yyyy'))}
      actions={
        <div className="row gap-4">
          <button className="btn icon" onClick={() => setMonth((m) => addMonths(m, -1))} aria-label="Mois précédent"><ChevronLeft size={16} /></button>
          <button className="btn" onClick={() => { setMonth(startOfMonth(new Date())); setSel(today); }}>Aujourd'hui</button>
          <button className="btn icon" onClick={() => setMonth((m) => addMonths(m, 1))} aria-label="Mois suivant"><ChevronRight size={16} /></button>
        </div>
      }>
      <div className="split">
        <div className="card">
          <div className="cal">
            {['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map((d) => <div className="dow" key={d}>{d}</div>)}
            {days.map((d) => {
              const items = byDay.get(d) ?? [];
              const ev = items.filter((t) => t.kind === 'event');
              const tk = items.filter((t) => t.kind === 'task');
              const sc = scores.get(d);
              const out = fromKey(d).getMonth() !== month.getMonth();
              return (
                <button key={d} className={`day ${out ? 'out' : ''} ${d === today ? 'today' : ''} ${d === sel ? 'sel' : ''}`} onClick={() => setSel(d)}
                  aria-label={`${fmtLong(d)} : ${ev.length} événement(s), ${tk.length} tâche(s)`} aria-pressed={d === sel}>
                  <div className="row between"><span className="num">{fmt(d, 'd')}</span>{journalDates?.has(d) && <NotebookPen size={11} className="faint" />}</div>
                  {ev.slice(0, 2).map((e) => <span key={e.id} className="pill event">{e.start ? `${e.start} ` : ''}{e.title}</span>)}
                  {tk.length > 0 && <span className="pill">{tk.filter((t) => t.done).length}/{tk.length} tâches</span>}
                  {sc?.score != null && d <= today && <div className="bar"><Progress value={sc.score * 100} thin /></div>}
                </button>
              );
            })}
          </div>
        </div>

        <div className="col gap-16">
          <Card title={fmtLong(sel)} actions={<button className="btn sm primary" onClick={() => open({ kind: 'task', defaults: { date: sel } })}><Plus size={14} />Ajouter</button>}>
            {selScore?.score != null && (
              <div className="col gap-4" style={{ marginBottom: 12 }}>
                <div className="row between small"><span className="muted">Progression</span><span className="tabular">{Math.round(selScore.score * 100)} %</span></div>
                <Progress value={selScore.score * 100} thin />
                <span className="tiny faint">{selScore.tasksDone}/{selScore.tasksTotal} tâches · {selScore.habitsDone}/{selScore.habitsDue} habitudes</span>
              </div>
            )}
            {selTasks.length ? <div className="list">{selTasks.map((t) => <TaskRow key={t.id} task={t} onEdit={() => setEdit(t)} />)}</div>
              : <Empty icon={<CalendarClock size={20} />} title="Rien de prévu ce jour" />}
            <div className="row gap-4 mt-16 wrap">
              <Link to={`/today?date=${sel}`} className="btn sm">Ouvrir le planning</Link>
              <Link to={`/journal?date=${sel}`} className="btn sm ghost"><NotebookPen size={14} />Journal</Link>
            </div>
          </Card>
        </div>
      </div>
      {edit && <TaskEditor task={edit} onClose={() => setEdit(null)} />}
    </Page>
  );
}
