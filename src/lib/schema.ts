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
 *  - 4 (12 Dec 2026): reminders repeat as in Google Calendar: `schedule` becomes `recurrence`,
 *    `onLate` and `endCount`; completions get `doneTime`.
 *  - 5 (25 Dec 2026): diet. Variants give grams per day (not per meal); segments end at a meal
 *    (`toDate`, `toMeal`) instead of lasting N meals; prices and package sizes may be unknown;
 *    supplement dosages are a list of takes (dose, meal, days) instead of dose × times per day.
 *  - 6 (30 Dec 2026): medical history entries get `documents`: links to their reports and results.
 *  - 7 (31 Dec 2026): health tracking. Logs get a title and the types neurological and urinary;
 *    events, a duration; notes of a lump or wound, a size; lumps, the statuses benign and gone; and
 *    events, marks and notes, `documents`.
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
export const SCHEMA_VERSION = 7;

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
 * A reminder is a date (with a time, or all day) that may repeat, as in Google Calendar
 * (schema 4). `recurrence` says how it repeats: every N hours, days, weeks (on some weekdays),
 * months (on a day of the month, or e.g. the second Saturday) or years (on a day and month).
 * A series starts on `startDate` and ends never, on `endDate` or after `endCount` times.
 * `onLate` says what happens when one is not done on time:
 * - skip: dates never move. An unmarked one stays pending; marking a later one turns the
 *   earlier pending ones into skipped ones.
 * - shift: the next one waits, and is counted from when this one is done.
 */
export const REMINDER_TYPES = ['vaccine', 'antiparasitic', 'treatment', 'food', 'fecal_test', 'checkup', 'lab_test', 'other'] as const;
export const RECURRENCE_UNITS = ['hours', 'days', 'weeks', 'months', 'years'] as const;
export const ON_LATE = ['skip', 'shift'] as const;

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/); // HH:MM, 24-hour clock
const every = z.number().int().min(1).max(999);
const isoWeekdayNum = z.number().int().min(1).max(7); // 1 = Monday … 7 = Sunday

export const Recurrence = z.union([
  // From the first dose (`time`), every N hours.
  z.object({ unit: z.literal('hours'), every }).strict(),
  z.object({ unit: z.literal('days'), every }).strict(),
  z.object({ unit: z.literal('weeks'), every, days: z.array(isoWeekdayNum).min(1).max(7) }).strict(),
  // A day missing in a month (e.g. the 31st) falls on that month's last day.
  z.object({ unit: z.literal('months'), every, day: z.number().int().min(1).max(31) }).strict(),
  // The first to fourth, or last (-1), weekday of the month: "the second Saturday".
  z.object({ unit: z.literal('months'), every, week: z.union([z.literal(-1), z.number().int().min(1).max(4)]), weekday: isoWeekdayNum }).strict(),
  // 29 February falls on the 28th in other years.
  z.object({ unit: z.literal('years'), every, month: z.number().int().min(1).max(12), day: z.number().int().min(1).max(31) }).strict(),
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
    recurrence: Recurrence.nullable(), // null = does not repeat
    onLate: z.enum(ON_LATE), // when one is not done on time: skip it, or shift the next ones
    startDate: date,
    endDate: date.nullable(), // ends on this date (null = no end date)
    endCount: z.number().int().min(1).max(999).nullable(), // ends after this many times, done or skipped
    time: hhmm.nullable(), // HH:MM, or null for all day; for doses, the first dose
    nextDate: date, // the next pending date (state, per pet)
    nextTime: hhmm.nullable().default(null), // hourly series: the time of the next pending dose (schema 3)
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
    scheduledTime: hhmm.nullable().default(null), // hourly series: the time of the dose (schema 3)
    doneTime: hhmm.nullable().default(null), // hourly series counted from when done: the time it was done (schema 4)
  })
  .strict();

/* ───────────────────────── Medical history ─────────────────────────
 * Milestones (consultations, diagnoses, vaccines, tests, surgeries…). Treatments are the
 * Treatment reminders (their series is the treatment period, with its doses); an entry of type
 * `treatment` records one with no doses to follow (e.g. a past one), with `endDate` and `dosage`.
 * "Ongoing" = date <= today <= endDate (derived).
 */
/** A report or result (of a history entry, an event, a lump…), kept elsewhere (Google Drive): only its link is stored. */
export const HistoryDocument = z
  .object({
    name: z.string(), // "Biochemistry"; '' = shown as "Document"
    url: z.string().regex(/^https:\/\/[^\s/]+(\/\S*)?$/), // https only: it is opened from the app
  })
  .strict();
export const MAX_DOCUMENTS = 20;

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
    documents: z.array(HistoryDocument).max(MAX_DOCUMENTS), // schema 6
  })
  .strict();

/* ───────────────────────── Diet ─────────────────────────
 * Variant = what a pet eats (active or inactive): a mix of foods and the AMOUNT PER DAY in
 * grams. Each flavour of a food is its own variant, so the calendar tells them apart. How the
 * day is split into meals is up to the owners; the pet's `mealsPerDay` says how many there are now.
 * What each meal was is defined by SEGMENTS: "from day D, meal M, variant V, until day E,
 * meal N (or until a later change)". A more recent segment overlays older ones; when one ends,
 * the previous one applies again. Ends are stored as a meal (not as a number of meals), so
 * changing the meals per day never moves what was recorded (schema 5).
 */
export const DietVariant = z
  .object({
    ...base,
    petId: uuid,
    name: z.string().min(1),
    gramsPerDay: z.number().positive(),
    active: z.boolean(),
  })
  .strict();

export const VariantFood = z
  .object({
    ...base,
    variantId: uuid,
    product: z.string().min(1),
    percent, // the foods of a variant add up to 100
    packagePrice: cents.nullable(), // null = not known yet (the cost is not shown)
    packageSizeG: z.number().positive().nullable(),
  })
  .strict();

export const DIET_CHANGES = ['other_food', 'smaller_amount', 'split_in_3', 'easy_digest'] as const;
/** Changes offered when recording: 'split_in_3' is kept for old data only (the pet's meals per day replaced it). */
export const OFFERED_DIET_CHANGES = ['other_food', 'smaller_amount', 'easy_digest'] as const;
export const MAX_MEALS = 6;
const mealNumber = z.number().int().min(1).max(MAX_MEALS); // 1 = first meal of the day

export const DietSegment = z
  .object({
    ...base,
    petId: uuid,
    fromDate: date,
    fromMeal: mealNumber,
    toDate: date.nullable(), // last meal it covers; null = until a later change
    toMeal: mealNumber.nullable(),
    variantId: uuid.nullable(), // null only when change = 'other_food'
    change: z.enum(DIET_CHANGES).nullable(),
    note: text,
  })
  .strict();

/**
 * Supplement = a product (like a variant: active or inactive).
 * Dosages = periods with their takes; a supplement's history is its list of dosages.
 * Changing the dosage closes the current one (toDate = previous day) and opens a new one.
 * A take is a dose given with a meal (the first, the last, every one, or none in particular)
 * on some days: every N days counted from the dosage's start, or some weekdays (schema 5).
 */
export const Supplement = z
  .object({
    ...base,
    petId: uuid,
    product: z.string().min(1),
    unit: z.string().min(1), // capsule, tablet, g, ml, cm…
    unitsPerPackage: z.number().positive().nullable(), // same unit as the dose; null = not known yet
    packagePrice: cents.nullable(),
    active: z.boolean(),
  })
  .strict();

export const TAKE_MEALS = ['first', 'last', 'all', 'any'] as const;
export const TakeDays = z.union([
  z.object({ unit: z.literal('days'), every }).strict(), // every N days from the dosage's start (1 = every day)
  z.object({ unit: z.literal('weeks'), days: z.array(isoWeekdayNum).min(1).max(7) }).strict(), // some weekdays
]);
export const SupplementTake = z
  .object({
    dose: z.number().positive(),
    meal: z.enum(TAKE_MEALS),
    days: TakeDays,
  })
  .strict();

export const SupplementDosage = z
  .object({
    ...base,
    supplementId: uuid,
    fromDate: date,
    toDate: date.nullable(), // null = current
    takes: z.array(SupplementTake).min(1).max(8),
    note: text,
  })
  .strict();

/* ───────────────────────── Health logs ─────────────────────────
 * Digestive, respiratory, neurological, urinary and other: events with date and note.
 * Lumps and wounds: "body marks" with a location and a log of notes.
 */
export const LOG_TYPES = ['digestive', 'respiratory', 'neurological', 'urinary', 'other'] as const;
export const HealthLog = z
  .object({
    ...base,
    petId: uuid,
    type: z.enum(LOG_TYPES), // neurological and urinary: schema 7
    title: z.string(), // "Asthma"; '' = shown as its type (schema 7)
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
    subtype: z.string().min(1), // one of EVENT_SUBTYPES (translated when shown) or the user's own words
    durationSeconds: z.number().int().positive().nullable(), // e.g. of a seizure (schema 7)
    note: text,
    documents: z.array(HistoryDocument).max(MAX_DOCUMENTS), // schema 7
  })
  .strict();

