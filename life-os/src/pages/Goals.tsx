import { useLiveQuery } from 'dexie-react-hooks';
import {
  Archive, CheckCircle2, ChevronDown, ChevronRight, Pencil, Pin, PinOff, Plus, RotateCcw, Target, Trophy,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { db } from '../db/db';
import type { Goal, Horizon } from '../db/schema';
import { setGoalStatus, toggleStep, updateGoal } from '../db/repo';
import { GoalEditor } from '../components/editors';
import { Page } from '../components/layout';
import { AreaChip, Card, Check2, Empty, Progress, Seg, useToast } from '../components/ui';
import { daysBetween, fmtDateTime, fmtShort, todayKey } from '../lib/dates';
import { HORIZONS, goalProgress, horizonLabel } from '../lib/goals';
import { goalStats, keyOf } from '../lib/stats';

type Filter = 'all' | Horizon;

export default function Goals() {
  const [params] = useSearchParams();
  const goals = useLiveQuery(() => db.goals.toArray(), []);
  const history = useLiveQuery(() => db.history.where('entity').equals('goal').reverse().limit(40).toArray(), []);
  const [filter, setFilter] = useState<Filter>('all');
  const [status, setStatus] = useState<Goal['status']>('active');
  const [scope, setScope] = useState<'all' | Goal['scope']>('all');
  const [edit, setEdit] = useState<Goal | null | 'new'>(null);
  const [openId, setOpenId] = useState<string | null>(params.get('open'));

  useEffect(() => { if (params.get('open')) setOpenId(params.get('open')); }, [params]);

  const list = (goals ?? [])
    .filter((g) => g.status === status && (filter === 'all' || g.horizon === filter) && (scope === 'all' || g.scope === scope))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || (a.targetDate ?? '9999').localeCompare(b.targetDate ?? '9999'));
  const st = goalStats(goals ?? []);
  const achievements = (goals ?? []).filter((g) => g.status === 'done').sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0));

  return (
    <Page title="Objectifs" sub="Ce qui compte, décomposé en étapes concrètes"
      actions={<button className="btn primary" onClick={() => setEdit('new')}><Plus size={16} />Nouvel objectif</button>}>
      <div className="grid grid-4" style={{ marginBottom: 16 }}>
        <div className="card stat"><span className="label">Actifs</span><span className="value">{st.active}</span></div>
        <div className="card stat"><span className="label">Avancement moyen</span><span className="value">{st.avgProgress === null ? '–' : `${Math.round(st.avgProgress)} %`}</span></div>
        <div className="card stat"><span className="label">Réalisés</span><span className="value">{st.done}</span></div>
        <div className="card stat"><span className="label">Taux de réalisation</span><span className="value">{st.rate === null ? '–' : `${Math.round(st.rate * 100)} %`}</span><span className="hint">réalisés / (réalisés + échus)</span></div>
      </div>

      <div className="row wrap gap-12" style={{ marginBottom: 16 }}>
        <Seg value={filter} onChange={setFilter} options={[{ id: 'all', label: 'Tous' }, ...HORIZONS.map((h) => ({ id: h.id, label: h.short }))]} label="Horizon" />
        <Seg value={scope} onChange={setScope} options={[{ id: 'all', label: 'Tous domaines' }, { id: 'personal', label: 'Personnels' }, { id: 'professional', label: 'Professionnels' }]} />
        <Seg value={status} onChange={setStatus} options={[{ id: 'active', label: 'En cours' }, { id: 'done', label: 'Atteints' }, { id: 'archived', label: 'Archivés' }]} />
      </div>

      <div className="split">
        <div className="col gap-12">
          {list.map((g) => <GoalCard key={g.id} goal={g} open={openId === g.id} onToggle={() => setOpenId(openId === g.id ? null : g.id)} onEdit={() => setEdit(g)} />)}
          {!list.length && (
            <div className="card"><Empty icon={<Target size={20} />} title={status === 'active' ? 'Aucun objectif en cours ici' : 'Rien pour l\'instant'}
              action={status === 'active' ? <button className="btn primary sm" onClick={() => setEdit('new')}>Créer un objectif</button> : undefined}>
              Un bon objectif tient en une phrase, a une échéance et se découpe en 3 à 5 étapes.
            </Empty></div>
          )}
        </div>
        <div className="col gap-16">
          <Card title="Réalisations" icon={<Trophy size={16} />}>
            {achievements.length ? (
              <div className="list">
                {achievements.slice(0, 8).map((g) => (
                  <div className="item" key={g.id}>
                    <CheckCircle2 size={16} style={{ color: 'var(--good-text)' }} />
                    <div className="grow" style={{ minWidth: 0 }}><div className="ellipsis">{g.title}</div><div className="tiny faint">{g.completedAt ? fmtDateTime(g.completedAt) : ''}</div></div>
                  </div>
                ))}
              </div>
            ) : <Empty title="Votre première réussite viendra ici" />}
          </Card>
          <Card title="Historique">
            {history?.length ? (
              <div className="list">
                {history.slice(0, 12).map((h) => (
                  <div className="item small" key={h.id}>
                    <span className="grow ellipsis">{h.label}</span>
                    <span className="tiny faint" style={{ flex: 'none' }}>{{ create: 'créé', complete: 'atteint', update: 'progrès', reopen: 'rouvert', delete: 'supprimé', import: '', reset: '' }[h.action]} · {fmtShort(keyOf(h.at))}</span>
                  </div>
                ))}
              </div>
            ) : <p className="small muted">Les créations, étapes franchies et objectifs atteints s'afficheront ici.</p>}
          </Card>
        </div>
      </div>
      {edit && <GoalEditor goal={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} />}
    </Page>
  );
}

