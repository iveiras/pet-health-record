/**
 * PET HEALTH RECORD · Data schema (SCHEMA_VERSION below)
 * Dependencies: dexie (>=4), zod (v4)
 *
 * Schema versions (files and databases of every earlier version keep importing; see MIGRATIONS)
 *  - 1 (8 Dec 2026): first release.
 *  - 2 (11 Dec 2026): reminder schedules (interval or fixed dates), start and end dates, time of
 *    day, and the user's own reminder types (table reminderTypes).
 *  - 3 (12 Dec 2026): the Treatment reminder type, doses several times a day (schedule 'hourly',
 *    reminders.nextTime, completions.scheduledTime).
 *
 *
 * Conventions
 *  - Every record: id (UUID), createdAt, updatedAt (UTC, toISOString()),
 *    deletedAt (null | timestamp → soft delete, required to merge between phones).
 *  - Dates without time: 'YYYY-MM-DD'. Amounts in integer euro cents.
 *    Main food in grams; supplements in any unit.
 *  - Derived values (costs, body-mark status, ongoing treatments, out-of-range results,
 *    latest date of a variant…) are computed when displayed, never stored.
 *  - All identifiers and stored values are in English. The interface is translated
 *    (Spanish by default, English); data never stores translated text.
 *  - TypeScript types are inferred from the Zod schemas (single source of truth).
 *
 * Scope (app releases, not schema versions)
 *  - First release: pets, weight, reminders, medical history, diet, health logs (incl. lumps
 *    and wounds), pet sitting, export / import / merge, languages.
 *  - Later (already in the schema to avoid migrations): costs and insurance, lab tests.
 */
import Dexie, { type Table } from 'dexie';
import { z } from 'zod';

export const APP_ID = 'pet-health-record';
export const SCHEMA_VERSION = 3;

/* ───────────────────────── Primitives ───────────────────────── */
const uuid = z.string().uuid();
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((s) => !Number.isNaN(Date.parse(s)), 'Invalid date');
const timestamp = z.string().datetime();
const cents = z.number().int().nonnegative();
const percent = z.number().min(0).max(100);
const text = z.string().default('');
const base = { id: uuid, createdAt: timestamp, updatedAt: timestamp, deletedAt: timestamp.nullable() };

/* ───────────────────────── Pets and weight ───────────────────────── */
export const Pet = z
  .object({
    ...base,
    name: z.string().min(1),
    species: z.enum(['cat', 'dog']),
    breed: text,
    sex: z.enum(['male', 'female']),
    neutered: z.boolean(),
    birthDate: date.nullable(),
    microchip: z.string().nullable(),
    allergies: text,
    chronicMedication: text, // no longer edited: the profile shows Treatment reminders instead (kept so old data survives)
    theme: z.string().min(1), // palette id from themes.ts (PALETTE_ORDER), e.g. 'dog1' or 'teal'
    mealsPerDay: z.number().int().min(1).max(6), // used by the diet calendar
    order: z.number().int(),
    archived: z.boolean(),
  })
  .strict();

export const WeightEntry = z
  .object({ ...base, petId: uuid, date, kg: z.number().positive(), note: text })
  .strict();

/* ───────────────────────── Reminders ─────────────────────────
 * Schedules:
 * - once: a single date;
 * - interval: every N days/weeks/months/years counted from when it is DONE: being N days
 *   late (or early) shifts the whole series by N days;
 * - weekly / monthly / yearly: fixed dates (some weekdays, a day of the month, a day of the
 *   year) that never move: a missed date stays pending and does not delay the next one.
 * A series starts on `startDate` and, with an `endDate`, has no dates after it.
 */
export const REMINDER_TYPES = ['vaccine', 'antiparasitic', 'treatment', 'food', 'fecal_test', 'checkup', 'lab_test', 'other'] as const;
export const INTERVAL_UNITS = ['days', 'weeks', 'months', 'years'] as const;

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/); // HH:MM, 24-hour clock
/** Doses can be every 1, 2, 3, 4, 6, 8, 12 or 24 hours: the same clock times every day. */
export const DOSE_HOURS = [24, 12, 8, 6, 4, 3, 2, 1] as const;

export const Schedule = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('once') }).strict(),
  z.object({ kind: z.literal('interval'), every: z.number().int().min(1).max(999), unit: z.enum(INTERVAL_UNITS) }).strict(),
  // ISO weekdays: 1 = Monday … 7 = Sunday
  z.object({ kind: z.literal('weekly'), days: z.array(z.number().int().min(1).max(7)).min(1).max(7) }).strict(),
  // A day missing in a month (e.g. the 31st) falls on that month's last day.
  z.object({ kind: z.literal('monthly'), day: z.number().int().min(1).max(31) }).strict(),
  z.object({ kind: z.literal('yearly'), month: z.number().int().min(1).max(12), day: z.number().int().min(1).max(31) }).strict(),
  // Doses every N hours from the series' `time` (first dose): fixed clock times, every day.
  z.object({ kind: z.literal('hourly'), every: z.number().int().refine((n) => (DOSE_HOURS as readonly number[]).includes(n)) }).strict(),
]);

/** The user's own reminder types ("Collar", "Medicación"…): kept, offered again and renamable. */
export const UserReminderType = z.object({ ...base, name: z.string().min(1) }).strict();

export const Reminder = z
  .object({
    ...base,
    petId: uuid,
    groupId: uuid.nullable(), // links the records created together for several pets
    type: z.enum(REMINDER_TYPES),
    customTypeId: uuid.nullable(), // the user's own type (reminderTypes) when type = 'other'
    name: z.string().min(1), // e.g. "Rabies vaccine", "Kibble Z (12 kg bag)"
    notes: text,
    schedule: Schedule,
    startDate: date,
    endDate: date.nullable(), // null = no end
    time: hhmm.nullable(), // HH:MM, or null for all day; for doses, the first dose
    nextDate: date, // the next pending date (state, per pet)
    nextTime: hhmm.nullable().default(null), // doses: the time of the next pending dose (schema 3)
    active: z.boolean(), // false once the series has no more dates
  })
  .strict();

export const Completion = z
  .object({
    ...base,
    reminderId: uuid,
    date, // day it was done (or the skip was decided)
    scheduledDate: date,
    note: text,
    // A skipped repetition: nothing was done and the series keeps its rhythm. Added in phase 2;
    // older records have no field and read as false.
    skipped: z.boolean().default(false),
    scheduledTime: hhmm.nullable().default(null), // doses: the time of the dose (schema 3)
  })
  .strict();

/* ───────────────────────── Medical history ─────────────────────────
 * A multi-day treatment is an entry with `endDate` and `dosage`.
 * "Ongoing" = date <= today <= endDate (derived).
 */
export const HistoryEntry = z
  .object({
    ...base,
    petId: uuid,
    date, // milestone date or treatment start
    endDate: date.nullable(),
    type: z.enum(['consultation', 'diagnosis', 'treatment', 'vaccine', 'test', 'surgery', 'other']),
    title: z.string().min(1),
    dosage: text, // e.g. "250 mg every 12 h"
    description: text,
    clinic: text,
    relevant: z.boolean(), // included in the short summary
  })
  .strict();

/* ───────────────────────── Diet ─────────────────────────
 * Variant = a mix of foods with its grams per meal (active or inactive).
 * What each meal was is defined by SEGMENTS: "from day D, meal M, variant V,
 * for N meals (or until a later change)". A more recent segment overlays older ones;
 * when an N-meal segment ends, the previous one applies again.
 */
export const DietVariant = z
  .object({
    ...base,
    petId: uuid,
    name: z.string().min(1),
    gramsPerMeal: z.number().positive(),
    active: z.boolean(),
  })
  .strict();

export const VariantFood = z
  .object({
    ...base,
    variantId: uuid,
    product: z.string().min(1),
    percent, // the foods of a variant add up to 100
    packagePrice: cents,
    packageSizeG: z.number().positive(),
  })
  .strict();

export const DIET_CHANGES = ['other_food', 'smaller_amount', 'split_in_3', 'easy_digest'] as const;

export const DietSegment = z
  .object({
    ...base,
    petId: uuid,
    fromDate: date,
    fromMeal: z.number().int().min(1), // 1 = first meal of the day
    meals: z.number().int().positive().nullable(), // null = until the next change
    variantId: uuid.nullable(), // null only when change = 'other_food'
    change: z.enum(DIET_CHANGES).nullable(),
    note: text,
  })
  .strict();

/**
 * Supplement = a product (like a variant: active or inactive).
 * Dosages = periods with their dose; a supplement's history is its list of dosages.
 * Changing the dosage closes the current one (toDate = previous day) and opens a new one.
 */
export const Supplement = z
  .object({
    ...base,
    petId: uuid,
    product: z.string().min(1),
    unit: z.string().min(1), // capsule, tablet, ml, sachet…
    unitsPerPackage: z.number().positive(), // same unit as the dose
    packagePrice: cents,
    active: z.boolean(),
  })
  .strict();

export const SupplementDosage = z
  .object({
    ...base,
    supplementId: uuid,
    fromDate: date,
    toDate: date.nullable(), // null = current
    dose: z.number().positive(),
    timesPerDay: z.number().positive(),
    note: text,
  })
  .strict();

/* ───────────────────────── Health logs ─────────────────────────
 * Digestive, respiratory and other: events with date and note.
 * Lumps and wounds: "body marks" with a location and a log of notes.
 */
