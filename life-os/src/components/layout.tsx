import {
  BarChart3, BookOpen, Bot, CalendarDays, CheckCircle2, Flame, HeartPulse, History, LayoutDashboard, Lock, Moon, MoreHorizontal,
  NotebookPen, Plus, Search, Settings, Sparkles, Sun, Target, Zap,
} from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import type { Task } from '../db/schema';
import { searchAll, type SearchResult } from '../lib/search';
import { setPrefs, usePrefs } from '../lib/settings';
import { GoalEditor, HabitEditor, TaskEditor } from './editors';
import { Modal } from './ui';

export const NAV = [
  { to: '/', label: 'Tableau de bord', icon: LayoutDashboard },
  { to: '/today', label: 'Aujourd\'hui', icon: CheckCircle2 },
  { to: '/calendar', label: 'Calendrier', icon: CalendarDays },
  { to: '/goals', label: 'Objectifs', icon: Target },
  { to: '/habits', label: 'Habitudes', icon: Flame },
  { to: '/health', label: 'Santé & énergie', icon: HeartPulse },
  { to: '/growth', label: 'Développement', icon: BookOpen },
  { to: '/journal', label: 'Journal', icon: NotebookPen },
  { to: '/analytics', label: 'Statistiques', icon: BarChart3 },
  { to: '/coach', label: 'Coach', icon: Bot },
];

/* ---------- Ouverture des éditeurs depuis n'importe où ---------- */

type EditorState = { kind: 'task'; defaults?: Partial<Task> } | { kind: 'goal' } | { kind: 'habit' } | null;
const EditorCtx = createContext<{ open: (s: EditorState) => void }>({ open: () => {} });
export const useEditors = () => useContext(EditorCtx);

export function EditorProvider({ children }: { children: ReactNode }) {
  const [s, setS] = useState<EditorState>(null);
  const close = useCallback(() => setS(null), []);
  return (
    <EditorCtx.Provider value={{ open: setS }}>
      {children}
      {s?.kind === 'task' && <TaskEditor defaults={s.defaults} onClose={close} />}
      {s?.kind === 'goal' && <GoalEditor onClose={close} />}
      {s?.kind === 'habit' && <HabitEditor onClose={close} />}
    </EditorCtx.Provider>
  );
}

/* ---------- Barre latérale ---------- */

export function Sidebar({ onSearch, onLock, canLock }: { onSearch: () => void; onLock: () => void; canLock: boolean }) {
  const prefs = usePrefs();
  return (
    <aside className="sidebar">
      <div className="brand"><span className="brand-mark"><Sparkles size={16} /></span><span>Life OS</span></div>
      <nav className="col gap-4" aria-label="Navigation principale">
        {NAV.slice(0, 2).map((n) => <Item key={n.to} {...n} />)}
        <div className="nav-section">Piloter</div>
        {NAV.slice(2, 6).map((n) => <Item key={n.to} {...n} />)}
        <div className="nav-section">Grandir</div>
        {NAV.slice(6).map((n) => <Item key={n.to} {...n} />)}
      </nav>
      <div className="sidebar-foot">
        <button className="nav-link" onClick={onSearch} style={{ background: 'none', border: 0 }}><Search size={18} /><span className="label">Rechercher</span><span className="kbd">⌘K</span></button>
        <Item to="/history" label="Historique" icon={History} />
        <Item to="/settings" label="Réglages" icon={Settings} />
        <div className="row" style={{ padding: '4px 0' }}>
          <button className="nav-link grow" style={{ background: 'none', border: 0 }} onClick={() => prefs && setPrefs({ theme: prefs.theme === 'dark' ? 'light' : 'dark' })}
            aria-label="Changer de thème">
            {prefs?.theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}<span className="label">{prefs?.theme === 'light' ? 'Thème sombre' : 'Thème clair'}</span>
          </button>
          {canLock && <button className="nav-link" style={{ background: 'none', border: 0 }} onClick={onLock} aria-label="Verrouiller" title="Verrouiller"><Lock size={18} /></button>}
        </div>
      </div>
    </aside>
  );
}

