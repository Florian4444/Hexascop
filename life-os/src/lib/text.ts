export const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function matches(q: string, ...fields: (string | undefined | null)[]): boolean {
  const terms = norm(q).split(/\s+/).filter(Boolean);
  const hay = norm(fields.filter(Boolean).join(' '));
  return terms.every((t) => hay.includes(t));
}

/** Extrait court autour du premier terme trouvé. */
export function excerpt(text: string, q: string, len = 90): string {
  const t = norm(q).split(/\s+/).filter(Boolean)[0];
  const i = t ? norm(text).indexOf(t) : -1;
  const start = Math.max(0, i - 30);
  const s = text.slice(start, start + len).replace(/\s+/g, ' ').trim();
  return (start > 0 ? '…' : '') + s + (start + len < text.length ? '…' : '');
}