export const HealthLog = z
  .object({
    ...base,
    petId: uuid,
    type: z.enum(['digestive', 'respiratory', 'other']),
    startDate: date,
    endDate: date.nullable(),
    note: text,
  })
  .strict();

export const HealthLogEvent = z
  .object({
    ...base,
    healthLogId: uuid,
    date,
    time: z.string().regex(/^\d{2}:\d{2}$/).nullable(),
    subtype: z.string().min(1), // vomiting, diarrhoea, cough…
    note: text,
  })
  .strict();

export const VIEWS = ['left', 'right', 'top', 'bottom'] as const;
export const WOUND_SUBTYPES = ['cut', 'scratch', 'bite', 'abrasion', 'burn', 'surgical', 'allergic_reaction', 'self_inflicted', 'other'] as const;
export const MARK_STATUSES = {
  lump: ['observation', 'study', 'removed'],
  wound: ['open', 'healing', 'closed'],
} as const;
export const INITIAL_MARK_STATUS = { lump: 'observation', wound: 'open' } as const;

export const BodyMark = z
  .object({
    ...base,
    petId: uuid,
    kind: z.enum(['lump', 'wound']), // editable: decides which list it appears in
    subtype: z.enum(WOUND_SUBTYPES).nullable(), // wounds only
    template: z.string().min(1), // silhouette used, e.g. 'dog-v1' | 'cat-v1'
    view: z.enum(VIEWS),
    x: z.number().min(0).max(1), // coordinates relative to the silhouette
    y: z.number().min(0).max(1),
    detectedDate: date,
    initialSizeMm: z.number().positive().nullable(),
    description: text, // for wounds: cause or context
    treatment: text,
  })
  .strict();

export const BodyMarkNote = z
  .object({
    ...base,
    bodyMarkId: uuid,
    date,
    text: z.string().min(1), // what was done and how it looks
    status: z.enum([...MARK_STATUSES.lump, ...MARK_STATUSES.wound]), // must match its kind (see consistency)
  })
  .strict();

/* ───────────────────────── Pet photos ─────────────────────────
 * Uploaded from "Edit profile": square crop, 512 px, WebP (or JPEG if the browser
 * cannot encode WebP), quality ~0.8 ⇒ 30–80 KB. Stored as base64 so it travels as-is
 * in the export file. One live photo per pet (changing it updates the same record;
 * removing it soft-deletes it).
 */
export const Photo = z
  .object({
    ...base,
    petId: uuid,
    mime: z.enum(['image/webp', 'image/jpeg']),
    data: z.string().min(1).max(400_000), // base64 without the data: prefix
    size: z.number().int().positive(), // pixels (square)
  })
  .strict();

/* ───────────────────────── Pet sitting ───────────────────────── */
export const Sitting = z
  .object({
    ...base,
    petIds: z.array(uuid).min(1),
    mode: z.enum(['at_home', 'away', 'with_us']),
    sitterName: z.string().min(1),
    sitterContact: text,
    startDate: date,
    endDate: date,
    instructions: text, // instructions for the sitter
    observations: text, // what happened during the stay
  })
  .strict();

/* ───────────────────────── Insurance and expenses (v2) ───────────────────────── */
export const Policy = z
  .object({
    ...base,
    petId: uuid,
    insurer: z.string().min(1),
    startDate: date,
    status: z.enum(['active', 'cancelled']),
  })
  .strict();

export const PolicyPeriod = z
  .object({ ...base, policyId: uuid, startDate: date, endDate: date, annualCost: cents })
  .strict();

export const Expense = z
  .object({
    ...base,
    petId: uuid,
    date,
    category: z.enum(['consultation', 'vaccines', 'tests', 'surgery', 'medication', 'emergency', 'other']),
    description: z.string().min(1),
    amount: cents,
    clinic: text,
    coverage: z.enum(['covered', 'not_covered', 'pending']),
    reimbursed: cents.nullable(), // < amount ⇒ "partly covered"
    notCoveredReason: text,
  })
  .strict();

/* ───────────────────────── Lab tests (v2) ───────────────────────── */
export const Lab = z.object({ ...base, name: z.string().min(1) }).strict();

export const LabParameter = z
  .object({
    ...base,
    name: z.string().min(1),
    group: z.enum(['biochemistry', 'hematology', 'urine', 'hormones', 'other']),
    baseUnit: z.string().min(1),
    aliases: z.array(z.string()),
    conversions: z.array(z.object({ unit: z.string(), factor: z.number().positive() })), // base = value × factor
  })
  .strict();

export const LabTest = z
  .object({ ...base, petId: uuid, date, labId: uuid, note: text })
  .strict();

export const LabResult = z
  .object({
    ...base,
    labTestId: uuid,
    parameterId: uuid.nullable(), // null = not mapped to the catalogue
    originalName: z.string().min(1),
    value: z.number(),
    unit: z.string(),
    rangeMin: z.number().nullable(), // the lab's range in THAT test
    rangeMax: z.number().nullable(),
    note: text,
  })
  .strict();

/* ───────────────────────── Table registry and types ───────────────────────── */
export const SCHEMAS = {
  pets: Pet,
  weights: WeightEntry,
  reminderTypes: UserReminderType,
  reminders: Reminder,
  completions: Completion,
  history: HistoryEntry,
  dietVariants: DietVariant,
  variantFoods: VariantFood,
  dietSegments: DietSegment,
  supplements: Supplement,
  supplementDosages: SupplementDosage,
  photos: Photo,
  healthLogs: HealthLog,
  healthLogEvents: HealthLogEvent,
  bodyMarks: BodyMark,
  bodyMarkNotes: BodyMarkNote,
  sittings: Sitting,
  policies: Policy,
  policyPeriods: PolicyPeriod,
  expenses: Expense,
  labs: Lab,
  labParameters: LabParameter,
  labTests: LabTest,
  labResults: LabResult,
} as const;
export type TableName = keyof typeof SCHEMAS;

export type Pet = z.infer<typeof Pet>;
export type WeightEntry = z.infer<typeof WeightEntry>;
export type Reminder = z.infer<typeof Reminder>;
export type UserReminderType = z.infer<typeof UserReminderType>;
export type Schedule = z.infer<typeof Schedule>;
export type HourlySchedule = Extract<Schedule, { kind: 'hourly' }>;
export type FixedSchedule = Extract<Schedule, { kind: 'weekly' | 'monthly' | 'yearly' | 'hourly' }>;
export type Completion = z.infer<typeof Completion>;
export type HistoryEntry = z.infer<typeof HistoryEntry>;
export type DietVariant = z.infer<typeof DietVariant>;
export type VariantFood = z.infer<typeof VariantFood>;
export type DietSegment = z.infer<typeof DietSegment>;
export type Supplement = z.infer<typeof Supplement>;
export type SupplementDosage = z.infer<typeof SupplementDosage>;
export type Photo = z.infer<typeof Photo>;
export type HealthLog = z.infer<typeof HealthLog>;
export type HealthLogEvent = z.infer<typeof HealthLogEvent>;
export type BodyMark = z.infer<typeof BodyMark>;
export type BodyMarkNote = z.infer<typeof BodyMarkNote>;
export type Sitting = z.infer<typeof Sitting>;
export type Policy = z.infer<typeof Policy>;
export type PolicyPeriod = z.infer<typeof PolicyPeriod>;
export type Expense = z.infer<typeof Expense>;
export type Lab = z.infer<typeof Lab>;
export type LabParameter = z.infer<typeof LabParameter>;
export type LabTest = z.infer<typeof LabTest>;
export type LabResult = z.infer<typeof LabResult>;

/* ───────────────────────── Database (Dexie) ───────────────────────── */
type DbTables = { [K in TableName]: Table<z.infer<(typeof SCHEMAS)[K]>, string> };

export const db = new Dexie('pet-health-record') as Dexie &
  DbTables & { meta: Table<{ key: string; value: unknown }, string> };

db.version(1).stores({
  pets: 'id, order, updatedAt',
  weights: 'id, [petId+date], updatedAt',
  reminders: 'id, petId, groupId, nextDate, type, updatedAt',
  completions: 'id, reminderId, date, updatedAt',
  history: 'id, [petId+date], type, updatedAt',
  dietVariants: 'id, petId, updatedAt',
  variantFoods: 'id, variantId, updatedAt',
  dietSegments: 'id, [petId+fromDate], updatedAt',
  supplements: 'id, petId, updatedAt',
  supplementDosages: 'id, supplementId, fromDate, updatedAt',
  photos: 'id, petId, updatedAt',
  healthLogs: 'id, petId, type, updatedAt',
  healthLogEvents: 'id, healthLogId, date, updatedAt',
  bodyMarks: 'id, petId, kind, updatedAt',
  bodyMarkNotes: 'id, bodyMarkId, date, updatedAt',
  sittings: 'id, *petIds, startDate, updatedAt',
  policies: 'id, petId, updatedAt',
  policyPeriods: 'id, policyId, updatedAt',
  expenses: 'id, [petId+date], updatedAt',
  labs: 'id, updatedAt',
  labParameters: 'id, group, *aliases, updatedAt',
  labTests: 'id, [petId+date], updatedAt',
  labResults: 'id, labTestId, parameterId, updatedAt',
  meta: 'key', // deviceId, lastSync, lastExport, language, appearance (not exported)
});

