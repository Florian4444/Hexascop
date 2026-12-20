import { useLiveQuery } from 'dexie-react-hooks';
import { BookOpen, GraduationCap, Lightbulb, Plus, Star, Target, Trash2, TrendingUp } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { db } from '../db/db';
import type { Book, Learning, Note, Skill } from '../db/schema';
import {
  deleteBook, deleteLearning, deleteNote, deleteSkill, saveBook, saveLearning, saveNote, saveSkill,
} from '../db/repo';
import { Page, useEditors } from '../components/layout';
import {
  AreaChip, AreaSelect, Card, Empty, Field, Modal, Progress, Tabs, useConfirm, useToast,
} from '../components/ui';
import { fmtDateTime, fmtShort, todayKey } from '../lib/dates';
import { goalProgress } from '../lib/goals';

type Tab = 'books' | 'learning' | 'skills' | 'reflections' | 'goals';

export default function Growth() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as Tab) || 'books';
  return (
    <Page title="Développement personnel" sub="Lectures, apprentissages, compétences et réflexions">
      <Tabs value={tab} onChange={(t) => setParams({ tab: t })} options={[
        { id: 'books', label: 'Livres' }, { id: 'learning', label: 'Formations' }, { id: 'skills', label: 'Compétences' },
        { id: 'reflections', label: 'Réflexions et bilans' }, { id: 'goals', label: 'Objectifs de progression' },
      ]} />
      {tab === 'books' && <Books />}
      {tab === 'learning' && <Learnings />}
      {tab === 'skills' && <Skills />}
      {tab === 'reflections' && <Reflections />}
      {tab === 'goals' && <GrowthGoals />}
    </Page>
  );
}

/* ---------- Livres ---------- */

function Books() {
  const books = useLiveQuery(() => db.books.toArray(), []);
  const [edit, setEdit] = useState<Book | 'new' | null>(null);
  const year = todayKey().slice(0, 4);
  const cols: { id: Book['status']; label: string }[] = [{ id: 'reading', label: 'En cours' }, { id: 'toread', label: 'À lire' }, { id: 'done', label: 'Lus' }];
  const readThisYear = (books ?? []).filter((b) => b.status === 'done' && b.finishedAt?.startsWith(year)).length;
  return (
    <>
      <div className="row between wrap" style={{ marginBottom: 16 }}>
        <span className="muted">{readThisYear} livre{readThisYear > 1 ? 's' : ''} lu{readThisYear > 1 ? 's' : ''} en {year}</span>
        <button className="btn primary" onClick={() => setEdit('new')}><Plus size={16} />Ajouter un livre</button>
      </div>
      {books?.length ? (
        <div className="grid grid-3">
          {cols.map((c) => (
            <Card key={c.id} title={`${c.label} (${books.filter((b) => b.status === c.id).length})`} icon={<BookOpen size={16} />}>
              <div className="col gap-8">
                {books.filter((b) => b.status === c.id).sort((a, b) => b.updatedAt - a.updatedAt).map((b) => (
                  <button className="book" key={b.id} onClick={() => setEdit(b)}>
                    <strong className="ellipsis" style={{ width: '100%' }}>{b.title}</strong>
                    {b.author && <span className="small muted">{b.author}</span>}
                    {b.status === 'reading' && b.pages ? (<><Progress value={((b.currentPage ?? 0) / b.pages) * 100} thin /><span className="tiny faint">p. {b.currentPage ?? 0} / {b.pages}</span></>) : null}
                    {b.status === 'done' && (
                      <span className="row gap-4 tiny faint">{b.rating ? '★'.repeat(b.rating) : ''}{b.finishedAt ? ` · fini le ${fmtShort(b.finishedAt)}` : ''}</span>
                    )}
                  </button>
                ))}
                {!books.some((b) => b.status === c.id) && <p className="small faint">Vide</p>}
              </div>
            </Card>
          ))}
        </div>
      ) : <div className="card"><Empty icon={<BookOpen size={20} />} title="Votre bibliothèque est vide" action={<button className="btn primary sm" onClick={() => setEdit('new')}>Ajouter un livre</button>}>Suivez vos lectures, vos notes et vos citations.</Empty></div>}
      {edit && <BookEditor book={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} />}
    </>
  );
}

