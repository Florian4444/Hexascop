import { CalendarClock, GripVertical, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db } from '../db/db';
import type { AreaId, Goal, GoalStep, Habit, HabitFrequency, Horizon, Priority, Task } from '../db/schema';
import {
  createGoal, createHabit, createTask, deleteGoal, deleteHabit, deleteTask, toggleTask, updateGoal, updateHabit, updateTask,
} from '../db/repo';
import { areaColor } from '../lib/areas';
import { durationLabel, fmtShort, shiftKey, todayKey } from '../lib/dates';
import { HORIZONS } from '../lib/goals';
import { uid } from '../lib/id';
import { AreaSelect, Check2, Field, Modal, PrioritySelect, Seg, useConfirm, useToast } from './ui';

/* ---------- Tâche / événement ---------- */

export function TaskEditor({ task, defaults, onClose }: { task?: Task; defaults?: Partial<Task>; onClose: () => void }) {
  const toast = useToast();
  const { confirm, node } = useConfirm();
  const goals = useLiveQuery(() => db.goals.where('status').equals('active').toArray(), []);
  const [f, setF] = useState<Partial<Task>>(() => task ?? {
    title: '', kind: 'task', date: todayKey(), start: null, duration: 30, priority: 'medium', area: 'personal', notes: '', reminder: null, goalId: null, ...defaults,
  });
  const set = (p: Partial<Task>) => setF((x) => ({ ...x, ...p }));
  const save = async () => {
    if (!f.title?.trim()) return;
    const data = { ...f, title: f.title.trim() };
    if (task) await updateTask(task.id, data);
    else await createTask(data as Task);
    toast(task ? 'Modifications enregistrées' : f.kind === 'event' ? 'Événement ajouté' : 'Tâche ajoutée');
    onClose();
  };
  return (
    <Modal title={task ? 'Modifier' : f.kind === 'event' ? 'Nouvel événement' : 'Nouvelle tâche'} onClose={onClose}
      footer={<>
        {task && <button className="btn danger left" onClick={async () => { if (await confirm(`Supprimer « ${task.title} » ?`)) { await deleteTask(task); toast('Supprimé'); onClose(); } }}><Trash2 size={15} />Supprimer</button>}
        <button className="btn ghost" onClick={onClose}>Annuler</button>
        <button className="btn primary" onClick={save} disabled={!f.title?.trim()}>{task ? 'Enregistrer' : 'Ajouter'}</button>
      </>}>
      <Seg value={f.kind ?? 'task'} onChange={(kind) => set({ kind, ...(kind === 'event' && !f.start ? { start: '12:00', priority: 'high' } : {}) })}
        options={[{ id: 'task', label: 'Tâche' }, { id: 'event', label: 'Événement important' }]} />
      <input className="input title" placeholder={f.kind === 'event' ? 'Nom de l\'événement' : 'Que faut-il faire ?'} value={f.title ?? ''}
        onChange={(e) => set({ title: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') save(); }} />
      <div className="grid grid-3">
        <Field label="Date">
          <input className="input" type="date" value={f.date ?? ''} onChange={(e) => set({ date: e.target.value || null })} />
        </Field>
        <Field label="Heure">
          <input className="input" type="time" value={f.start ?? ''} onChange={(e) => set({ start: e.target.value || null })} />
        </Field>
        <Field label="Durée (min)">
          <input className="input" type="number" min={5} step={5} value={f.duration ?? 30} onChange={(e) => set({ duration: Math.max(5, +e.target.value || 30) })} />
        </Field>
      </div>
      <div className="row gap-4 wrap">
        <button className="btn sm ghost" onClick={() => set({ date: todayKey() })}>Aujourd'hui</button>
        <button className="btn sm ghost" onClick={() => set({ date: shiftKey(todayKey(), 1) })}>Demain</button>
        <button className="btn sm ghost" onClick={() => set({ date: null, start: null })}>Sans date</button>
      </div>
      <div className="grid grid-3">
        <Field label="Priorité"><PrioritySelect value={f.priority ?? 'medium'} onChange={(priority: Priority) => set({ priority })} /></Field>
        <Field label="Domaine"><AreaSelect value={f.area ?? 'personal'} onChange={(area: AreaId) => set({ area })} /></Field>
        <Field label="Rappel">
          <select className="select" value={f.reminder ?? ''} disabled={!f.start} onChange={(e) => set({ reminder: e.target.value === '' ? null : +e.target.value })}>
            <option value="">Aucun</option>
            <option value="0">À l'heure</option>
            <option value="10">10 min avant</option>
            <option value="30">30 min avant</option>
            <option value="60">1 h avant</option>
          </select>
        </Field>
      </div>
      {f.kind === 'task' && !!goals?.length && (
        <Field label="Contribue à l'objectif">
          <select className="select" value={f.goalId ?? ''} onChange={(e) => set({ goalId: e.target.value || null })}>
            <option value="">Aucun</option>
            {goals.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
          </select>
        </Field>
      )}
      <Field label="Notes">
        <textarea className="textarea" rows={2} style={{ minHeight: 60 }} value={f.notes ?? ''} onChange={(e) => set({ notes: e.target.value })} />
      </Field>
      {node}
    </Modal>
  );
}

export function TaskRow({ task, onEdit, showDate, handle, extra }: { task: Task; onEdit: () => void; showDate?: boolean; handle?: React.ReactNode; extra?: React.ReactNode }) {
  const toast = useToast();
  const isEvent = task.kind === 'event';
  return (
    <div className="item">
      {handle}
      {isEvent
        ? <span className="check" style={{ borderColor: 'var(--accent)', color: 'var(--accent)' }} title="Événement"><CalendarClock size={12} /></span>
        : <Check2 on={task.done} label={task.done ? 'Marquer comme à faire' : 'Marquer comme terminée'} onClick={async () => { await toggleTask(task); if (!task.done) toast('Bien joué !'); }} />}
      <button className="grow" onClick={onEdit} style={{ background: 'none', border: 0, padding: 0, textAlign: 'left', minWidth: 0 }}>
        <div className={`ellipsis ${task.done && !isEvent ? 'strike' : ''}`} style={{ fontWeight: 500 }}>{task.title}</div>
        <div className="row gap-4 tiny faint">
          <span className="dot" style={{ width: 6, height: 6, borderRadius: 3, background: areaColor(task.area), display: 'inline-block' }} />
          {task.start && <span className="tabular">{task.start}</span>}
          <span>{durationLabel(task.duration)}</span>
          {showDate && task.date && <span>· {fmtShort(task.date)}</span>}
          {showDate && !task.date && <span>· Non planifiée</span>}
        </div>
      </button>
      <span className="meta">
        {!isEvent && <span className={`prio ${task.priority}`} title={`Priorité ${task.priority === 'high' ? 'haute' : task.priority === 'medium' ? 'moyenne' : 'basse'}`} />}
        <span className="actions">{extra}<button className="btn ghost sm icon" onClick={onEdit} aria-label="Modifier"><Pencil size={14} /></button></span>
      </span>
    </div>
  );
}

/* ---------- Objectif ---------- */

export function GoalEditor({ goal, onClose }: { goal?: Goal; onClose: () => void }) {
  const toast = useToast();
  const { confirm, node } = useConfirm();
  const [f, setF] = useState<Partial<Goal>>(() => goal ?? {
    title: '', description: '', area: 'personal', scope: 'personal', horizon: 'month', targetDate: null, pinned: false, steps: [], manualProgress: 0,
  });
  const [step, setStep] = useState('');
  const set = (p: Partial<Goal>) => setF((x) => ({ ...x, ...p }));
  const steps = f.steps ?? [];
  const addStep = () => {
    if (!step.trim()) return;
    set({ steps: [...steps, { id: uid(), title: step.trim(), done: false, doneAt: null }] });
    setStep('');
  };
  const save = async () => {
    if (!f.title?.trim()) return;
    if (goal) await updateGoal(goal.id, { ...f, title: f.title.trim() });
    else await createGoal({ ...f, title: f.title.trim() });
    toast(goal ? 'Objectif mis à jour' : 'Objectif créé');
    onClose();
  };
  return (
    <Modal wide title={goal ? 'Modifier l\'objectif' : 'Nouvel objectif'} onClose={onClose}
      footer={<>
        {goal && <button className="btn danger left" onClick={async () => { if (await confirm(`Supprimer l'objectif « ${goal.title} » et ses étapes ?`)) { await deleteGoal(goal); toast('Objectif supprimé'); onClose(); } }}><Trash2 size={15} />Supprimer</button>}
        <button className="btn ghost" onClick={onClose}>Annuler</button>
        <button className="btn primary" onClick={save} disabled={!f.title?.trim()}>{goal ? 'Enregistrer' : 'Créer'}</button>
      </>}>
      <input className="input title" placeholder="Quel est votre objectif ?" value={f.title ?? ''} onChange={(e) => set({ title: e.target.value })} />
      <textarea className="textarea" style={{ minHeight: 60 }} placeholder="Pourquoi est-ce important pour vous ? (facultatif)" value={f.description ?? ''} onChange={(e) => set({ description: e.target.value })} />
      <div className="row wrap gap-12">
        <Seg value={f.horizon ?? 'month'} onChange={(horizon: Horizon) => set({ horizon })} options={HORIZONS.map((h) => ({ id: h.id, label: h.label }))} />
        <Seg value={f.scope ?? 'personal'} onChange={(scope) => set({ scope })} options={[{ id: 'personal', label: 'Personnel' }, { id: 'professional', label: 'Professionnel' }]} />
      </div>
      <div className="grid grid-3">
        <Field label="Domaine"><AreaSelect value={f.area ?? 'personal'} onChange={(area) => set({ area })} /></Field>
        <Field label="Échéance"><input className="input" type="date" value={f.targetDate ?? ''} onChange={(e) => set({ targetDate: e.target.value || null })} /></Field>
        <Field label="Prioritaire">
          <select className="select" value={f.pinned ? '1' : '0'} onChange={(e) => set({ pinned: e.target.value === '1' })}>
            <option value="0">Non</option><option value="1">Oui (tableau de bord)</option>
          </select>
        </Field>
      </div>
      <div className="col">
        <span className="small muted" style={{ fontWeight: 550 }}>Étapes ({steps.filter((s) => s.done).length}/{steps.length})</span>
        <div className="list">
          {steps.map((s: GoalStep, i) => (
            <div className="item" key={s.id}>
              <GripVertical size={14} className="faint" />
              <Check2 on={s.done} label="Étape faite" onClick={() => set({ steps: steps.map((x) => x.id === s.id ? { ...x, done: !x.done, doneAt: !x.done ? Date.now() : null } : x) })} />
              <input className="input bare grow" value={s.title} onChange={(e) => set({ steps: steps.map((x) => x.id === s.id ? { ...x, title: e.target.value } : x) })} />
              <div className="row gap-4">
                <button className="btn ghost sm icon" disabled={i === 0} aria-label="Monter" onClick={() => { const a = [...steps]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; set({ steps: a }); }}>↑</button>
                <button className="btn ghost sm icon" aria-label="Retirer l'étape" onClick={() => set({ steps: steps.filter((x) => x.id !== s.id) })}><X size={14} /></button>
              </div>
            </div>
          ))}
        </div>
        <div className="row">
          <input className="input" placeholder="Ajouter une étape concrète…" value={step} onChange={(e) => setStep(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addStep(); } }} />
          <button className="btn" onClick={addStep}><Plus size={15} />Ajouter</button>
        </div>
        {!steps.length && (
          <Field label={`Avancement manuel : ${f.manualProgress ?? 0} %`}>
            <input type="range" min={0} max={100} step={5} value={f.manualProgress ?? 0} onChange={(e) => set({ manualProgress: +e.target.value })} />
          </Field>
        )}
      </div>
      {node}
    </Modal>
  );
}

/* ---------- Habitude ---------- */

const EMOJIS = ['✨', '🧘', '📖', '🏃', '💪', '🚶', '💧', '🥗', '🍎', '😴', '🌙', '☀️', '✍️', '🎯', '🧠', '🎸', '🎨', '💶', '📵', '🧹', '🙏', '❤️', '📞', '🌱', '🦷', '💊', '🧑‍💻', '🗣️', '🚴', '🏊'];
const DAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

export function HabitEditor({ habit, onClose }: { habit?: Habit; onClose: () => void }) {
  const toast = useToast();
  const { confirm, node } = useConfirm();
  const [f, setF] = useState<Partial<Habit>>(() => habit ?? { name: '', icon: '✨', area: 'health', frequency: { type: 'daily' }, reminderTime: null });
  const set = (p: Partial<Habit>) => setF((x) => ({ ...x, ...p }));
  const freq = f.frequency as HabitFrequency;
  const save = async () => {
    if (!f.name?.trim()) return;
    if (freq.type === 'weekdays' && !freq.days.length) return;
    if (habit) await updateHabit(habit.id, { ...f, name: f.name.trim() });
    else await createHabit({ ...f, name: f.name.trim() });
    toast(habit ? 'Habitude mise à jour' : 'Habitude créée');
    onClose();
  };
  return (
    <Modal title={habit ? 'Modifier l\'habitude' : 'Nouvelle habitude'} onClose={onClose}
      footer={<>
        {habit && <button className="btn danger left" onClick={async () => { if (await confirm(`Supprimer « ${habit.name} » et tout son historique ? Pour la mettre en pause sans perdre l'historique, archivez-la.`)) { await deleteHabit(habit); toast('Habitude supprimée'); onClose(); } }}><Trash2 size={15} />Supprimer</button>}
        {habit && <button className="btn" onClick={async () => { await updateHabit(habit.id, { archived: !habit.archived }); toast(habit.archived ? 'Habitude réactivée' : 'Habitude archivée'); onClose(); }}>{habit.archived ? 'Réactiver' : 'Archiver'}</button>}
        <button className="btn ghost" onClick={onClose}>Annuler</button>
        <button className="btn primary" onClick={save} disabled={!f.name?.trim()}>{habit ? 'Enregistrer' : 'Créer'}</button>
      </>}>
      <div className="row">
        <span style={{ fontSize: 28, width: 48, height: 48, display: 'grid', placeItems: 'center', borderRadius: 14, background: 'var(--surface-2)' }}>{f.icon}</span>
        <input className="input title" placeholder="Ex. Méditer 10 minutes" value={f.name ?? ''} onChange={(e) => set({ name: e.target.value })} />
      </div>
      <div className="emoji-grid">
        {EMOJIS.map((e) => <button key={e} type="button" className={f.icon === e ? 'on' : ''} onClick={() => set({ icon: e })} aria-label={`Icône ${e}`}>{e}</button>)}
      </div>
      <Field label="Fréquence">
        <Seg value={freq.type} onChange={(type) => set({ frequency: type === 'daily' ? { type } : type === 'weekly' ? { type, times: 3 } : { type, days: [1, 2, 3, 4, 5] } })}
          options={[{ id: 'daily', label: 'Chaque jour' }, { id: 'weekdays', label: 'Certains jours' }, { id: 'weekly', label: 'X fois / semaine' }]} />
      </Field>
      {freq.type === 'weekdays' && (
        <div className="week-dots">
          {DAYS.map((d, i) => {
            const on = freq.days.includes(i + 1);
            return <button type="button" key={i} className={on ? 'done' : ''} aria-pressed={on}
              onClick={() => set({ frequency: { type: 'weekdays', days: on ? freq.days.filter((x) => x !== i + 1) : [...freq.days, i + 1] } })}>{d}</button>;
          })}
        </div>
      )}
      {freq.type === 'weekly' && (
        <Seg value={freq.times} onChange={(times) => set({ frequency: { type: 'weekly', times } })} options={[1, 2, 3, 4, 5, 6].map((n) => ({ id: n, label: `${n}×` }))} />
      )}
      <div className="grid grid-2">
        <Field label="Domaine"><AreaSelect value={f.area ?? 'health'} onChange={(area) => set({ area })} /></Field>
        <Field label="Rappel (facultatif)"><input className="input" type="time" value={f.reminderTime ?? ''} onChange={(e) => set({ reminderTime: e.target.value || null })} /></Field>
      </div>
      {node}
    </Modal>
  );
}