// Schema 2: the user's own reminder types and the new reminder schedules (see MIGRATIONS[1]).
db.version(2)
  .stores({ reminderTypes: 'id, updatedAt' })
  .upgrade(async (tx) => {
    const reminders = await tx.table('reminders').toArray();
    const completions = await tx.table('completions').toArray();
    const out = MIGRATIONS[1]({ schemaVersion: 1, tables: { reminders, completions } }).tables;
    await tx.table('reminders').bulkPut(out.reminders);
    await tx.table('reminderTypes').bulkPut(out.reminderTypes);
  });

// Schema 3: the Treatment type and doses several times a day (see MIGRATIONS[2]).
db.version(3)
  .stores({})
  .upgrade(async (tx) => {
    const tables = {
      reminders: await tx.table('reminders').toArray(),
      completions: await tx.table('completions').toArray(),
      reminderTypes: await tx.table('reminderTypes').toArray(),
    };
    const out = MIGRATIONS[2]({ schemaVersion: 2, tables }).tables;
    await tx.table('reminders').bulkPut(out.reminders);
    await tx.table('completions').bulkPut(out.completions);
    await tx.table('reminderTypes').bulkPut(out.reminderTypes);
  });

/* ───────────────────────── Interface language ─────────────────────────
 * A per-PHONE preference (each person can use their own language): stored in `meta`,
 * which is neither exported nor merged. Data stores codes (enums), never translated
 * text, so a file is identical in any language.
 */
export const LANGUAGES = ['es', 'en'] as const;
export type Language = (typeof LANGUAGES)[number];
export const DEFAULT_LANGUAGE: Language = 'es';
export const LOCALE: Record<Language, string> = { es: 'es-ES', en: 'en-GB' }; // day/month dates, euros

export async function readLanguage(): Promise<Language> {
  const m = await db.meta.get('language');
  return (LANGUAGES as readonly string[]).includes(m?.value as string) ? (m!.value as Language) : DEFAULT_LANGUAGE;
}
export const saveLanguage = (l: Language) => db.meta.put({ key: 'language', value: l });

/* ───────────────────────── Appearance ─────────────────────────
 * Light, dark or follow the system. Per-phone preference like the language:
 * stored in `meta`, neither exported nor merged.
 */
export const APPEARANCES = ['system', 'light', 'dark'] as const;
export type Appearance = (typeof APPEARANCES)[number];
export const DEFAULT_APPEARANCE: Appearance = 'system';

export async function readAppearance(): Promise<Appearance> {
  const m = await db.meta.get('appearance');
  return (APPEARANCES as readonly string[]).includes(m?.value as string) ? (m!.value as Appearance) : DEFAULT_APPEARANCE;
}
export const saveAppearance = (a: Appearance) => db.meta.put({ key: 'appearance', value: a });

export const now = () => new Date().toISOString();
export const newRecord = () => ({
  id: crypto.randomUUID(),
  createdAt: now(),
  updatedAt: now(),
  deletedAt: null as string | null,
});
/** Marks a record as modified. To delete: touch({ ...r, deletedAt: now() }). */
export const touch = <T extends { updatedAt: string }>(r: T): T => ({ ...r, updatedAt: now() });

/* ───────────────────────── Default pets ─────────────────────────
 * Created on the very first run only, with FIXED ids: if both phones start from them,
 * merging never duplicates them. Afterwards pets belong to the user (add, edit, archive,
 * delete). Default names are data (Spanish) and can be renamed.
 */
export const PREDEFINED_PETS = [
  { id: '7f1dbafd-5faa-4605-a8a1-4a28a001fc70', name: 'Gato 1', species: 'cat', theme: 'cat1', order: 0 },
  { id: 'a2587bab-dfae-4735-a9ab-fd3b88bcc247', name: 'Gato 2', species: 'cat', theme: 'cat2', order: 1 },
  { id: '9a639587-fad4-4413-8c2d-7bbc8b058237', name: 'Gato 3', species: 'cat', theme: 'cat3', order: 2 },
  { id: '549d108f-74d8-44f6-a776-fb10b68a3ec5', name: 'Perro 1', species: 'dog', theme: 'dog1', order: 3 },
  { id: '3c874cdd-4613-4180-a27d-8951d747dc60', name: 'Perro 2', species: 'dog', theme: 'dog2', order: 4 },
] as const;

/** Creates the missing pets. Fixed old timestamp so any real edit wins when merging. */
export function seedPets(existing: Pick<Pet, 'id'>[]): Pet[] {
  const have = new Set(existing.map((p) => p.id));
  const t0 = '2000-01-01T00:00:00.000Z';
  return PREDEFINED_PETS.filter((p) => !have.has(p.id)).map((p) => ({
    ...p,
    createdAt: t0,
    updatedAt: t0,
    deletedAt: null,
    breed: '',
    sex: 'male',
    neutered: false,
    birthDate: null,
    microchip: null,
    allergies: '',
    chronicMedication: '',
    mealsPerDay: 2,
    archived: false,
  }));
}

/* ───────────────────────── Dates ───────────────────────── */
const toDate = (d: string) => new Date(d + 'T00:00:00Z');
const toIso = (d: Date) => d.toISOString().slice(0, 10);
export const today = () => {
  const n = new Date();
  return toIso(new Date(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate())));
};
export function addDays(d: string, n: number): string {
  const x = toDate(d);
  x.setUTCDate(x.getUTCDate() + n);
  return toIso(x);
}
export function daysBetween(a: string, b: string): number {
  return Math.round((toDate(b).getTime() - toDate(a).getTime()) / 86_400_000);
}
export function addInterval(d: string, every: number, unit: 'days' | 'weeks' | 'months' | 'years'): string {
  if (unit === 'days') return addDays(d, every);
  if (unit === 'weeks') return addDays(d, every * 7);
  const x = toDate(d);
  const day = x.getUTCDate();
  x.setUTCDate(1);
  x.setUTCMonth(x.getUTCMonth() + (unit === 'months' ? every : every * 12));
  const last = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).getUTCDate();
  x.setUTCDate(Math.min(day, last)); // 31 Jan + 1 month = 28/29 Feb
  return toIso(x);
}

/* ───────────────────────── Rules: reminders ───────────────────────── */
/** Completes a reminder: returns the completion and the updated reminder. */
export function completeReminder(r: Reminder, actualDate: string, note = '') {
  const completion: Completion = { ...newRecord(), reminderId: r.id, date: actualDate, scheduledDate: r.nextDate, note, skipped: false, scheduledTime: null };
  const next = nextSlotAfter(r, r.nextDate, actualDate);
  const updated: Reminder = next ? touch({ ...r, nextDate: next }) : touch({ ...r, active: false });
  return { completion, updated, delayDays: daysBetween(r.nextDate, actualDate) };
}

/* ─── Schedules ─── */
const isoWeekday = (d: string) => ((toDate(d).getUTCDay() + 6) % 7) + 1; // 1 = Monday
const lastDayOf = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m: 1-12
const ymd = (y: number, m: number, d: number) => toIso(new Date(Date.UTC(y, m - 1, Math.min(d, lastDayOf(y, m)))));
/** Dates (or doses) that never move: weekdays, day of the month, day of the year, doses every N hours. */
export const isFixed = (s: Schedule): s is FixedSchedule => s.kind === 'weekly' || s.kind === 'monthly' || s.kind === 'yearly' || s.kind === 'hourly';
export const isHourly = (s: Schedule): s is HourlySchedule => s.kind === 'hourly';

/*
 * A "slot" is when a series is due: a date (YYYY-MM-DD), or for doses a date and time
 * (YYYY-MM-DDTHH:MM). Slots of one series compare as text.
 */
export const slotKey = (date: string, time: string | null) => (time ? `${date}T${time}` : date);
export const slotOf = (r: { nextDate: string; nextTime?: string | null }) => slotKey(r.nextDate, r.nextTime ?? null);
export const slotParts = (k: string): [string, string | null] => [k.slice(0, 10), k.length > 10 ? k.slice(11, 16) : null];
const pad2 = (n: number) => String(n).padStart(2, '0');
/** The phone's current date and time as a slot. */
export const nowSlot = () => {
  const n = new Date();
  return slotKey(today(), `${pad2(n.getHours())}:${pad2(n.getMinutes())}`);
};

/** Clock times of the doses of a day, from the first dose every `every` hours, earliest first. */
export function doseTimes(every: number, first: string): string[] {
  const [h, m] = first.split(':').map(Number);
  return Array.from({ length: Math.max(1, Math.round(24 / every)) }, (_, i) => (h * 60 + m + i * every * 60) % 1440)
    .sort((a, b) => a - b)
    .map((x) => `${pad2(Math.floor(x / 60))}:${pad2(x % 60)}`);
}

/** Fixed schedules: the first slot on or after `from` (a date, or a date and time for doses). */
export function firstSlotOnOrAfter(s: FixedSchedule, time: string | null, from: string): string {
  const [d, t] = slotParts(from);
  if (s.kind !== 'hourly') return firstOnOrAfter(s, d);
  const times = doseTimes(s.every, time ?? '00:00');
  const same = times.find((x) => !t || x >= t);
  return same ? slotKey(d, same) : slotKey(addDays(d, 1), times[0]);
}

