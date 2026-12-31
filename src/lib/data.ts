/**
 * Repository: the only module the screens use to read and write the database.
 * Reads are exposed as Dexie live queries (Svelte-compatible stores).
 */
import { liveQuery } from 'dexie';
import { derived, writable, type Readable } from 'svelte/store';
import type { ProcessedPhoto } from './image';
import {
  BodyMark as BodyMarkSchema,
  BodyMarkNote as BodyMarkNoteSchema,
  cleanDocuments,
  HealthLog as HealthLogSchema,
  HealthLogEvent as HealthLogEventSchema,
  logForEvent,
  statusForKind,
  stretchLog,
  type EventInput,
  type LogInput,
  type LogType,
  type MarkInput,
  type NoteInput,
  cleanHistoryInput,
  HistoryEntry as HistorySchema,
  type HistoryInput,
  completeCard,
  completeFixed,
  completionCounts,
  nowSlot,
  skipCard,
  planReminderSave,
  undoCompletion,
  addDays,
  canonical,
  cascadeDeletes,
  changeDosage,
  DietSegment as DietSegmentSchema,
  DietVariant as DietVariantSchema,
  Supplement as SupplementSchema,
  SupplementDosage as DosageSchema,
  VariantFood as VariantFoodSchema,
  sameTakes,
  db,
  deviceId,
  newRecord,
  now,
  Pet as PetSchema,
  Photo as PhotoSchema,
  readAll,
  SCHEMAS,
  seedPets,
  sortedWeights,
  today,
  touch,
  WeightEntry as WeightSchema,
  type Completion,
  type DietSegment,
  type DietVariant,
  type Pet,
  type Photo,
  type Reminder,
  type ReminderCard,
  type ReminderDef,
  type Supplement,
  type SupplementDosage,
  type SupplementTake,
  type VariantFood,
  type TableName,
  type UserReminderType,
  type WeightEntry,
} from './schema';
import { nextPalette } from './themes';

/**
 * Opens the database and, on the very first run only, creates the 5 default pets
 * (afterwards pets are the user's to add, archive, delete or change). Asks for persistent storage.
 */
export async function initData() {
  await db.open();
  if (!(await db.meta.get('firstRun'))) {
    const missing = seedPets(await db.pets.toArray());
    if (missing.length) await db.pets.bulkAdd(missing);
    await db.meta.put({ key: 'firstRun', value: now() });
  }
  await deviceId(); // created once per installation
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist && !(await navigator.storage.persisted())) {
      await navigator.storage.persist();
    }
  } catch {
    // Not available in every browser; data still works without it.
  }
}

/**
 * A live query shared by every screen and kept running: a screen that opens gets the current value
 * at once, instead of an empty first frame while IndexedDB answers (e.g. when switching pets).
 */
function shared<T>(query: () => Promise<T>): () => Readable<T | undefined> {
  let store: ReturnType<typeof writable<T | undefined>> | undefined;
  return () => {
    if (!store) {
      const s = writable<T | undefined>(undefined);
      liveQuery(query).subscribe({ next: (v) => s.set(v), error: (e) => console.error(e) });
      store = s;
    }
    return { subscribe: store.subscribe };
  };
}

/** Every pet that is not deleted, archived ones included (for themes and Settings), in their order. */
export const allPetsQuery = shared(async () => (await db.pets.orderBy('order').toArray()).filter((p) => !p.deletedAt));

/** Active pets (not deleted, not archived), in their order. */
export const petsQuery = () => derived(allPetsQuery(), (ps) => ps?.filter((p) => !p.archived));

/** One pet (archived ones too); null when it does not exist or was deleted, undefined while loading. */
export const petQuery = (id: string) => derived(allPetsQuery(), (ps) => (ps ? (ps.find((p) => p.id === id) ?? null) : undefined));

/** Latest live photo per pet. */
export const photosQuery = shared(async () => {
    const map = new Map<string, Photo>();
    for (const ph of await db.photos.toArray()) {
      if (ph.deletedAt) continue;
      const cur = map.get(ph.petId);
      if (!cur || cur.updatedAt < ph.updatedAt) map.set(ph.petId, ph);
    }
    return map;
});

export type MetaInfo = { lastExport: string | null; firstRun: string | null; deviceId: string | null; undoAt: string | null };

export const metaQuery = shared(async (): Promise<MetaInfo> => {
  const rows = await db.meta.bulkGet(['lastExport', 'firstRun', 'deviceId', 'undoAt']);
  const v = (i: number) => (rows[i]?.value as string | undefined) ?? null;
  return { lastExport: v(0), firstRun: v(1), deviceId: v(2), undoAt: v(3) };
});

