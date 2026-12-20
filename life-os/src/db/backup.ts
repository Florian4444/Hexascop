import { BACKUP_TABLES, db, type BackupTable } from './db';
import { log } from './repo';

// Sauvegarde complète au format JSON versionné, et restauration après validation.

export const BACKUP_FORMAT = 'life-os-backup';
export const BACKUP_VERSION = 1;

export interface Backup {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  data: Partial<Record<BackupTable, unknown[]>>;
}

export async function exportAll(): Promise<Backup> {
  const data: Backup['data'] = {};
  for (const t of BACKUP_TABLES) data[t] = await db.table(t).toArray();
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: new Date().toISOString(), data };
}

export function validateBackup(raw: unknown): Backup {
  if (!raw || typeof raw !== 'object') throw new Error('Fichier illisible : ce n\'est pas un objet JSON.');
  const b = raw as Partial<Backup>;
  if (b.format !== BACKUP_FORMAT) throw new Error('Ce fichier n\'est pas une sauvegarde Life OS.');
  if (typeof b.version !== 'number' || b.version > BACKUP_VERSION) throw new Error('Version de sauvegarde non prise en charge.');
  if (!b.data || typeof b.data !== 'object') throw new Error('Sauvegarde vide ou corrompue.');
  for (const [k, v] of Object.entries(b.data)) {
    if (!(BACKUP_TABLES as readonly string[]).includes(k)) throw new Error(`Table inconnue : ${k}.`);
    if (!Array.isArray(v)) throw new Error(`Table ${k} invalide.`);
  }
  return b as Backup;
}

/** Remplace toutes les données par celles de la sauvegarde (transaction : tout ou rien). */
export async function importAll(b: Backup): Promise<number> {
  let count = 0;
  await db.transaction('rw', BACKUP_TABLES.map((t) => db.table(t)), async () => {
    for (const t of BACKUP_TABLES) {
      await db.table(t).clear();
      const rows = (b.data[t] ?? []) as object[];
      if (rows.length) await db.table(t).bulkAdd(rows);
      count += rows.length;
    }
  });
  await log({ entity: 'data', action: 'import', label: `Sauvegarde du ${b.exportedAt.slice(0, 10)} restaurée` });
  return count;
}

export async function wipeAll(keepPrefs = false): Promise<void> {
  const prefs = keepPrefs ? await db.settings.get('prefs') : undefined;
  await db.transaction('rw', BACKUP_TABLES.map((t) => db.table(t)), async () => {
    for (const t of BACKUP_TABLES) await db.table(t).clear();
    if (prefs) await db.settings.put(prefs);
  });
}

export function download(filename: string, content: string, type = 'application/json'): void {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function toCSV(rows: Record<string, unknown>[], columns: string[]): string {
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
    return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  // Point-virgule : ouverture directe dans un tableur configuré en français.
  return [columns.join(';'), ...rows.map((r) => columns.map((c) => esc(r[c])).join(';'))].join('\n');
}
