/**
 * Export, import (validate → simulate → resolve conflicts → apply) and undo.
 * The pure rules live in schema.ts; this module adds the device side
 * (files, sharing, prior backup kept for undo).
 */
import {
  APP_ID,
  applyChoices,
  apply,
  cascadeDeletes,
  checkConsistency,
  db,
  exportAll,
  markExported,
  planMerge,
  readAll,
  readFile,
  SCHEMAS,
  type ExportFile,
  type MergePlan,
  type Problem,
  type TableName,
  type Tables,
} from './schema';
import { initData } from './data';

/* ───────── Export ───────── */

export const exportFileName = (at: Date) => {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${APP_ID}-${at.getFullYear()}-${p(at.getMonth() + 1)}-${p(at.getDate())}-${p(at.getHours())}${p(at.getMinutes())}.json`;
};

export type ExportOutcome = 'shared' | 'downloaded' | 'cancelled';

/**
 * Builds the backup and hands it to the phone: the system share sheet when files can
 * be shared (so it can go straight to Drive), otherwise a download.
 */
export async function exportBackup(): Promise<ExportOutcome> {
  const data = await exportAll();
  const name = exportFileName(new Date());
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const file = new File([blob], name, { type: 'application/json' });

  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      await markExported(data.exportedAt);
      return 'shared';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled';
      // Some browsers refuse to share; fall back to a download.
    }
  }
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  await markExported(data.exportedAt);
  return 'downloaded';
}

/* ───────── Import ───────── */

export type ImportPreview = {
  file: ExportFile;
  plan: MergePlan;
  /** Problems of the final state for each mode (errors block that mode). */
  problems: { merge: Problem[]; replace: Problem[] };
  sameDevice: boolean;
};

export type PrepareResult = { ok: true; preview: ImportPreview } | { ok: false; errors: string[] };

/** Validates the file and simulates the import. Changes nothing. */
export async function prepareImport(content: string): Promise<PrepareResult> {
  const read = await readFile(content);
  if (!read.ok) return read;
  const local = await readAll();
  const lastSync = ((await db.meta.get('lastSync'))?.value as string | undefined) ?? null;
  const plan = planMerge(local, read.file.tables, lastSync);
  const thisDevice = (await db.meta.get('deviceId'))?.value;
  return {
    ok: true,
    preview: {
      file: read.file,
      plan,
      problems: {
        merge: checkConsistency(cascadeDeletes(plan.result).tables),
        replace: checkConsistency(cascadeDeletes(read.file.tables).tables),
      },
      sameDevice: thisDevice === read.file.deviceId,
    },
  };
}

export const hasErrors = (ps: Problem[]) => ps.some((p) => p.level === 'error');

/** Final state for the chosen mode, with the user's conflict choices applied. */
export function finalState(preview: ImportPreview, mode: 'merge' | 'replace', choices: Record<string, 'local' | 'incoming'>): Tables {
  // Records of a pet deleted on either phone are deleted too (e.g. a weight added
  // on this phone for a pet the other phone deleted).
  return cascadeDeletes(mode === 'replace' ? preview.file.tables : applyChoices(preview.plan, choices)).tables;
}

/**
 * Applies the import in one transaction. The prior backup is kept in `meta`
 * (with the previous lastSync) so the import can be undone, even after reloading.
 */
export async function applyImport(preview: ImportPreview, mode: 'merge' | 'replace', choices: Record<string, 'local' | 'incoming'>) {
  // Plain JSON copy: IndexedDB cannot store reactive proxies coming from the UI.
  const result = JSON.parse(JSON.stringify(finalState(preview, mode, choices))) as Tables;
  const problems = checkConsistency(result);
  if (hasErrors(problems)) throw new Error('import.blockedByErrors');
  const prevSync = (await db.meta.get('lastSync'))?.value ?? null;
  const backup = await apply(result, mode === 'replace');
  await db.meta.bulkPut([
    { key: 'undoBackup', value: backup },
    { key: 'undoPrevSync', value: prevSync },
    { key: 'undoAt', value: new Date().toISOString() },
  ]);
  await initData(); // a replaced file could lack some predefined pets
}

/** Restores the state saved before the last import. */
export async function undoLastImport(): Promise<boolean> {
  const backup = (await db.meta.get('undoBackup'))?.value as ExportFile | undefined;
  if (!backup) return false;
  const prevSync = (await db.meta.get('undoPrevSync'))?.value ?? null;
  await db.transaction('rw', db.tables, async () => {
    for (const k of Object.keys(SCHEMAS) as TableName[]) {
      const table = db.table(k);
      await table.clear();
      await table.bulkPut(backup.tables[k] as unknown[]);
    }
    await db.meta.bulkDelete(['undoBackup', 'undoPrevSync', 'undoAt']);
    if (prevSync === null) await db.meta.delete('lastSync');
    else await db.meta.put({ key: 'lastSync', value: prevSync });
  });
  return true;
}

/** Short human label for a record in conflict lists. */
export function describeRecord(row: unknown): string {
  const r = row as Record<string, unknown>;
  for (const k of ['name', 'title', 'product', 'description', 'sitterName', 'text', 'originalName', 'date', 'fromDate', 'startDate'] as const) {
    if (typeof r[k] === 'string' && r[k]) return r[k] as string;
  }
  return String(r.id ?? '').slice(0, 8);
}
