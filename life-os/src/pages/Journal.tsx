import { useLiveQuery } from 'dexie-react-hooks';
import { Check, ChevronLeft, ChevronRight, Lightbulb, NotebookPen, Pin, PinOff, Plus, Search, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { db } from '../db/db';
import type { JournalEntry, Note } from '../db/schema';
import { EMPTY_JOURNAL, deleteJournal, saveJournal, saveNote } from '../db/repo';
import { Page } from '../components/layout';
import { Card, Empty, MOODS, Rating, Seg, Tabs, useConfirm, useDebouncedSave } from '../components/ui';
import { fmtLong, fmtShort, shiftKey } from '../lib/dates';
import { keyOf } from '../lib/stats';
import { useToday } from '../lib/hooks';
import { excerpt, matches } from '../lib/text';
import { NoteEditor } from './Growth';

export default function Journal() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'notes' ? 'notes' : 'journal';
  return (
    <Page title="Journal" sub="Votre espace d'écriture, privé et local">
      <Tabs value={tab} onChange={(t) => setParams(t === 'notes' ? { tab: 'notes' } : {})} options={[{ id: 'journal', label: 'Journal quotidien' }, { id: 'notes', label: 'Notes et idées' }]} />
      {tab === 'journal' ? <Daily /> : <Notes />}
    </Page>
  );
}

const PROMPTS: { k: keyof JournalEntry; label: string; ph: string }[] = [
  { k: 'wins', label: 'Réussites du jour', ph: 'Ce qui s\'est bien passé, même petit…' },
  { k: 'lessons', label: 'Ce que j\'ai appris', ph: 'Une leçon, une prise de conscience…' },
  { k: 'gratitude', label: 'Gratitude', ph: 'Ce pour quoi je suis reconnaissant…' },
  { k: 'tomorrow', label: 'Priorité de demain', ph: 'La chose la plus importante demain…' },
];