/** Fixed schedules: the first date on or after `from` (any day has doses). */
export function firstOnOrAfter(s: FixedSchedule, from: string): string {
  if (s.kind === 'hourly') return from;
  if (s.kind === 'weekly') {
    for (let i = 0; i < 7; i++) {
      const d = addDays(from, i);
      if (s.days.includes(isoWeekday(d))) return d;
    }
    throw new Error('weekly schedule without days');
  }
  const [y, m] = from.split('-').map(Number);
  if (s.kind === 'monthly') {
    const here = ymd(y, m, s.day);
    return here >= from ? here : ymd(m === 12 ? y + 1 : y, (m % 12) + 1, s.day);
  }
  const here = ymd(y, s.month, s.day);
  return here >= from ? here : ymd(y + 1, s.month, s.day);
}

/** First slot of a new series (or of one whose start changes before it has been done); doses start at the first dose. */
export const firstSlot = (s: Schedule, time: string | null, start: string) =>
  isHourly(s) ? slotKey(start, time ?? '00:00') : isFixed(s) ? firstOnOrAfter(s, start) : start;

/**
 * The slot after `scheduled` once it is done on `actual` (or skipped): null when the series ends.
 * Interval series count from the actual date when done, from the scheduled one when skipped;
 * fixed ones (dates and doses) never move.
 */
export function nextSlotAfter(r: Pick<Reminder, 'schedule' | 'endDate' | 'time'>, scheduled: string, actual: string | null): string | null {
  const s = r.schedule;
  const [d, t] = slotParts(scheduled);
  let next: string | null;
  if (s.kind === 'once') next = null;
  else if (s.kind === 'interval') next = addInterval(actual ?? d, s.every, s.unit);
  else if (s.kind === 'hourly') {
    const times = doseTimes(s.every, r.time ?? '00:00');
    const later = times.find((x) => x > (t ?? ''));
    next = later ? slotKey(d, later) : slotKey(addDays(d, 1), times[0]);
  } else next = firstOnOrAfter(s, addDays(d, 1));
  return next && (!r.endDate || slotParts(next)[0] <= r.endDate) ? next : null;
}

/** Writes a slot into a reminder: its next date and, for doses, time. */
const atSlot = (r: Reminder, slot: string): Reminder => {
  const [nextDate, nextTime] = slotParts(slot);
  return { ...r, nextDate, nextTime };
};

/** Latest completed date per type (for the extended history summary). */
export function lastDatesByType(reminders: Reminder[], completions: Completion[], petId: string) {
  const byId = new Map(reminders.filter((r) => !r.deletedAt && r.petId === petId).map((r) => [r.id, r]));
  const res = new Map<string, string>(); // key: type (or custom type)
  for (const c of completions) {
    const r = !c.deletedAt && !c.skipped && byId.get(c.reminderId);
    if (!r) continue;
    const k = r.type === 'other' ? `other:${r.customTypeId}` : r.type;
    if (!res.has(k) || res.get(k)! < c.date) res.set(k, c.date);
  }
  return res;
}

export type ReminderType = (typeof REMINDER_TYPES)[number];
/** What the reminder form edits: shared by every pet of a group, except the next date. */
export type ReminderDef = Pick<Reminder, 'name' | 'type' | 'customTypeId' | 'notes' | 'schedule' | 'startDate' | 'endDate' | 'time' | 'nextDate'> & {
  nextTime?: string | null; // doses only
};

/**
 * A card of the reminders list: the active records of one group that share the same next date.
 * Pets of a group start together and split into several cards when completed on different days.
 */
export type ReminderCard = {
  key: string;
  groupKey: string;
  nextDate: string;
  nextTime: string | null; // doses: the time of the next dose
  records: Reminder[]; // one per pet, in the pets' order
  petIds: string[];
} & Pick<Reminder, 'name' | 'type' | 'customTypeId' | 'notes' | 'schedule' | 'startDate' | 'endDate' | 'time'>;

/** Filter key of a reminder's type: the built-in type, or `other:<id>` for the user's own types. */
export const reminderTypeKey = (r: Pick<Reminder, 'type' | 'customTypeId'>) => (r.type === 'other' ? `other:${r.customTypeId}` : r.type);

/** Cards of the active reminders of the given pets (deleted or archived pets are left out), by date and time. */
export function reminderCards(reminders: Reminder[], petOrder: string[]): ReminderCard[] {
  const rank = new Map(petOrder.map((id, i) => [id, i]));
  const cards = new Map<string, ReminderCard>();
  for (const r of reminders) {
    if (r.deletedAt || !r.active || !rank.has(r.petId)) continue;
    const groupKey = r.groupId ?? r.id;
    const key = `${groupKey}|${slotOf(r)}`;
    let c = cards.get(key);
    if (!c) {
      const { name, type, customTypeId, notes, schedule, startDate, endDate, time } = r;
      const nextTime = r.nextTime ?? null;
      c = { key, groupKey, nextDate: r.nextDate, nextTime, records: [], petIds: [], name, type, customTypeId, notes, schedule, startDate, endDate, time };
      cards.set(key, c);
    }
    c.records.push(r);
  }
  for (const c of cards.values()) {
    c.records.sort((a, b) => rank.get(a.petId)! - rank.get(b.petId)!);
    c.petIds = c.records.map((r) => r.petId);
  }
  return [...cards.values()].sort(
    (a, b) => a.nextDate.localeCompare(b.nextDate) || (dueTime(a) ?? '').localeCompare(dueTime(b) ?? '') || a.name.localeCompare(b.name),
  );
}

/** The time a card is due at: the next dose, or the series' time of day (null = all day). */
export const dueTime = (c: { nextTime?: string | null; time: string | null }) => c.nextTime ?? c.time;

/**
 * Days until the date (negative when overdue) and the list section it belongs to. With a time,
 * a reminder of today is overdue once that time has passed.
 */
export function dueInfo(nextDate: string, time: string | null = null, now = nowSlot()) {
  const [day, clock] = slotParts(now);
  const days = daysBetween(day, nextDate);
  const late = days < 0 || (days === 0 && !!time && !!clock && time < clock);
  return { days, bucket: late ? 'overdue' : days <= 7 ? 'week' : 'later' } as const;
}

/** The pet records to write when the form is saved (a new group when `card` is null). */
export function planReminderSave(def: ReminderDef, petIds: string[], card: ReminderCard | null, group: Reminder[], at = now()): Reminder[] {
  const schedule: Schedule = def.schedule.kind === 'weekly' ? { ...def.schedule, days: [...new Set(def.schedule.days)].sort((a, b) => a - b) } : def.schedule;
  const shared = {
    name: def.name.trim(),
    type: def.type,
    customTypeId: def.type === 'other' ? def.customTypeId : null,
    notes: def.notes.trim(),
    schedule,
    startDate: def.startDate,
    endDate: schedule.kind === 'once' ? null : def.endDate,
    time: def.time || null,
  };
  const nextTime = isHourly(schedule) ? (def.nextTime ?? shared.time) : null;
  const fresh = (petId: string, groupId: string): Reminder =>
    Reminder.parse({ ...newRecord(), createdAt: at, updatedAt: at, petId, groupId, ...shared, nextDate: def.nextDate, nextTime, active: true });
  if (!card) {
    const groupId = crypto.randomUUID();
    return petIds.map((p) => fresh(p, groupId));
  }
  const groupId = card.records[0].groupId ?? crypto.randomUUID();
  const out = new Map<string, Reminder>();
  const put = (r: Reminder, patch: Partial<Reminder>) => {
    const base = out.get(r.id) ?? r;
    const next = { ...base, ...patch };
    if (JSON.stringify(next) !== JSON.stringify(base) || out.has(r.id)) out.set(r.id, { ...next, updatedAt: at });
  };
  // What, how often, from when to when and at what time: the same for the whole group. When next: this card only.
  // The other cards keep their next date, moved onto the new fixed dates; one past the new end finishes.
  for (const r of group)
    if (!r.deletedAt && r.active) {
      const from = r.nextTime || !isHourly(schedule) ? slotOf(r) : slotKey(r.nextDate, shared.time);
      const [nextDate, time] = slotParts(isFixed(schedule) ? firstSlotOnOrAfter(schedule, shared.time, from) : r.nextDate);
      put(r, { ...shared, groupId, nextDate, nextTime: isHourly(schedule) ? time : null, active: !shared.endDate || nextDate <= shared.endDate });
    }
  const inCard = new Map(card.records.map((r) => [r.petId, r]));
  for (const petId of petIds) {
    const own = inCard.get(petId) ?? group.find((r) => !r.deletedAt && r.active && r.petId === petId);
    if (own) put(own, { ...shared, groupId, nextDate: def.nextDate, nextTime, active: true });
    else out.set(`new:${petId}`, fresh(petId, groupId));
  }
  for (const r of card.records) if (!petIds.includes(r.petId)) put(r, { deletedAt: at });
  return [...out.values()].map((r) => Reminder.parse(r));
}

/** Once and interval series: marks the chosen pets as done on the actual date (see completeReminder). */
export function completeCard(card: ReminderCard, petIds: string[], actualDate: string, note = '') {
  const done = card.records.filter((r) => petIds.includes(r.petId)).map((r) => completeReminder(r, actualDate, note.trim()));
  return {
    completions: done.map((d) => d.completion),
    reminders: done.map((d) => d.updated),
    delayDays: daysBetween(card.nextDate, actualDate),
    nextDate: nextSlotAfter(card, card.nextDate, actualDate),
  };
}