/** What usually happens in each type of log; anything else is written by hand. */
export const EVENT_SUBTYPES: Record<(typeof LOG_TYPES)[number], readonly string[]> = {
  digestive: ['vomiting', 'diarrhoea', 'soft_stool', 'blood_in_stool', 'constipation', 'nausea', 'no_appetite'],
  respiratory: ['cough', 'sneezing', 'nasal_discharge', 'breathing_difficulty', 'wheezing'],
  neurological: ['seizure', 'tremor', 'disorientation', 'loss_of_balance', 'fainting'],
  urinary: ['accident', 'blood_in_urine', 'straining', 'frequent_urination', 'not_urinating'],
  other: ['limping', 'itching', 'lethargy', 'pain', 'fever'],
};

export const VIEWS = ['left', 'right', 'top', 'bottom'] as const;
export const WOUND_SUBTYPES = ['cut', 'scratch', 'bite', 'abrasion', 'burn', 'surgical', 'allergic_reaction', 'self_inflicted', 'other'] as const;
export const MARK_STATUSES = {
  lump: ['observation', 'study', 'benign', 'removed', 'gone'], // benign and gone: schema 7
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
    documents: z.array(HistoryDocument).max(MAX_DOCUMENTS), // schema 7
  })
  .strict();

export const BodyMarkNote = z
  .object({
    ...base,
    bodyMarkId: uuid,
    date,
    text: z.string().min(1), // what was done and how it looks
    status: z.enum([...MARK_STATUSES.lump, ...MARK_STATUSES.wound]), // must match its kind (see consistency)
    sizeMm: z.number().positive().nullable(), // to see whether it grows (schema 7)
    documents: z.array(HistoryDocument).max(MAX_DOCUMENTS), // schema 7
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
export type Recurrence = z.infer<typeof Recurrence>;
export type OnLate = (typeof ON_LATE)[number];
export type Completion = z.infer<typeof Completion>;
export type HistoryDocument = z.infer<typeof HistoryDocument>;
export type HistoryEntry = z.infer<typeof HistoryEntry>;
export type DietVariant = z.infer<typeof DietVariant>;
export type VariantFood = z.infer<typeof VariantFood>;
export type DietSegment = z.infer<typeof DietSegment>;
export type Supplement = z.infer<typeof Supplement>;
export type SupplementDosage = z.infer<typeof SupplementDosage>;
export type SupplementTake = z.infer<typeof SupplementTake>;
export type TakeMeal = (typeof TAKE_MEALS)[number];
export type DietChange = (typeof DIET_CHANGES)[number];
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

// Schema 4: repetition as in Google Calendar (see MIGRATIONS[3]).
db.version(4)
  .stores({})
  .upgrade(async (tx) => {
    const tables = { reminders: await tx.table('reminders').toArray(), completions: await tx.table('completions').toArray() };
    const out = MIGRATIONS[3]({ schemaVersion: 3, tables }).tables;
    await tx.table('reminders').bulkPut(out.reminders);
    await tx.table('completions').bulkPut(out.completions);
  });

// Schema 5: grams per day, segments ending at a meal, supplement takes (see MIGRATIONS[4]).
db.version(5)
  .stores({})
  .upgrade(async (tx) => {
    const tables = {
      pets: await tx.table('pets').toArray(),
      supplements: await tx.table('supplements').toArray(),
      dietVariants: await tx.table('dietVariants').toArray(),
      dietSegments: await tx.table('dietSegments').toArray(),
      supplementDosages: await tx.table('supplementDosages').toArray(),
    };
    const out = MIGRATIONS[4]({ schemaVersion: 4, tables }).tables;
    await tx.table('dietVariants').bulkPut(out.dietVariants);
    await tx.table('dietSegments').bulkPut(out.dietSegments);
    await tx.table('supplementDosages').bulkPut(out.supplementDosages);
  });

// Schema 6: documents of the history entries (see MIGRATIONS[5]).
db.version(6)
  .stores({})
  .upgrade(async (tx) => {
    const out = MIGRATIONS[5]({ schemaVersion: 5, tables: { history: await tx.table('history').toArray() } }).tables;
    await tx.table('history').bulkPut(out.history);
  });

// Schema 7: health tracking (see MIGRATIONS[6]).
db.version(7)
  .stores({})
  .upgrade(async (tx) => {
    const names = ['healthLogs', 'healthLogEvents', 'bodyMarks', 'bodyMarkNotes'];
    const tables: Record<string, unknown[]> = {};
    for (const n of names) tables[n] = await tx.table(n).toArray();
    const out = MIGRATIONS[6]({ schemaVersion: 6, tables }).tables;
    for (const n of names) await tx.table(n).bulkPut(out[n]);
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
/*
 * A "slot" is when a series is due: a date (YYYY-MM-DD), or for hourly series a date and time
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

type Repeats = Pick<Reminder, 'recurrence' | 'onLate'>;
type Series = Repeats & Pick<Reminder, 'startDate' | 'endDate' | 'time'>;
export const isHourly = (r: Pick<Reminder, 'recurrence'>) => r.recurrence?.unit === 'hours';
/** Repeating series whose dates never move ("skip"): unmarked ones stay pending. */
export const keepsDates = (r: Repeats) => !!r.recurrence && r.onLate === 'skip';
/** What a new reminder of this type does when late: treatments keep their times, the rest shift. */
export const defaultOnLate = (type: ReminderType): OnLate => (type === 'treatment' ? 'skip' : 'shift');

const isoWeekday = (d: string) => ((toDate(d).getUTCDay() + 6) % 7) + 1; // 1 = Monday
const lastDayOf = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m: 1-12
const ymd = (y: number, m: number, d: number) => toIso(new Date(Date.UTC(y, m - 1, Math.min(d, lastDayOf(y, m)))));
/** The first to fourth (or last, -1) weekday of a month: the second Saturday of December 2026. */
export function nthWeekday(y: number, m: number, week: number, weekday: number): string {
  if (week === -1) {
    const last = ymd(y, m, 31);
    return addDays(last, -((isoWeekday(last) - weekday + 7) % 7));
  }
  const first = ymd(y, m, 1);
  return addDays(first, ((weekday - isoWeekday(first) + 7) % 7) + (week - 1) * 7);
}
/** Which weekday of its month a date is: 1-4, or -1 for the fifth (always the last). */
export const weekOfMonth = (d: string) => {
  const n = Math.ceil(Number(d.slice(8)) / 7);
  return n > 4 ? -1 : n;
};
const monthIndex = (d: string) => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7)) - 1;
// Hourly series use wall-clock minutes (no time zones): a dose at 08:00 stays at 08:00.
const toMinutes = (slot: string) => {
  const [d, t] = slotParts(slot);
  const [h, mi] = (t ?? '00:00').split(':').map(Number);
  return toDate(d).getTime() / 60_000 + h * 60 + mi;
};
const fromMinutes = (min: number) => {
  const x = new Date(min * 60_000);
  return slotKey(toIso(x), `${pad2(x.getUTCHours())}:${pad2(x.getUTCMinutes())}`);
};

/**
 * Clock times of the doses of a day, every `every` hours from the first dose, earliest first.
 * Only when `every` divides 24 (the same times every day); otherwise [].
 */
export function doseTimes(every: number, first: string): string[] {
  if (24 % every) return [];
  const [h, m] = first.split(':').map(Number);
  return Array.from({ length: 24 / every }, (_, i) => (h * 60 + m + i * every * 60) % 1440)
    .sort((a, b) => a - b)
    .map((x) => `${pad2(Math.floor(x / 60))}:${pad2(x % 60)}`);
}

/**
 * First date (or dose) of the rule, anchored at `anchor` (the series' start, or the date it is
 * counted from), on or after `from` (after it when `strict`). Never before the anchor.
 */
export function ruleNext(rec: Recurrence, anchor: string, time: string | null, from: string, strict: boolean): string {
  const ok = (s: string) => (strict ? s > from : s >= from);
  if (rec.unit === 'hours') {
    const a = toMinutes(slotKey(anchor, time ?? '00:00'));
    const f = toMinutes(from);
    const step = rec.every * 60;
    let k = f <= a ? 0 : Math.ceil((f - a) / step);
    if (strict && a + k * step <= f) k++;
    return fromMinutes(a + k * step);
  }
  const fromDate = slotParts(from)[0];
  const okDate = (d: string) => d >= anchor && ok(d);
  if (rec.unit === 'days') {
    const diff = Math.max(0, daysBetween(anchor, fromDate));
    let k = Math.ceil(diff / rec.every);
    while (!okDate(addDays(anchor, k * rec.every))) k++;
    return addDays(anchor, k * rec.every);
  }
  if (rec.unit === 'weeks') {
    const monday = addDays(anchor, 1 - isoWeekday(anchor));
    const days = [...rec.days].sort((a, b) => a - b);
    let w = Math.max(0, Math.floor(daysBetween(monday, fromDate) / 7));
    w = Math.ceil(w / rec.every) * rec.every;
    for (let guard = 0; guard < 10_000; guard++, w += rec.every)
      for (const wd of days) {
        const d = addDays(monday, w * 7 + wd - 1);
        if (okDate(d)) return d;
      }
    throw new Error('no date found');
  }
  const a = monthIndex(anchor);
  const span = rec.unit === 'years' ? 12 * rec.every : rec.every;
  let i = Math.max(0, monthIndex(fromDate) - a);
  i = Math.ceil(i / span) * span;
  for (let guard = 0; guard < 10_000; guard++, i += span) {
    const y = Math.floor((a + i) / 12);
    const m = ((a + i) % 12) + 1;
    const d =
      rec.unit === 'years'
        ? ymd(y, rec.month, rec.day)
        : 'day' in rec
          ? ymd(y, m, rec.day)
          : nthWeekday(y, m, rec.week, rec.weekday);
    if (okDate(d)) return d;
  }
  throw new Error('no date found');
}

/**
 * Counting from `ref` (when it was done, or when it was due if skipped), `times` steps later:
 * every N hours, days, weeks, months or years. Several weekdays a week: the next of them.
 */
export function stepFrom(rec: Recurrence, ref: string, times = 1): string {
  const [d] = slotParts(ref);
  switch (rec.unit) {
    case 'hours':
      return fromMinutes(toMinutes(ref) + rec.every * 60 * times);
    case 'days':
      return addDays(d, rec.every * times);
    case 'weeks': {
      if (rec.days.length === 1) return addDays(d, 7 * rec.every * times);
      let x = d;
      for (let k = 0; k < times; k++) x = ruleNext(rec, x, null, x, true);
      return x;
    }
    case 'months':
      return addInterval(d, rec.every * times, 'months');
    case 'years':
      return addInterval(d, rec.every * times, 'years');
  }
}

/**
 * The rule moved onto a date: one weekday, day of the month, nth weekday or day of the year
 * become those of `date` (several weekdays, hours and days stay). Series that shift are counted
 * from when they are done, so their stored day says nothing: it is shown and exported at the
 * next date.
 */
export function anchoredAt(rec: Recurrence, date: string): Recurrence {
  const [, m, d] = date.split('-').map(Number);
  switch (rec.unit) {
    case 'weeks':
      return rec.days.length === 1 ? { ...rec, days: [isoWeekday(date)] } : rec;
    case 'months':
      return 'day' in rec ? { ...rec, day: d } : { ...rec, week: weekOfMonth(date), weekday: isoWeekday(date) };
    case 'years':
      return { ...rec, month: m, day: d };
    default:
      return rec;
  }
}

/** First slot of a new series (or of one whose start changes before it has been done). */
export const firstSlot = (r: Pick<Reminder, 'recurrence' | 'time'>, start: string) =>
  !r.recurrence ? start : isHourly(r) ? slotKey(start, r.time ?? '00:00') : ruleNext(r.recurrence, start, r.time, start, false);

/**
 * The slot after `scheduled`, once done at `actual` (a date, or a date and time for hourly
 * series) or skipped (`actual` null); null when the series ends by date. Shifting series count
 * from when it was done (from when it was due when skipped); the others never move.
 */
export function nextSlotAfter(r: Series, scheduled: string, actual: string | null): string | null {
  const rec = r.recurrence;
  if (!rec) return null;
  const next = r.onLate === 'shift' ? stepFrom(rec, actual ?? scheduled) : ruleNext(rec, r.startDate, r.time, scheduled, true);
  return !r.endDate || slotParts(next)[0] <= r.endDate ? next : null;
}

/** Completions (done or skipped) of each record so far: series that end after N times count them. */
export function completionCounts(completions: Completion[]) {
  const n = new Map<string, number>();
  for (const c of completions) if (!c.deletedAt) n.set(c.reminderId, (n.get(c.reminderId) ?? 0) + 1);
  return n;
}
/** How many more times a record repeats (Infinity without `endCount`). */
export const remainingOf = (r: Pick<Reminder, 'id' | 'endCount'>, counts: Map<string, number>) =>
  r.endCount == null ? Infinity : Math.max(0, r.endCount - (counts.get(r.id) ?? 0));
/** The fewest times left among a card's pets. */
export const cardRemaining = (card: { records: Pick<Reminder, 'id' | 'endCount'>[] }, counts: Map<string, number>) =>
  Math.min(...card.records.map((r) => remainingOf(r, counts)));

/** Writes the next slot into a record, or ends it (no next slot, or no times left). */
const advance = (r: Reminder, next: string | null, left: number): Reminder => {
  if (!next || left <= 0) return touch({ ...r, active: false });
  const [nextDate, nextTime] = slotParts(next);
  return touch({ ...r, nextDate, nextTime: isHourly(r) ? nextTime : null });
};

/** Completes a reminder on `actual` (a date, or date and time for hourly series): the completion and the updated reminder. */
export function completeReminder(r: Reminder, actual: string, note = '', counts = new Map<string, number>()) {
  const [date, time] = slotParts(actual);
  const completion: Completion = {
    ...newRecord(),
    reminderId: r.id,
    date,
    scheduledDate: r.nextDate,
    scheduledTime: r.nextTime ?? null,
    doneTime: isHourly(r) ? time : null,
    note,
    skipped: false,
  };
  const updated = advance(r, nextSlotAfter(r, slotOf(r), actual), remainingOf(r, counts) - 1);
  return { completion, updated, delayDays: daysBetween(r.nextDate, date) };
}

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
/** What the reminder form edits: shared by every pet of a group, except the next date (and dose). */
export type ReminderDef = Pick<
  Reminder,
  'name' | 'type' | 'customTypeId' | 'notes' | 'recurrence' | 'onLate' | 'startDate' | 'endDate' | 'endCount' | 'time' | 'nextDate'
> & {
  nextTime?: string | null; // hourly series only
};

/**
 * A card of the reminders list: the active records of one group that share the same next date.
 * Pets of a group start together and split into several cards when completed on different days.
 */
export type ReminderCard = {
  key: string;
  groupKey: string;
  nextDate: string;
  nextTime: string | null; // hourly series: the time of the next dose
  records: Reminder[]; // one per pet, in the pets' order
  petIds: string[];
} & Pick<Reminder, 'name' | 'type' | 'customTypeId' | 'notes' | 'recurrence' | 'onLate' | 'startDate' | 'endDate' | 'endCount' | 'time'>;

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
      const { name, type, customTypeId, notes, recurrence, onLate, startDate, endDate, endCount, time } = r;
      const nextTime = r.nextTime ?? null;
      c = { key, groupKey, nextDate: r.nextDate, nextTime, records: [], petIds: [], name, type, customTypeId, notes, recurrence, onLate, startDate, endDate, endCount, time };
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
  // overdue: gone by unresolved (to do or skip); today: still to come today; week: within 7 days.
  const bucket = late ? 'overdue' : days === 0 ? 'today' : days <= 7 ? 'week' : 'later';
  return { days, bucket } as { days: number; bucket: DueBucket };
}
export type DueBucket = 'overdue' | 'today' | 'week' | 'later';

/** The pet records to write when the form is saved (a new group when `card` is null). */
export function planReminderSave(def: ReminderDef, petIds: string[], card: ReminderCard | null, group: Reminder[], at = now()): Reminder[] {
  const rec = def.recurrence;
  const recurrence: Recurrence | null = rec?.unit === 'weeks' ? { ...rec, days: [...new Set(rec.days)].sort((a, b) => a - b) } : rec;
  const shared = {
    name: def.name.trim(),
    type: def.type,
    customTypeId: def.type === 'other' ? def.customTypeId : null,
    notes: def.notes.trim(),
    recurrence,
    onLate: def.onLate,
    startDate: def.startDate,
    endDate: recurrence ? def.endDate : null,
    endCount: recurrence && !def.endDate ? def.endCount : null, // one way to end at a time
    time: def.time || null,
  };
  const hourly = recurrence?.unit === 'hours';
  const nextTime = hourly ? (def.nextTime ?? shared.time) : null;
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
  // What, how it repeats, from when to when and at what time: the same for the whole group.
  // When next: this card only. The other cards keep their next date, moved onto the dates of a
  // series that keeps its dates; one past the new end finishes.
  for (const r of group)
    if (!r.deletedAt && r.active) {
      const from = r.nextTime || !hourly ? slotOf(r) : slotKey(r.nextDate, shared.time);
      const slot = recurrence && shared.onLate === 'skip' ? ruleNext(recurrence, shared.startDate, shared.time, from, false) : hourly ? from : r.nextDate;
      const [nextDate, time] = slotParts(slot);
      put(r, { ...shared, groupId, nextDate, nextTime: hourly ? time : null, active: !shared.endDate || nextDate <= shared.endDate });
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

/** One-off and shifting series: marks the chosen pets as done at `actual` (see completeReminder). */
export function completeCard(card: ReminderCard, petIds: string[], actual: string, note = '', counts = new Map<string, number>()) {
  const done = card.records.filter((r) => petIds.includes(r.petId)).map((r) => completeReminder(r, actual, note.trim(), counts));
  const next = nextSlotAfter(card, slotOf(card), actual);
  return {
    completions: done.map((d) => d.completion),
    reminders: done.map((d) => d.updated),
    delayDays: daysBetween(card.nextDate, slotParts(actual)[0]),
    nextDate: cardRemaining(card, counts) > 1 ? next : null,
  };
}

/**
 * Skips the next repetition of the chosen pets: nothing is done. A series that shifts keeps its
 * rhythm (counted from when it was due, whatever the day it is decided); a reminder that does not
 * repeat ends, like when it is done.
 */
export function skipCard(card: ReminderCard, petIds: string[], decidedOn = today(), note = '', counts = new Map<string, number>()) {
  // Series that keep their dates skip by marking dates (completeFixed). A one-off reminder skipped ends.
  if (keepsDates(card)) throw new Error('series that keep their dates are skipped with completeFixed');
  const next = nextSlotAfter(card, slotOf(card), null);
  const recs = card.records.filter((r) => petIds.includes(r.petId));
  return {
    completions: recs.map(
      (r): Completion => ({
        ...newRecord(),
        reminderId: r.id,
        date: decidedOn,
        scheduledDate: r.nextDate,
        scheduledTime: r.nextTime ?? null,
        doneTime: null,
        note: note.trim(),
        skipped: true,
      }),
    ),
    reminders: recs.map((r) => advance(r, next, remainingOf(r, counts) - 1)),
    nextDate: cardRemaining(card, counts) > 1 ? next : null,
  };
}

/**
 * Series that keep their dates: the slots still pending up to `now` (always at least the next
 * one). Dates count until their day; doses until their time. At most 100, and no more than the
 * times left.
 */
export function pendingSlots(card: Series & Pick<ReminderCard, 'nextDate' | 'nextTime'>, now = nowSlot(), remaining = Infinity): string[] {
  const out = [slotOf(card)];
  if (!keepsDates(card)) return out;
  const limit = isHourly(card) ? now : slotParts(now)[0];
  for (let d = nextSlotAfter(card, out[0], null); d && d <= limit && out.length < Math.min(100, remaining); d = nextSlotAfter(card, d, null)) out.push(d);
  return out;
}

/**
 * Series that keep their dates: marks the ticked slots (dates or doses) as done, or skipped.
 * They never move: pending slots before the last ticked one are recorded as skipped, later ones
 * stay pending.
 */
export function completeFixed(card: ReminderCard, petIds: string[], ticked: string[], skip: boolean, note = '', now = nowSlot(), counts = new Map<string, number>()) {
  if (!keepsDates(card) || !ticked.length) throw new Error('a series that keeps its dates, and at least one date');
  const day = slotParts(now)[0];
  const last = [...ticked].sort().at(-1)!;
  const slots = pendingSlots(card, last > now ? last : now, cardRemaining(card, counts)).filter((d) => d <= last);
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
        doneTime: null,
        note: note.trim(),
        skipped: skip || !ticked.includes(s),
      });
    }
    reminders.push(advance(r, next, remainingOf(r, counts) - slots.length));
  }
  const done = skip ? 0 : ticked.filter((s) => slots.includes(s)).length;
  return { completions, reminders, nextDate: cardRemaining(card, counts) > slots.length ? next : null, done, skipped: slots.length - done };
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
 * Days with a date (or doses) of a card between `from` and `to` (inclusive): the next one and the
 * following ones, up to the end date and the times left. Shifting series are projections (they
 * move when done late); the others are certain.
 */
