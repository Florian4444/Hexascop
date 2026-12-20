import { useLiveQuery } from 'dexie-react-hooks';
import { Activity, ChevronLeft, ChevronRight, Clock, Droplets, Moon, Plus, Trash2, Zap } from 'lucide-react';
import { useState } from 'react';
import { db } from '../db/db';
import type { AreaId } from '../db/schema';
import { addTimeLog, deleteTimeLog, saveHealth } from '../db/repo';
import { Page } from '../components/layout';
import { BarChart, ChartCard, LineChart, SegBar } from '../components/charts';
import { AreaSelect, Card, ENERGY, Empty, Field, MOODS, Rating, Seg, Stepper, useDebouncedSave } from '../components/ui';
import { AREAS, areaColor, areaLabel } from '../lib/areas';
import { durationLabel, fmt, fmtLong, fmtShort, lastDays, shiftKey } from '../lib/dates';
import { useToday } from '../lib/hooks';
import { usePrefs } from '../lib/settings';
import { mean, timeByArea } from '../lib/stats';

const num = (v: number | null | undefined, d = 1) => (v == null ? '–' : v.toLocaleString('fr-FR', { maximumFractionDigits: d }));

export default function Health() {
  const today = useToday();
  const prefs = usePrefs();
  const [date, setDate] = useState(today);
  const [period, setPeriod] = useState<7 | 30 | 90>(30);
  const entry = useLiveQuery(() => db.health.get(date), [date]);
  const all = useLiveQuery(() => db.health.toArray(), []);
  const timeLogs = useLiveQuery(() => db.timeLogs.toArray(), []);
  const saveNote = useDebouncedSave((note: string) => saveHealth(date, { note }));
  const [note, setNote] = useState<string | null>(null);
  const [tl, setTl] = useState<{ area: AreaId; label: string; minutes: number }>({ area: 'work', label: '', minutes: 60 });
  if (!prefs || !all || !timeLogs) return null;

  const days = lastDays(period, today);
  const by = new Map(all.map((h) => [h.date, h]));
  const pts = (k: 'sleepHours' | 'activityMinutes' | 'waterGlasses' | 'energy' | 'mood') =>
    days.map((d) => ({ label: fmt(d, period > 7 ? 'd/M' : 'EEE'), full: fmtLong(d), value: by.get(d)?.[k] ?? null }));
  const inPeriod = days.map((d) => by.get(d)).filter(Boolean);
  const avgSleep = mean(inPeriod.map((h) => h!.sleepHours));
  const avgEnergy = mean(inPeriod.map((h) => h!.energy));
  const avgWater = mean(inPeriod.map((h) => h!.waterGlasses));
  const totalAct = inPeriod.reduce((a, h) => a + (h!.activityMinutes ?? 0), 0);
  const dayLogs = timeLogs.filter((l) => l.date === date);
  const dist = timeByArea(timeLogs, days[0], today);
  const set = (p: Parameters<typeof saveHealth>[1]) => saveHealth(date, p);
  const noteValue = note ?? entry?.note ?? '';

  return (
    <Page title="Santé & énergie" sub="Saisie manuelle, en quelques secondes par jour">
      <div className="split">
        <Card title={date === today ? 'Aujourd\'hui' : fmtLong(date)}
          actions={
            <div className="row gap-4">
              <button className="btn sm icon" onClick={() => { setDate(shiftKey(date, -1)); setNote(null); }} aria-label="Jour précédent"><ChevronLeft size={15} /></button>
              {date !== today && <button className="btn sm" onClick={() => { setDate(today); setNote(null); }}>Aujourd'hui</button>}
              <button className="btn sm icon" disabled={date >= today} onClick={() => { setDate(shiftKey(date, 1)); setNote(null); }} aria-label="Jour suivant"><ChevronRight size={15} /></button>
            </div>
          }>
          <div className="grid grid-2 gap-24">
            <div className="col gap-12">
              <span className="row gap-8" style={{ fontWeight: 550 }}><Moon size={16} className="faint" />Sommeil (nuit précédente)</span>
              <div className="row wrap gap-12">
                <Stepper value={entry?.sleepHours} start={prefs.goals.sleep} step={0.5} max={16} format={(v) => `${num(v)} h`} onChange={(sleepHours) => set({ sleepHours })} />
                <span className="tiny faint">objectif {prefs.goals.sleep} h</span>
              </div>
              <span className="small muted">Qualité</span>
              <Rating small value={entry?.sleepQuality} icons={['😣', '😕', '😐', '🙂', '😴']} labels={['Très mauvaise', 'Mauvaise', 'Moyenne', 'Bonne', 'Excellente']} onChange={(sleepQuality) => set({ sleepQuality })} />
            </div>
            <div className="col gap-12">
              <span className="row gap-8" style={{ fontWeight: 550 }}><Zap size={16} className="faint" />Énergie ressentie</span>
              <Rating value={entry?.energy} icons={ENERGY} labels={['Épuisé', 'Fatigué', 'Correct', 'En forme', 'Plein d\'énergie']} onChange={(energy) => set({ energy })} />
              <span className="small muted">Humeur</span>
              <Rating small value={entry?.mood} icons={MOODS} onChange={(mood) => set({ mood })} />
            </div>
            <div className="col gap-12">
              <span className="row gap-8" style={{ fontWeight: 550 }}><Activity size={16} className="faint" />Activité physique</span>
              <div className="row wrap gap-12">
                <Stepper value={entry?.activityMinutes} start={prefs.goals.activity} step={5} max={600} format={(v) => `${v} min`} onChange={(activityMinutes) => set({ activityMinutes })} />
                <span className="tiny faint">objectif {prefs.goals.activity} min</span>
              </div>
              <input className="input" placeholder="Type (marche, course, yoga…)" value={entry?.activityType ?? ''} onChange={(e) => set({ activityType: e.target.value })} />
            </div>
            <div className="col gap-12">
              <span className="row gap-8" style={{ fontWeight: 550 }}><Droplets size={16} className="faint" />Hydratation</span>
              <div className="row wrap gap-4" role="group" aria-label="Verres d'eau">
                {Array.from({ length: Math.max(prefs.goals.water, (entry?.waterGlasses ?? 0) + 1) }, (_, i) => (
                  <button key={i} className="btn sm icon" style={{ width: 30, height: 34, background: i < (entry?.waterGlasses ?? 0) ? 'var(--series-4)' : undefined, borderColor: i < (entry?.waterGlasses ?? 0) ? 'transparent' : undefined, color: i < (entry?.waterGlasses ?? 0) ? '#fff' : 'var(--text-3)' }}
                    onClick={() => set({ waterGlasses: i + 1 === entry?.waterGlasses ? i : i + 1 })} aria-label={`${i + 1} verre${i ? 's' : ''}`}>
                    <Droplets size={14} />
                  </button>
                ))}
              </div>
              <span className="tiny faint">{entry?.waterGlasses ?? 0} verre(s) de 25 cl · objectif {prefs.goals.water}</span>
            </div>
          </div>
          <textarea className="textarea mt-16" style={{ minHeight: 56 }} placeholder="Note (facultatif) : douleurs, stress, contexte…" value={noteValue}
            onChange={(e) => { setNote(e.target.value); saveNote(e.target.value); }} />
          <p className="tiny faint mt-8">Enregistrement automatique.</p>
        </Card>

        <Card title="Temps consacré" icon={<Clock size={16} />}>
          <div className="col gap-8">
            <div className="grid grid-2">
              <Field label="Domaine"><AreaSelect value={tl.area} onChange={(area) => setTl({ ...tl, area })} /></Field>
              <Field label="Durée (min)"><input className="input" type="number" min={5} step={5} value={tl.minutes} onChange={(e) => setTl({ ...tl, minutes: Math.max(1, +e.target.value || 0) })} /></Field>
            </div>
            <div className="row">
              <input className="input" placeholder="Activité (ex. Travail profond)" value={tl.label} onChange={(e) => setTl({ ...tl, label: e.target.value })} />
              <button className="btn primary" disabled={!tl.minutes} onClick={async () => { await addTimeLog({ date, area: tl.area, label: tl.label.trim() || areaLabel(tl.area), minutes: tl.minutes }); setTl({ ...tl, label: '' }); }}><Plus size={15} />Ajouter</button>
            </div>
          </div>
          <div className="list mt-16">
            {dayLogs.map((l) => (
              <div className="item" key={l.id}>
                <span className="prio" style={{ background: areaColor(l.area) }} />
                <span className="grow ellipsis">{l.label}</span>
                <span className="small muted tabular">{durationLabel(l.minutes)}</span>
                <button className="btn ghost sm icon" onClick={() => deleteTimeLog(l.id)} aria-label="Supprimer"><Trash2 size={14} /></button>
              </div>
            ))}
            {!dayLogs.length && <p className="small muted">Aucun temps saisi pour ce jour.</p>}
          </div>
          {!!dayLogs.length && <p className="small muted mt-8">Total : {durationLabel(dayLogs.reduce((a, l) => a + l.minutes, 0))}</p>}
        </Card>
      </div>

      <div className="row between wrap mt-24" style={{ marginBottom: 12 }}>
        <h2 style={{ fontSize: 17 }}>Évolution</h2>
        <Seg value={period} onChange={setPeriod} options={[{ id: 7, label: '7 jours' }, { id: 30, label: '30 jours' }, { id: 90, label: '90 jours' }]} label="Période" />
      </div>
      {inPeriod.length ? (
        <>
          <div className="grid grid-4" style={{ marginBottom: 16 }}>
            <div className="card stat"><span className="label">Sommeil moyen</span><span className="value">{num(avgSleep)} h</span><span className="hint">{inPeriod.filter((h) => h!.sleepHours != null).length} nuits saisies</span></div>
            <div className="card stat"><span className="label">Énergie moyenne</span><span className="value">{num(avgEnergy)}/5</span></div>
            <div className="card stat"><span className="label">Activité totale</span><span className="value">{durationLabel(totalAct)}</span></div>
            <div className="card stat"><span className="label">Eau par jour</span><span className="value">{num(avgWater)}</span><span className="hint">verres en moyenne</span></div>
          </div>
          <div className="grid grid-2">
            <ChartCard title="Sommeil" subtitle="Heures par nuit · ligne pointillée : votre objectif" table={{ head: ['Jour', 'Heures'], rows: pts('sleepHours').map((p) => [p.full!, num(p.value)]) }}>
              <BarChart data={pts('sleepHours')} color="var(--series-1)" format={(v) => `${num(v)} h`} reference={{ value: prefs.goals.sleep, label: `${prefs.goals.sleep} h` }} />
            </ChartCard>
            <ChartCard title="Énergie et humeur" subtitle="Échelle de 1 à 5" table={{ head: ['Jour', 'Énergie', 'Humeur'], rows: days.map((d) => [fmtLong(d), by.get(d)?.energy ?? '–', by.get(d)?.mood ?? '–']) }}>
              <LineChart labels={pts('energy').map((p) => p.label)} fullLabels={days.map(fmtLong)} min={0} max={5} format={(v) => num(v)}
                series={[{ name: 'Énergie', color: 'var(--series-1)', values: pts('energy').map((p) => p.value) }, { name: 'Humeur', color: 'var(--series-3)', values: pts('mood').map((p) => p.value) }]} />
              <div className="legend mt-8"><span><span className="sw" style={{ background: 'var(--series-1)', height: 2 }} />Énergie</span><span><span className="sw" style={{ background: 'var(--series-3)', height: 2 }} />Humeur</span></div>
            </ChartCard>
            <ChartCard title="Activité physique" subtitle="Minutes par jour" table={{ head: ['Jour', 'Minutes'], rows: pts('activityMinutes').map((p) => [p.full!, p.value ?? '–']) }}>
              <BarChart data={pts('activityMinutes')} color="var(--series-3)" format={(v) => `${Math.round(v)} min`} reference={{ value: prefs.goals.activity, label: `${prefs.goals.activity} min` }} />
            </ChartCard>
            <ChartCard title="Hydratation" subtitle="Verres de 25 cl par jour" table={{ head: ['Jour', 'Verres'], rows: pts('waterGlasses').map((p) => [p.full!, p.value ?? '–']) }}>
              <BarChart data={pts('waterGlasses')} color="var(--series-4)" format={(v) => num(v, 0)} reference={{ value: prefs.goals.water, label: `${prefs.goals.water}` }} />
            </ChartCard>
          </div>
        </>
      ) : <div className="card"><Empty icon={<Activity size={20} />} title="Pas encore de données sur cette période">Renseignez votre sommeil et votre énergie ci-dessus : les courbes apparaîtront dès les premiers jours.</Empty></div>}

      <div className="mt-16">
        <ChartCard title="Répartition du temps" subtitle={`Temps déclaré sur ${period} jours, par domaine de vie`}
          table={{ head: ['Domaine', 'Temps'], rows: dist.map((d) => [areaLabel(d.area), durationLabel(d.minutes)]) }}>
          {dist.length ? <SegBar parts={AREAS.map((a) => ({ name: a.label, value: dist.find((d) => d.area === a.id)?.minutes ?? 0, color: areaColor(a.id) })).filter((p) => p.value > 0)} format={durationLabel} />
            : <p className="small muted">Ajoutez du temps passé ci-dessus pour voir sa répartition. Période du {fmtShort(days[0])} au {fmtShort(today)}.</p>}
        </ChartCard>
      </div>
    </Page>
  );
}
