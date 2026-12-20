import { BarChart3 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Page } from '../components/layout';
import { BarChart, ChartCard, HBars, LineChart, SegBar } from '../components/charts';
import { Empty, Seg } from '../components/ui';
import { AREAS, areaColor, areaLabel } from '../lib/areas';
import { durationLabel, fmt, fmtLong, fmtShort, lastDays, shiftKey } from '../lib/dates';
import { useSnapshot, useToday } from '../lib/hooks';
import {
  activeDays, dayScores, goalStats, habitRanking, keyOf, mean, progressByArea, regularityStreak, timeByArea, weeklyScores,
} from '../lib/stats';

const pct = (v: number | null) => (v === null ? '–' : `${Math.round(v * 100)} %`);

export default function Analytics() {
  const s = useSnapshot();
  const today = useToday();
  const [period, setPeriod] = useState<7 | 30 | 90>(30);
  const data = useMemo(() => {
    if (!s) return null;
    const days = lastDays(period, today);
    const from = days[0];
    const scores = dayScores(s, days);
    const active = activeDays(s);
    const tasks = s.tasks.filter((t) => t.kind === 'task' && t.date && t.date >= from && t.date <= today);
    const habitsDone = scores.reduce((a, x) => a + x.habitsDone, 0);
    const habitsDue = scores.reduce((a, x) => a + x.habitsDue, 0);
    // Mensuel : 6 derniers mois, score moyen des jours avec quelque chose de prévu.
    const months: { key: string; score: number | null }[] = [];
    const allDays = lastDays(186, today);
    const allScores = dayScores(s, allDays);
    for (const m of [...new Set(allDays.map((d) => d.slice(0, 7)))].slice(-6)) {
      const ms = allScores.filter((x) => x.date.startsWith(m) && x.score !== null);
      const done = ms.reduce((a, x) => a + x.tasksDone + x.habitsDone, 0);
      const total = ms.reduce((a, x) => a + x.tasksTotal + x.habitsDue, 0);
      months.push({ key: m, score: total ? done / total : null });
    }
    const completedGoals = s.goals.filter((g) => g.completedAt && keyOf(g.completedAt) >= from).length;
    return {
      days, scores,
      streak: regularityStreak(active, today),
      activeCount: days.filter((d) => active.has(d)).length,
      taskRate: tasks.length ? tasks.filter((t) => t.done).length / tasks.length : null,
      tasksDone: tasks.filter((t) => t.done).length, tasksTotal: tasks.length,
      habitRate: habitsDue ? habitsDone / habitsDue : null,
      goals: goalStats(s.goals, today), completedGoals,
      ranking: habitRanking(s, period, today),
      weeks: weeklyScores(s, 12, today),
      months,
      time: timeByArea(s.timeLogs, from, today),
      areas: progressByArea(s, period, today),
      doneByArea: AREAS.map((a) => ({ area: a.id, n: tasks.filter((t) => t.done && t.area === a.id).length })),
    };
  }, [s, period, today]);
  if (!data || !s) return null;
  const hasData = data.activeCount > 0;
  const fmtPct = (v: number) => `${Math.round(v)} %`;

  return (
    <Page title="Statistiques" sub={`Du ${fmtShort(data.days[0])} au ${fmtShort(today)}`}
      actions={<Seg value={period} onChange={setPeriod} label="Période" options={[{ id: 7, label: '7 j' }, { id: 30, label: '30 j' }, { id: 90, label: '90 j' }]} />}>
      {!hasData && (
        <div className="card" style={{ marginBottom: 16 }}>
          <Empty icon={<BarChart3 size={20} />} title="Pas encore de données sur cette période">Les statistiques se construisent à partir de ce que vous enregistrez : tâches terminées, habitudes cochées, saisies santé et journal.</Empty>
        </div>
      )}
      <div className="grid grid-4" style={{ marginBottom: 16 }}>
        <div className="card stat"><span className="label">Régularité</span><span className="value">{data.streak} j</span><span className="hint">{data.activeCount} jours actifs sur {period}</span></div>
        <div className="card stat"><span className="label">Tâches réalisées</span><span className="value">{pct(data.taskRate)}</span><span className="hint">{data.tasksDone} sur {data.tasksTotal} prévues</span></div>
        <div className="card stat"><span className="label">Habitudes tenues</span><span className="value">{pct(data.habitRate)}</span><span className="hint">des occurrences prévues</span></div>
        <div className="card stat"><span className="label">Objectifs</span><span className="value">{pct(data.goals.rate)}</span><span className="hint">{data.completedGoals} atteint(s) sur la période · {data.goals.active} actif(s)</span></div>
      </div>

      <div className="grid grid-2">
        <ChartCard title="Évolution quotidienne" subtitle="Score du jour : tâches et habitudes réalisées / prévues"
          table={{ head: ['Jour', 'Score', 'Tâches', 'Habitudes'], rows: data.scores.map((x) => [fmtLong(x.date), pct(x.score), `${x.tasksDone}/${x.tasksTotal}`, `${x.habitsDone}/${x.habitsDue}`]) }}>
          <LineChart labels={data.days.map((d) => fmt(d, period > 7 ? 'd/M' : 'EEE'))} fullLabels={data.days.map(fmtLong)} min={0} max={100} format={fmtPct}
            series={[{ name: 'Score', color: 'var(--series-1)', values: data.scores.map((x) => (x.score === null ? null : Math.round(x.score * 100))) }]} />
        </ChartCard>
        <ChartCard title="Évolution hebdomadaire" subtitle="Score moyen des 12 dernières semaines"
          table={{ head: ['Semaine du', 'Score', 'Tâches', 'Habitudes'], rows: data.weeks.map((w) => [fmtShort(w.week), pct(w.score), w.tasksDone, w.habitsDone]) }}>
          <BarChart max={100} format={fmtPct} data={data.weeks.map((w) => ({ label: fmt(w.week, 'd/M'), full: `Semaine du ${fmtShort(w.week)}`, value: w.score === null ? null : Math.round(w.score * 100) }))} />
        </ChartCard>
        <ChartCard title="Évolution mensuelle" subtitle="Score moyen des 6 derniers mois"
          table={{ head: ['Mois', 'Score'], rows: data.months.map((m) => [fmt(`${m.key}-01`, 'MMMM yyyy'), pct(m.score)]) }}>
          <BarChart max={100} format={fmtPct} color="var(--series-4)" data={data.months.map((m) => ({ label: fmt(`${m.key}-01`, 'MMM'), full: fmt(`${m.key}-01`, 'MMMM yyyy'), value: m.score === null ? null : Math.round(m.score * 100) }))} />
        </ChartCard>
        <ChartCard title="Habitudes les plus suivies" subtitle="Réalisé / attendu sur la période"
          table={{ head: ['Habitude', 'Réalisé', 'Attendu', 'Taux'], rows: data.ranking.map((r) => [r.habit.name, r.done, r.expected, pct(r.rate)]) }}>
          {data.ranking.length ? <HBars rows={data.ranking.slice(0, 8).map((r) => ({ label: `${r.habit.icon} ${r.habit.name}`, value: r.rate, color: areaColor(r.habit.area) }))} />
            : <p className="small muted">Aucune habitude active.</p>}
        </ChartCard>
        <ChartCard title="Progrès par domaine de vie" subtitle="Moyenne des taux disponibles : tâches, habitudes, objectifs"
          table={{ head: ['Domaine', 'Tâches', 'Habitudes', 'Objectifs', 'Score'], rows: data.areas.map((a) => [a.label, pct(a.taskRate), pct(a.habitRate), pct(a.goalRate), pct(a.score)]) }}>
          <HBars rows={data.areas.map((a) => ({ label: a.label, value: a.score, color: areaColor(a.area), title: `${a.tasks} tâches · ${a.habits} habitudes · ${a.goals} objectifs` }))} />
          <p className="tiny faint mt-8">« – » : aucune donnée dans ce domaine sur la période.</p>
        </ChartCard>
        <ChartCard title="Répartition du temps" subtitle="Temps déclaré dans Santé & énergie, par domaine"
          table={{ head: ['Domaine', 'Temps'], rows: data.time.map((t) => [areaLabel(t.area), durationLabel(t.minutes)]) }}>
          {data.time.length ? <SegBar format={durationLabel} parts={data.time.map((t) => ({ name: areaLabel(t.area), value: t.minutes, color: areaColor(t.area) }))} />
            : <p className="small muted">Aucun temps déclaré sur la période.</p>}
          <div className="mt-16">
            <span className="small muted">Tâches terminées par domaine</span>
            <div className="mt-8"><HBars format={(v) => String(v)} max={Math.max(1, ...data.doneByArea.map((d) => d.n))} rows={data.doneByArea.map((d) => ({ label: areaLabel(d.area), value: d.n, color: areaColor(d.area) }))} /></div>
          </div>
        </ChartCard>
      </div>
      <p className="tiny faint mt-16">Toutes les valeurs sont calculées sur cet appareil à partir de vos saisies. Énergie moyenne sur la période : {(() => { const e = mean(s.health.filter((h) => h.date >= shiftKey(today, -(period - 1))).map((h) => h.energy)); return e === null ? 'non renseignée' : `${e.toFixed(1).replace('.', ',')}/5`; })()}.</p>
    </Page>
  );
}