export const photoSrc = (p: Photo | undefined) => (p ? `data:${p.mime};base64,${p.data}` : null);

/* ───────── Pet details ───────── */

/** Editable fields of a profile (id, order and housekeeping fields are not). */
export type PetDetails = Pick<
  Pet,
  'name' | 'species' | 'theme' | 'breed' | 'sex' | 'neutered' | 'birthDate' | 'microchip' | 'allergies' | 'chronicMedication'
>;

const cleanDetails = (d: PetDetails) => ({
  name: d.name.trim(),
  species: d.species,
  theme: d.theme,
  breed: d.breed.trim(),
  sex: d.sex,
  neutered: d.neutered,
  birthDate: d.birthDate || null,
  microchip: d.microchip?.trim() || null,
  allergies: d.allergies.trim(),
  chronicMedication: d.chronicMedication.trim(),
});

/** Palette for a new pet: the first one not used by the active pets. */
export async function suggestedPalette() {
  return nextPalette((await db.pets.toArray()).filter((p) => !p.deletedAt && !p.archived).map((p) => p.theme));
}

/** Adds a pet at the end of the list. Returns its id. */
export async function createPet(d: PetDetails): Promise<string> {
  const pets = await db.pets.toArray();
  const pet = PetSchema.parse({
    ...newRecord(),
    ...cleanDetails(d),
    order: pets.reduce((m, p) => Math.max(m, p.order), -1) + 1,
    mealsPerDay: 2,
    archived: false,
  });
  await db.pets.add(pet);
  return pet.id;
}

export async function updatePetDetails(id: string, d: PetDetails) {
  const cur = await db.pets.get(id);
  if (!cur || cur.deletedAt) throw new Error('pet.notFound');
  await db.pets.put(PetSchema.parse(touch({ ...cur, ...cleanDetails(d) })));
}

/** Archive: hidden from Home and lists, every record kept; can be restored from Settings. */
export async function setArchived(id: string, archived: boolean) {
  const cur = await db.pets.get(id);
  if (cur && !cur.deletedAt) await db.pets.put(touch({ ...cur, archived }));
}

/** Body marks of a pet (they keep the silhouette they were drawn on if the species changes). */
export const bodyMarkCount = async (petId: string) => (await db.bodyMarks.where('petId').equals(petId).toArray()).filter((m) => !m.deletedAt).length;

/** What deleting a pet would also delete: changed row count per table (the pet itself excluded). */
export async function deletionImpact(id: string) {
  const tables = await readAll();
  const at = now();
  tables.pets = tables.pets.map((p) => (p.id === id ? { ...p, deletedAt: at } : p));
  return cascadeDeletes(tables, at).changed;
}