export function occurrences(card: Series & Pick<ReminderCard, 'nextDate' | 'nextTime'>, from: string, to: string, remaining = Infinity): string[] {
  const out: string[] = [];
  const rec = card.recurrence;
  const first = slotOf(card);
  let slot: string | null = first;
  for (let k = 0; slot && k < Math.min(remaining, 5000); k++) {
    const d = slotParts(slot)[0];
    if (d > to || (card.endDate && d > card.endDate)) break;
    if (d >= from && out.at(-1) !== d) out.push(d);
    if (!rec) break;
    // Projections are counted from the next date each time, so month ends do not drift.
    slot = card.onLate === 'shift' ? stepFrom(rec, first, k + 1) : nextSlotAfter(card, slot, null);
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

/* ───────────────────────── Rules: medical history ─────────────────────────
 * The timeline mixes the pet's entries with its treatments: each series of a Treatment reminder
 * is a treatment period (start → end, doses done and skipped). Nothing is entered twice.
 */
export const HISTORY_TYPES = HistoryEntry.shape.type.options;
export type HistoryType = (typeof HISTORY_TYPES)[number];

export const isOngoing = (e: HistoryEntry, day = today()) => !e.deletedAt && e.endDate !== null && e.date <= day && day <= e.endDate;

/** An entry of the timeline. `start`/`end` are what is shown and sorted by. */
export type EntryItem = { kind: 'entry'; key: string; type: HistoryType; start: string; end: string | null; ongoing: boolean; entry: HistoryEntry };
/** A Treatment reminder series of the pet, seen as a period. */
export type TreatmentPeriod = {
  kind: 'treatment';
  key: string;
  type: 'treatment';
  start: string;
  /** End date, or for a finished series its last completion; null while it has no end. */
  end: string | null;
  ongoing: boolean;
  /** Not started yet: listed with the ongoing ones, not in the timeline. */
  upcoming: boolean;
  done: number;
  skipped: number;
  reminder: Reminder;
};
export type TimelineItem = EntryItem | TreatmentPeriod;

/** The pet's Treatment series as periods (every series, finished ones included). */
export function treatmentPeriods(reminders: Reminder[], completions: Completion[], petId: string, day = today()): TreatmentPeriod[] {
  const mine = reminders.filter((r) => !r.deletedAt && r.petId === petId && r.type === 'treatment');
  const byReminder = new Map<string, Completion[]>();
  for (const c of completions) if (!c.deletedAt) byReminder.set(c.reminderId, [...(byReminder.get(c.reminderId) ?? []), c]);
  return mine.map((r) => {
    const cs = byReminder.get(r.id) ?? [];
    const last = cs.reduce<string | null>((m, c) => (m === null || c.date > m ? c.date : m), null);
    return {
      kind: 'treatment',
      key: `t:${r.id}`,
      type: 'treatment',
      start: r.startDate,
      end: r.endDate ?? (r.active ? null : last),
      ongoing: r.active && r.startDate <= day,
      upcoming: r.active && r.startDate > day,
      done: cs.filter((c) => !c.skipped).length,
      skipped: cs.filter((c) => c.skipped).length,
      reminder: r,
    };
  });
}

const entryItem = (e: HistoryEntry, day: string): EntryItem => ({
  kind: 'entry',
  key: `e:${e.id}`,
  type: e.type,
  start: e.date,
  end: e.type === 'treatment' ? e.endDate : null,
  ongoing: e.type === 'treatment' && isOngoing(e, day),
  entry: e,
});

/** Newest first: by start, then by end (open ends first), entries before treatments on a tie. */
const byStartDesc = (a: TimelineItem, b: TimelineItem) =>
  b.start.localeCompare(a.start) || (b.end ?? '9999').localeCompare(a.end ?? '9999') || a.kind.localeCompare(b.kind) || a.key.localeCompare(b.key);

/**
 * The pet's timeline: its live entries and its treatment periods that have started, newest first;
 * and the treatments in course (ongoing first, then those about to start).
 */
export function historyTimeline(entries: HistoryEntry[], reminders: Reminder[], completions: Completion[], petId: string, day = today()) {
  const items: TimelineItem[] = [
    ...entries.filter((e) => !e.deletedAt && e.petId === petId).map((e) => entryItem(e, day)),
    ...treatmentPeriods(reminders, completions, petId, day),
  ];
  const timeline = items.filter((i) => !(i.kind === 'treatment' && i.upcoming)).sort(byStartDesc);
  const current = items
    .filter((i) => i.ongoing || (i.kind === 'treatment' && i.upcoming))
    .sort((a, b) => Number(!a.ongoing) - Number(!b.ongoing) || a.start.localeCompare(b.start) || a.key.localeCompare(b.key));
  return { timeline, current };
}

/** Problems still open: health logs without an end (or ending later) and body marks not removed, gone or closed. */
export type ActiveProblem =
  | { kind: 'log'; since: string; log: HealthLog; events: HealthLogEvent[] }
  | { kind: 'mark'; since: string; mark: BodyMark; status: MarkStatus; sizeMm: number | null };
type TrackingTables = Pick<Tables, 'healthLogs' | 'healthLogEvents' | 'bodyMarks' | 'bodyMarkNotes'>;

export function activeProblems(t: TrackingTables, petId: string, day = today()): ActiveProblem[] {
  const logs = t.healthLogs
    .filter((l) => !l.deletedAt && l.petId === petId && l.startDate <= day && isLogOpen(l, day))
    .map((log): ActiveProblem => ({ kind: 'log', since: log.startDate, log, events: eventsOf(t.healthLogEvents, log.id) }));
  const marks = t.bodyMarks
    .filter((m) => !m.deletedAt && m.petId === petId)
    .map((mark): ActiveProblem => ({ kind: 'mark', since: mark.detectedDate, mark, status: bodyMarkStatus(mark, t.bodyMarkNotes), sizeMm: markSizes(mark, t.bodyMarkNotes).at(-1)?.mm ?? null }))
    .filter((p) => p.kind === 'mark' && !isMarkClosed(p.status));
  return [...logs, ...marks].sort((a, b) => b.since.localeCompare(a.since));
}

/** The problems to keep an eye on: the active ones except the lumps known to be harmless. */
export const openProblems = (t: TrackingTables, petId: string, day = today()) =>
  activeProblems(t, petId, day).filter((p) => p.kind === 'log' || p.status !== 'benign');

/** What a vet needs to know, for the short and the extended summaries (the extended one adds the timeline and the latest dates). */
export type PetSummary = {
  pet: Pet;
  latestWeight: WeightEntry | null;
  current: TimelineItem[];
  problems: ActiveProblem[];
  /** Entries marked as relevant, newest first. */
  milestones: EntryItem[];
  timeline: TimelineItem[];
  /** Latest date something was done, per reminder type key (vaccine, other:<id>…; not treatments or food), newest first. */
  lastDates: [string, string][];
};

export function petSummary(
  t: Pick<Tables, 'weights' | 'reminders' | 'completions' | 'history'> & TrackingTables,
  pet: Pet,
  day = today(),
): PetSummary {
  const { timeline, current } = historyTimeline(t.history, t.reminders, t.completions, pet.id, day);
  const weights = sortedWeights(t.weights, pet.id);
  return {
    pet,
    latestWeight: weights.at(-1) ?? null,
    current,
    problems: activeProblems(t, pet.id, day),
    milestones: timeline.filter((i): i is EntryItem => i.kind === 'entry' && i.entry.relevant),
    timeline,
    // Treatments are already in the timeline, and food purchases say nothing to a vet.
    lastDates: [...lastDatesByType(t.reminders, t.completions, pet.id)]
      .filter(([key]) => key !== 'treatment' && key !== 'food')
      .sort((a, b) => b[1].localeCompare(a[1]) || a[0].localeCompare(b[0])),
  };
}

/** What the history form edits. */
export type HistoryInput = Pick<HistoryEntry, 'petId' | 'date' | 'endDate' | 'type' | 'title' | 'dosage' | 'description' | 'clinic' | 'relevant' | 'documents'>;

/** What was pasted as a link: the address in it, if any (sharing from Drive may add the file's name). */
export const linkIn = (s: string) => s.match(/https:\/\/\S+/)?.[0] ?? s.trim();
export const validLink = (s: string) => HistoryDocument.shape.url.safeParse(linkIn(s)).success;
/** A link that is not one, or a name without its link. */
export const documentError = (d: HistoryDocument) => (d.url.trim() ? !validLink(d.url) : !!d.name.trim());
export const documentsError = (ds: HistoryDocument[]) => ds.some(documentError);
export const cleanDocuments = (ds: HistoryDocument[]) => ds.map((d) => ({ name: d.name.trim(), url: linkIn(d.url) })).filter((d) => d.url);

/** Cleans what the form gives: trimmed texts; the end and the dosage only for treatments; no empty documents. */
export function cleanHistoryInput(i: HistoryInput): HistoryInput {
  const treatment = i.type === 'treatment';
  return {
    petId: i.petId,
    date: i.date,
    endDate: treatment && i.endDate ? i.endDate : null,
    type: i.type,
    title: i.title.trim(),
    dosage: treatment ? i.dosage.trim() : '',
    description: i.description.trim(),
    clinic: i.clinic.trim(),
    relevant: i.relevant,
    documents: cleanDocuments(i.documents),
  };
}

/** Problems in the form: a title, a date not in the future, and an end not before the start. */
export function historyErrors(i: HistoryInput, day = today()) {
  return {
    title: !i.title.trim(),
    date: !/^\d{4}-\d{2}-\d{2}$/.test(i.date) || i.date > day,
    end: i.type === 'treatment' && !!i.endDate && (!/^\d{4}-\d{2}-\d{2}$/.test(i.endDate) || i.endDate < i.date),
    documents: documentsError(i.documents),
  };
}

/* ───────────────────────── Rules: diet ───────────────────────── */
export type Meal = { date: string; meal: number; variantId: string | null; change: DietChange | null; segmentId: string | null; note: string };

/** Position of a meal, comparable as text ('2026-12-25#2'): meals are numbered 1 to 6. */
const mealKey = (d: string, m: number) => `${d}#${m}`;

/**
 * Last meal of a run of N meals from (date, meal), with `perDay` meals a day. Ending at the day's
 * last meal is stored as MAX_MEALS ("the whole day"), so it still covers that day if meals are added.
 */
export function segmentEnd(fromDate: string, fromMeal: number, meals: number, perDay: number): { toDate: string; toMeal: number } {
  const last = Math.min(fromMeal, perDay) - 1 + Math.max(1, meals) - 1;
  const toMeal = (last % perDay) + 1;
  return { toDate: addDays(fromDate, Math.floor(last / perDay)), toMeal: toMeal === perDay ? MAX_MEALS : toMeal };
}

/** Meals from (date, meal) to (toDate, toMeal), both included, with `perDay` meals a day. */
export function mealsBetween(fromDate: string, fromMeal: number, toDate: string, toMeal: number, perDay: number): number {
  return daysBetween(fromDate, toDate) * perDay + Math.min(toMeal, perDay) - Math.min(fromMeal, perDay) + 1;
}

/**
 * Resolves what was (or will be) eaten at each meal in [from, to], with `perDay` meals a day.
 * The segment that starts latest (tie: created latest) and covers the meal wins.
 */
export function resolveMeals(segments: DietSegment[], perDay: number, from: string, to: string): Meal[] {
  const ss = segments
    .filter((s) => !s.deletedAt)
    .map((s) => ({ s, start: mealKey(s.fromDate, s.fromMeal), end: s.toDate ? mealKey(s.toDate, s.toMeal ?? MAX_MEALS) : null }))
    .sort((a, b) => b.start.localeCompare(a.start) || b.s.createdAt.localeCompare(a.s.createdAt));
  const out: Meal[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    for (let k = 1; k <= perDay; k++) {
      const key = mealKey(d, k);
      const m = ss.find(({ start, end }) => start <= key && (end === null || key <= end))?.s;
      out.push({ date: d, meal: k, variantId: m?.variantId ?? null, change: m?.change ?? null, segmentId: m?.id ?? null, note: m?.note ?? '' });
    }
  }
  return out;
}

/** Live segments that start on a day (to undo a change from the calendar). */
export const segmentsStartingOn = (segments: DietSegment[], petId: string, day: string) =>
  segments.filter((s) => !s.deletedAt && s.petId === petId && s.fromDate === day).sort((a, b) => a.fromMeal - b.fromMeal || a.createdAt.localeCompare(b.createdAt));

/** Variants of a pet in the order they were created (their colour and short label follow it). */
export const petVariants = (variants: DietVariant[], petId: string) =>
  variants.filter((v) => !v.deletedAt && v.petId === petId).sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));