function BookEditor({ book, onClose }: { book?: Book; onClose: () => void }) {
  const toast = useToast();
  const { confirm, node } = useConfirm();
  const [f, setF] = useState<Partial<Book>>(book ?? { title: '', author: '', status: 'toread', pages: null, currentPage: null, rating: null, notes: '' });
  const set = (p: Partial<Book>) => setF((x) => ({ ...x, ...p }));
  const save = async () => {
    if (!f.title?.trim()) return;
    const patch = { ...f, title: f.title.trim() };
    if (f.status === 'reading' && !f.startedAt) patch.startedAt = todayKey();
    if (f.status === 'done' && !f.finishedAt) { patch.finishedAt = todayKey(); if (f.pages) patch.currentPage = f.pages; }
    await saveBook(patch as Book, book?.id);
    toast(book ? 'Livre mis à jour' : 'Livre ajouté');
    onClose();
  };
  return (
    <Modal title={book ? 'Livre' : 'Nouveau livre'} onClose={onClose} footer={<>
      {book && <button className="btn danger left" onClick={async () => { if (await confirm(`Supprimer « ${book.title} » ?`)) { await deleteBook(book); onClose(); } }}><Trash2 size={15} />Supprimer</button>}
      <button className="btn ghost" onClick={onClose}>Annuler</button>
      <button className="btn primary" onClick={save} disabled={!f.title?.trim()}>Enregistrer</button>
    </>}>
      <input className="input title" placeholder="Titre" value={f.title ?? ''} onChange={(e) => set({ title: e.target.value })} />
      <div className="grid grid-2">
        <Field label="Auteur"><input className="input" value={f.author ?? ''} onChange={(e) => set({ author: e.target.value })} /></Field>
        <Field label="Statut">
          <select className="select" value={f.status} onChange={(e) => set({ status: e.target.value as Book['status'] })}>
            <option value="toread">À lire</option><option value="reading">En cours</option><option value="done">Lu</option>
          </select>
        </Field>
        <Field label="Pages"><input className="input" type="number" min={0} value={f.pages ?? ''} onChange={(e) => set({ pages: e.target.value ? +e.target.value : null })} /></Field>
        <Field label="Page actuelle"><input className="input" type="number" min={0} value={f.currentPage ?? ''} onChange={(e) => set({ currentPage: e.target.value ? +e.target.value : null })} /></Field>
      </div>
      {f.status === 'done' && (
        <Field label="Note">
          <div className="row gap-4">{[1, 2, 3, 4, 5].map((n) => (
            <button key={n} className="btn sm icon" onClick={() => set({ rating: f.rating === n ? null : n })} aria-label={`${n} étoiles`} style={{ color: (f.rating ?? 0) >= n ? 'var(--series-6)' : 'var(--text-3)' }}><Star size={16} fill={(f.rating ?? 0) >= n ? 'currentColor' : 'none'} /></button>
          ))}</div>
        </Field>
      )}
      <Field label="Notes, idées clés, citations"><textarea className="textarea" value={f.notes ?? ''} onChange={(e) => set({ notes: e.target.value })} /></Field>
      {node}
    </Modal>
  );
}

/* ---------- Formations ---------- */

function Learnings() {
  const items = useLiveQuery(() => db.learnings.toArray(), []);
  const [edit, setEdit] = useState<Learning | 'new' | null>(null);
  const order = { inprogress: 0, planned: 1, done: 2 };
  return (
    <>
      <div className="row between" style={{ marginBottom: 16 }}>
        <span className="muted">{items?.filter((l) => l.status === 'done').length ?? 0} terminée(s)</span>
        <button className="btn primary" onClick={() => setEdit('new')}><Plus size={16} />Ajouter</button>
      </div>
      <div className="card">
        {items?.length ? (
          <div className="list">
            {[...items].sort((a, b) => order[a.status] - order[b.status]).map((l) => (
              <button className="item" key={l.id} onClick={() => setEdit(l)} style={{ background: 'none', border: 0, width: '100%', textAlign: 'left' }}>
                <GraduationCap size={18} className="faint" />
                <div className="grow col gap-4" style={{ minWidth: 0 }}>
                  <div className="row between"><span className="ellipsis" style={{ fontWeight: 550 }}>{l.title}</span><span className="small muted tabular">{l.progress} %</span></div>
                  <Progress value={l.progress} thin />
                  <span className="tiny faint">{l.provider ? `${l.provider} · ` : ''}{{ planned: 'Prévue', inprogress: 'En cours', done: 'Terminée' }[l.status]}</span>
                </div>
              </button>
            ))}
          </div>
        ) : <Empty icon={<GraduationCap size={20} />} title="Aucune formation suivie" action={<button className="btn primary sm" onClick={() => setEdit('new')}>Ajouter</button>}>Cours, certifications, langues : suivez votre progression.</Empty>}
      </div>
      {edit && <LearningEditor item={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} />}
    </>
  );
}