function Daily() {
  const today = useToday();
  const [params, setParams] = useSearchParams();
  const date = params.get('date') || today;
  const setDate = (d: string) => setParams(d === today ? {} : { date: d });
  const loaded = useLiveQuery(async () => ({ date, entry: (await db.journal.get(date)) ?? null }), [date]);
  const entry = loaded?.date === date ? loaded.entry : undefined;
  const all = useLiveQuery(() => db.journal.orderBy('date').reverse().toArray(), []);
  const [form, setForm] = useState<JournalEntry | null>(null);
  const [saved, setSaved] = useState(true);
  const [q, setQ] = useState('');
  const { confirm, node } = useConfirm();

  // Recharge le formulaire au changement de jour (pas à chaque enregistrement, pour ne pas écraser la frappe).
  const ready = entry !== undefined;
  useEffect(() => {
    if (ready) { setForm(entry ?? EMPTY_JOURNAL(date)); setSaved(true); } else setForm(null);
  }, [date, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  const persist = useDebouncedSave(async (f: JournalEntry) => {
    const { date: d, updatedAt: _u, ...rest } = f;
    await saveJournal(d, rest);
    setSaved(true);
  }, 600);
  const update = (p: Partial<JournalEntry>) => {
    if (!form) return;
    const f = { ...form, ...p };
    setForm(f);
    setSaved(false);
    persist(f);
  };

  const history = useMemo(() => (all ?? []).filter((j) => {
    const text = [j.content, j.wins, j.lessons, j.gratitude, j.tomorrow].join(' ');
    return text.trim() && (!q.trim() || matches(q, text));
  }), [all, q]);

  return (
    <div className="split">
      <Card className="journal-paper" title={fmtLong(date)}
        actions={
          <div className="row gap-4">
            <span className="tiny faint row gap-4" aria-live="polite">{saved ? <><Check size={12} />Enregistré</> : 'Enregistrement…'}</span>
            <button className="btn sm icon" onClick={() => setDate(shiftKey(date, -1))} aria-label="Jour précédent"><ChevronLeft size={15} /></button>
            {date !== today && <button className="btn sm" onClick={() => setDate(today)}>Aujourd'hui</button>}
            <button className="btn sm icon" onClick={() => setDate(shiftKey(date, 1))} disabled={date >= today} aria-label="Jour suivant"><ChevronRight size={15} /></button>
          </div>
        }>
        {form && (
          <div className="col gap-16">
            <div className="row wrap gap-24">
              <div className="col gap-4"><span className="small muted">Humeur</span><Rating small value={form.mood} icons={MOODS} onChange={(mood) => update({ mood })} /></div>
              <div className="col gap-4"><span className="small muted">Note de la journée</span>
                <Seg value={form.rating ?? 0} onChange={(r) => update({ rating: r || null })} options={[0, 1, 2, 3, 4, 5].map((n) => ({ id: n, label: n ? `${n}` : '–' }))} />
              </div>
            </div>
            <textarea className="textarea bare" placeholder="Écrivez librement : ce que vous avez vécu, pensé, ressenti…" value={form.content}
              onChange={(e) => update({ content: e.target.value })} aria-label="Journal libre" />
            <div className="grid grid-2">
              {PROMPTS.map((p) => (
                <div className="prompt-card" key={p.k}>
                  <label htmlFor={`j-${p.k}`}>{p.label}</label>
                  <textarea id={`j-${p.k}`} className="textarea bare" style={{ minHeight: 44, fontSize: 14 }} placeholder={p.ph} value={(form[p.k] as string) ?? ''}
                    onChange={(e) => update({ [p.k]: e.target.value } as Partial<JournalEntry>)} />
                </div>
              ))}
            </div>
            {entry && (
              <button className="btn ghost sm danger" style={{ alignSelf: 'flex-start' }} onClick={async () => { if (await confirm('Supprimer l\'entrée de ce jour ?')) { await deleteJournal(date); setForm(EMPTY_JOURNAL(date)); } }}><Trash2 size={14} />Supprimer cette entrée</button>
            )}
          </div>
        )}
        {node}
      </Card>
      <Card title="Historique" icon={<NotebookPen size={16} />}>
        <div className="row" style={{ marginBottom: 10 }}>
          <Search size={15} className="faint" />
          <input className="input" placeholder="Rechercher dans le journal…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher dans le journal" />
        </div>
        <div className="list" style={{ maxHeight: 560, overflowY: 'auto' }}>
          {history.map((j) => {
            const text = j.content || j.wins || j.lessons;
            return (
              <button key={j.date} className="item" onClick={() => setDate(j.date)} style={{ background: j.date === date ? 'var(--accent-soft)' : 'none', border: 0, width: '100%', textAlign: 'left', display: 'block' }}>
                <div className="row between"><strong className="small">{fmtLong(j.date)}</strong>{j.mood && <span>{MOODS[j.mood - 1]}</span>}</div>
                <div className="tiny faint ellipsis">{q ? excerpt([j.content, j.wins, j.lessons, j.gratitude].join(' '), q) : text}</div>
              </button>
            );
          })}
          {!history.length && <p className="small muted">{q ? 'Aucune entrée ne correspond.' : 'Vos entrées passées apparaîtront ici.'}</p>}
        </div>
      </Card>
    </div>
  );
}

function Notes() {
  const [params, setParams] = useSearchParams();
  const notes = useLiveQuery(() => db.notes.filter((n) => n.kind !== 'reflection').toArray(), []);
  const [kind, setKind] = useState<'all' | 'note' | 'idea'>('all');
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<Note | 'note' | 'idea' | null>(null);
  const openId = params.get('open');
  useEffect(() => {
    if (openId && notes) {
      const n = notes.find((x) => x.id === openId) ?? null;
      if (n) setEdit(n);
      params.delete('open');
      setParams(params, { replace: true });
    }
  }, [openId, notes]); // eslint-disable-line react-hooks/exhaustive-deps
  const list = (notes ?? [])
    .filter((n) => (kind === 'all' || n.kind === kind) && (!q.trim() || matches(q, n.title, n.body, ...n.tags)))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt);
  return (
    <>
      <div className="row wrap between gap-12" style={{ marginBottom: 16 }}>
        <div className="row wrap gap-12">
          <Seg value={kind} onChange={setKind} options={[{ id: 'all', label: 'Tout' }, { id: 'note', label: 'Notes' }, { id: 'idea', label: 'Idées' }]} />
          <input className="input" style={{ width: 240 }} placeholder="Rechercher…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher dans les notes" />
        </div>
        <div className="row gap-4">
          <button className="btn" onClick={() => setEdit('idea')}><Lightbulb size={16} />Idée</button>
          <button className="btn primary" onClick={() => setEdit('note')}><Plus size={16} />Note</button>
        </div>
      </div>
      {list.length ? (
        <div className="grid grid-3">
          {list.map((n) => (
            <div className="card col gap-8" key={n.id} style={{ cursor: 'pointer' }} onClick={() => setEdit(n)} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') setEdit(n); }}>
              <div className="row between">
                <span className="chip">{n.kind === 'idea' ? '💡 Idée' : '📝 Note'}</span>
                <button className="btn ghost sm icon" onClick={(e) => { e.stopPropagation(); saveNote({ kind: n.kind, pinned: !n.pinned }, n.id); }} aria-label={n.pinned ? 'Désépingler' : 'Épingler'}>
                  {n.pinned ? <Pin size={14} style={{ color: 'var(--accent)' }} /> : <PinOff size={14} className="faint" />}
                </button>
              </div>
              <strong>{n.title || 'Sans titre'}</strong>
              <p className="small muted" style={{ whiteSpace: 'pre-wrap', display: '-webkit-box', WebkitLineClamp: 5, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{n.body}</p>
              <div className="row wrap gap-4 mt-8">{n.tags.map((t) => <span key={t} className="chip">#{t}</span>)}<span className="tiny faint" style={{ marginLeft: 'auto' }}>{fmtShort(keyOf(n.updatedAt))}</span></div>
            </div>
          ))}
        </div>
      ) : <div className="card"><Empty icon={<Lightbulb size={20} />} title={q ? 'Aucun résultat' : 'Aucune note pour l\'instant'}>Capturez vos idées dès qu'elles arrivent : elles seront retrouvables par la recherche globale (⌘K).</Empty></div>}
      {edit && <NoteEditor note={typeof edit === 'string' ? undefined : edit} kind={typeof edit === 'string' ? edit : edit.kind} onClose={() => setEdit(null)} />}
    </>
  );
}