export const VARIANT_COLOURS = 8;
/** Colour slot of each variant of a pet (0 to 7), by creation order. */
export const variantColours = (variants: DietVariant[]) => new Map(variants.map((v, i) => [v.id, i % VARIANT_COLOURS]));

const LINK_WORDS = new Set(['y', 'e', 'de', 'del', 'con', 'and', 'with', 'of', '&', '+', '-', '/', '·']);
const capital = (s: string) => s.charAt(0).toLocaleUpperCase() + s.slice(1);

/**
 * Short label of each variant for the calendar (2–3 letters), from what tells the names apart:
 * the words every name starts with ("Food4Joe …") are left out. "pollo" → "Po", "toro y conejo" → "TC".
 * Repeated labels get a number.
 */
export function variantLabels(variants: DietVariant[]): Map<string, string> {
  const words = variants.map((v) => v.name.trim().split(/\s+/).filter(Boolean));
  const same = (a?: string, b?: string) => !!a && !!b && a.toLocaleLowerCase() === b.toLocaleLowerCase();
  let common = 0;
  if (words.length > 1) while (words.every((w) => w.length > common + 1 && same(w[common], words[0][common]))) common++;
  const raw = words.map((w) => {
    const rest = w.slice(common).filter((x) => !LINK_WORDS.has(x.toLocaleLowerCase()) && /[\p{L}\p{N}]/u.test(x));
    if (!rest.length) return capital((w[0] ?? '?').slice(0, 2));
    return rest.length === 1 ? capital(rest[0].slice(0, 2)) : rest.slice(0, 3).map((x) => x.charAt(0).toLocaleUpperCase()).join('');
  });
  const seen = new Map<string, number>();
  const out = new Map<string, string>();
  variants.forEach((v, i) => {
    const n = (seen.get(raw[i]) ?? 0) + 1;
    seen.set(raw[i], n);
    out.set(v.id, n === 1 ? raw[i] : `${raw[i]}${n}`);
  });
  return out;
}