/**
 * Interval series: skips the next repetition of the chosen pets. Nothing is done, and the series
 * keeps its rhythm (next date = scheduled date + interval, whatever the day it is decided).
 */
export function skipCard(card: ReminderCard, petIds: string[], decidedOn = today(), note = '') {
  if (card.schedule.kind !== 'interval') throw new Error('only interval series are skipped this way');
  const next = nextSlotAfter(card, card.nextDate, null);
  const recs = card.records.filter((r) => petIds.includes(r.petId));
  return {
    completions: recs.map(
      (r): Completion => ({ ...newRecord(), reminderId: r.id, date: decidedOn, scheduledDate: r.nextDate, note: note.trim(), skipped: true, scheduledTime: null }),
    ),
    reminders: recs.map((r) => touch(next ? { ...r, nextDate: next } : { ...r, active: false })),
    nextDate: next,
  };
}

/**
 * Fixed series: the slots still pending up to `now` (always at least the next one). Dates count
 * until their day; doses until their time. At most 100.
 */
export function pendingSlots(card: Pick<ReminderCard, 'schedule' | 'nextDate' | 'nextTime' | 'endDate' | 'time'>, now = nowSlot()): string[] {
  const out = [slotOf(card)];
  if (!isFixed(card.schedule)) return out;
  const limit = isHourly(card.schedule) ? now : slotParts(now)[0];
  for (let d = nextSlotAfter(card, out[0], null); d && d <= limit && out.length < 100; d = nextSlotAfter(card, d, null)) out.push(d);
  return out;
}

/**
 * Fixed series: marks the ticked slots (dates or doses) as done, or skipped. They never move:
 * pending slots before the last ticked one are recorded as skipped, later ones stay pending.
 */
export function completeFixed(card: ReminderCard, petIds: string[], ticked: string[], skip: boolean, note = '', now = nowSlot()) {
  if (!isFixed(card.schedule) || !ticked.length) throw new Error('fixed series and at least one date');
  const day = slotParts(now)[0];
  const last = [...ticked].sort().at(-1)!;
  const slots = pendingSlots(card, last > now ? last : now).filter((d) => d <= last);
  const next = nextSlotAfter(card, last, null);
  const completions: Completion[] = [];
  const reminders: Reminder[] = [];
  for (const r of card.records.filter((x) => petIds.includes(x.petId))) {
    for (const s of slots) {
      const [d, time] = slotParts(s);
      completions.push({
        ...newRecord(),
        reminderId: r.id,
        date: d <= day ? d : day,
        scheduledDate: d,
        scheduledTime: time,
        note: note.trim(),
        skipped: skip || !ticked.includes(s),
      });
    }
    reminders.push(touch(next ? atSlot(r, next) : { ...r, active: false }));
  }
  return { completions, reminders, nextDate: next, done: skip ? 0 : ticked.length, skipped: slots.length - (skip ? 0 : ticked.length) };
}

export type CompletionEntry = {
  date: string;
  scheduledDate: string;
  scheduledTime: string | null;
  skipped: boolean;
  petIds: string[];
  completionIds: string[];
  delayDays: number;
  undoable: boolean;
};

const completionSlot = (c: Pick<Completion, 'scheduledDate' | 'scheduledTime'>) => slotKey(c.scheduledDate, c.scheduledTime ?? null);

/** Past completions (and skips) of a card's group, one line per day, newest first. Only the latest of each pet can be undone. */
export function completionHistory(group: Reminder[], completions: Completion[]): CompletionEntry[] {
  const byId = new Map(group.map((r) => [r.id, r]));
  const mine = completions.filter((c) => !c.deletedAt && byId.has(c.reminderId));
  const latest = new Map<string, Completion>();
  for (const c of mine) {
    const l = latest.get(c.reminderId);
    const [cs, ls] = [completionSlot(c), l && completionSlot(l)];
    if (!l || cs > ls! || (cs === ls && c.createdAt > l.createdAt)) latest.set(c.reminderId, c);
  }
  const lines = new Map<string, CompletionEntry>();
  for (const c of mine) {
    const k = `${c.date}|${completionSlot(c)}|${c.skipped}`;
    const e = lines.get(k) ?? {
      date: c.date,
      scheduledDate: c.scheduledDate,
      scheduledTime: c.scheduledTime ?? null,
      skipped: c.skipped,
      petIds: [],
      completionIds: [],
      delayDays: daysBetween(c.scheduledDate, c.date),
      undoable: true,
    };
    e.petIds.push(byId.get(c.reminderId)!.petId);
    e.completionIds.push(c.id);
    const r = byId.get(c.reminderId)!;
    // Undoing puts the date back, so only the pet's latest completion of a live reminder qualifies.
    if (latest.get(c.reminderId)?.id !== c.id || r.deletedAt) e.undoable = false;
    lines.set(k, e);
  }
  return [...lines.values()].sort((a, b) => completionSlot(b).localeCompare(completionSlot(a)) || b.date.localeCompare(a.date));
}

/** Undoes a completion: it is deleted and the reminder goes back to its scheduled date (and dose), active again. */
export function undoCompletion(c: Completion, r: Reminder, at = now()) {
  return {
    completion: { ...c, deletedAt: at, updatedAt: at },
    reminder: { ...r, nextDate: c.scheduledDate, nextTime: c.scheduledTime ?? null, active: true, updatedAt: at },
  };
}

/**
 * Dates of a card between `from` and `to` (inclusive): the next one and the following ones.
 * Interval series are projections (they move when done late); fixed ones are certain; doses
 * fall on every day. End dates apply.
 */
export function occurrences(card: Pick<ReminderCard, 'nextDate' | 'schedule' | 'endDate' | 'time'>, from: string, to: string): string[] {
  const out: string[] = [];
  const s = card.schedule;
  for (let k = 0, d: string | null = card.nextDate; d && d <= to && k < 500; k++) {
    if (d >= from) out.push(d);
    if (s.kind === 'interval') d = addInterval(card.nextDate, s.every * (k + 1), s.unit);
    else if (s.kind === 'hourly') d = addDays(d, 1);
    else d = nextSlotAfter(card, d, null);
    if (d && card.endDate && d > card.endDate) d = null;
  }
  return out;
}

/* ───────────────────────── Rules: pets and weight ───────────────────────── */
/** Age in whole years and remaining months on a given day (null if no birth date or in the future). */
export function ageOn(birthDate: string | null, day = today()): { years: number; months: number } | null {
  if (!birthDate || birthDate > day) return null;
  const [by, bm, bd] = birthDate.split('-').map(Number);
  const [y, m, d] = day.split('-').map(Number);
  let months = (y - by) * 12 + (m - bm) - (d < bd ? 1 : 0);
  if (months < 0) months = 0;
  return { years: Math.floor(months / 12), months: months % 12 };
}

export const WEIGHT_USUAL = { min: 0.2, max: 120 } as const;
export const WEIGHT_LIMIT = 200; // above this the value is rejected as a typo

/** Parses a weight typed with comma or dot ("4,5" → 4.5), max 2 decimals. Null if invalid. */
export function parseKg(input: string): number | null {
  const s = input.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const kg = Math.round(Number(s) * 100) / 100;
  return kg > 0 && kg <= WEIGHT_LIMIT ? kg : null;
}

/** Non-blocking warnings for a weight entry (i18n keys). */
export function weightWarnings(existing: WeightEntry[], candidate: { petId: string; date: string; kg: number; id?: string }): string[] {
  const w: string[] = [];
  if (candidate.kg < WEIGHT_USUAL.min || candidate.kg > WEIGHT_USUAL.max) w.push('check.unusualWeight');
  if (existing.some((e) => !e.deletedAt && e.petId === candidate.petId && e.date === candidate.date && e.id !== candidate.id)) w.push('check.duplicateWeight');
  return w;
}

/** Latest live weight of a pet strictly before `date` (draft for a new entry), or null. */
export function lastWeightBefore(all: WeightEntry[], petId: string, date: string, excludeId?: string): WeightEntry | null {
  let best: WeightEntry | null = null;
  for (const w of all) {
    if (w.deletedAt || w.petId !== petId || w.id === excludeId || w.date >= date) continue;
    if (!best || w.date > best.date || (w.date === best.date && w.createdAt > best.createdAt)) best = w;
  }
  return best;
}

/** Live weights of a pet, oldest first (ties: created first). */
export const sortedWeights = (all: WeightEntry[], petId: string) =>
  all.filter((w) => !w.deletedAt && w.petId === petId).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));

/* ───────────────────────── Rules: medical history ───────────────────────── */
export const isOngoing = (e: HistoryEntry, day = today()) => !e.deletedAt && e.endDate !== null && e.date <= day && day <= e.endDate;

/* ───────────────────────── Rules: diet ───────────────────────── */
export type Meal = { date: string; meal: number; variantId: string | null; change: DietSegment['change']; segmentId: string | null };

/** Absolute index of a meal, to count "N meals" across several days. */
const mealIndex = (d: string, m: number, perDay: number) => daysBetween('2000-01-01', d) * perDay + (m - 1);

/**
 * Resolves what was (or will be) eaten at each meal in [from, to].
 * The segment that starts latest (tie: created latest) and covers the meal wins.
 */
