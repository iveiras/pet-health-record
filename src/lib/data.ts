/**
 * Repository: the only module the screens use to read and write the database.
 * Reads are exposed as Dexie live queries (Svelte-compatible stores).
 */
import Dexie, { liveQuery } from 'dexie';
import type { ProcessedPhoto } from './image';
import {
  db,
  deviceId,
  newRecord,
  now,
  Pet as PetSchema,
  Photo as PhotoSchema,
  seedPets,
  sortedWeights,
  touch,
  WeightEntry as WeightSchema,
  type Pet,
  type Photo,
  type WeightEntry,
} from './schema';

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

/* ───────── Pet details ───────── */

/** Editable fields of a profile. Species, theme, order and id are fixed. */
export type PetDetails = Pick<Pet, 'name' | 'breed' | 'sex' | 'neutered' | 'birthDate' | 'microchip' | 'allergies' | 'chronicMedication'>;

export async function updatePetDetails(id: string, d: PetDetails) {
  const cur = await db.pets.get(id);
  if (!cur) throw new Error('pet.notFound');
  const next = PetSchema.parse(
    touch({
      ...cur,
      name: d.name.trim(),
      breed: d.breed.trim(),
      sex: d.sex,
      neutered: d.neutered,
      birthDate: d.birthDate || null,
      microchip: d.microchip?.trim() || null,
      allergies: d.allergies.trim(),
      chronicMedication: d.chronicMedication.trim(),
    }),
  );
  await db.pets.put(next);
}

/* ───────── Photos (one live photo per pet) ───────── */

const livePhotos = async (petId: string) =>
  (await db.photos.where('petId').equals(petId).toArray()).filter((p) => !p.deletedAt).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

/** Replaces the pet's photo, reusing the same record so the other phone gets an update, not a duplicate. */
export async function setPhoto(petId: string, photo: ProcessedPhoto) {
  await db.transaction('rw', db.photos, async () => {
    const [current, ...extra] = await livePhotos(petId);
    if (current) await db.photos.put(PhotoSchema.parse(touch({ ...current, ...photo })));
    else await db.photos.add(PhotoSchema.parse({ ...newRecord(), petId, ...photo }));
    for (const p of extra) await db.photos.put(touch({ ...p, deletedAt: now() }));
  });
}

export async function removePhoto(petId: string) {
  await db.transaction('rw', db.photos, async () => {
    for (const p of await livePhotos(petId)) await db.photos.put(touch({ ...p, deletedAt: now() }));
  });
}

/* ───────── Weights ───────── */

const petWeights = async (petId: string) =>
  sortedWeights(await db.weights.where('[petId+date]').between([petId, Dexie.minKey], [petId, Dexie.maxKey]).toArray(), petId);

/** Live weights of a pet, oldest first. */
export const weightsQuery = (petId: string) => liveQuery(() => petWeights(petId));

/** Latest live weight per pet. */
export const latestWeightsQuery = () =>
  liveQuery(async () => {
    const map = new Map<string, WeightEntry>();
    for (const w of await db.weights.toArray()) {
      if (w.deletedAt) continue;
      const cur = map.get(w.petId);
      if (!cur || cur.date < w.date || (cur.date === w.date && cur.createdAt < w.createdAt)) map.set(w.petId, w);
    }
    return map;
  });

/** Every live weight (for same-day warnings in the global form). */
export const allWeightsQuery = () => liveQuery(async () => (await db.weights.toArray()).filter((w) => !w.deletedAt));

export const getWeight = async (id: string) => {
  const w = await db.weights.get(id);
  return w && !w.deletedAt ? w : null;
};

export type WeightInput = { petId: string; date: string; kg: number; note: string };

/** Creates a weight, or updates it when `id` is given. */
export async function saveWeight(input: WeightInput, id?: string) {
  if (id) {
    const cur = await db.weights.get(id);
    if (!cur || cur.deletedAt) throw new Error('weight.notFound');
    await db.weights.put(WeightSchema.parse(touch({ ...cur, date: input.date, kg: input.kg, note: input.note.trim() })));
  } else {
    await db.weights.add(WeightSchema.parse({ ...newRecord(), ...input, note: input.note.trim() }));
  }
}

export async function deleteWeight(id: string) {
  const cur = await db.weights.get(id);
  if (cur && !cur.deletedAt) await db.weights.put(touch({ ...cur, deletedAt: now() }));
}

/** Global form: one weight per pet on the same date; pets left empty are not included. */
export async function addWeights(date: string, entries: { petId: string; kg: number }[]) {
  const rows = entries.map((e) => WeightSchema.parse({ ...newRecord(), petId: e.petId, date, kg: e.kg, note: '' }));
  await db.weights.bulkAdd(rows);
  return rows.length;
}

export type { Pet, WeightEntry };