function LearningEditor({ item, onClose }: { item?: Learning; onClose: () => void }) {
  const { confirm, node } = useConfirm();
  const [f, setF] = useState<Partial<Learning>>(item ?? { title: '', provider: '', status: 'planned', progress: 0, notes: '' });
  const set = (p: Partial<Learning>) => setF((x) => ({ ...x, ...p }));
  const save = async () => {
    if (!f.title?.trim()) return;
    const patch = { ...f, title: f.title.trim() };
    if (f.status === 'inprogress' && !f.startedAt) patch.startedAt = todayKey();
    if (f.status === 'done') { patch.progress = 100; patch.finishedAt = f.finishedAt ?? todayKey(); }
    await saveLearning(patch as Learning, item?.id);
    onClose();
  };
  return (
    <Modal title={item ? 'Formation' : 'Nouvelle formation'} onClose={onClose} footer={<>
      {item && <button className="btn danger left" onClick={async () => { if (await confirm(`Supprimer « ${item.title} » ?`)) { await deleteLearning(item); onClose(); } }}><Trash2 size={15} />Supprimer</button>}
      <button className="btn ghost" onClick={onClose}>Annuler</button>
      <button className="btn primary" onClick={save} disabled={!f.title?.trim()}>Enregistrer</button>
    </>}>
      <input className="input title" placeholder="Intitulé" value={f.title ?? ''} onChange={(e) => set({ title: e.target.value })} />
      <div className="grid grid-2">
        <Field label="Organisme ou support"><input className="input" value={f.provider ?? ''} onChange={(e) => set({ provider: e.target.value })} /></Field>
        <Field label="Statut">
          <select className="select" value={f.status} onChange={(e) => set({ status: e.target.value as Learning['status'] })}>
            <option value="planned">Prévue</option><option value="inprogress">En cours</option><option value="done">Terminée</option>
          </select>
        </Field>
      </div>
      <Field label={`Avancement : ${f.progress ?? 0} %`}><input type="range" min={0} max={100} step={5} value={f.progress ?? 0} onChange={(e) => set({ progress: +e.target.value })} /></Field>
      <Field label="Notes et apprentissages"><textarea className="textarea" value={f.notes ?? ''} onChange={(e) => set({ notes: e.target.value })} /></Field>
      {node}
    </Modal>
  );
}

/* ---------- Compétences ---------- */

const LEVELS = ['Débutant', 'Notions', 'Intermédiaire', 'Avancé', 'Expert'];

function Skills() {
  const skills = useLiveQuery(() => db.skills.toArray(), []);
  const [edit, setEdit] = useState<Skill | 'new' | null>(null);
  return (
    <>
      <div className="row between" style={{ marginBottom: 16 }}>
        <span className="muted">Niveau actuel et niveau visé, de 1 (débutant) à 5 (expert)</span>
        <button className="btn primary" onClick={() => setEdit('new')}><Plus size={16} />Ajouter</button>
      </div>
      <div className="card">
        {skills?.length ? (
          <div className="list">
            {skills.map((s) => (
              <button className="item" key={s.id} onClick={() => setEdit(s)} style={{ background: 'none', border: 0, width: '100%', textAlign: 'left' }}>
                <TrendingUp size={18} className="faint" />
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="ellipsis" style={{ fontWeight: 550 }}>{s.name}</div>
                  <div className="row gap-8 tiny faint"><AreaChip area={s.area} />{LEVELS[s.level - 1]}{s.history.length > 1 ? ` · ${s.history.length - 1} progression(s) depuis le ${fmtShort(s.history[0].date)}` : ''}</div>
                </div>
                <span className="level-dots" aria-label={`Niveau ${s.level} sur 5, objectif ${s.target}`}>
                  {[1, 2, 3, 4, 5].map((n) => <i key={n} className={`${n <= s.level ? 'on' : ''} ${n > s.level && n <= s.target ? 'target' : ''}`} />)}
                </span>
              </button>
            ))}
          </div>
        ) : <Empty icon={<TrendingUp size={20} />} title="Aucune compétence suivie" action={<button className="btn primary sm" onClick={() => setEdit('new')}>Ajouter</button>}>Évaluez-vous honnêtement et fixez un niveau visé.</Empty>}
      </div>
      {edit && <SkillEditor skill={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} />}
    </>
  );
}