export function resolveMeals(segments: DietSegment[], perDay: number, from: string, to: string): Meal[] {
  const ss = segments
    .filter((s) => !s.deletedAt)
    .map((s) => ({ s, start: mealIndex(s.fromDate, s.fromMeal, perDay) }))
    .sort((a, b) => b.start - a.start || b.s.createdAt.localeCompare(a.s.createdAt));
  const out: Meal[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    for (let k = 1; k <= perDay; k++) {
      const i = mealIndex(d, k, perDay);
      const m = ss.find(({ s, start }) => start <= i && (s.meals === null || i < start + s.meals));
      out.push({ date: d, meal: k, variantId: m?.s.variantId ?? null, change: m?.s.change ?? null, segmentId: m?.s.id ?? null });
    }
  }
  return out;
}

/** Cost of one meal of the variant, in cents (unrounded). */
export function variantMealCost(v: DietVariant, foods: VariantFood[]): number {
  return foods
    .filter((f) => f.variantId === v.id && !f.deletedAt)
    .reduce((s, f) => s + v.gramsPerMeal * (f.percent / 100) * (f.packagePrice / f.packageSizeG), 0);
}

export const DAYS_PER_MONTH = 30.4375;
export type Cost = { perMeal: number; perDay: number; perMonth: number };
const fromDaily = (perDay: number, mealsPerDay: number): Cost => ({ perMeal: perDay / mealsPerDay, perDay, perMonth: perDay * DAYS_PER_MONTH });

/** Average FOOD cost from the resolved meals. Ignores "other food". */
export function foodCost(meals: Meal[], variants: DietVariant[], foods: VariantFood[], perDay: number): Cost {
  const cost = new Map(variants.map((v) => [v.id, variantMealCost(v, foods)]));
  const valid = meals.filter((m) => m.variantId && cost.has(m.variantId) && m.change !== 'other_food');
  const perMeal = valid.length ? valid.reduce((s, m) => s + cost.get(m.variantId!)!, 0) / valid.length : 0;
  return { perMeal, perDay: perMeal * perDay, perMonth: perMeal * perDay * DAYS_PER_MONTH };
}

/** Daily cost of a supplement dosage, in cents. */
export const dosageDailyCost = (s: Supplement, d: SupplementDosage) => (d.dose * d.timesPerDay * s.packagePrice) / s.unitsPerPackage;

/** Supplement cost of a pet on a given day (dosages in force that day). */
export function supplementsDailyCost(sups: Supplement[], dosages: SupplementDosage[], petId: string, day: string): number {
  const byId = new Map(sups.filter((s) => !s.deletedAt && s.petId === petId).map((s) => [s.id, s]));
  return dosages
    .filter((d) => !d.deletedAt && byId.has(d.supplementId) && d.fromDate <= day && (d.toDate === null || day <= d.toDate))
    .reduce((t, d) => t + dosageDailyCost(byId.get(d.supplementId)!, d), 0);
}

/** Average food + supplements cost in [from, to]. Per meal = per day ÷ meals per day. */
export function totalCost(a: {
  meals: Meal[]; variants: DietVariant[]; foods: VariantFood[]; mealsPerDay: number;
  supplements: Supplement[]; dosages: SupplementDosage[]; petId: string; from: string; to: string;
}): { food: Cost; supplements: Cost; total: Cost } {
  const food = foodCost(a.meals, a.variants, a.foods, a.mealsPerDay);
  let sum = 0, days = 0;
  for (let d = a.from; d <= a.to; d = addDays(d, 1), days++) sum += supplementsDailyCost(a.supplements, a.dosages, a.petId, d);
  const supplements = fromDaily(days ? sum / days : 0, a.mealsPerDay);
  return { food, supplements, total: fromDaily(food.perDay + supplements.perDay, a.mealsPerDay) };
}

/** Latest date (<= today) on which each variant was eaten. */
export function lastVariantDate(meals: Meal[], day = today()) {
  const m = new Map<string, string>();
  for (const x of meals) if (x.variantId && x.date <= day && (!m.has(x.variantId) || m.get(x.variantId)! < x.date)) m.set(x.variantId, x.date);
  return m;
}

/** Latest date (<= today) on which each supplement was given. */
export function lastSupplementDate(dosages: SupplementDosage[], day = today()) {
  const m = new Map<string, string>();
  for (const d of dosages) {
    if (d.deletedAt || d.fromDate > day) continue;
    const last = d.toDate === null || d.toDate > day ? day : d.toDate;
    if (!m.has(d.supplementId) || m.get(d.supplementId)! < last) m.set(d.supplementId, last);
  }
  return m;
}

/** Changes the dosage from a date: closes the current one the day before and creates the new one. */
export function changeDosage(current: SupplementDosage | null, next: Omit<SupplementDosage, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>) {
  const closed = current ? touch({ ...current, toDate: addDays(next.fromDate, -1) }) : null;
  return { closed, created: { ...newRecord(), ...next } as SupplementDosage };
}

/* ───────────────────────── Rules: body marks ───────────────────────── */
export function bodyMarkStatus(m: BodyMark, notes: BodyMarkNote[]): string {
  const last = notes
    .filter((n) => n.bodyMarkId === m.id && !n.deletedAt)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))[0];
  return last?.status ?? INITIAL_MARK_STATUS[m.kind];
}
export const isMarkClosed = (status: string) => status === 'removed' || status === 'closed';

/* ───────────────────────── Rules: insurance (v2) ───────────────────────── */
export function coveredInPeriod(p: PolicyPeriod, policy: Policy, expenses: Expense[]): number {
  return expenses
    .filter((e) => !e.deletedAt && e.petId === policy.petId && e.date >= p.startDate && e.date <= p.endDate)
    .reduce((s, e) => s + (e.reimbursed ?? 0), 0);
}

/* ───────────────────────── Export file ───────────────────────── */
const tablesSchema = z.object(
  Object.fromEntries(Object.entries(SCHEMAS).map(([k, s]) => [k, z.array(s).default([])])) as unknown as {
    [K in TableName]: z.ZodDefault<z.ZodArray<(typeof SCHEMAS)[K]>>;
  },
);
export type Tables = z.infer<typeof tablesSchema>;

export const ExportFile = z
  .object({
    app: z.literal(APP_ID),
    schemaVersion: z.number().int().positive(),
    exportedAt: timestamp,
    deviceId: z.string().min(1),
    hash: z.string().length(64), // SHA-256 of the canonical content of `tables`
    tables: tablesSchema,
  })
  .strict();
export type ExportFile = z.infer<typeof ExportFile>;

const Header = z.object({ app: z.literal(APP_ID), schemaVersion: z.number().int().positive() }).passthrough();

/** Canonical JSON (sorted keys) so the hash is stable across devices. */
export function canonical(v: unknown): string {
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  if (v && typeof v === 'object')
    return (
      '{' +
      Object.keys(v)
        .sort()
        .map((k) => JSON.stringify(k) + ':' + canonical((v as Record<string, unknown>)[k]))
        .join(',') +
      '}'
    );
  return JSON.stringify(v);
}

export async function computeHash(tables: unknown): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical(tables)));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function deviceId(): Promise<string> {
  const m = await db.meta.get('deviceId');
  if (m) return m.value as string;
  const id = crypto.randomUUID();
  await db.meta.put({ key: 'deviceId', value: id });
  return id;
}

export async function readAll(): Promise<Tables> {
  const t: Record<string, unknown[]> = {};
  for (const k of Object.keys(SCHEMAS) as TableName[]) {
    const rows = (await db.table(k).toArray()) as { id: string }[];
    t[k] = rows.sort((a, b) => a.id.localeCompare(b.id));
  }
  return t as Tables;
}

export async function exportAll(): Promise<ExportFile> {
  const tables = await readAll();
  const f: ExportFile = {
    app: APP_ID,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: now(),
    deviceId: await deviceId(),
    hash: await computeHash(tables),
    tables,
  };
  return f;
}

/** Call once the exported file has actually been saved or shared. */
export const markExported = (at: string) => db.meta.put({ key: 'lastExport', value: at });

/* ───────────────────────── Import: reading and validation ───────────────────────── */
export type ReadResult = { ok: true; file: ExportFile } | { ok: false; errors: string[] };

/**
 * Compatibility between versions: MIGRATIONS[n] converts a file from version n to n+1.
 * Any schema change that is not purely additive bumps SCHEMA_VERSION and adds its step
 * here; steps are never removed, so a v1 file can be imported in any later version
 * (by chaining steps). The same steps upgrade the phone's own database (db.version(n).upgrade).
 */
/** Fixed date for records created by migrations (older than any real edit, so a real edit always wins). */
const SEED_TIME = '2020-01-01T00:00:00.000Z';