function GoalCard({ goal: g, open, onToggle, onEdit }: { goal: Goal; open: boolean; onToggle: () => void; onEdit: () => void }) {
  const toast = useToast();
  const p = goalProgress(g);
  const left = g.targetDate ? daysBetween(todayKey(), g.targetDate) : null;
  return (
    <div className="card" id={g.id}>
      <div className="row top gap-12">
        <button className="btn ghost sm icon" onClick={onToggle} aria-expanded={open} aria-label={open ? 'Replier' : 'Déplier'}>{open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}</button>
        <div className="grow col gap-8" style={{ minWidth: 0 }}>
          <div className="row between gap-12">
            <button onClick={onToggle} style={{ background: 'none', border: 0, padding: 0, textAlign: 'left', minWidth: 0 }}>
              <h3 className="ellipsis" style={{ fontSize: 15 }}>{g.title}</h3>
            </button>
            <span className="hero-number" style={{ fontSize: 22 }}>{p}<span className="faint" style={{ fontSize: 13 }}> %</span></span>
          </div>
          <Progress value={p} />
          <div className="row wrap gap-4">
            <AreaChip area={g.area} />
            <span className="chip">{horizonLabel(g.horizon)}</span>
            <span className="chip">{g.scope === 'professional' ? 'Pro' : 'Perso'}</span>
            {g.pinned && <span className="chip accent"><Pin size={11} />Prioritaire</span>}
            {left !== null && g.status === 'active' && (
              <span className={`chip ${left < 0 ? 'crit' : left <= 7 ? 'warn' : ''}`}>{left < 0 ? `Échu depuis ${-left} j` : left === 0 ? 'Échéance aujourd\'hui' : `J-${left}`}</span>
            )}
            {g.steps.length > 0 && <span className="chip">{g.steps.filter((s) => s.done).length}/{g.steps.length} étapes</span>}
          </div>
        </div>
      </div>
      {open && (
        <div className="col gap-12 mt-16" style={{ paddingLeft: 40 }}>
          {g.description && <p className="small muted">{g.description}</p>}
          {g.steps.length ? (
            <div className="list">
              {g.steps.map((s) => (
                <div className="item" key={s.id}>
                  <Check2 on={s.done} label={s.done ? 'Étape à refaire' : 'Étape franchie'} onClick={async () => { await toggleStep(g, s.id); if (!s.done) toast('Étape franchie !'); }} />
                  <span className={`grow ${s.done ? 'strike' : ''}`}>{s.title}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="col gap-4">
              <span className="small muted">Pas d'étapes : avancement manuel</span>
              <input type="range" min={0} max={100} step={5} value={g.manualProgress} onChange={(e) => updateGoal(g.id, { manualProgress: +e.target.value })} aria-label="Avancement" />
            </div>
          )}
          <div className="row wrap gap-4">
            <button className="btn sm" onClick={onEdit}><Pencil size={14} />Modifier</button>
            <button className="btn sm" onClick={() => updateGoal(g.id, { pinned: !g.pinned })}>{g.pinned ? <PinOff size={14} /> : <Pin size={14} />}{g.pinned ? 'Retirer des priorités' : 'Prioritaire'}</button>
            {g.status === 'active' && <button className="btn sm primary" onClick={async () => { await setGoalStatus(g, 'done'); toast('Objectif atteint, bravo ! 🏆'); }}><Trophy size={14} />Objectif atteint</button>}
            {g.status !== 'active' && <button className="btn sm" onClick={() => setGoalStatus(g, 'active')}><RotateCcw size={14} />Réactiver</button>}
            {g.status === 'active' && <button className="btn sm ghost" onClick={async () => { await setGoalStatus(g, 'archived'); toast('Objectif archivé'); }}><Archive size={14} />Archiver</button>}
          </div>
        </div>
      )}
    </div>
  );
}
