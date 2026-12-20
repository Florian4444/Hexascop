import { useLiveQuery } from 'dexie-react-hooks';
import { Archive, Flame, Pencil, Plus, Trophy } from 'lucide-react';
import { useState } from 'react';
import { db } from '../db/db';
import type { Habit } from '../db/schema';
import { toggleHabit } from '../db/repo';
import { HabitEditor } from '../components/editors';
import { Page } from '../components/layout';
import { ChartCard, HBars } from '../components/charts';
import { AreaChip, Card, Empty, Seg, useToast } from '../components/ui';
import { areaColor } from '../lib/areas';
import { fmt, fmtLong, fmtShort, fmtWeekday, range, shiftKey, weekStart } from '../lib/dates';
import {
  bestStreak, completionRate, currentStreak, dayStatus, frequencyLabel, isDue,
} from '../lib/habits';
import { useToday } from '../lib/hooks';
import { doneByHabit } from '../lib/stats';

export default function Habits() {
  const today = useToday();
  const toast = useToast();
  const habits = useLiveQuery(() => db.habits.orderBy('order').toArray(), []);
  const logs = useLiveQuery(() => db.habitLogs.toArray(), []);
  const [edit, setEdit] = useState<Habit | null | 'new'>(null);
  const [view, setView] = useState<'active' | 'archived'>('active');
  const [period, setPeriod] = useState<7 | 30 | 90>(30);
  if (!habits || !logs) return null;
  const done = doneByHabit(logs);
  const active = habits.filter((h) => !h.archived);
  const shown = habits.filter((h) => (view === 'active' ? !h.archived : h.archived));
  const due = active.filter((h) => isDue(h, today));
  const doneToday = due.filter((h) => done.get(h.id)?.has(today)).length;
  const from = shiftKey(today, -(period - 1));
  const ranking = active.map((h) => ({ h, ...completionRate(h, done.get(h.id) ?? new Set(), from, today, today) })).sort((a, b) => (b.rate ?? -1) - (a.rate ?? -1));

  return (
    <Page title="Habitudes" sub={`${doneToday}/${due.length} faites aujourd'hui`}
      actions={<button className="btn primary" onClick={() => setEdit('new')}><Plus size={16} />Nouvelle habitude</button>}>
      {active.length ? (
        <>
          <Card title="Aujourd'hui" icon={<Flame size={16} />}>
            <div className="grid grid-3">
              {due.map((h) => {
                const on = done.get(h.id)?.has(today) ?? false;
                const streak = currentStreak(h, done.get(h.id) ?? new Set(), today);
                return (
                  <button key={h.id} className={`habit-tile ${on ? 'on' : ''}`} aria-pressed={on}
                    onClick={async () => { await toggleHabit(h, today); if (!on) toast(`${h.icon} ${h.name} : fait !`); }}>
                    <span className="emoji">{h.icon}</span>
                    <span className="grow" style={{ minWidth: 0 }}>
                      <span className="ellipsis" style={{ display: 'block', fontWeight: 550 }}>{h.name}</span>
                      <span className="tiny faint">{streak > 0 ? `Série de ${streak} ${h.frequency.type === 'weekly' ? 'semaine' : 'jour'}${streak > 1 ? 's' : ''}` : 'Commencez une série'}</span>
                    </span>
                    <span className={`check round ${on ? 'on' : ''}`} aria-hidden>✓</span>
                  </button>
                );
              })}
              {!due.length && <p className="small muted">Aucune habitude prévue aujourd'hui. Profitez de cette journée de repos.</p>}
            </div>
          </Card>

          <div className="row between wrap mt-24" style={{ marginBottom: 12 }}>
            <Seg value={view} onChange={setView} options={[{ id: 'active', label: `Actives (${active.length})` }, { id: 'archived', label: 'Archivées' }]} />
          </div>
          <div className="col gap-12">
            {shown.map((h) => <HabitCard key={h.id} habit={h} done={done.get(h.id) ?? new Set()} today={today} onEdit={() => setEdit(h)} />)}
            {!shown.length && <div className="card"><Empty icon={<Archive size={20} />} title="Aucune habitude archivée" /></div>}
          </div>

          <div className="mt-24">
            <ChartCard title="Habitudes les plus suivies" subtitle={`Taux de régularité sur ${period} jours (réalisé / attendu)`}
              actions={<Seg value={period} onChange={setPeriod} options={[{ id: 7, label: '7 j' }, { id: 30, label: '30 j' }, { id: 90, label: '90 j' }]} />}
              table={{ head: ['Habitude', 'Réalisé', 'Attendu', 'Taux'], rows: ranking.map((r) => [r.h.name, r.done, r.expected, r.rate === null ? '–' : `${Math.round(r.rate * 100)} %`]) }}>
              <HBars rows={ranking.map((r) => ({ label: `${r.h.icon} ${r.h.name}`, value: r.rate, color: areaColor(r.h.area), title: `${r.done}/${r.expected}` }))} />
            </ChartCard>
          </div>
        </>
      ) : (
        <div className="card">
          <Empty icon={<Flame size={20} />} title="Construisez vos premières habitudes"
            action={<button className="btn primary" onClick={() => setEdit('new')}>Créer une habitude</button>}>
            Commencez petit : une habitude de 2 minutes que vous êtes sûr de tenir vaut mieux qu'un grand programme abandonné.
          </Empty>
        </div>
      )}
      {edit && <HabitEditor habit={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} />}
    </Page>
  );
}

function HabitCard({ habit: h, done, today, onEdit }: { habit: Habit; done: Set<string>; today: string; onEdit: () => void }) {
  const [open, setOpen] = useState(false);
  const week = range(weekStart(today), shiftKey(weekStart(today), 6));
  const cur = currentStreak(h, done, today);
  const best = bestStreak(h, done, today);
  const r30 = completionRate(h, done, shiftKey(today, -29), today, today);
  const unit = h.frequency.type === 'weekly' ? 'sem.' : 'j';
  return (
    <div className="card">
      <div className="row wrap gap-16">
        <span className="emoji" style={{ fontSize: 24, width: 46, height: 46, display: 'grid', placeItems: 'center', borderRadius: 14, background: 'var(--surface-2)', flex: 'none' }}>{h.icon}</span>
        <div className="grow" style={{ minWidth: 160 }}>
          <button onClick={() => setOpen((v) => !v)} style={{ background: 'none', border: 0, padding: 0, textAlign: 'left' }} aria-expanded={open}>
            <h3 style={{ fontSize: 15 }}>{h.name}</h3>
          </button>
          <div className="row wrap gap-4 mt-8"><AreaChip area={h.area} /><span className="chip">{frequencyLabel(h)}</span>{h.reminderTime && <span className="chip">⏰ {h.reminderTime}</span>}</div>
        </div>
        <div className="week-dots" aria-label="Cette semaine">
          {week.map((d) => {
            const st = dayStatus(h, done, d, today);
            return (
              <button key={d} className={st === 'done' ? 'done' : st === 'missed' ? 'missed' : st === 'future' ? 'future' : ''}
                disabled={st === 'future'} title={`${fmtLong(d)}${st === 'done' ? ' : fait' : ''}`} aria-label={`${fmtLong(d)} ${st === 'done' ? 'fait' : 'non fait'}`}
                aria-pressed={st === 'done'} onClick={() => toggleHabit(h, d)}>
                {fmtWeekday(d).slice(0, 1)}
              </button>
            );
          })}
        </div>
        <div className="row gap-16">
          <div className="stat" style={{ alignItems: 'center' }}><span className="flame" style={{ fontSize: 18 }}><Flame size={16} />{cur}</span><span className="tiny faint">série ({unit})</span></div>
          <div className="stat" style={{ alignItems: 'center' }}><span style={{ fontWeight: 650, fontSize: 18 }} className="row gap-4"><Trophy size={15} className="faint" />{best}</span><span className="tiny faint">record</span></div>
          <div className="stat" style={{ alignItems: 'center' }}><span style={{ fontWeight: 650, fontSize: 18 }}>{r30.rate === null ? '–' : `${Math.round(r30.rate * 100)}%`}</span><span className="tiny faint">30 jours</span></div>
        </div>
        <button className="btn ghost sm icon" onClick={onEdit} aria-label={`Modifier ${h.name}`}><Pencil size={15} /></button>
      </div>
      {open && <div className="mt-16"><HabitCalendar habit={h} done={done} today={today} /></div>}
      {!open && <button className="btn ghost sm mt-8" onClick={() => setOpen(true)}>Voir le calendrier de régularité</button>}
    </div>
  );
}

/** Calendrier de régularité : 26 semaines, une case par jour (cliquable pour corriger un oubli). */
function HabitCalendar({ habit, done, today }: { habit: Habit; done: Set<string>; today: string }) {
  const start = shiftKey(weekStart(today), -7 * 25);
  const days = range(start, shiftKey(weekStart(today), 6));
  const months: { label: string; col: number }[] = [];
  days.forEach((d, i) => { if (i % 7 === 0 && (i === 0 || fmt(d, 'M') !== fmt(days[i - 7], 'M'))) months.push({ label: fmt(d, 'MMM'), col: i / 7 }); });
  return (
    <div>
      <div style={{ display: 'grid', gridAutoFlow: 'column', gridAutoColumns: '16px', fontSize: 11, color: 'var(--text-3)', marginBottom: 4, position: 'relative', height: 14 }}>
        {months.map((m) => <span key={m.col} style={{ position: 'absolute', left: m.col * 16 }}>{m.label}</span>)}
      </div>
      <div className="heatmap" role="grid" aria-label={`Calendrier de régularité de ${habit.name}`}>
        {days.map((d) => {
          const st = dayStatus(habit, done, d, today);
          return <button key={d} className={`c ${st}`} disabled={st === 'future'} title={`${fmtShort(d)} : ${{ done: 'fait', missed: 'manqué', rest: 'non prévu', pending: 'à faire', future: '', before: 'avant la création' }[st]}`}
            aria-label={`${fmtLong(d)} ${st === 'done' ? 'fait' : 'non fait'}`} onClick={() => toggleHabit(habit, d)} />;
        })}
      </div>
      <div className="legend mt-8">
        <span><span className="sw" style={{ background: 'var(--heat-3)' }} />Fait</span>
        <span><span className="sw" style={{ background: 'var(--heat-0)', boxShadow: 'inset 0 0 0 1px var(--border-strong)' }} />Manqué</span>
        <span><span className="sw" style={{ boxShadow: 'inset 0 0 0 1px var(--border)' }} />Non prévu</span>
        <span className="faint">Cliquez sur un jour passé pour corriger un oubli.</span>
      </div>
    </div>
  );
}