export const MIGRATIONS: Record<number, (f: any) => any> = {
  /**
   * 1 → 2: reminders get a schedule (once / interval, the old `repeat`), a start date (the first
   * scheduled date known in their group), no end and no time. Their text `customType` becomes a record in the new
   * `reminderTypes` table, with an id and dates derived from the name, so both phones migrate to
   * exactly the same records and merging them changes nothing.
   */
  1: (f) => {
    const tables = { ...f.tables };
    const completions: any[] = tables.completions ?? [];
    const types = new Map<string, any>();
    // The start of a series is the first date known for any pet of its group.
    const starts = new Map<string, string>();
    const groupOf = new Map<string, string>();
    for (const r of tables.reminders ?? []) groupOf.set(r.id, r.groupId ?? r.id);
    const earliest = (g: string | undefined, d: string) => g && (!starts.has(g) || d < starts.get(g)!) && starts.set(g, d);
    for (const r of tables.reminders ?? []) earliest(groupOf.get(r.id), r.nextDate);
    for (const c of completions) if (!c.deletedAt) earliest(groupOf.get(c.reminderId), c.scheduledDate);
    tables.reminders = (tables.reminders ?? []).map((r: any) => {
      const { repeat, customType, ...rest } = r;
      let customTypeId = null;
      if (r.type === 'other') {
        const name = String(customType ?? '').trim() || 'Otro';
        customTypeId = stableUuid(`reminderType:${name.toLowerCase()}`);
        if (!types.has(customTypeId)) types.set(customTypeId, { id: customTypeId, createdAt: SEED_TIME, updatedAt: SEED_TIME, deletedAt: null, name });
      }
      const startDate = starts.get(r.groupId ?? r.id);
      return { ...rest, customTypeId, schedule: repeat ? { kind: 'interval', every: repeat.every, unit: repeat.unit } : { kind: 'once' }, startDate, endDate: null, time: null };
    });
    tables.reminderTypes = [...types.values()];
    return { ...f, schemaVersion: 2, tables };
  },
  /**
   * 2 → 3: doses (reminders.nextTime, completions.scheduledTime: null so far) and the built-in
   * Treatment type. Reminders of an own type named like it ("Medicación", "Tratamiento"…) become
   * Treatment, and that own type is deleted. Timestamps are kept (the deletion takes the type's
   * own updatedAt), so both phones migrate to exactly the same records.
   */
  2: (f) => {
    const tables = { ...f.tables };
    const types: any[] = tables.reminderTypes ?? [];
    const asTreatment = new Set(types.filter((x) => TREATMENT_NAMES.has(plainName(x.name))).map((x) => x.id));
    tables.reminderTypes = types.map((x) => (asTreatment.has(x.id) && !x.deletedAt ? { ...x, deletedAt: x.updatedAt } : x));
    tables.reminders = (tables.reminders ?? []).map((r: any) => ({
      ...r,
      nextTime: null,
      ...(r.type === 'other' && asTreatment.has(r.customTypeId) ? { type: 'treatment', customTypeId: null } : {}),
    }));
    tables.completions = (tables.completions ?? []).map((c: any) => ({ ...c, scheduledTime: null }));
    return { ...f, schemaVersion: 3, tables };
  },
};

/** Lower case, no accents, single spaces: "  Medicación " → "medicacion". */
const plainName = (s: string) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
/** Own type names that mean the built-in Treatment type (schema 3). */
const TREATMENT_NAMES = new Set(
  [
    'medicacion',
    'medicaciones',
    'medicamento',
    'medicamentos',
    'medicina',
    'medicinas',
    'tratamiento',
    'tratamientos',
    'medicacion o tratamiento',
    'tratamiento o medicacion',
    'medicacion/tratamiento',
    'medication',
    'medications',
    'medicine',
    'treatment',
    'treatments',
  ].map(plainName),
);

/** A UUID (version 8) derived from a text: the same text always gives the same id, on any phone. */
export function stableUuid(seed: string): string {
  // Four 32-bit FNV-1a hashes with different offsets → 128 bits.
  const h = [0x811c9dc5, 0x01000193, 0x9e3779b9, 0x85ebca6b].map((offset, k) => {
    let x = (offset ^ (k * 0x27d4eb2d)) >>> 0;
    for (let i = 0; i < seed.length; i++) x = Math.imul(x ^ seed.charCodeAt(i), 0x01000193) >>> 0;
    return x.toString(16).padStart(8, '0');
  });
  const hex = h.join('').split('');
  hex[12] = '8'; // version 8
  hex[16] = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16); // RFC variant
  const s = hex.join('');
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}

export function migrate(raw: any): any {
  let f = raw;
  while (f.schemaVersion < SCHEMA_VERSION) {
    const step = MIGRATIONS[f.schemaVersion];
    if (!step) throw new Error(`Missing migration from version ${f.schemaVersion}`);
    f = step(f);
  }
  return f;
}

/** Error messages are i18n keys (the interface translates them). */
export async function readFile(content: string): Promise<ReadResult> {
  let raw: any;
  try {
    raw = JSON.parse(content);
  } catch {
    return { ok: false, errors: ['import.invalidJson'] };
  }
  const head = Header.safeParse(raw);
  if (!head.success) return { ok: false, errors: ['import.notThisApp'] };
  if (head.data.schemaVersion > SCHEMA_VERSION) return { ok: false, errors: ['import.newerVersion'] };
  if ((await computeHash(raw.tables)) !== raw.hash) return { ok: false, errors: ['import.hashMismatch'] };
  let migrated: unknown;
  try {
    migrated = migrate(raw);
  } catch (e) {
    return { ok: false, errors: [(e as Error).message] };
  }
  const r = ExportFile.safeParse(migrated);
  if (!r.success) return { ok: false, errors: r.error.issues.slice(0, 20).map((i) => `${i.path.join('.')}: ${i.message}`) };
  return { ok: true, file: r.data };
}

/* ───────────────────────── Consistency between records ─────────────────────────
 * `message` is an i18n key; `params` fills its placeholders.
 */
export type Problem = { level: 'error' | 'warning'; table: string; id: string; message: string; params?: Record<string, string> };

// [table, field, target table]
const REFS: [TableName, string, TableName][] = [
  ['weights', 'petId', 'pets'],
  ['reminders', 'petId', 'pets'],
  ['completions', 'reminderId', 'reminders'],
  ['history', 'petId', 'pets'],
  ['dietVariants', 'petId', 'pets'],
  ['variantFoods', 'variantId', 'dietVariants'],
  ['dietSegments', 'petId', 'pets'],
  ['dietSegments', 'variantId', 'dietVariants'],
  ['supplements', 'petId', 'pets'],
  ['supplementDosages', 'supplementId', 'supplements'],
  ['photos', 'petId', 'pets'],
  ['healthLogs', 'petId', 'pets'],
  ['healthLogEvents', 'healthLogId', 'healthLogs'],
  ['bodyMarks', 'petId', 'pets'],
  ['bodyMarkNotes', 'bodyMarkId', 'bodyMarks'],
  ['policies', 'petId', 'pets'],
  ['policyPeriods', 'policyId', 'policies'],
  ['expenses', 'petId', 'pets'],
  ['labTests', 'petId', 'pets'],
  ['labTests', 'labId', 'labs'],
  ['labResults', 'labTestId', 'labTests'],
  ['labResults', 'parameterId', 'labParameters'],
];

/**
 * Soft-deletes every live record whose parent is deleted (following REFS, repeatedly, so
 * grandchildren go too) and removes deleted pets from sittings (a sitting left without
 * pets is deleted). Used when a pet is deleted and after merging an import, so the other
 * phone never keeps records that point to a deleted pet. Returns the changed row count per table.
 */
export function cascadeDeletes(t: Tables, at = now()): { tables: Tables; changed: Partial<Record<TableName, number>> } {
  type Row = { id: string; deletedAt: string | null; updatedAt: string } & Record<string, unknown>;
  const tables = Object.fromEntries(Object.entries(t).map(([k, rows]) => [k, [...(rows as Row[])]])) as Record<TableName, Row[]>;
  const changed: Partial<Record<TableName, number>> = {};
  const bump = (k: TableName) => (changed[k] = (changed[k] ?? 0) + 1);
  const deadIds = (k: TableName) => new Set(tables[k].filter((r) => r.deletedAt).map((r) => r.id));
  let again = true;
  while (again) {
    again = false;
    for (const [table, field, target] of REFS) {
      const dead = deadIds(target);
      if (!dead.size) continue;
      tables[table] = tables[table].map((r) => {
        if (r.deletedAt || r[field] == null || !dead.has(r[field] as string)) return r;
        bump(table);
        again = true;
        return { ...r, deletedAt: at, updatedAt: at };
      });
    }
    const deadPets = deadIds('pets');
    tables.sittings = tables.sittings.map((r) => {
      const ids = r.petIds as string[];
      if (r.deletedAt || !ids.some((id) => deadPets.has(id))) return r;
      bump('sittings');
      const left = ids.filter((id) => !deadPets.has(id));
      return left.length ? { ...r, petIds: left, updatedAt: at } : { ...r, deletedAt: at, updatedAt: at };
    });
  }
  return { tables: tables as unknown as Tables, changed };
}

