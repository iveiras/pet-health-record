/**
 * Repository: the only module the screens use to read and write the database.
 * Reads are exposed as Dexie live queries (Svelte-compatible stores).
 */
import { liveQuery } from 'dexie';
import { db, deviceId, now, seedPets, type Pet, type Photo } from './schema';

/** Opens the database, creates missing predefined pets and asks for persistent storage. */
export async function initData() {
  await db.open();
  const existing = await db.pets.toArray();
  const missing = seedPets(existing);
  if (missing.length) await db.pets.bulkAdd(missing);
  if (!(await db.meta.get('firstRun'))) await db.meta.put({ key: 'firstRun', value: now() });
  await deviceId(); // created once per installation
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist && !(await navigator.storage.persisted())) {
      await navigator.storage.persist();
    }
  } catch {
    // Not available in every browser; data still works without it.
  }
}

export const petsQuery = () =>
  liveQuery(async () => (await db.pets.orderBy('order').toArray()).filter((p) => !p.deletedAt && !p.archived));

export const petQuery = (id: string) => liveQuery(async () => {
  const p = await db.pets.get(id);
  return p && !p.deletedAt ? p : null;
});

/** Latest live photo per pet. */
export const photosQuery = () =>
  liveQuery(async () => {
    const map = new Map<string, Photo>();
    for (const ph of await db.photos.toArray()) {
      if (ph.deletedAt) continue;
      const cur = map.get(ph.petId);
      if (!cur || cur.updatedAt < ph.updatedAt) map.set(ph.petId, ph);
    }
    return map;
  });

export type MetaInfo = { lastExport: string | null; firstRun: string | null; deviceId: string | null; undoAt: string | null };

export const metaQuery = () =>
  liveQuery(async (): Promise<MetaInfo> => {
    const rows = await db.meta.bulkGet(['lastExport', 'firstRun', 'deviceId', 'undoAt']);
    const v = (i: number) => (rows[i]?.value as string | undefined) ?? null;
    return { lastExport: v(0), firstRun: v(1), deviceId: v(2), undoAt: v(3) };
  });

export const photoSrc = (p: Photo | undefined) => (p ? `data:${p.mime};base64,${p.data}` : null);

export type { Pet };