/** Deletes a pet and, in cascade, every record that belongs to it (soft delete, so it syncs). */
export async function deletePet(id: string) {
  await db.transaction('rw', db.tables, async () => {
    const tables = await readAll();
    const pet = tables.pets.find((p) => p.id === id);
    if (!pet || pet.deletedAt) return;
    const at = now();
    tables.pets = tables.pets.map((p) => (p.id === id ? { ...p, deletedAt: at, updatedAt: at } : p));
    const { tables: next } = cascadeDeletes(tables, at);
    await db.pets.put(next.pets.find((p) => p.id === id)!);
    for (const k of Object.keys(SCHEMAS) as TableName[]) {
      if (k === 'pets') continue;
      const before = new Map((tables[k] as { id: string; updatedAt: string }[]).map((r) => [r.id, r.updatedAt]));
      const rows = (next[k] as { id: string; updatedAt: string }[]).filter((r) => before.get(r.id) !== r.updatedAt);
      if (rows.length) await db.table(k).bulkPut(rows);
    }
  });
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

/** Every live weight, of every pet. */
export const allWeightsQuery = shared(async () => (await db.weights.toArray()).filter((w) => !w.deletedAt));

/** Live weights of a pet, oldest first. */
export const weightsQuery = (petId: string) => derived(allWeightsQuery(), (ws) => ws && sortedWeights(ws, petId));

/** Latest live weight per pet. */
export const latestWeightsQuery = () =>
  derived(allWeightsQuery(), (ws) => {
    if (!ws) return undefined;
    const map = new Map<string, WeightEntry>();
    for (const w of ws) {
      const cur = map.get(w.petId);
      if (!cur || cur.date < w.date || (cur.date === w.date && cur.createdAt < w.createdAt)) map.set(w.petId, w);
    }
    return map;
  });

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

/* ───────── Reminders ───────── */

export const remindersQuery = shared(async () => (await db.reminders.toArray()).filter((r) => !r.deletedAt));
export const completionsQuery = shared(async () => (await db.completions.toArray()).filter((c) => !c.deletedAt));
let counts: Readable<Map<string, number> | undefined> | undefined;
/** Completions so far per reminder record (series that end after N times count them). */
export const completionCountsQuery = () => (counts ??= derived(completionsQuery(), (l) => l && completionCounts(l)));

/** The user's own reminder types, deleted ones included (a reminder may still show the name), by name. */
export const reminderTypesQuery = shared(async () => (await db.reminderTypes.toArray()).sort((a, b) => a.name.localeCompare(b.name)));
let typeNames: Readable<Map<string, string> | undefined> | undefined;
/** id → name of the user's own reminder types (for typeLabel). */
export const reminderTypeNamesQuery = () => (typeNames ??= derived(reminderTypesQuery(), (l) => l && new Map(l.map((x) => [x.id, x.name]))));

const sameName = (a: string, b: string) => a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();

/** Id of the live type with that name (any case), creating it if there is none. */
async function typeIdFor(name: string, at: string): Promise<string> {
  const found = (await db.reminderTypes.toArray()).find((x) => !x.deletedAt && sameName(x.name, name));
  if (found) return found.id;
  const created: UserReminderType = { ...newRecord(), createdAt: at, updatedAt: at, name: name.trim() };
  await db.reminderTypes.add(created);
  return created.id;
}

/** Renames one of the user's types; false when another live type already has that name. */
export async function renameReminderType(id: string, name: string): Promise<boolean> {
  return db.transaction('rw', db.reminderTypes, async () => {
    const all = await db.reminderTypes.toArray();
    if (all.some((x) => x.id !== id && !x.deletedAt && sameName(x.name, name))) return false;
    const cur = all.find((x) => x.id === id);
    if (cur && cur.name !== name.trim()) await db.reminderTypes.put(touch({ ...cur, name: name.trim() }));
    return true;
  });
}

/** Deletes one of the user's types, only when no reminder uses it (false otherwise). */
export async function deleteReminderType(id: string): Promise<boolean> {
  return db.transaction('rw', db.reminderTypes, db.reminders, async () => {
    if ((await db.reminders.toArray()).some((r) => !r.deletedAt && r.customTypeId === id)) return false;
    const cur = await db.reminderTypes.get(id);
    if (cur && !cur.deletedAt) await db.reminderTypes.put(touch({ ...cur, deletedAt: now() }));
    return true;
  });
}

/** Plain copy: screens may hold cards in Svelte state, whose proxies IndexedDB cannot store. */
const plain = <T>(x: T): T => JSON.parse(JSON.stringify(x));

/** Every record of a card's group (a lone record without group is its own group). */
async function groupOf(card: ReminderCard): Promise<Reminder[]> {
  const gid = card.records[0].groupId;
  return gid ? (await db.reminders.where('groupId').equals(gid).toArray()).filter((r) => !r.deletedAt) : card.records;
}

/** Completions of reminders that have just been deleted go with them (no record points to a deleted one). */
async function deleteCompletionsOf(reminderIds: string[], at: string) {
  if (!reminderIds.length) return;
  const cs = (await db.completions.where('reminderId').anyOf(reminderIds).toArray()).filter((c) => !c.deletedAt);
  await db.completions.bulkPut(cs.map((c) => ({ ...c, deletedAt: at, updatedAt: at })));
}

/**
 * Creates a reminder for the chosen pets (card null) or saves the edits of a card. With `newType`,
 * the reminder gets that type of the user's own, created now (or the existing one with that name).
 */
export async function saveReminder(def: ReminderDef, petIds: string[], card: ReminderCard | null, newType: string | null = null) {
  [def, petIds, card] = plain([def, petIds, card]);
  await db.transaction('rw', db.reminders, db.completions, db.reminderTypes, async () => {
    const at = now();
    if (newType) def = { ...def, type: 'other', customTypeId: await typeIdFor(newType, at) };
    const changed = planReminderSave(def, petIds, card, card ? await groupOf(card) : [], at);
    await db.reminders.bulkPut(changed);
    await deleteCompletionsOf(changed.filter((r) => r.deletedAt).map((r) => r.id), at);
  });
}

/** Marks the chosen pets of a card as done; returns the delay in days and the next date. */
export async function completeReminders(card: ReminderCard, petIds: string[], actual: string, note: string) {
  [card, petIds] = plain([card, petIds]);
  await db.transaction('rw', db.reminders, db.completions, async () => {
    const done = completeCard(card, petIds, actual, note, await countsOf(card));
    await db.completions.bulkAdd(done.completions);
    await db.reminders.bulkPut(done.reminders);
  });
}

/** Completions so far of a card's records (series that end after N times count them). */
async function countsOf(card: ReminderCard) {
  return completionCounts(await db.completions.where('reminderId').anyOf(card.records.map((r) => r.id)).toArray());
}

/** Skips the next repetition of the chosen pets; the series keeps its rhythm. */
export async function skipReminders(card: ReminderCard, petIds: string[], note: string) {
  [card, petIds] = plain([card, petIds]);
  await db.transaction('rw', db.reminders, db.completions, async () => {
    const skipped = skipCard(card, petIds, today(), note, await countsOf(card));
    await db.completions.bulkAdd(skipped.completions);
    await db.reminders.bulkPut(skipped.reminders);
  });
}

/** Series that keep their dates: marks the ticked dates (or doses) as done, or skipped; see completeFixed. */
export async function completeFixedReminders(card: ReminderCard, petIds: string[], ticked: string[], skip: boolean, note: string) {
  [card, petIds, ticked] = plain([card, petIds, ticked]);
  await db.transaction('rw', db.reminders, db.completions, async () => {
    const res = completeFixed(card, petIds, ticked, skip, note, nowSlot(), await countsOf(card));
    await db.completions.bulkAdd(res.completions);
    await db.reminders.bulkPut(res.reminders);
  });
}

/** Undoes completions (or skips): each reminder goes back to the date it had before. */
export async function undoCompletions(ids: string[]) {
  await db.transaction('rw', db.reminders, db.completions, async () => {
    const at = now();
    for (const c of (await db.completions.bulkGet(ids)) as (Completion | undefined)[]) {
      const r = c && !c.deletedAt ? await db.reminders.get(c.reminderId) : undefined;
      if (!c || !r) continue;
      const u = undoCompletion(c, r, at);
      await db.completions.put(u.completion);
      await db.reminders.put(u.reminder);
    }
  });
}

/** Deletes a card's reminders (the pets shown on it) and their completions. */
export async function deleteReminderCard(card: ReminderCard) {
  card = plain(card);
  await db.transaction('rw', db.reminders, db.completions, async () => {
    const at = now();
    await db.reminders.bulkPut(card.records.map((r) => ({ ...r, deletedAt: at, updatedAt: at })));
    await deleteCompletionsOf(card.records.map((r) => r.id), at);
  });
}

export type { Pet, WeightEntry };

/* ───────── Medical history ───────── */

/** Every live history entry, of every pet. */
export const historyQuery = shared(async () => (await db.history.toArray()).filter((e) => !e.deletedAt));

/** Every live health log and body mark, of every pet, with their events and notes. */
export const trackingQuery = shared(async () => ({
  healthLogs: (await db.healthLogs.toArray()).filter((r) => !r.deletedAt),
  healthLogEvents: (await db.healthLogEvents.toArray()).filter((r) => !r.deletedAt),
  bodyMarks: (await db.bodyMarks.toArray()).filter((r) => !r.deletedAt),
  bodyMarkNotes: (await db.bodyMarkNotes.toArray()).filter((r) => !r.deletedAt),
}));

export const getHistoryEntry = async (id: string) => {
  const e = await db.history.get(id);
  return e && !e.deletedAt ? e : undefined;
};

/** Creates an entry, or updates it when `id` is given. Returns its id. */
export async function saveHistoryEntry(input: HistoryInput, id?: string): Promise<string> {
  const clean = cleanHistoryInput(plain(input));
  if (id) {
    const cur = await db.history.get(id);
    if (!cur) throw new Error('entry not found');
    await db.history.put(HistorySchema.parse(touch({ ...cur, ...clean })));
    return id;
  }
  const entry = HistorySchema.parse({ ...newRecord(), ...clean });
  await db.history.add(entry);
  return entry.id;
}

export async function deleteHistoryEntry(id: string) {
  const cur = await db.history.get(id);
  if (cur && !cur.deletedAt) await db.history.put(touch({ ...cur, deletedAt: now() }));
}

/* ───────── Health tracking ───────── */

const live = <T extends { deletedAt: string | null }>(r: T | undefined) => (r && !r.deletedAt ? r : undefined);
export const getHealthLog = async (id: string) => live(await db.healthLogs.get(id));
export const getHealthLogEvent = async (id: string) => live(await db.healthLogEvents.get(id));
export const getBodyMark = async (id: string) => live(await db.bodyMarks.get(id));
export const getBodyMarkNote = async (id: string) => live(await db.bodyMarkNotes.get(id));

/** Creates a log, or updates it when `id` is given. Returns its id. */
export async function saveHealthLog(input: LogInput, id?: string): Promise<string> {
  const i = plain(input);
  const clean = { ...i, title: i.title.trim(), note: i.note.trim(), endDate: i.endDate || null };
  const cur = id ? await db.healthLogs.get(id) : undefined;
  if (id && !cur) throw new Error('log not found');
  const log = HealthLogSchema.parse(cur ? touch({ ...cur, ...clean }) : { ...newRecord(), ...clean });
  await db.healthLogs.put(log);
  return log.id;
}

/** Ends a log on a date, or opens it again with null. */
export async function endHealthLog(id: string, endDate: string | null) {
  const cur = await db.healthLogs.get(id);
  if (cur) await db.healthLogs.put(HealthLogSchema.parse(touch({ ...cur, endDate })));
}

/** Deletes a log and its events. */
export async function deleteHealthLog(id: string) {
  await db.transaction('rw', db.healthLogs, db.healthLogEvents, async () => {
    const at = now();
    const cur = await db.healthLogs.get(id);
    if (cur && !cur.deletedAt) await db.healthLogs.put({ ...cur, deletedAt: at, updatedAt: at });
    const events = (await db.healthLogEvents.where('healthLogId').equals(id).toArray()).filter((e) => !e.deletedAt);
    await db.healthLogEvents.bulkPut(events.map((e) => ({ ...e, deletedAt: at, updatedAt: at })));
  });
}

/** The log of an event covers its date (it is moved only when it has to be). */
async function coverDate(logId: string, day: string) {
  const log = await db.healthLogs.get(logId);
  if (!log) throw new Error('log not found');
  const dates = stretchLog(log, day);
  if (dates.startDate !== log.startDate || dates.endDate !== log.endDate) await db.healthLogs.put(touch({ ...log, ...dates }));
}

/** Creates an event, or updates it when `id` is given. Returns its id. */
export async function saveHealthLogEvent(input: EventInput, id?: string): Promise<string> {
  const i = plain(input);
  const clean = { ...i, subtype: i.subtype.trim(), note: i.note.trim(), time: i.time || null, documents: cleanDocuments(i.documents) };
  return db.transaction('rw', db.healthLogs, db.healthLogEvents, async () => {
    const cur = id ? await db.healthLogEvents.get(id) : undefined;
    if (id && !cur) throw new Error('event not found');
    const event = HealthLogEventSchema.parse(cur ? touch({ ...cur, ...clean }) : { ...newRecord(), ...clean });
    await db.healthLogEvents.put(event);
    await coverDate(event.healthLogId, event.date);
    return event.id;
  });
}

export async function deleteHealthLogEvent(id: string) {
  const cur = await db.healthLogEvents.get(id);
  if (cur && !cur.deletedAt) await db.healthLogEvents.put(touch({ ...cur, deletedAt: now() }));
}

export type QuickNote = { eventId: string; logId: string; newLog: boolean };

/**
 * "It has just vomited": notes an event at the current time in the pet's open log of that type,
 * or in a new one when there is none; `toLog` chooses the log.
 */
export async function noteEvent(petId: string, type: LogType, subtype: string, slot = nowSlot(), toLog?: string): Promise<QuickNote> {
  const [date, time] = slot.split('T');
  return db.transaction('rw', db.healthLogs, db.healthLogEvents, async () => {
    const open = toLog ?? logForEvent(await db.healthLogs.where('petId').equals(petId).toArray(), petId, type, date)?.id;
    const logId = open ?? (await saveHealthLog({ petId, type, title: '', startDate: date, endDate: null, note: '' }));
    const eventId = await saveHealthLogEvent({ healthLogId: logId, date, time, subtype, durationSeconds: null, note: '', documents: [] });
    return { eventId, logId, newLog: !open };
  });
}

/** Undoes a quick note, with the log if it was created for it. */
export const undoNote = (n: QuickNote) => (n.newLog ? deleteHealthLog(n.logId) : deleteHealthLogEvent(n.eventId));

/** Creates a lump or wound, or updates it when `id` is given. Returns its id. */
export async function saveBodyMark(input: MarkInput, id?: string): Promise<string> {
  const i = plain(input);
  const clean = {
    ...i,
    subtype: i.kind === 'wound' ? i.subtype : null,
    description: i.description.trim(),
    treatment: i.treatment.trim(),
    documents: cleanDocuments(i.documents),
  };
  return db.transaction('rw', db.bodyMarks, db.bodyMarkNotes, async () => {
    const cur = id ? await db.bodyMarks.get(id) : undefined;
    if (id && !cur) throw new Error('mark not found');
    const mark = BodyMarkSchema.parse(cur ? touch({ ...cur, ...clean }) : { ...newRecord(), ...clean });
    await db.bodyMarks.put(mark);
    // A lump turned into a wound (or the other way round): its notes take the closest status.
    if (cur && cur.kind !== mark.kind) {
      const notes = (await db.bodyMarkNotes.where('bodyMarkId').equals(mark.id).toArray()).filter((n) => !n.deletedAt);
      await db.bodyMarkNotes.bulkPut(notes.map((n) => touch({ ...n, status: statusForKind(n.status, mark.kind) })));
    }
    return mark.id;
  });
}

/** Deletes a mark and its notes. */
export async function deleteBodyMark(id: string) {
  await db.transaction('rw', db.bodyMarks, db.bodyMarkNotes, async () => {
    const at = now();
    const cur = await db.bodyMarks.get(id);
    if (cur && !cur.deletedAt) await db.bodyMarks.put({ ...cur, deletedAt: at, updatedAt: at });
    const notes = (await db.bodyMarkNotes.where('bodyMarkId').equals(id).toArray()).filter((n) => !n.deletedAt);
    await db.bodyMarkNotes.bulkPut(notes.map((n) => ({ ...n, deletedAt: at, updatedAt: at })));
  });
}

/** Creates a note of a mark, or updates it when `id` is given. Returns its id. */
export async function saveBodyMarkNote(input: NoteInput, id?: string): Promise<string> {
  const i = plain(input);
  const clean = { ...i, text: i.text.trim(), documents: cleanDocuments(i.documents) };
  const cur = id ? await db.bodyMarkNotes.get(id) : undefined;
  if (id && !cur) throw new Error('note not found');
  const note = BodyMarkNoteSchema.parse(cur ? touch({ ...cur, ...clean }) : { ...newRecord(), ...clean });
  await db.bodyMarkNotes.put(note);
  return note.id;
}

export async function deleteBodyMarkNote(id: string) {
  const cur = await db.bodyMarkNotes.get(id);
  if (cur && !cur.deletedAt) await db.bodyMarkNotes.put(touch({ ...cur, deletedAt: now() }));
}

/* ───────── Diet ───────── */

/** Every live diet record, of every pet (variants, foods, calendar segments, supplements, dosages). */
export const dietQuery = shared(async () => ({
  variants: (await db.dietVariants.toArray()).filter((r) => !r.deletedAt),
  foods: (await db.variantFoods.toArray()).filter((r) => !r.deletedAt),
  segments: (await db.dietSegments.toArray()).filter((r) => !r.deletedAt),
  supplements: (await db.supplements.toArray()).filter((r) => !r.deletedAt),
  dosages: (await db.supplementDosages.toArray()).filter((r) => !r.deletedAt),
}));
export type DietData = { variants: DietVariant[]; foods: VariantFood[]; segments: DietSegment[]; supplements: Supplement[]; dosages: SupplementDosage[] };

/** How many meals a day the pet has now (what was recorded before does not move). */
export async function setMealsPerDay(petId: string, n: number) {
  const cur = await db.pets.get(petId);
  if (cur && !cur.deletedAt && cur.mealsPerDay !== n) await db.pets.put(PetSchema.parse(touch({ ...cur, mealsPerDay: n })));
}

export type FoodInput = { id: string | null; product: string; percent: number; packageSizeG: number | null; packagePrice: number | null };
export type VariantInput = { name: string; gramsPerDay: number; active: boolean; foods: FoodInput[] };

/**
 * Creates a variant (id null) or saves its edits: its foods are updated, added or deleted to match.
 * `alsoGramsFor`: other variants of the pet that take the same grams per day. Returns the variant's id.
 */
export async function saveVariant(petId: string, input: VariantInput, id: string | null, alsoGramsFor: string[] = []): Promise<string> {
  input = plain(input);
  return db.transaction('rw', db.dietVariants, db.variantFoods, async () => {
    const at = now();
    const fields = { name: input.name.trim(), gramsPerDay: input.gramsPerDay, active: input.active };
    let variant: DietVariant;
    if (id) {
      const cur = await db.dietVariants.get(id);
      if (!cur || cur.deletedAt) throw new Error('variant not found');
      variant = DietVariantSchema.parse({ ...cur, ...fields, updatedAt: at });
    } else variant = DietVariantSchema.parse({ ...newRecord(), createdAt: at, updatedAt: at, petId, ...fields });
    await db.dietVariants.put(variant);
    const existing = id ? (await db.variantFoods.where('variantId').equals(id).toArray()).filter((f) => !f.deletedAt) : [];
    const kept = new Set(input.foods.map((f) => f.id).filter(Boolean));
    for (const f of existing) if (!kept.has(f.id)) await db.variantFoods.put({ ...f, deletedAt: at, updatedAt: at });
    for (const f of input.foods) {
      const data = { product: f.product.trim(), percent: f.percent, packageSizeG: f.packageSizeG, packagePrice: f.packagePrice };
      const cur = f.id ? existing.find((x) => x.id === f.id) : undefined;
      if (cur) {
        const next = { ...cur, ...data };
        if (canonical(next) !== canonical(cur)) await db.variantFoods.put(VariantFoodSchema.parse({ ...next, updatedAt: at }));
      } else await db.variantFoods.add(VariantFoodSchema.parse({ ...newRecord(), createdAt: at, updatedAt: at, variantId: variant.id, ...data }));
    }
    for (const other of await db.dietVariants.bulkGet(alsoGramsFor))
      if (other && !other.deletedAt && other.petId === petId && other.id !== variant.id && other.gramsPerDay !== input.gramsPerDay)
        await db.dietVariants.put({ ...other, gramsPerDay: input.gramsPerDay, updatedAt: at });
    return variant.id;
  });
}

/** Deletes a variant that was never recorded in the calendar (false otherwise: deactivate it instead). */
export async function deleteVariant(id: string): Promise<boolean> {
  return db.transaction('rw', db.dietVariants, db.variantFoods, db.dietSegments, async () => {
    if ((await db.dietSegments.toArray()).some((s) => !s.deletedAt && s.variantId === id)) return false;
    const at = now();
    const cur = await db.dietVariants.get(id);
    if (cur && !cur.deletedAt) await db.dietVariants.put({ ...cur, deletedAt: at, updatedAt: at });
    const foods = (await db.variantFoods.where('variantId').equals(id).toArray()).filter((f) => !f.deletedAt);
    await db.variantFoods.bulkPut(foods.map((f) => ({ ...f, deletedAt: at, updatedAt: at })));
    return true;
  });
}

export type DietChangeInput = Pick<DietSegment, 'fromDate' | 'fromMeal' | 'toDate' | 'toMeal' | 'variantId' | 'change' | 'note'>;

/** Records what the pet eats from a meal on; a change that starts at the same meal replaces the one there. */
export async function addDietChange(petId: string, input: DietChangeInput) {
  input = plain(input);
  await db.transaction('rw', db.dietSegments, async () => {
    const at = now();
    const same = (await db.dietSegments.where('[petId+fromDate]').equals([petId, input.fromDate]).toArray()).filter(
      (s) => !s.deletedAt && s.fromMeal === input.fromMeal,
    );
    await db.dietSegments.bulkPut(same.map((s) => ({ ...s, deletedAt: at, updatedAt: at })));
    await db.dietSegments.add(DietSegmentSchema.parse({ ...newRecord(), createdAt: at, updatedAt: at, petId, ...input, note: input.note.trim() }));
  });
}

export async function deleteDietChange(id: string) {
  const cur = await db.dietSegments.get(id);
  if (cur && !cur.deletedAt) await db.dietSegments.put(touch({ ...cur, deletedAt: now() }));
}

export type SupplementInput = Pick<Supplement, 'product' | 'unit' | 'unitsPerPackage' | 'packagePrice'>;

const openDosage = async (supplementId: string) =>
  (await db.supplementDosages.where('supplementId').equals(supplementId).toArray())
    .filter((d) => !d.deletedAt)
    .sort((a, b) => b.fromDate.localeCompare(a.fromDate))[0] ?? null;

/**
 * Creates a supplement with its dosage from `fromDate` (id null), or saves its edits: when the takes
 * change, the current dosage closes the day before `fromDate` and a new one starts (see changeDosage).
 */
export async function saveSupplement(petId: string, input: SupplementInput, takes: SupplementTake[], fromDate: string, note: string, id: string | null): Promise<string> {
  [input, takes] = plain([input, takes]);
  return db.transaction('rw', db.supplements, db.supplementDosages, async () => {
    const at = now();
    const fields = { product: input.product.trim(), unit: input.unit.trim(), unitsPerPackage: input.unitsPerPackage, packagePrice: input.packagePrice };
    if (!id) {
      const s = SupplementSchema.parse({ ...newRecord(), createdAt: at, updatedAt: at, petId, ...fields, active: true });
      await db.supplements.add(s);
      await db.supplementDosages.add(DosageSchema.parse({ ...newRecord(), createdAt: at, updatedAt: at, supplementId: s.id, fromDate, toDate: null, takes, note: note.trim() }));
      return s.id;
    }
    const cur = await db.supplements.get(id);
    if (!cur || cur.deletedAt) throw new Error('supplement not found');
    const next = { ...cur, ...fields };
    if (canonical(next) !== canonical(cur)) await db.supplements.put(SupplementSchema.parse({ ...next, updatedAt: at }));
    const current = await openDosage(id);
    if (cur.active && (!current || current.toDate !== null || !sameTakes(current.takes, takes) || current.note !== note.trim())) {
      const { closed, created } = changeDosage(current && current.toDate === null ? current : null, { supplementId: id, fromDate, takes, note: note.trim() }, at);
      if (closed) await db.supplementDosages.put(DosageSchema.parse(closed));
      await db.supplementDosages.put(DosageSchema.parse(created));
    }
    return id;
  });
}

/** Deactivating closes the current dosage today; reactivating opens a new one today with the last takes. */
export async function setSupplementActive(id: string, active: boolean) {
  await db.transaction('rw', db.supplements, db.supplementDosages, async () => {
    const cur = await db.supplements.get(id);
    if (!cur || cur.deletedAt || cur.active === active) return;
    const at = now();
    const day = today();
    await db.supplements.put({ ...cur, active, updatedAt: at });
    const last = await openDosage(id);
    if (!active && last && last.toDate === null) {
      // One that had not started yet is simply dropped.
      if (last.fromDate > day) await db.supplementDosages.put({ ...last, deletedAt: at, updatedAt: at });
      else await db.supplementDosages.put({ ...last, toDate: day, updatedAt: at });
    }
    if (active && last) {
      const from = last.toDate !== null && last.toDate >= day ? addDays(last.toDate, 1) : day;
      await db.supplementDosages.add(DosageSchema.parse({ ...newRecord(), createdAt: at, updatedAt: at, supplementId: id, fromDate: from, toDate: null, takes: last.takes, note: last.note }));
    }
  });
}

/** Deletes a supplement and its dosages. */
export async function deleteSupplement(id: string) {
  await db.transaction('rw', db.supplements, db.supplementDosages, async () => {
    const at = now();
    const cur = await db.supplements.get(id);
    if (cur && !cur.deletedAt) await db.supplements.put({ ...cur, deletedAt: at, updatedAt: at });
    const ds = (await db.supplementDosages.where('supplementId').equals(id).toArray()).filter((d) => !d.deletedAt);
    await db.supplementDosages.bulkPut(ds.map((d) => ({ ...d, deletedAt: at, updatedAt: at })));
  });
}

/** A variant of a pet with its live foods (largest share first), or null. */
export async function getVariant(id: string, petId: string) {
  const v = await db.dietVariants.get(id);
  if (!v || v.deletedAt || v.petId !== petId) return null;
  const foods = (await db.variantFoods.where('variantId').equals(id).toArray()).filter((f) => !f.deletedAt).sort((a, b) => b.percent - a.percent || a.createdAt.localeCompare(b.createdAt));
  return { variant: v, foods };
}

/** A supplement of a pet with its live dosages (latest first), or null. */
export async function getSupplement(id: string, petId: string) {
  const s = await db.supplements.get(id);
  if (!s || s.deletedAt || s.petId !== petId) return null;
  const dosages = (await db.supplementDosages.where('supplementId').equals(id).toArray()).filter((d) => !d.deletedAt).sort((a, b) => b.fromDate.localeCompare(a.fromDate));
  return { supplement: s, dosages };
}