/** Validates the FINAL state (local + incoming already merged), not just the file. */
export function checkConsistency(t: Tables): Problem[] {
  const P: Problem[] = [];
  const err = (table: string, id: string, message: string, params?: Record<string, string>) => P.push({ level: 'error', table, id, message, params });
  const warn = (table: string, id: string, message: string, params?: Record<string, string>) => P.push({ level: 'warning', table, id, message, params });
  const alive = <K extends TableName>(k: K) => (t[k] as Tables[K]).filter((r) => !r.deletedAt) as Tables[K];
  const round = (x: number) => Math.round(x * 100) / 100;
  const badRange = (table: string, id: string, from: string, to: string | null) => {
    if (to !== null && to < from) err(table, id, 'check.endBeforeStart');
  };

  // 1) References
  for (const [table, field, target] of REFS) {
    const ids = new Set(alive(target).map((r) => r.id));
    for (const r of alive(table) as Record<string, any>[])
      if (r[field] != null && !ids.has(r[field])) err(table, r.id, 'check.brokenReference', { field });
  }
  const pets = new Map(alive('pets').map((p) => [p.id, p]));
  for (const s of alive('sittings')) for (const p of s.petIds) if (!pets.has(p)) err('sittings', s.id, 'check.brokenReference', { field: 'petIds' });

  // 2) Reminders
  // The user's own type: required for 'other'; it may be deleted (its name is still shown), never missing.
  const typeIds = new Set(t.reminderTypes.map((x) => x.id));
  for (const r of alive('reminders')) if (r.type === 'other' && (!r.customTypeId || !typeIds.has(r.customTypeId))) err('reminders', r.id, 'check.customTypeMissing');
  // Doses need the first dose and, while active, the time of the next one.
  for (const r of alive('reminders')) if (r.schedule.kind === 'hourly' && (!r.time || (r.active && !r.nextTime))) err('reminders', r.id, 'check.doseTimeMissing');

  // 3) History
  for (const e of alive('history')) badRange('history', e.id, e.date, e.endDate);

  // 4) Diet
  const variants = new Map(alive('dietVariants').map((v) => [v.id, v]));
  const mix = new Map<string, number>();
  for (const f of alive('variantFoods')) mix.set(f.variantId, (mix.get(f.variantId) ?? 0) + f.percent);
  for (const v of variants.values()) {
    const s = mix.get(v.id);
    if (s === undefined) warn('dietVariants', v.id, 'check.variantWithoutFoods');
    else if (round(s) !== 100) err('dietVariants', v.id, 'check.mixNot100');
  }
  for (const s of alive('dietSegments')) {
    const p = pets.get(s.petId);
    const v = s.variantId ? variants.get(s.variantId) : undefined;
    if (v && v.petId !== s.petId) err('dietSegments', s.id, 'check.variantOfOtherPet');
    if (!s.variantId && s.change !== 'other_food') err('dietSegments', s.id, 'check.segmentWithoutVariant');
    if (p && s.fromMeal > p.mealsPerDay) err('dietSegments', s.id, 'check.mealOutOfRange');
  }
  const dosages = new Map<string, SupplementDosage[]>();
  for (const d of alive('supplementDosages')) {
    badRange('supplementDosages', d.id, d.fromDate, d.toDate);
    dosages.set(d.supplementId, [...(dosages.get(d.supplementId) ?? []), d]);
  }
  for (const [sid, ds] of dosages) {
    const o = [...ds].sort((a, b) => a.fromDate.localeCompare(b.fromDate));
    for (let i = 1; i < o.length; i++)
      if (o[i - 1].toDate === null || o[i].fromDate <= o[i - 1].toDate!) err('supplementDosages', o[i].id, 'check.overlappingDosages');
    const s = alive('supplements').find((x) => x.id === sid);
    if (s && !s.active && o.some((d) => d.toDate === null)) warn('supplements', sid, 'check.inactiveWithOpenDosage');
  }

  // 5) Photos: one live photo per pet
  const seenPhoto = new Set<string>();
  for (const f of alive('photos')) {
    if (seenPhoto.has(f.petId)) warn('photos', f.id, 'check.duplicatePhoto');
    seenPhoto.add(f.petId);
  }

  // 6) Health logs and body marks
  for (const h of alive('healthLogs')) badRange('healthLogs', h.id, h.startDate, h.endDate);
  const marks = new Map(alive('bodyMarks').map((m) => [m.id, m]));
  for (const m of marks.values()) {
    const p = pets.get(m.petId);
    // A mark keeps the silhouette it was drawn on, even if the pet's species was corrected later.
    if (p && !m.template.startsWith(p.species)) warn('bodyMarks', m.id, 'check.templateSpecies', { template: m.template, species: p.species });
    if (m.kind === 'lump' && m.subtype) warn('bodyMarks', m.id, 'check.lumpWithSubtype');
  }
  for (const n of alive('bodyMarkNotes')) {
    const m = marks.get(n.bodyMarkId);
    if (m && !(MARK_STATUSES[m.kind] as readonly string[]).includes(n.status))
      err('bodyMarkNotes', n.id, 'check.statusNotForKind', { status: n.status, kind: m.kind });
  }

  // 7) Pet sitting
  for (const s of alive('sittings')) badRange('sittings', s.id, s.startDate, s.endDate);

  // 8) Insurance and expenses
  const periods = new Map<string, PolicyPeriod[]>();
  for (const p of alive('policyPeriods')) {
    badRange('policyPeriods', p.id, p.startDate, p.endDate);
    periods.set(p.policyId, [...(periods.get(p.policyId) ?? []), p]);
  }
  for (const [, ps] of periods) {
    const o = [...ps].sort((a, b) => a.startDate.localeCompare(b.startDate));
    for (let i = 1; i < o.length; i++) if (o[i].startDate <= o[i - 1].endDate) err('policyPeriods', o[i].id, 'check.overlappingPeriods');
  }
  for (const e of alive('expenses')) {
    if (e.reimbursed != null && e.reimbursed > e.amount) err('expenses', e.id, 'check.reimbursedOverAmount');
    if (e.coverage === 'not_covered' && e.reimbursed) warn('expenses', e.id, 'check.notCoveredButReimbursed');
    if (e.coverage === 'covered' && e.reimbursed == null) warn('expenses', e.id, 'check.reimbursedMissing');
  }

  // 9) Weights and lab tests
  const seenWeight = new Set<string>();
  for (const w of alive('weights')) {
    if (w.kg < 0.2 || w.kg > 120) warn('weights', w.id, 'check.unusualWeight');
    const k = `${w.petId}|${w.date}`;
    if (seenWeight.has(k)) warn('weights', w.id, 'check.duplicateWeight');
    seenWeight.add(k);
  }
  const seenTest = new Set<string>();
  for (const l of alive('labTests')) {
    const k = `${l.petId}|${l.date}|${l.labId}`;
    if (seenTest.has(k)) warn('labTests', l.id, 'check.duplicateLabTest');
    seenTest.add(k);
  }
  for (const r of alive('labResults')) {
    if (r.parameterId === null) warn('labResults', r.id, 'check.unmappedParameter', { name: r.originalName });
    if (r.rangeMin != null && r.rangeMax != null && r.rangeMin > r.rangeMax) err('labResults', r.id, 'check.invalidRange');
  }
  return P;
}

/* ───────────────────────── Merge between two phones ───────────────────────── */
export type Conflict = { table: TableName; id: string; local: unknown; incoming: unknown };
export type MergePlan = {
  added: number;
  updated: number;
  unchanged: number;
  keptLocal: number;
  conflicts: Conflict[]; // both sides changed since the last sync
  result: Tables; // proposed final state (in a conflict the newest wins unless the user chooses)
};

/**
 * The record with the latest `updatedAt` wins. It is a real conflict when BOTH sides
 * changed after the last sync (`lastSync`); the interface shows them so the user can
 * choose before applying. Timestamps are always toISOString(), so they compare as text.
 */
export function planMerge(local: Tables, incoming: Tables, lastSync: string | null): MergePlan {
  const plan: MergePlan = { added: 0, updated: 0, unchanged: 0, keptLocal: 0, conflicts: [], result: {} as Tables };
  for (const k of Object.keys(SCHEMAS) as TableName[]) {
    type Row = { id: string; updatedAt: string };
    const map = new Map<string, Row>((local[k] as Row[]).map((r) => [r.id, r]));
    for (const e of incoming[k] as Row[]) {
      const l = map.get(e.id);
      if (!l) {
        plan.added++;
        map.set(e.id, e);
      } else if (l.updatedAt === e.updatedAt) {
        plan.unchanged++;
      } else {
        if (lastSync && l.updatedAt > lastSync && e.updatedAt > lastSync) plan.conflicts.push({ table: k, id: e.id, local: l, incoming: e });
        if (e.updatedAt > l.updatedAt) {
          plan.updated++;
          map.set(e.id, e);
        } else plan.keptLocal++;
      }
    }
    (plan.result as Record<string, unknown>)[k] = [...map.values()];
  }
  return plan;
}

/** Applies the user's choices for conflicts ('local' keeps this phone's version). */
export function applyChoices(plan: MergePlan, choices: Record<string, 'local' | 'incoming'>): Tables {
  const result = { ...plan.result } as Record<TableName, { id: string }[]>;
  for (const c of plan.conflicts) {
    if (choices[`${c.table}:${c.id}`] !== 'local') continue;
    result[c.table] = result[c.table].map((r) => (r.id === c.id ? (c.local as { id: string }) : r));
  }
  return result as Tables;
}

/** Applies the result in ONE transaction (all or nothing). Returns the prior backup for undo. */
export async function apply(result: Tables, replace = false): Promise<ExportFile> {
  const backup = await exportAll();
  await db.transaction('rw', db.tables, async () => {
    for (const k of Object.keys(SCHEMAS) as TableName[]) {
      const table = db.table(k);
      if (replace) await table.clear();
      await table.bulkPut(result[k] as unknown[]);
    }
    await db.meta.put({ key: 'lastSync', value: now() });
  });
  return backup;
}