/**
 * A cost worked out with the prices known so far, in cents (unrounded; null when none is known),
 * and the products left out because their price or package size is missing.
 */
export type PartialCost = { cents: number | null; missing: string[] };

/** Product names without repeats (ignoring case), in order. */
function uniqueNames(names: string[]) {
  const seen = new Map<string, string>();
  for (const n of names.map((x) => x.trim())) if (!seen.has(n.toLocaleLowerCase())) seen.set(n.toLocaleLowerCase(), n);
  return [...seen.values()];
}

/** Cost of one day of the variant: the foods of its mix with a known price. */
export function variantDayCost(v: DietVariant, foods: VariantFood[]): PartialCost {
  let cents: number | null = null;
  const missing: string[] = [];
  for (const f of foods) {
    if (f.variantId !== v.id || f.deletedAt) continue;
    if (f.packagePrice === null || !f.packageSizeG) missing.push(f.product);
    else cents = (cents ?? 0) + v.gramsPerDay * (f.percent / 100) * (f.packagePrice / f.packageSizeG);
  }
  return { cents, missing: uniqueNames(missing) };
}

export const DAYS_PER_MONTH = 30.4375;
export type Cost = { perDay: number; perWeek: number; perMonth: number };
const fromDaily = (perDay: number): Cost => ({ perDay, perWeek: perDay * 7, perMonth: perDay * DAYS_PER_MONTH });