function SkillEditor({ skill, onClose }: { skill?: Skill; onClose: () => void }) {
  const { confirm, node } = useConfirm();
  const [f, setF] = useState<Partial<Skill>>(skill ?? { name: '', area: 'learning', level: 1, target: 3 });
  const set = (p: Partial<Skill>) => setF((x) => ({ ...x, ...p }));
  const save = async () => {
    if (!f.name?.trim()) return;
    await saveSkill({ name: f.name.trim(), area: f.area, level: f.level, target: f.target }, skill?.id);
    onClose();
  };
  const lv = (k: 'level' | 'target') => (
    <div className="seg">{[1, 2, 3, 4, 5].map((n) => <button key={n} className={f[k] === n ? 'on' : ''} onClick={() => set({ [k]: n })} title={LEVELS[n - 1]}>{n}</button>)}</div>
  );
  return (
    <Modal title={skill ? 'Compétence' : 'Nouvelle compétence'} onClose={onClose} footer={<>
      {skill && <button className="btn danger left" onClick={async () => { if (await confirm(`Supprimer « ${skill.name} » ?`)) { await deleteSkill(skill); onClose(); } }}><Trash2 size={15} />Supprimer</button>}
      <button className="btn ghost" onClick={onClose}>Annuler</button>
      <button className="btn primary" onClick={save} disabled={!f.name?.trim()}>Enregistrer</button>
    </>}>
      <input className="input title" placeholder="Ex. Prise de parole" value={f.name ?? ''} onChange={(e) => set({ name: e.target.value })} />
      <Field label="Domaine"><AreaSelect value={f.area ?? 'learning'} onChange={(area) => set({ area })} /></Field>
      <Field label={`Niveau actuel : ${LEVELS[(f.level ?? 1) - 1]}`}>{lv('level')}</Field>
      <Field label={`Niveau visé : ${LEVELS[(f.target ?? 3) - 1]}`}>{lv('target')}</Field>
      {skill && skill.history.length > 0 && (
        <div className="col gap-4"><span className="small muted">Historique</span>
          {skill.history.map((h, i) => <span key={i} className="tiny faint">{fmtShort(h.date)} : niveau {h.level}</span>)}
        </div>
      )}
      {node}
    </Modal>
  );
}

/* ---------- Réflexions et bilans ---------- */

