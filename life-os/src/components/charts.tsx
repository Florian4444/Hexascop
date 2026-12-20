import { BarChart3, Table2 } from 'lucide-react';
import { useMemo, useRef, useState, type ReactNode } from 'react';

// Graphiques SVG maison : marques fines, extrémités arrondies de 4 px, grille discrète,
// infobulle au survol et au clavier, et vue tableau pour chaque graphique.

export interface Point {
  label: string; // libellé court (axe)
  full?: string; // libellé complet (infobulle, tableau)
  value: number | null;
}

const W = 640;

function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}

function Tip({ x, y, children }: { x: number; y: number; children: ReactNode }) {
  return <div className="chart-tip" style={{ left: `${(x / W) * 100}%`, top: y }}>{children}</div>;
}

function ticksEvery(n: number, max = 8) {
  return Math.max(1, Math.ceil(n / max));
}

export function BarChart({ data, height = 180, format = (v) => String(v), color = 'var(--series-1)', reference, max }: {
  data: Point[]; height?: number; format?: (v: number) => string; color?: string;
  reference?: { value: number; label: string }; max?: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const pad = { l: 34, r: reference ? 64 : 8, t: 10, b: 22 };
  const top = niceMax(max ?? Math.max(1, reference?.value ?? 0, ...data.map((d) => d.value ?? 0)));
  const iw = W - pad.l - pad.r;
  const ih = height - pad.t - pad.b;
  const band = iw / Math.max(1, data.length);
  const bw = Math.min(24, band * 0.62);
  const y = (v: number) => pad.t + ih - (v / top) * ih;
  const every = ticksEvery(data.length);
  return (
    <div className="chart" onMouseLeave={() => setHover(null)}>
      <svg viewBox={`0 0 ${W} ${height}`} role="img" aria-label="Histogramme">
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line className="grid-line" x1={pad.l} x2={W - pad.r} y1={y(top * f)} y2={y(top * f)} />
            <text x={pad.l - 6} y={y(top * f) + 4} textAnchor="end">{format(+(top * f).toFixed(1))}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const cx = pad.l + band * i + band / 2;
          const v = d.value ?? 0;
          const h = Math.max(0, (v / top) * ih);
          const r = Math.min(4, h / 2, bw / 2);
          const x0 = cx - bw / 2;
          const yb = pad.t + ih;
          const path = h > 0
            ? `M${x0},${yb} V${yb - h + r} Q${x0},${yb - h} ${x0 + r},${yb - h} H${x0 + bw - r} Q${x0 + bw},${yb - h} ${x0 + bw},${yb - h + r} V${yb} Z`
            : '';
          return (
            <g key={i}>
              {path && <path d={path} fill={color} className={`bar-mark ${hover !== null && hover !== i ? 'dim' : ''}`} />}
              {d.value === null && <circle cx={cx} cy={yb - 3} r={2} fill="var(--axis)" />}
              {i % every === 0 && <text x={cx} y={height - 6} textAnchor="middle">{d.label}</text>}
              <rect className="hit" x={pad.l + band * i} y={pad.t} width={band} height={ih} tabIndex={0}
                aria-label={`${d.full ?? d.label} : ${d.value === null ? 'pas de donnée' : format(d.value)}`}
                onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} />
            </g>
          );
        })}
        <line className="axis-line" x1={pad.l} x2={W - pad.r} y1={pad.t + ih} y2={pad.t + ih} />
        {reference && (
          <g>
            <line className="ref" x1={pad.l} x2={W - pad.r} y1={y(reference.value)} y2={y(reference.value)} />
            <text x={W - pad.r + 6} y={y(reference.value) + 4} style={{ fill: 'var(--text-2)' }}>{reference.label}</text>
          </g>
        )}
      </svg>
      {hover !== null && (
        <Tip x={pad.l + band * hover + band / 2} y={y(data[hover].value ?? 0)}>
          <strong>{data[hover].value === null ? 'Pas de donnée' : format(data[hover].value!)}</strong>
          <span className="muted">{data[hover].full ?? data[hover].label}</span>
        </Tip>
      )}
    </div>
  );
}