/** Meals that count for the food cost and the amount: with a variant, and not "other food". */
const fedMeals = (meals: Meal[]) => meals.filter((m) => m.variantId && m.change !== 'other_food');

/**
 * Average FOOD cost of the resolved meals (null when none is recorded or no price is known).
 * Variants are alternatives, so one without its price is left out of the average instead of
 * counting as free: the average is that of the meals whose variant has every price or, while
 * there is none, that of the foods with a price in the others.
 */
export function foodCost(meals: Meal[], variants: DietVariant[], foods: VariantFood[]): { cost: Cost | null; missing: string[] } {
  const eaten = new Map<string, number>();
  for (const m of fedMeals(meals)) eaten.set(m.variantId!, (eaten.get(m.variantId!) ?? 0) + 1);
  const all = variants.filter((v) => eaten.has(v.id)).map((v) => ({ ...variantDayCost(v, foods), n: eaten.get(v.id)! }));
  const known = all.filter((c) => c.cents !== null);
  const full = known.filter((c) => !c.missing.length);
  const used = full.length ? full : known;
  const n = used.reduce((s, c) => s + c.n, 0);
  return { cost: n ? fromDaily(used.reduce((s, c) => s + c.cents! * c.n, 0) / n) : null, missing: uniqueNames(all.flatMap((c) => c.missing)) };
}

/** Grams of food on a day: each meal takes its share of its variant's daily amount. */
export function gramsOn(meals: Meal[], variants: DietVariant[], perDay: number): number {
  const byId = new Map(variants.map((v) => [v.id, v]));
  return fedMeals(meals).reduce((s, m) => s + (byId.get(m.variantId!)?.gramsPerDay ?? 0) / perDay, 0);
}

/* Supplements */
const isoWeekdayOf = (d: string) => ((new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7) + 1; // 1 = Monday

/** Whether a take is given on a day: every N days counted from the dosage's start, or on its weekdays. */
export const takeOn = (t: SupplementTake, from: string, day: string) =>
  day >= from && (t.days.unit === 'days' ? daysBetween(from, day) % t.days.every === 0 : t.days.days.includes(isoWeekdayOf(day)));

const inForce = (d: SupplementDosage, day: string) => !d.deletedAt && d.fromDate <= day && (d.toDate === null || day <= d.toDate);

/** Amount given on a day, in the supplement's unit ('all' counts once per meal). */
export function dosageAmountOn(d: SupplementDosage, day: string, perDay: number): number {
  if (!inForce(d, day)) return 0;
  return d.takes.reduce((s, t) => s + (takeOn(t, d.fromDate, day) ? t.dose * (t.meal === 'all' ? perDay : 1) : 0), 0);
}

/** Amount given in a week (for "11 a week"): every N days counts 7 / N times. */
export const weeklyAmount = (takes: SupplementTake[], perDay: number) =>
  takes.reduce((s, t) => s + t.dose * (t.meal === 'all' ? perDay : 1) * (t.days.unit === 'days' ? 7 / t.days.every : t.days.days.length), 0);

/** Cost of one unit of the supplement in cents; null while its price or package size is missing. */
export const unitCost = (s: Supplement) => (s.packagePrice === null || !s.unitsPerPackage ? null : s.packagePrice / s.unitsPerPackage);

/** Cost of the supplements a pet is given on a day; null cents when none with a known price is given. */
export function supplementsDailyCost(sups: Supplement[], dosages: SupplementDosage[], petId: string, day: string, perDay: number): PartialCost {
  let cents: number | null = null;
  const missing: string[] = [];
  for (const s of sups) {
    if (s.deletedAt || s.petId !== petId) continue;
    const amount = dosages.reduce((sum, d) => sum + (d.supplementId === s.id ? dosageAmountOn(d, day, perDay) : 0), 0);
    if (!amount) continue;
    const u = unitCost(s);
    if (u === null) missing.push(s.product);
    else cents = (cents ?? 0) + amount * u;
  }
  return { cents, missing: uniqueNames(missing) };
}

/** Parts are null when nothing in them has a known price; `missing`: what each part leaves out. */
export type DietCost = { food: Cost | null; supplements: Cost | null; total: Cost | null; missing: { food: string[]; supplements: string[] } };

/**
 * Average food + supplements cost in [from, to], with the prices known so far.
 * Supplements are averaged from the first day any of them was given, so a new pet's cost is not diluted.
 */
export function totalCost(a: {
  meals: Meal[]; variants: DietVariant[]; foods: VariantFood[]; mealsPerDay: number;
  supplements: Supplement[]; dosages: SupplementDosage[]; petId: string; from: string; to: string;
}): DietCost {
  const food = foodCost(a.meals, a.variants, a.foods);
  const mine = new Set(a.supplements.filter((s) => !s.deletedAt && s.petId === a.petId).map((s) => s.id));
  const starts = a.dosages.filter((d) => !d.deletedAt && mine.has(d.supplementId)).map((d) => d.fromDate).sort();
  const from = starts.length && starts[0] > a.from ? starts[0] : a.from;
  let sum = 0;
  let days = 0;
  let known = false;
  const left = new Set<string>(); // products given without a known price
  for (let d = from; d <= a.to; d = addDays(d, 1), days++) {
    const c = supplementsDailyCost(a.supplements, a.dosages, a.petId, d, a.mealsPerDay);
    if (c.cents !== null) known = true;
    sum += c.cents ?? 0;
    c.missing.forEach((m) => left.add(m));
  }
  const missing = { food: food.missing, supplements: uniqueNames(a.supplements.map((s) => s.product).filter((p) => left.has(p.trim()))) };
  // Nothing given costs nothing; something given without any price is not known.
  const supplements = known || !left.size ? fromDaily(days ? sum / days : 0) : null;
  const total = food.cost || known ? fromDaily((food.cost?.perDay ?? 0) + (supplements?.perDay ?? 0)) : null;
  return { food: food.cost, supplements, total, missing };
}

/** Latest date (<= today) on which each variant was eaten. */
export function lastVariantDate(meals: Meal[], day = today()) {
  const m = new Map<string, string>();
  for (const x of meals) if (x.variantId && x.date <= day && (!m.has(x.variantId) || m.get(x.variantId)! < x.date)) m.set(x.variantId, x.date);
  return m;
}

const LOOKAROUND = 400; // days searched for the previous or next take (every N days goes up to 999)

/** Latest date (<= day) on which each supplement was given. */
export function lastSupplementDate(dosages: SupplementDosage[], day = today()) {
  const m = new Map<string, string>();
  for (const d of dosages) {
    if (d.deletedAt || d.fromDate > day) continue;
    const top = d.toDate === null || d.toDate > day ? day : d.toDate;
    for (let x = top, i = 0; x >= d.fromDate && i < LOOKAROUND; x = addDays(x, -1), i++) {
      if (!d.takes.some((t) => takeOn(t, d.fromDate, x))) continue;
      if (!m.has(d.supplementId) || m.get(d.supplementId)! < x) m.set(d.supplementId, x);
      break;
    }
  }
  return m;
}

/** Next date (>= day) on which each supplement will be given, while a dosage is in force. */
export function nextSupplementDate(dosages: SupplementDosage[], day = today()) {
  const m = new Map<string, string>();
  for (const d of dosages) {
    if (d.deletedAt || (d.toDate !== null && d.toDate < day)) continue;
    for (let x = d.fromDate > day ? d.fromDate : day, i = 0; (d.toDate === null || x <= d.toDate) && i < LOOKAROUND; x = addDays(x, 1), i++) {
      if (!d.takes.some((t) => takeOn(t, d.fromDate, x))) continue;
      if (!m.has(d.supplementId) || m.get(d.supplementId)! > x) m.set(d.supplementId, x);
      break;
    }
  }
  return m;
}

/** What goes with each meal on a day, and what goes with no meal in particular. */
export type DayTakes = { meals: { supplementId: string; dose: number }[][]; free: { supplementId: string; dose: number }[] };

export function takesOn(supplements: Supplement[], dosages: SupplementDosage[], petId: string, day: string, perDay: number): DayTakes {
  const mine = new Map(supplements.filter((s) => !s.deletedAt && s.petId === petId).map((s) => [s.id, s]));
  const meals: Map<string, number>[] = Array.from({ length: perDay }, () => new Map());
  const free = new Map<string, number>();
  const add = (into: Map<string, number>, id: string, dose: number) => into.set(id, (into.get(id) ?? 0) + dose);
  for (const d of dosages) {
    if (!mine.has(d.supplementId) || !inForce(d, day)) continue;
    for (const t of d.takes) {
      if (!takeOn(t, d.fromDate, day)) continue;
      if (t.meal === 'any') add(free, d.supplementId, t.dose);
      else if (t.meal === 'all') meals.forEach((m) => add(m, d.supplementId, t.dose));
      else add(meals[t.meal === 'first' ? 0 : perDay - 1], d.supplementId, t.dose);
    }
  }
  // In the order the supplements were added.
  const order = new Map([...mine.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)).map((s, i) => [s.id, i]));
  const list = (m: Map<string, number>) => [...m].sort((a, b) => order.get(a[0])! - order.get(b[0])!).map(([supplementId, dose]) => ({ supplementId, dose }));
  return { meals: meals.map(list), free: list(free) };
}