function Reflections() {
  const notes = useLiveQuery(() => db.notes.where('kind').equals('reflection').reverse().sortBy('updatedAt'), []);
  const reviews = useLiveQuery(() => db.reviews.orderBy('week').reverse().toArray(), []);
  const [edit, setEdit] = useState<Note | 'new' | null>(null);
  return (
    <div className="split">
      <div className="col gap-12">
        <div className="row between"><strong>Réflexions</strong><button className="btn primary sm" onClick={() => setEdit('new')}><Plus size={14} />Nouvelle réflexion</button></div>
        {notes?.length ? notes.map((n) => (
          <button className="card" key={n.id} onClick={() => setEdit(n)} style={{ textAlign: 'left', cursor: 'pointer' }}>
            <div className="row between"><strong>{n.title || 'Sans titre'}</strong><span className="tiny faint">{fmtDateTime(n.updatedAt)}</span></div>
            <p className="small muted mt-8" style={{ whiteSpace: 'pre-wrap', display: '-webkit-box', WebkitLineClamp: 4, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{n.body}</p>
          </button>
        )) : <div className="card"><Empty icon={<Lightbulb size={20} />} title="Aucune réflexion">Prenez du recul : ce qui marche, ce qui coince, ce que vous en retenez.</Empty></div>}
      </div>
      <Card title="Bilans hebdomadaires" actions={<Link to="/coach?tab=review" className="btn sm">Faire mon bilan</Link>}>
        {reviews?.length ? (
          <div className="list">
            {reviews.map((r) => (
              <details key={r.week} className="item" style={{ display: 'block' }}>
                <summary style={{ cursor: 'pointer', fontWeight: 550 }}>Semaine du {fmtShort(r.week)}</summary>
                <div className="col gap-8 mt-8">
                  {Object.entries(r.answers).filter(([, v]) => v.trim()).map(([k, v]) => <p key={k} className="small" style={{ whiteSpace: 'pre-wrap' }}>{v}</p>)}
                </div>
              </details>
            ))}
          </div>
        ) : <p className="small muted">Vos bilans de fin de semaine, réalisés avec le coach, s'archivent ici.</p>}
      </Card>
      {edit && <NoteEditor note={edit === 'new' ? undefined : edit} kind="reflection" onClose={() => setEdit(null)} />}
    </div>
  );
}

export function NoteEditor({ note, kind, onClose }: { note?: Note; kind: Note['kind']; onClose: () => void }) {
  const { confirm, node } = useConfirm();
  const [f, setF] = useState<Partial<Note>>(note ?? { title: '', body: '', tags: [], kind });
  const [tags, setTags] = useState((note?.tags ?? []).join(', '));
  const save = async () => {
    if (!f.title?.trim() && !f.body?.trim()) return;
    await saveNote({ ...f, kind: f.kind ?? kind, tags: tags.split(',').map((t) => t.trim()).filter(Boolean) } as Note, note?.id);
    onClose();
  };
  return (
    <Modal wide title={note ? 'Modifier' : { note: 'Nouvelle note', idea: 'Nouvelle idée', reflection: 'Nouvelle réflexion' }[kind]} onClose={onClose} footer={<>
      {note && <button className="btn danger left" onClick={async () => { if (await confirm('Supprimer cette note ?')) { await deleteNote(note); onClose(); } }}><Trash2 size={15} />Supprimer</button>}
      <button className="btn ghost" onClick={onClose}>Annuler</button>
      <button className="btn primary" onClick={save}>Enregistrer</button>
    </>}>
      <input className="input title" placeholder="Titre" value={f.title ?? ''} onChange={(e) => setF({ ...f, title: e.target.value })} />
      <textarea className="textarea" style={{ minHeight: 220 }} placeholder="Écrivez librement…" value={f.body ?? ''} onChange={(e) => setF({ ...f, body: e.target.value })} />
      <div className="grid grid-2">
        <Field label="Type">
          <select className="select" value={f.kind ?? kind} onChange={(e) => setF({ ...f, kind: e.target.value as Note['kind'] })}>
            <option value="note">Note</option><option value="idea">Idée</option><option value="reflection">Réflexion</option>
          </select>
        </Field>
        <Field label="Étiquettes (séparées par des virgules)"><input className="input" value={tags} onChange={(e) => setTags(e.target.value)} /></Field>
      </div>
      {node}
    </Modal>
  );
}

/* ---------- Objectifs de progression ---------- */

function GrowthGoals() {
  const goals = useLiveQuery(() => db.goals.filter((g) => g.status === 'active' && (g.area === 'learning' || g.area === 'personal')).toArray(), []);
  const { open } = useEditors();
  return (
    <>
      <div className="row between" style={{ marginBottom: 16 }}>
        <span className="muted">Objectifs actifs des domaines Apprentissage et Personnel</span>
        <button className="btn primary" onClick={() => open({ kind: 'goal' })}><Plus size={16} />Nouvel objectif</button>
      </div>
      <div className="grid grid-2">
        {goals?.map((g) => (
          <Link to={`/goals?open=${g.id}`} className="card col gap-8" key={g.id}>
            <div className="row between"><strong className="ellipsis">{g.title}</strong><span className="muted tabular">{goalProgress(g)} %</span></div>
            <Progress value={goalProgress(g)} thin />
            <div className="row gap-4"><AreaChip area={g.area} />{g.targetDate && <span className="chip">échéance {fmtShort(g.targetDate)}</span>}</div>
          </Link>
        ))}
      </div>
      {!goals?.length && <div className="card"><Empty icon={<Target size={20} />} title="Aucun objectif de progression">Créez un objectif dans le domaine Apprentissage ou Personnel : il apparaîtra ici.</Empty></div>}
    </>
  );
}
