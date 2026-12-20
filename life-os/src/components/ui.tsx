import { Check, Minus, Plus, X } from 'lucide-react';
import {
  createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import type { AreaId, Priority } from '../db/schema';
import { AREAS, areaColor, areaLabel, PRIORITIES } from '../lib/areas';

/* ---------- Carte ---------- */

export function Card({ title, icon, actions, children, className = '', id }: {
  title?: ReactNode; icon?: ReactNode; actions?: ReactNode; children?: ReactNode; className?: string; id?: string;
}) {
  return (
    <section className={`card ${className}`} id={id}>
      {(title || actions) && (
        <header className="card-head">
          {icon && <span className="icon">{icon}</span>}
          {title && <h2>{title}</h2>}
          {actions && <div className="actions">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

export function Empty({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      {icon && <span className="icon">{icon}</span>}
      <strong>{title}</strong>
      {children && <p className="small">{children}</p>}
      {action}
    </div>
  );
}

/* ---------- Contrôles ---------- */

export function Check2({ on, onClick, label, round }: { on: boolean; onClick: () => void; label: string; round?: boolean }) {
  return (
    <button type="button" className={`check ${on ? 'on' : ''} ${round ? 'round' : ''}`} onClick={onClick} aria-pressed={on} aria-label={label} title={label}>
      <Check size={13} strokeWidth={3} />
    </button>
  );
}

export function Seg<T extends string | number>({ value, options, onChange, label }: {
  value: T; options: { id: T; label: ReactNode }[]; onChange: (v: T) => void; label?: string;
}) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button type="button" key={String(o.id)} className={o.id === value ? 'on' : ''} aria-pressed={o.id === value} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Tabs<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: ReactNode }[]; onChange: (v: T) => void }) {
  return (
    <div className="tabs" role="tablist">
      {options.map((o) => (
        <button key={o.id} role="tab" aria-selected={o.id === value} className={o.id === value ? 'on' : ''} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Progress({ value, thin, color }: { value: number; thin?: boolean; color?: string }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className={`progress ${thin ? 'thin' : ''}`} role="progressbar" aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100}>
      <div style={{ width: `${v}%`, ...(color ? { background: color } : {}) }} />
    </div>
  );
}

export function Ring({ value, size = 120, stroke = 10, children }: { value: number; size?: number; stroke?: number; children?: ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  const gid = useRef(`rg-${Math.random().toString(36).slice(2)}`).current;
  return (
    <div className="ring-wrap" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#8b6cf6" />
            <stop offset="100%" stopColor="#338ced" />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-3)" strokeWidth={stroke} />
        <circle
          cx={size / 2} cy={size / 2} r={r} fill="none" stroke={`url(#${gid})`} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - v)} transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ transition: 'stroke-dashoffset 0.6s ease' }}
        />
      </svg>
      <div className="ring-label">{children}</div>
    </div>
  );
}

export const MOODS = ['😫', '😕', '😐', '🙂', '😄'];
export const ENERGY = ['🪫', '😴', '🙂', '⚡', '🔥'];

export function Rating({ value, onChange, icons = MOODS, labels, small }: {
  value: number | null | undefined; onChange: (v: number | null) => void; icons?: string[]; labels?: string[]; small?: boolean;
}) {
  return (
    <div className={`rating ${small ? 'sm' : ''}`} role="radiogroup">
      {icons.map((ic, i) => (
        <button key={i} type="button" role="radio" aria-checked={value === i + 1} className={value === i + 1 ? 'on' : ''}
          title={labels?.[i] ?? `${i + 1}/5`} aria-label={labels?.[i] ?? `${i + 1} sur 5`}
          onClick={() => onChange(value === i + 1 ? null : i + 1)}>
          {ic}
        </button>
      ))}
    </div>
  );
}

export function Stepper({ value, onChange, step = 1, min = 0, max = 9999, format, start }: {
  value: number | null | undefined; onChange: (v: number) => void; step?: number; min?: number; max?: number; format?: (v: number) => string;
  start?: number; // valeur proposée au premier clic quand rien n'est saisi
}) {
  const v = value ?? (start !== undefined ? start - step : 0);
  return (
    <div className="stepper">
      <button type="button" aria-label="Diminuer" onClick={() => onChange(Math.max(min, value == null && start !== undefined ? start : +(v - step).toFixed(2)))}><Minus size={14} /></button>
      <span className="v">{value == null ? '–' : format ? format(v) : v}</span>
      <button type="button" aria-label="Augmenter" onClick={() => onChange(Math.min(max, +(v + step).toFixed(2)))}><Plus size={14} /></button>
    </div>
  );
}

export function AreaChip({ area }: { area: AreaId }) {
  return <span className="chip"><span className="dot" style={{ background: areaColor(area) }} />{areaLabel(area)}</span>;
}

export function AreaSelect({ value, onChange }: { value: AreaId; onChange: (a: AreaId) => void }) {
  return (
    <select className="select" value={value} onChange={(e) => onChange(e.target.value as AreaId)}>
      {AREAS.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
    </select>
  );
}

export function PrioritySelect({ value, onChange }: { value: Priority; onChange: (p: Priority) => void }) {
  return (
    <select className="select" value={value} onChange={(e) => onChange(e.target.value as Priority)}>
      {PRIORITIES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
    </select>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}</label>;
}

/* ---------- Modale ---------- */

export function Modal({ title, onClose, children, footer, wide }: {
  title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const first = ref.current?.querySelector<HTMLElement>('input, textarea, select, button:not(.modal-close)');
    first?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); prev?.focus?.(); };
  }, [onClose]);
  return createPortal(
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" ref={ref}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="btn ghost sm icon modal-close" style={{ marginLeft: 'auto' }} onClick={onClose} aria-label="Fermer"><X size={16} /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export function useConfirm() {
  const [state, setState] = useState<{ text: string; ok: string; resolve: (v: boolean) => void } | null>(null);
  const confirm = useCallback((text: string, ok = 'Supprimer') => new Promise<boolean>((resolve) => setState({ text, ok, resolve })), []);
  const node = state && (
    <Modal title="Confirmer" onClose={() => { state.resolve(false); setState(null); }}
      footer={<>
        <button className="btn ghost" onClick={() => { state.resolve(false); setState(null); }}>Annuler</button>
        <button className="btn danger solid" onClick={() => { state.resolve(true); setState(null); }}>{state.ok}</button>
      </>}>
      <p className="muted">{state.text}</p>
    </Modal>
  );
  return { confirm, node };
}

/* ---------- Notifications éphémères ---------- */

const ToastCtx = createContext<(msg: string) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<{ id: number; msg: string }[]>([]);
  const push = useCallback((msg: string) => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { id, msg }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), 2800);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((t) => <div key={t.id} className="toast"><Check size={16} />{t.msg}</div>)}
      </div>
    </ToastCtx.Provider>
  );
}

/** Enregistrement différé (saisie libre) : écrit 500 ms après la dernière frappe. */
export function useDebouncedSave<T>(save: (v: T) => void, delay = 500) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(save);
  latest.current = save;
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  return useCallback((v: T) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => latest.current(v), delay);
  }, [delay]);
}