/**
 * Changes the dosage from a date: closes the current one the day before and creates the new one.
 * From the same day the current one started, the current one is just replaced.
 */
export function changeDosage(current: SupplementDosage | null, next: Pick<SupplementDosage, 'supplementId' | 'fromDate' | 'takes' | 'note'>, at = now()) {
  if (current && current.fromDate >= next.fromDate)
    return { closed: null, created: { ...current, takes: next.takes, note: next.note, fromDate: next.fromDate, updatedAt: at } as SupplementDosage };
  const closed = current ? { ...current, toDate: addDays(next.fromDate, -1), updatedAt: at } : null;
  return { closed, created: { ...newRecord(), createdAt: at, updatedAt: at, ...next, toDate: null } as SupplementDosage };
}

/** Same takes (to know whether the dosage changed). */
export const sameTakes = (a: SupplementTake[], b: SupplementTake[]) => canonical(a) === canonical(b);

/* ───────────────────────── Rules: health logs ───────────────────────── */
export type LogType = (typeof LOG_TYPES)[number];

/** Without an end, or ending later: a log finished today is no longer open. */
export const isLogOpen = (l: Pick<HealthLog, 'endDate'>, day = today()) => l.endDate === null || l.endDate > day;

/** Live events of a log, newest first (those without a time, after the others of their day). */
export const eventsOf = (events: HealthLogEvent[], logId: string) =>
  events
    .filter((e) => e.healthLogId === logId && !e.deletedAt)
    .sort((a, b) => b.date.localeCompare(a.date) || (b.time ?? '').localeCompare(a.time ?? '') || b.createdAt.localeCompare(a.createdAt));

/** The log a quick note goes to: the pet's open one of that type; of several, the one started last. */
export const logForEvent = (logs: HealthLog[], petId: string, type: LogType, day = today()) =>
  logs
    .filter((l) => !l.deletedAt && l.petId === petId && l.type === type && isLogOpen(l, day))
    .sort((a, b) => b.startDate.localeCompare(a.startDate) || b.createdAt.localeCompare(a.createdAt))[0];

/** The dates a log needs to hold an event of `day`: it starts earlier or ends later if necessary. */
export const stretchLog = (l: Pick<HealthLog, 'startDate' | 'endDate'>, day: string) => ({
  startDate: day < l.startDate ? day : l.startDate,
  endDate: l.endDate !== null && day > l.endDate ? day : l.endDate,
});

/** How many events of each kind, most frequent first. */
export function subtypeCounts(events: Pick<HealthLogEvent, 'subtype'>[]): [string, number][] {
  const n = new Map<string, number>();
  for (const e of events) n.set(e.subtype, (n.get(e.subtype) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

const monthsFrom = (from: string, to: string) => {
  const out: string[] = [];
  let [y, m] = from.split('-').map(Number);
  for (let k = from; k <= to; k = `${y}-${String(m).padStart(2, '0')}`) {
    out.push(k);
    if (++m > 12) [y, m] = [y + 1, 1];
  }
  return out;
};

/**
 * Events per period, for the chart: the last 12 months, or everything since the first event, per
 * month up to two years and per year beyond. Keys: '2026-12' or '2026'. Empty periods are included.
 */
export function eventsPerPeriod(events: Pick<HealthLogEvent, 'date'>[], range: 'year' | 'all', day = today()): { key: string; n: number }[] {
  const month = day.slice(0, 7);
  const yearAgo = addMonthKey(month, -11);
  const first = events.reduce((a, e) => (e.date.slice(0, 7) < a ? e.date.slice(0, 7) : a), month);
  let keys = monthsFrom(range === 'year' ? yearAgo : first < yearAgo ? first : yearAgo, month);
  if (keys.length > 24) keys = [...new Set(keys.map((k) => k.slice(0, 4)))];
  const n = new Map(keys.map((k) => [k, 0]));
  for (const e of events) {
    const k = e.date.slice(0, keys[0].length);
    if (n.has(k)) n.set(k, n.get(k)! + 1);
  }
  return keys.map((key) => ({ key, n: n.get(key)! }));
}
const addMonthKey = (key: string, by: number) => {
  const [y, m] = key.split('-').map(Number);
  const i = y * 12 + m - 1 + by;
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;
};

/** What the forms of a log and of an event edit. */
export type LogInput = Pick<HealthLog, 'petId' | 'type' | 'title' | 'startDate' | 'endDate' | 'note'>;
export type EventInput = Pick<HealthLogEvent, 'healthLogId' | 'date' | 'time' | 'subtype' | 'durationSeconds' | 'note' | 'documents'>;

const isDate = (s: string | null) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);

export const logErrors = (i: LogInput, day = today()) => ({
  date: !isDate(i.startDate) || i.startDate > day,
  end: !!i.endDate && (!isDate(i.endDate) || i.endDate < i.startDate),
});
export const eventErrors = (i: EventInput, slot = nowSlot()) => {
  const [day, time] = slotParts(slot);
  return {
    subtype: !i.subtype.trim(),
    date: !isDate(i.date) || i.date > day || (i.date === day && !!i.time && !!time && i.time > time),
    documents: documentsError(i.documents),
  };
};

/* ───────────────────────── Rules: body marks ───────────────────────── */
export type MarkKind = BodyMark['kind'];
export type MarkStatus = BodyMarkNote['status'];
export type View = (typeof VIEWS)[number];

/** Live notes of a mark, newest first. */
export const notesOf = (notes: BodyMarkNote[], markId: string) =>
  notes
    .filter((n) => n.bodyMarkId === markId && !n.deletedAt)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));