export interface Series { name: string; color: string; values: (number | null)[] }

export function LineChart({ labels, fullLabels, series, height = 180, format = (v) => String(v), min = 0, max, reference }: {
  labels: string[]; fullLabels?: string[]; series: Series[]; height?: number; format?: (v: number) => string;
  min?: number; max?: number; reference?: { value: number; label: string };
}) {
  const [hover, setHover] = useState<number | null>(null);
  const ref = useRef<SVGSVGElement>(null);
  const pad = { l: 34, r: reference ? 64 : 12, t: 12, b: 22 };
  const all = series.flatMap((s) => s.values).filter((v): v is number => v !== null);
  const top = max ?? niceMax(Math.max(1, reference?.value ?? 0, ...all));
  const iw = W - pad.l - pad.r;
  const ih = height - pad.t - pad.b;
  const n = labels.length;
  const x = (i: number) => pad.l + (n <= 1 ? iw / 2 : (i / (n - 1)) * iw);
  const y = (v: number) => pad.t + ih - ((v - min) / (top - min)) * ih;
  const paths = useMemo(() => series.map((s) => {
    let d = '';
    let pen = false;
    s.values.forEach((v, i) => {
      if (v === null) { pen = false; return; }
      d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
      pen = true;
    });
    return d;
  }), [series, n, top, min, height]); // eslint-disable-line react-hooks/exhaustive-deps
  const every = ticksEvery(n);
  const onMove = (e: React.PointerEvent) => {
    const box = ref.current!.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    const i = Math.round(((px - pad.l) / iw) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
  };
  return (
    <div className="chart" onMouseLeave={() => setHover(null)}>
      <svg ref={ref} viewBox={`0 0 ${W} ${height}`} role="img" aria-label="Courbe" onPointerMove={onMove}
        tabIndex={0} onKeyDown={(e) => {
          if (e.key === 'ArrowRight') setHover((h) => Math.min(n - 1, (h ?? -1) + 1));
          if (e.key === 'ArrowLeft') setHover((h) => Math.max(0, (h ?? n) - 1));
        }} onBlur={() => setHover(null)}>
        {[0, 0.5, 1].map((f) => {
          const v = min + (top - min) * f;
          return (
            <g key={f}>
              <line className="grid-line" x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} />
              <text x={pad.l - 6} y={y(v) + 4} textAnchor="end">{format(+v.toFixed(1))}</text>
            </g>
          );
        })}
        {labels.map((l, i) => (i % every === 0 ? <text key={i} x={x(i)} y={height - 6} textAnchor="middle">{l}</text> : null))}
        {reference && (
          <g>
            <line className="ref" x1={pad.l} x2={W - pad.r} y1={y(reference.value)} y2={y(reference.value)} />
            <text x={W - pad.r + 6} y={y(reference.value) + 4} style={{ fill: 'var(--text-2)' }}>{reference.label}</text>
          </g>
        )}
        {series.map((s, si) => (
          <g key={s.name}>
            <path d={paths[si]} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {s.values.map((v, i) => {
              const isolated = v !== null && (i === 0 || s.values[i - 1] === null) && (i === n - 1 || s.values[i + 1] === null);
              return v !== null && (isolated || i === n - 1 || hover === i)
                ? <circle key={i} cx={x(i)} cy={y(v)} r={4} fill={s.color} stroke="var(--surface-1)" strokeWidth={2} />
                : null;
            })}
          </g>
        ))}
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={pad.t + ih} stroke="var(--axis)" strokeWidth={1} />}
        <line className="axis-line" x1={pad.l} x2={W - pad.r} y1={pad.t + ih} y2={pad.t + ih} />
      </svg>
      {hover !== null && (
        <Tip x={x(hover)} y={pad.t}>
          {series.map((s) => (
            <div key={s.name}>
              <strong style={{ display: 'inline' }}>{s.values[hover] === null ? '–' : format(s.values[hover]!)}</strong>{' '}
              <span className="muted"><span className="k" style={{ background: s.color }} />{s.name}</span>
            </div>
          ))}
          <span className="faint">{fullLabels?.[hover] ?? labels[hover]}</span>
        </Tip>
      )}
    </div>
  );
}