function Item({ to, label, icon: Icon }: { to: string; label: string; icon: typeof Search }) {
  return (
    <NavLink to={to} end={to === '/'} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`} title={label}>
      <Icon size={18} /><span className="label">{label}</span>
    </NavLink>
  );
}

export function MobileNav() {
  const [more, setMore] = useState(false);
  const loc = useLocation();
  const main = [NAV[0], NAV[1], NAV[4], NAV[7]];
  useEffect(() => setMore(false), [loc.pathname]);
  return (
    <>
      <nav className="mobile-nav" aria-label="Navigation">
        {main.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.to === '/'} className={({ isActive }) => (isActive ? 'active' : '')}>
            <n.icon size={20} />{n.label === 'Tableau de bord' ? 'Accueil' : n.label}
          </NavLink>
        ))}
        <button onClick={() => setMore(true)}><MoreHorizontal size={20} />Plus</button>
      </nav>
      {more && (
        <Modal title="Menu" onClose={() => setMore(false)}>
          <div className="grid grid-2">
            {[...NAV.filter((n) => !main.includes(n)), { to: '/history', label: 'Historique', icon: History }, { to: '/settings', label: 'Réglages', icon: Settings }].map((n) => (
              <NavLink key={n.to} to={n.to} className="btn" style={{ justifyContent: 'flex-start' }}><n.icon size={17} />{n.label}</NavLink>
            ))}
          </div>
        </Modal>
      )}
    </>
  );
}

/* ---------- Palette de commandes et recherche globale ---------- */

export function CommandPalette({ onClose }: { onClose: () => void }) {
  const nav = useNavigate();
  const { open } = useEditors();
  const [q, setQ] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [i, setI] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { inputRef.current?.focus(); }, []);
  useEffect(() => {
    let alive = true;
    searchAll(q).then((r) => { if (alive) { setResults(r); setI(0); } });
    return () => { alive = false; };
  }, [q]);

  const actions = useMemo(() => [
    { label: 'Nouvelle tâche', icon: Plus, run: () => open({ kind: 'task' }) },
    { label: 'Nouvel événement', icon: CalendarDays, run: () => open({ kind: 'task', defaults: { kind: 'event', start: '12:00', priority: 'high' } }) },
    { label: 'Nouvel objectif', icon: Target, run: () => open({ kind: 'goal' }) },
    { label: 'Nouvelle habitude', icon: Flame, run: () => open({ kind: 'habit' }) },
    { label: 'Écrire dans le journal', icon: NotebookPen, run: () => nav('/journal') },
    { label: 'Saisir sommeil et énergie', icon: Zap, run: () => nav('/health') },
    ...NAV.map((n) => ({ label: `Aller à : ${n.label}`, icon: n.icon, run: () => nav(n.to) })),
  ], [nav, open]);

  const filteredActions = q.trim() ? actions.filter((a) => a.label.toLowerCase().includes(q.toLowerCase())) : actions;
  const items: { key: string; label: string; sub?: string; type: string; icon?: typeof Plus; run: () => void }[] = [
    ...filteredActions.map((a) => ({ key: a.label, label: a.label, type: 'Action', icon: a.icon, run: a.run })),
    ...results.map((r) => ({ key: r.type + r.id, label: r.title, sub: r.subtitle, type: r.type, run: () => nav(r.to) })),
  ];
  const go = (k: number) => { const it = items[k]; if (!it) return; onClose(); it.run(); };

  return createPortal(
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="Recherche et commandes">
        <div className="palette-input">
          <Search size={18} className="faint" />
          <input ref={inputRef} value={q} placeholder="Rechercher partout, ou taper une commande…" aria-label="Rechercher"
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              if (e.key === 'ArrowDown') { e.preventDefault(); setI((x) => Math.min(items.length - 1, x + 1)); }
              if (e.key === 'ArrowUp') { e.preventDefault(); setI((x) => Math.max(0, x - 1)); }
              if (e.key === 'Enter') go(i);
            }} />
          <span className="kbd">Échap</span>
        </div>
        <div className="palette-list">
          {!items.length && <div className="empty"><strong>Aucun résultat</strong><p className="small">Essayez un autre mot (tâches, objectifs, journal, notes, livres…).</p></div>}
          {items.map((it, k) => (
            <div key={it.key}>
              {(k === 0 || (items[k - 1].type === 'Action') !== (it.type === 'Action'))
                && <div className="palette-group">{it.type === 'Action' ? 'Actions' : 'Résultats'}</div>}
              <button className={`palette-item ${k === i ? 'on' : ''}`} onMouseEnter={() => setI(k)} onClick={() => go(k)}>
                {it.icon ? <it.icon size={16} className="faint" /> : <Search size={14} className="faint" />}
                <span className="grow" style={{ minWidth: 0 }}>
                  <span className="ellipsis" style={{ display: 'block' }}>{it.label}</span>
                  {it.sub && <span className="tiny faint ellipsis" style={{ display: 'block' }}>{it.sub}</span>}
                </span>
                {it.type !== 'Action' && <span className="type">{it.type}</span>}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}

export const SearchCtx = createContext<() => void>(() => {});

/** En-tête de page + contenu. */
export function Page({ title, sub, actions, children }: { title: string; sub?: string; actions?: ReactNode; children: ReactNode }) {
  const onSearch = useContext(SearchCtx);
  useEffect(() => { document.title = `${title} · Life OS`; }, [title]);
  return (
    <div className="content">
      <TopBar title={title} sub={sub} onSearch={onSearch} actions={actions} />
      {children}
    </div>
  );
}

export function TopBar({ title, sub, onSearch, actions }: { title: string; sub?: string; onSearch: () => void; actions?: ReactNode }) {
  const { open } = useEditors();
  return (
    <header className="topbar">
      <div className="grow" style={{ minWidth: 0 }}>
        <h1 className="ellipsis">{title}</h1>
        {sub && <div className="sub ellipsis">{sub}</div>}
      </div>
      <div className="row actions">
        {actions}
        <button className="search-trigger" onClick={onSearch} aria-label="Rechercher"><Search size={16} /><span className="label">Rechercher…</span><span className="kbd label" style={{ marginLeft: 'auto' }}>⌘K</span></button>
        <button className="btn primary icon" onClick={() => open({ kind: 'task' })} aria-label="Ajouter une tâche" title="Ajouter une tâche (N)"><Plus size={18} /></button>
      </div>
    </header>
  );
}