export const bodyMarkStatus = (m: BodyMark, notes: BodyMarkNote[]): MarkStatus => notesOf(notes, m.id)[0]?.status ?? INITIAL_MARK_STATUS[m.kind];

/** Nothing left to follow: removed, gone or closed. */
export const isMarkClosed = (status: string) => status === 'removed' || status === 'gone' || status === 'closed';

/** Colour of a status: what needs attention, what is being watched, what is known to be harmless, what is over. */
export type MarkTone = 'alert' | 'watch' | 'calm' | 'done';
export const markTone = (s: MarkStatus): MarkTone =>
  s === 'open' || s === 'study' ? 'alert' : s === 'healing' || s === 'observation' ? 'watch' : s === 'benign' ? 'calm' : 'done';

/** Sizes noted over time, oldest first: the initial one and those of its notes. */
export const markSizes = (m: BodyMark, notes: BodyMarkNote[]) => [
  ...(m.initialSizeMm ? [{ date: m.detectedDate, mm: m.initialSizeMm }] : []),
  ...notesOf(notes, m.id)
    .reverse()
    .flatMap((n) => (n.sizeMm ? [{ date: n.date, mm: n.sizeMm }] : [])),
];

/** The closest status of the other kind, when a lump turns out to be a wound or the other way round. */
export const statusForKind = (s: MarkStatus, kind: MarkKind): MarkStatus => {
  if ((MARK_STATUSES[kind] as readonly string[]).includes(s)) return s;
  const map: Record<MarkStatus, MarkStatus> = {
    observation: 'open',
    study: 'open',
    benign: 'healing',
    removed: 'closed',
    gone: 'closed',
    open: 'observation',
    healing: 'observation',
    closed: 'gone',
  };
  return map[s];
};

/** Silhouette of a species. A mark keeps the one it was drawn on. */
export const templateOf = (species: Pet['species']) => `${species}-v1`;

/** What the forms of a mark and of a note edit. */
export type MarkInput = Pick<
  BodyMark,
  'petId' | 'kind' | 'subtype' | 'template' | 'view' | 'x' | 'y' | 'detectedDate' | 'initialSizeMm' | 'description' | 'treatment' | 'documents'
>;
export type NoteInput = Pick<BodyMarkNote, 'bodyMarkId' | 'date' | 'text' | 'status' | 'sizeMm' | 'documents'>;

export const markErrors = (i: Omit<MarkInput, 'x' | 'y'> & { x: number | null; y: number | null }, day = today()) => ({
  place: i.x === null || i.y === null,
  date: !isDate(i.detectedDate) || i.detectedDate > day,
  documents: documentsError(i.documents),
});
export const noteErrors = (i: NoteInput, detected: string, day = today()) => ({
  text: !i.text.trim(),
  date: !isDate(i.date) || i.date > day,
  early: isDate(i.date) && i.date < detected,
  documents: documentsError(i.documents),
});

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
  /**
   * 3 → 4: `schedule` becomes `recurrence` + `onLate`, keeping how each series behaves:
   * once → no recurrence; interval → every N of its unit, shifting (counted from when done), its
   * day taken from the next date; weekly / monthly / yearly fixed dates and hourly doses → the same
   * rule, keeping their dates. The end date stays; `endCount` is null and completions get
   * `doneTime: null`. Timestamps are kept, so both phones migrate to the same records.
   */
  3: (f) => {
    const tables = { ...f.tables };
    tables.reminders = (tables.reminders ?? []).map((r: any) => {
      const { schedule: s, ...rest } = r;
      const [, m, d] = String(r.nextDate).split('-').map(Number);
      const wd = ((new Date(r.nextDate + 'T12:00:00Z').getUTCDay() + 6) % 7) + 1;
      let recurrence: any = null;
      let onLate = r.type === 'treatment' ? 'skip' : 'shift';
      if (s?.kind === 'interval') {
        onLate = 'shift';
        recurrence =
          s.unit === 'weeks'
            ? { unit: 'weeks', every: s.every, days: [wd] }
            : s.unit === 'months'
              ? { unit: 'months', every: s.every, day: d }
              : s.unit === 'years'
                ? { unit: 'years', every: s.every, month: m, day: d }
                : { unit: 'days', every: s.every };
      } else if (s?.kind === 'weekly') [recurrence, onLate] = [{ unit: 'weeks', every: 1, days: s.days }, 'skip'];
      else if (s?.kind === 'monthly') [recurrence, onLate] = [{ unit: 'months', every: 1, day: s.day }, 'skip'];
      else if (s?.kind === 'yearly') [recurrence, onLate] = [{ unit: 'years', every: 1, month: s.month, day: s.day }, 'skip'];
      else if (s?.kind === 'hourly') [recurrence, onLate] = [{ unit: 'hours', every: s.every }, 'skip'];
      return { ...rest, recurrence, onLate, endDate: recurrence ? r.endDate : null, endCount: null };
    });
    tables.completions = (tables.completions ?? []).map((c: any) => ({ ...c, doneTime: null }));
    return { ...f, schemaVersion: 4, tables };
  },
  /**
   * 4 → 5 (diet): grams per meal × the pet's meals per day become grams per day; a segment of N
   * meals ends at its last meal (counted with the pet's meals per day); a dosage of a dose × times
   * per day becomes one take: with every meal when the times are the pet's meals, else with no
   * particular meal (the daily amount), every N days when it was less than once a day.
   * Timestamps are kept, so both phones migrate to the same records.
   */
  4: (f) => {
    const tables = { ...f.tables };
    const perDay = new Map<string, number>((tables.pets ?? []).map((p: any) => [p.id, p.mealsPerDay ?? 2]));
    const mealsOf = (petId: string) => perDay.get(petId) ?? 2;
    tables.dietVariants = (tables.dietVariants ?? []).map((v: any) => {
      const { gramsPerMeal, ...rest } = v;
      return { ...rest, gramsPerDay: gramsPerMeal * mealsOf(v.petId) };
    });
    tables.dietSegments = (tables.dietSegments ?? []).map((s: any) => {
      const { meals, ...rest } = s;
      return { ...rest, ...(meals == null ? { toDate: null, toMeal: null } : segmentEnd(s.fromDate, s.fromMeal, meals, mealsOf(s.petId))) };
    });
    const supPet = new Map<string, string>((tables.supplements ?? []).map((x: any) => [x.id, x.petId]));
    tables.supplementDosages = (tables.supplementDosages ?? []).map((d: any) => {
      const { dose, timesPerDay, ...rest } = d;
      const n = mealsOf(supPet.get(d.supplementId) ?? '');
      const take =
        timesPerDay < 1
          ? { dose, meal: 'any', days: { unit: 'days', every: Math.max(1, Math.round(1 / timesPerDay)) } }
          : timesPerDay === n && n > 1
            ? { dose, meal: 'all', days: { unit: 'days', every: 1 } }
            : { dose: Math.round(dose * timesPerDay * 1000) / 1000, meal: 'any', days: { unit: 'days', every: 1 } };
      return { ...rest, takes: [take] };
    });
    return { ...f, schemaVersion: 5, tables };
  },
  /** 5 → 6: history entries get an empty list of documents. Timestamps are kept. */
  5: (f) => {
    const tables = { ...f.tables };
    tables.history = (tables.history ?? []).map((h: any) => ({ ...h, documents: [] }));
    return { ...f, schemaVersion: 6, tables };
  },
  /** 6 → 7: the new fields of health tracking, empty. Timestamps are kept. */
  6: (f) => {
    const add = (rows: any[] | undefined, extra: object) => (rows ?? []).map((r) => ({ ...r, ...extra }));
    const tables = {
      ...f.tables,
      healthLogs: add(f.tables.healthLogs, { title: '' }),
      healthLogEvents: add(f.tables.healthLogEvents, { durationSeconds: null, documents: [] }),
      bodyMarks: add(f.tables.bodyMarks, { documents: [] }),
      bodyMarkNotes: add(f.tables.bodyMarkNotes, { sizeMm: null, documents: [] }),
    };
    return { ...f, schemaVersion: 7, tables };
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
  for (const r of alive('reminders')) if (r.recurrence?.unit === 'hours' && (!r.time || (r.active && !r.nextTime))) err('reminders', r.id, 'check.doseTimeMissing');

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
    const v = s.variantId ? variants.get(s.variantId) : undefined;
    if (v && v.petId !== s.petId) err('dietSegments', s.id, 'check.variantOfOtherPet');
    if (!s.variantId && s.change !== 'other_food') err('dietSegments', s.id, 'check.segmentWithoutVariant');
    if ((s.toDate === null) !== (s.toMeal === null)) err('dietSegments', s.id, 'check.segmentEndIncomplete');
    else if (s.toDate !== null && `${s.toDate}#${s.toMeal}` < `${s.fromDate}#${s.fromMeal}`) err('dietSegments', s.id, 'check.endBeforeStart');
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