export function Legend({ items }: { items: { name: string; color: string; line?: boolean }[] }) {
  return (
    <div className="legend">
      {items.map((i) => (
        <span key={i.name}>
          <span className="sw" style={{ background: i.color, ...(i.line ? { height: 2, borderRadius: 2, verticalAlign: 3 } : {}) }} />{i.name}
        </span>
      ))}
    </div>
  );
}

/** Barres horizontales (classement). La valeur est dans le texte, la couleur sur la marque. */
export function HBars({ rows, format = (v) => `${Math.round(v * 100)} %`, max = 1 }: {
  rows: { label: ReactNode; value: number | null; color?: string; title?: string }[]; format?: (v: number) => string; max?: number;
}) {
  return (
    <div>
      {rows.map((r, i) => (
        <div className="hbar" key={i} title={r.title}>
          <span className="ellipsis">{r.label}</span>
          <div className="track">
            {r.value !== null && <div className="fill" style={{ width: `${Math.max(2, (r.value / max) * 100)}%`, background: r.color ?? 'var(--series-1)' }} />}
          </div>
          <span className="v">{r.value === null ? '–' : format(r.value)}</span>
        </div>
      ))}
    </div>
  );
}

/** Barre segmentée haute : un tout découpé en parts, part et légende dans le même ordre. */
export function SegBar({ parts, format }: { parts: { name: string; value: number; color: string }[]; format: (v: number) => string }) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  if (!total) return null;
  return (
    <div className="col gap-12">
      <div className="segbar tall" role="img" aria-label={parts.map((p) => `${p.name} ${format(p.value)}`).join(', ')}>
        {parts.filter((p) => p.value > 0).map((p) => {
          const share = p.value / total;
          return (
            <div key={p.name} style={{ flex: `${p.value} 1 0`, background: p.color }} title={`${p.name} : ${format(p.value)} (${Math.round(share * 100)} %)`}>
              {share > 0.1 ? `${Math.round(share * 100)} %` : ''}
            </div>
          );
        })}
      </div>
      <Legend items={parts.map((p) => ({ name: `${p.name} · ${format(p.value)}`, color: p.color }))} />
    </div>
  );
}

/** Conteneur de graphique avec bascule vers la vue tableau (accessibilité, lecture exacte). */
export function ChartCard({ title, subtitle, table, children, actions }: {
  title: string; subtitle?: string; table: { head: string[]; rows: (string | number)[][] }; children: ReactNode; actions?: ReactNode;
}) {
  const [asTable, setAsTable] = useState(false);
  return (
    <section className="card">
      <header className="card-head">
        <div className="grow">
          <h2>{title}</h2>
          {subtitle && <p className="small faint">{subtitle}</p>}
        </div>
        <div className="actions">
          {actions}
          <button className="btn ghost sm icon" onClick={() => setAsTable((v) => !v)} aria-pressed={asTable}
            title={asTable ? 'Voir le graphique' : 'Voir le tableau'} aria-label={asTable ? 'Voir le graphique' : 'Voir le tableau'}>
            {asTable ? <BarChart3 size={16} /> : <Table2 size={16} />}
          </button>
        </div>
      </header>
      {asTable ? (
        <div className="table-scroll">
          <table className="data">
            <thead><tr>{table.head.map((h, i) => <th key={h} className={i ? 'num' : ''}>{h}</th>)}</tr></thead>
            <tbody>{table.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={j ? 'num' : ''}>{c}</td>)}</tr>)}</tbody>
          </table>
        </div>
      ) : children}
    </section>
  );
}
