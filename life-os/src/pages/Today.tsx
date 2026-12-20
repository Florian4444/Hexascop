import {
  DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent,
} from '@dnd-kit/core';
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle, ArrowRight, CalendarArrowUp, ChevronLeft, ChevronRight, Clock, GripVertical, Inbox, Lightbulb, Plus, Wand2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { db } from '../db/db';
import type { Task } from '../db/schema';
import { createTask, reorderTasks, updateTask } from '../db/repo';
import { TaskEditor, TaskRow } from '../components/editors';
import { Page } from '../components/layout';
import { Card, Empty, Modal, Progress, useToast } from '../components/ui';
import {
  durationLabel, fmtLong, nowMinutes, shiftKey, toMinutes,
} from '../lib/dates';
import { dayLoad, overlaps, planDay } from '../lib/planner';
import { useToday } from '../lib/hooks';
import { usePrefs } from '../lib/settings';

export default function Today() {
  const today = useToday();
  const [params, setParams] = useSearchParams();
  const date = params.get('date') || today;
  const setDate = (d: string) => setParams(d === today ? {} : { date: d });
  const prefs = usePrefs();
  const toast = useToast();
  const tasks = useLiveQuery(() => db.tasks.where('date').equals(date).toArray(), [date]);
  const inbox = useLiveQuery(() => db.tasks.filter((t) => t.date === null && !t.done).toArray(), []);
  const overdue = useLiveQuery(() => db.tasks.where('date').below(today).filter((t) => !t.done && t.kind === 'task').toArray(), [today]);
  const health = useLiveQuery(() => db.health.get(date), [date]);
  const [edit, setEdit] = useState<Task | null>(null);
  const [adding, setAdding] = useState(false);
  const [quick, setQuick] = useState('');
  const [plan, setPlan] = useState<{ placed: Record<string, string>; overflow: string[] } | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const all = tasks ?? [];
  const todo = useMemo(() => all.filter((t) => !t.done && t.kind === 'task').sort((a, b) => a.order - b.order), [all]);
  const done = all.filter((t) => t.done && t.kind === 'task').sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0));
  const events = all.filter((t) => t.kind === 'event').sort((a, b) => (a.start ?? '').localeCompare(b.start ?? ''));
  const totalTasks = todo.length + done.length;
  const pct = totalTasks ? (done.length / totalTasks) * 100 : 0;

  if (!prefs) return null;

  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    const ids = todo.map((t) => t.id);
    reorderTasks(arrayMove(ids, ids.indexOf(String(e.active.id)), ids.indexOf(String(e.over.id))));
  };
  const addQuick = async () => {
    const title = quick.trim();
    if (!title) return;
    setQuick(''); // vidé avant l'écriture : une saisie enchaînée n'est jamais perdue
    await createTask({ title, date });
  };

  // Suggestions d'organisation.
  const load = dayLoad(all, prefs.dayStart, prefs.dayEnd);
  const clashes = overlaps(all.filter((t) => !t.done || t.kind === 'event'));
  const unscheduled = todo.filter((t) => !t.start);
  const highs = todo.filter((t) => t.priority === 'high').length;
  const isToday = date === today;
  const suggestions: { icon: typeof Lightbulb; text: string; action?: { label: string; run: () => void } }[] = [];
  if (isToday && overdue?.length) suggestions.push({
    icon: AlertTriangle, text: `${overdue.length} tâche${overdue.length > 1 ? 's' : ''} en retard des jours précédents.`,
    action: { label: 'Reporter ici', run: async () => { for (const t of overdue) await updateTask(t.id, { date: today, start: null }); toast('Tâches reportées à aujourd\'hui'); } },
  });
  const dayOver = isToday && nowMinutes() >= toMinutes(prefs.dayEnd) - 15;
  if (dayOver && todo.length) suggestions.push({
    icon: ArrowRight, text: `Votre journée est terminée (${prefs.dayEnd}). ${todo.length} tâche${todo.length > 1 ? 's restent' : ' reste'} : reportez-les à demain pour repartir l'esprit libre.`,
    action: { label: 'Reporter à demain', run: async () => { for (const t of todo) await updateTask(t.id, { date: shiftKey(today, 1), start: null }); toast('Reporté à demain'); } },
  });
  if (unscheduled.length && !dayOver) suggestions.push({
    icon: Wand2, text: `${unscheduled.length} tâche${unscheduled.length > 1 ? 's' : ''} sans horaire. Je peux les placer dans vos créneaux libres, priorités hautes d'abord.`,
    action: { label: 'Organiser', run: () => setPlan(planDay(all, { dayStart: prefs.dayStart, dayEnd: prefs.dayEnd, notBefore: isToday ? nowMinutes() : 0 })) },
  });
  if (load.planned > load.available * 0.85) suggestions.push({ icon: AlertTriangle, text: `Journée chargée : ${durationLabel(load.planned)} prévues pour ${durationLabel(load.available)} disponibles. Reportez ce qui peut attendre.` });
  if (highs > 3) suggestions.push({ icon: Lightbulb, text: `${highs} priorités hautes : gardez-en 3 au maximum pour qu'elles restent des priorités.` });
  if (clashes.length) suggestions.push({ icon: Clock, text: `${clashes.length} chevauchement${clashes.length > 1 ? 's' : ''} d'horaires dans la journée.` });
  if (health?.energy && health.energy <= 2 && todo.length) suggestions.push({ icon: Lightbulb, text: 'Énergie basse aujourd\'hui : une seule tâche exigeante, idéalement tôt, puis des tâches légères.' });
  if (!suggestions.length && todo.length) suggestions.push({ icon: Lightbulb, text: 'Commencez par la tâche la plus importante avant d\'ouvrir vos messages.' });

  return (
    <Page title={isToday ? 'Aujourd\'hui' : fmtLong(date)} sub={isToday ? fmtLong(date) : 'Planning du jour'}
      actions={
        <div className="row gap-4">
          <button className="btn icon" onClick={() => setDate(shiftKey(date, -1))} aria-label="Jour précédent"><ChevronLeft size={16} /></button>
          {!isToday && <button className="btn" onClick={() => setDate(today)}>Aujourd'hui</button>}
          <input type="date" className="input" style={{ width: 150 }} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="Choisir la date" />
          <button className="btn icon" onClick={() => setDate(shiftKey(date, 1))} aria-label="Jour suivant"><ChevronRight size={16} /></button>
        </div>
      }>
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="row between wrap gap-12">
          <div className="col gap-4 grow" style={{ minWidth: 220 }}>
            <div className="row between"><strong>Progression</strong><span className="muted tabular">{done.length}/{totalTasks} tâches · {Math.round(pct)} %</span></div>
            <Progress value={pct} />
          </div>
          <span className="small muted">{durationLabel(load.planned)} planifiées · {events.length} événement{events.length > 1 ? 's' : ''}</span>
        </div>
      </div>

      <div className="split">
        <div className="col gap-16">
          <Card title="À faire" actions={<button className="btn sm" onClick={() => setAdding(true)}><Plus size={14} />Détaillée</button>}>
            <div className="row" style={{ marginBottom: 8 }}>
              <input className="input" placeholder="Ajouter une tâche puis Entrée…" value={quick} onChange={(e) => setQuick(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') addQuick(); }} aria-label="Nouvelle tâche" />
              <button className="btn primary icon" onClick={addQuick} aria-label="Ajouter"><Plus size={16} /></button>
            </div>
            {todo.length ? (
              <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
                <SortableContext items={todo.map((t) => t.id)} strategy={verticalListSortingStrategy}>
                  <div className="list">
                    {todo.map((t) => (
                      <SortableTask key={t.id} task={t} onEdit={() => setEdit(t)}
                        onTomorrow={async () => { await updateTask(t.id, { date: shiftKey(date, 1), start: null }); toast('Déplacée au lendemain'); }} />
                    ))}
                  </div>
                </SortableContext>
              </DndContext>
            ) : <Empty title={done.length ? 'Tout est terminé 🎉' : 'Aucune tâche prévue'}>{done.length ? 'Profitez-en, ou avancez sur un objectif.' : 'Ajoutez ce qui compte vraiment aujourd\'hui.'}</Empty>}
            {!!done.length && (
              <details className="mt-16">
                <summary className="small muted" style={{ cursor: 'pointer' }}>Terminées ({done.length})</summary>
                <div className="list mt-8">{done.map((t) => <TaskRow key={t.id} task={t} onEdit={() => setEdit(t)} />)}</div>
              </details>
            )}
          </Card>

          <Card title="Suggestions" icon={<Lightbulb size={16} />}>
            <div className="col gap-12">
              {suggestions.map((s, i) => (
                <div key={i} className="row top gap-12">
                  <s.icon size={16} className="faint" style={{ flex: 'none', marginTop: 2 }} />
                  <span className="small grow">{s.text}</span>
                  {s.action && <button className="btn sm" onClick={s.action.run}>{s.action.label}</button>}
                </div>
              ))}
              {!suggestions.length && <span className="small muted">Rien à suggérer : ajoutez des tâches pour obtenir des propositions.</span>}
            </div>
          </Card>

          {!!inbox?.length && (
            <Card title={`À planifier (${inbox.length})`} icon={<Inbox size={16} />}>
              <div className="list">
                {inbox.slice(0, 8).map((t) => (
                  <TaskRow key={t.id} task={t} onEdit={() => setEdit(t)}
                    extra={<button className="btn ghost sm" onClick={() => updateTask(t.id, { date })} title="Planifier ce jour"><CalendarArrowUp size={14} /></button>} />
                ))}
              </div>
            </Card>
          )}
        </div>

        <Card title="Planning" icon={<Clock size={16} />} actions={<button className="btn sm" onClick={() => setAdding(true)}><Plus size={14} />Créneau</button>}>
          <Timeline items={all} dayStart={prefs.dayStart} dayEnd={prefs.dayEnd} showNow={isToday} onEdit={setEdit} />
        </Card>
      </div>

      {edit && <TaskEditor task={edit} onClose={() => setEdit(null)} />}
      {adding && <TaskEditor defaults={{ date }} onClose={() => setAdding(false)} />}
      {plan && (
        <Modal title="Proposition d'organisation" onClose={() => setPlan(null)}
          footer={<>
            <button className="btn ghost" onClick={() => setPlan(null)}>Annuler</button>
            <button className="btn primary" disabled={!Object.keys(plan.placed).length} onClick={async () => {
              for (const [id, start] of Object.entries(plan.placed)) await updateTask(id, { start });
              setPlan(null);
              toast('Journée organisée');
            }}>Appliquer</button>
          </>}>
          <p className="small muted">Créneaux libres entre {prefs.dayStart} et {prefs.dayEnd}, 10 minutes de marge entre deux blocs. Vos événements et horaires existants ne bougent pas.</p>
          <div className="list">
            {Object.entries(plan.placed).sort((a, b) => a[1].localeCompare(b[1])).map(([id, start]) => {
              const t = all.find((x) => x.id === id)!;
              return <div className="item" key={id}><span className="tabular" style={{ fontWeight: 600, width: 50 }}>{start}</span><span className="grow ellipsis">{t.title}</span><span className="tiny faint">{durationLabel(t.duration)}</span></div>;
            })}
          </div>
          {!!plan.overflow.length && (
            <div className="notice"><AlertTriangle size={16} /><span>Ne tiennent pas dans la journée : {plan.overflow.map((id) => all.find((t) => t.id === id)?.title).join(', ')}. Reportez-les ou réduisez leur durée.</span></div>
          )}
        </Modal>
      )}
    </Page>
  );
}

function SortableTask({ task, onEdit, onTomorrow }: { task: Task; onEdit: () => void; onTomorrow: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: task.id });
  return (
    <div ref={setNodeRef} className={`sortable-item ${isDragging ? 'dragging' : ''}`} style={{ transform: CSS.Transform.toString(transform), transition }}>
      <TaskRow task={task} onEdit={onEdit}
        handle={<button className="drag-handle" {...attributes} {...listeners} aria-label={`Déplacer ${task.title}`}><GripVertical size={15} /></button>}
        extra={<button className="btn ghost sm icon" onClick={onTomorrow} title="Reporter à demain" aria-label="Reporter à demain"><ArrowRight size={14} /></button>} />
    </div>
  );
}

const HOUR = 52;

function Timeline({ items, dayStart, dayEnd, showNow, onEdit }: { items: Task[]; dayStart: string; dayEnd: string; showNow: boolean; onEdit: (t: Task) => void }) {
  const timed = items.filter((t) => t.start);
  const first = Math.min(Math.floor(toMinutes(dayStart) / 60), ...timed.map((t) => Math.floor(toMinutes(t.start!) / 60)));
  const last = Math.max(Math.ceil(toMinutes(dayEnd) / 60), ...timed.map((t) => Math.ceil((toMinutes(t.start!) + t.duration) / 60)));
  const hours = Array.from({ length: Math.max(1, last - first) }, (_, i) => first + i);
  const now = nowMinutes();
  const y = (m: number) => ((m - first * 60) / 60) * HOUR;
  // Colonnes pour les éléments qui se chevauchent.
  const sorted = [...timed].sort((a, b) => a.start!.localeCompare(b.start!));
  const cols: Record<string, { i: number; n: number }> = {};
  const ends: number[] = [];
  for (const t of sorted) {
    const s = toMinutes(t.start!);
    let c = ends.findIndex((e) => e <= s);
    if (c === -1) { c = ends.length; ends.push(0); }
    ends[c] = s + Math.max(20, t.duration);
    cols[t.id] = { i: c, n: 1 };
  }
  for (const t of sorted) {
    const s = toMinutes(t.start!);
    const e = s + Math.max(20, t.duration);
    const n = sorted.filter((o) => { const os = toMinutes(o.start!); return os < e && os + Math.max(20, o.duration) > s; }).length;
    cols[t.id].n = Math.max(1, n);
  }
  return (
    <div>
      {!timed.length && <p className="small muted" style={{ marginBottom: 12 }}>Donnez une heure à vos tâches ou utilisez « Organiser » pour remplir le planning.</p>}
      <div className="timeline" style={{ height: hours.length * HOUR }}>
        {hours.map((h) => <div className="hour" key={h}><span>{String(h % 24).padStart(2, '0')}:00</span></div>)}
        {timed.map((t) => {
          const { i, n } = cols[t.id];
          const w = 100 / n;
          return (
            <button key={t.id} className={`block ${t.kind === 'event' ? 'event' : ''} ${t.done && t.kind === 'task' ? 'done' : ''}`}
              style={{ top: y(toMinutes(t.start!)), height: Math.max(22, (t.duration / 60) * HOUR - 3), left: `calc(${i * w}% + 8px)`, width: `calc(${w}% - 12px)`, right: 'auto', borderLeftColor: `var(--series-${{ personal: 1, work: 2, health: 3, learning: 4, relations: 5, finance: 6 }[t.area]})`, textAlign: 'left', color: 'var(--text)' }}
              onClick={() => onEdit(t)}>
              <div className="ellipsis" style={{ fontWeight: 550 }}>{t.title}</div>
              {t.duration >= 55 && <div className="tiny faint">{t.start} · {durationLabel(t.duration)}</div>}
            </button>
          );
        })}
        {showNow && now >= first * 60 && now <= last * 60 && <div className="now" style={{ top: y(now) }} aria-label="Maintenant" />}
      </div>
    </div>
  );
}
