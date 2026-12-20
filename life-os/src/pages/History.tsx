import { useLiveQuery } from 'dexie-react-hooks';
import { History as HistoryIcon } from 'lucide-react';
import { useState } from 'react';
import { db } from '../db/db';
import type { HistoryEvent } from '../db/schema';
import { Page } from '../components/layout';
import { Card, Empty, Seg } from '../components/ui';
import { fmtLong, fmtTime } from '../lib/dates';
import { keyOf } from '../lib/stats';
import { matches } from '../lib/text';

const ENTITY: Record<HistoryEvent['entity'], string> = {
  task: 'Tâche', goal: 'Objectif', habit: 'Habitude', book: 'Livre', learning: 'Formation', skill: 'Compétence',
  note: 'Note', journal: 'Journal', health: 'Santé', review: 'Bilan', data: 'Données',
};
const ACTION: Record<HistoryEvent['action'], string> = {
  create: 'Création', update: 'Progrès', complete: 'Réalisé', reopen: 'Rouvert', delete: 'Suppression', import: 'Import', reset: 'Réinitialisation',
};

export default function HistoryPage() {
  const [filter, setFilter] = useState<'all' | 'complete' | 'create' | 'delete'>('all');
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(200);
  const events = useLiveQuery(() => db.history.orderBy('at').reverse().limit(limit).toArray(), [limit]);
  const total = useLiveQuery(() => db.history.count(), []);
  const list = (events ?? []).filter((e) => (filter === 'all' || e.action === filter) && (!q || matches(q, e.label, ENTITY[e.entity])));
  const groups = new Map<string, HistoryEvent[]>();
  for (const e of list) {
    const k = keyOf(e.at);
    groups.set(k, [...(groups.get(k) ?? []), e]);
  }
  return (
    <Page title="Historique" sub={`${total ?? 0} événements enregistrés`}>
      <div className="row wrap gap-12" style={{ marginBottom: 16 }}>
        <Seg value={filter} onChange={setFilter} options={[{ id: 'all', label: 'Tout' }, { id: 'complete', label: 'Réalisations' }, { id: 'create', label: 'Créations' }, { id: 'delete', label: 'Suppressions' }]} />
        <input className="input" style={{ width: 260 }} placeholder="Filtrer…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filtrer l'historique" />
      </div>
      {groups.size ? (
        <div className="col gap-16">
          {[...groups.entries()].map(([day, evs]) => (
            <Card key={day} title={fmtLong(day)}>
              <div className="list">
                {evs.map((e) => (
                  <div className="item" key={e.id}>
                    <span className="tiny faint tabular" style={{ width: 40 }}>{fmtTime(e.at)}</span>
                    <span className={`chip ${e.action === 'complete' ? 'good' : e.action === 'delete' ? 'crit' : ''}`}>{ACTION[e.action]}</span>
                    <span className="grow ellipsis">{e.label}</span>
                    <span className="tiny faint">{ENTITY[e.entity]}</span>
                  </div>
                ))}
              </div>
            </Card>
          ))}
          {(events?.length ?? 0) >= limit && <button className="btn" style={{ alignSelf: 'center' }} onClick={() => setLimit(limit + 300)}>Charger plus</button>}
        </div>
      ) : <div className="card"><Empty icon={<HistoryIcon size={20} />} title="Rien pour l'instant">Chaque création, réalisation et suppression est journalisée ici.</Empty></div>}
    </Page>
  );
}
