import { readFileSync } from 'node:fs';
import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';

/** A real export made with schema 1 (phase 2, before fixed dates and the user's own types). */
const SAMPLE_1 = readFileSync(new URL('../samples/schema-1.json', import.meta.url), 'utf8');
/** A real export made with schema 2 (fixed dates, own types incl. one named "Medicación"). */
const SAMPLE_2 = readFileSync(new URL('../samples/schema-2.json', import.meta.url), 'utf8');
/** A real export made with schema 3 (doses every N hours, the Treatment type, every kind of schedule). */
const SAMPLE_3 = readFileSync(new URL('../samples/schema-3.json', import.meta.url), 'utf8');
/**
 * A schema-4 export: the schema-3 sample as schema 4 left it, plus diet records in schema-4 shapes
 * (grams per meal, segments of N meals, dose × times per day), which no screen could create yet.
 */
const SAMPLE_4 = readFileSync(new URL('../samples/schema-4.json', import.meta.url), 'utf8');
/** The schema-4 sample as schema 5 left it, plus medical history entries (one deleted). */
const SAMPLE_5 = readFileSync(new URL('../samples/schema-5.json', import.meta.url), 'utf8');
/** The schema-5 sample as schema 6 left it, plus health tracking records in schema-6 shapes. */
const SAMPLE_6 = readFileSync(new URL('../samples/schema-6.json', import.meta.url), 'utf8');

// Stores of the database at version 1, as released.
const V1_STORES = {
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
  meta: 'key',
};

describe('schema 1 → 2', async () => {
  const S = await import('../src/lib/schema');

  it('imports a schema-1 export: schedules, start dates and the user\'s own types', async () => {
    const r = await S.readFile(SAMPLE_1);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const { tables } = r.file;
    expect(r.file.schemaVersion).toBe(S.SCHEMA_VERSION);
    expect(tables.reminderTypes.map((x) => x.name).sort()).toEqual(['Collar', 'Peluquería']);
    const collarType = tables.reminderTypes.find((x) => x.name === 'Collar')!;
    expect(collarType.id).toBe(S.stableUuid('reminderType:collar'));
    expect(collarType).toMatchObject({ createdAt: '2020-01-01T00:00:00.000Z', updatedAt: '2020-01-01T00:00:00.000Z', deletedAt: null });

    const byName = (n: string) => tables.reminders.filter((x) => x.name === n);
    // Done on 4 Aug (scheduled 1 Aug), then skipped: the series started on 1 Aug, for both dogs.
    const every4 = { unit: 'months', every: 4, day: 4 }; // its day: that of the next date (4 Apr)
    expect(byName('Collar antiparasitario').map((x) => [x.customTypeId, x.startDate, x.recurrence, x.onLate])).toEqual([
      [collarType.id, '2026-08-01', every4, 'shift'],
      [collarType.id, '2026-08-01', every4, 'shift'],
    ]);
    // A group split over two dates shares the earliest start.
    expect(byName('Vacuna anual (polivalente)').map((x) => [x.startDate, x.nextDate]).sort()).toEqual([
      ['2026-12-01', '2026-12-01'],
      ['2026-12-01', '2027-12-09'],
    ]);
    expect(byName('Revisión dental')[0]).toMatchObject({ recurrence: null, onLate: 'shift', startDate: '2026-12-20', customTypeId: null });
    expect(tables.reminders.every((x) => x.endDate === null && x.time === null && !('repeat' in x) && !('customType' in x) && !('schedule' in x))).toBe(true);
    expect(S.checkConsistency(tables).filter((p) => p.level === 'error')).toEqual([]);
  });

  it('gives both phones exactly the same records, so syncing them changes nothing', async () => {
    const a = await S.readFile(SAMPLE_1);
    const b = await S.readFile(SAMPLE_1);
    if (!a.ok || !b.ok) throw new Error('not imported');
    expect(S.canonical(a.file.tables)).toBe(S.canonical(b.file.tables));
    const plan = S.planMerge(a.file.tables, b.file.tables, null);
    expect(plan.conflicts).toEqual([]);
    expect([plan.added, plan.updated]).toEqual([0, 0]);
  });

  it('upgrades the phone\'s own database in place', async () => {
    const sample = JSON.parse(SAMPLE_1);
    const old = new Dexie('pet-health-record');
    old.version(1).stores(V1_STORES);
    await old.open();
    for (const [name, rows] of Object.entries(sample.tables as Record<string, unknown[]>)) if (rows.length) await old.table(name).bulkAdd(rows);
    old.close();

    await S.db.open();
    const reminders = await S.db.reminders.toArray();
    const types = await S.db.reminderTypes.toArray();
    expect(types.map((x) => x.id).sort()).toEqual([S.stableUuid('reminderType:collar'), S.stableUuid('reminderType:peluquería')].sort());
    for (const r of reminders) expect(S.Reminder.safeParse(r).success).toBe(true);
    // Same result as importing the file.
    const imported = await S.readFile(SAMPLE_1);
    if (!imported.ok) throw new Error('not imported');
    const sortById = <T extends { id: string }>(l: T[]) => [...l].sort((x, y) => x.id.localeCompare(y.id));
    expect(sortById(reminders)).toEqual(sortById(imported.file.tables.reminders));
    expect(sortById(types)).toEqual(sortById(imported.file.tables.reminderTypes));
  });

  it('makes stable, valid UUIDs', () => {
    const id = S.stableUuid('reminderType:collar');
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(S.stableUuid('reminderType:collar')).toBe(id);
    expect(S.stableUuid('reminderType:collares')).not.toBe(id);
  });
});

describe('schema 2 → 3', async () => {
  const S = await import('../src/lib/schema');
  const sortById = <T extends { id: string }>(l: T[]) => [...l].sort((x, y) => x.id.localeCompare(y.id));

  it('turns an own type named "Medicación" into the Treatment type and adds the dose fields', async () => {
    const before = JSON.parse(SAMPLE_2).tables;
    const r = await S.readFile(SAMPLE_2);
    if (!r.ok) throw new Error('not imported');
    const { tables } = r.file;
    expect(r.file.schemaVersion).toBe(S.SCHEMA_VERSION);
    const pill = tables.reminders.find((x) => x.name === 'Pastilla del corazón')!;
    expect(pill).toMatchObject({ type: 'treatment', customTypeId: null, nextTime: null, recurrence: { unit: 'weeks', every: 1, days: [1, 3] }, onLate: 'skip', time: '09:00' });
    expect(pill.updatedAt).toBe(before.reminders.find((x: { id: string }) => x.id === pill.id).updatedAt);
    const medic = tables.reminderTypes.find((x) => x.name === 'Medicación')!;
    expect(medic.deletedAt).toBe(medic.updatedAt);
    // Other own types are untouched.
    const collar = tables.reminderTypes.find((x) => x.name === 'Collar')!;
    expect(collar.deletedAt).toBeNull();
    expect(tables.reminders.filter((x) => x.name === 'Collar antiparasitario').every((x) => x.type === 'other' && x.customTypeId === collar.id)).toBe(true);
    expect(tables.completions.every((c) => c.scheduledTime === null && c.doneTime === null)).toBe(true);
    expect(S.checkConsistency(tables).filter((p) => p.level === 'error')).toEqual([]);
  });

  it('gives both phones exactly the same records', async () => {
    const a = await S.readFile(SAMPLE_2);
    const b = await S.readFile(SAMPLE_2);
    if (!a.ok || !b.ok) throw new Error('not imported');
    const plan = S.planMerge(a.file.tables, b.file.tables, null);
    expect(plan.conflicts).toEqual([]);
    expect([plan.added, plan.updated]).toEqual([0, 0]);
  });

  it('upgrades the phone\'s own database from version 2', async () => {
    S.db.close();
    await Dexie.delete('pet-health-record');
    const sample = JSON.parse(SAMPLE_2);
    const old = new Dexie('pet-health-record');
    old.version(1).stores(V1_STORES);
    old.version(2).stores({ reminderTypes: 'id, updatedAt' });
    await old.open();
    for (const [name, rows] of Object.entries(sample.tables as Record<string, unknown[]>)) if (rows.length) await old.table(name).bulkAdd(rows);
    old.close();

    await S.db.open();
    const imported = await S.readFile(SAMPLE_2);
    if (!imported.ok) throw new Error('not imported');
    expect(sortById(await S.db.reminders.toArray())).toEqual(sortById(imported.file.tables.reminders));
    expect(sortById(await S.db.completions.toArray())).toEqual(sortById(imported.file.tables.completions));
    expect(sortById(await S.db.reminderTypes.toArray())).toEqual(sortById(imported.file.tables.reminderTypes));
  });
});

describe('schema 3 → 4', async () => {
  const S = await import('../src/lib/schema');
  const sortById = <T extends { id: string }>(l: T[]) => [...l].sort((x, y) => x.id.localeCompare(y.id));
  const imported = async () => {
    const r = await S.readFile(SAMPLE_3);
    if (!r.ok) throw new Error('not imported');
    return r.file;
  };

  it('turns each schedule into a repetition that behaves the same: intervals shift, fixed dates and doses keep their dates', async () => {
    const before = JSON.parse(SAMPLE_3).tables;
    const file = await imported();
    expect(file.schemaVersion).toBe(S.SCHEMA_VERSION);
    const { tables } = file;
    const rows = tables.reminders
      .map((x) => [x.name, x.nextDate, x.recurrence, x.onLate, x.endDate, x.endCount] as const)
      .sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));
    expect(rows).toEqual([
      ['Antibiótico', '2026-12-11', { unit: 'hours', every: 8 }, 'skip', '2026-12-16', null],
      ['Arena', '2026-12-05', { unit: 'days', every: 10 }, 'shift', null, null],
      ['Arena', '2026-12-05', { unit: 'days', every: 10 }, 'shift', null, null],
      ['Cepillado', '2026-12-03', { unit: 'weeks', every: 3, days: [4] }, 'shift', null, null], // a Thursday
      ['Collar antiparasitario', '2026-12-04', { unit: 'months', every: 4, day: 4 }, 'shift', '2027-12-31', null],
      ['Collar antiparasitario', '2026-12-04', { unit: 'months', every: 4, day: 4 }, 'shift', '2027-12-31', null],
      ['Pastilla del corazón', '2026-12-14', { unit: 'weeks', every: 1, days: [1, 3] }, 'skip', '2027-02-28', null],
      ['Pienso (saco 12 kg)', '2026-12-31', { unit: 'months', every: 1, day: 31 }, 'skip', null, null],
      ['Pienso (saco 12 kg)', '2026-12-31', { unit: 'months', every: 1, day: 31 }, 'skip', null, null],
      ['Revisión dental', '2026-12-20', null, 'shift', null, null],
      ['Vacuna anual (polivalente)', '2026-12-01', { unit: 'years', every: 1, month: 12, day: 1 }, 'shift', null, null],
      ['Vacuna anual (polivalente)', '2027-12-09', { unit: 'years', every: 1, month: 12, day: 9 }, 'shift', null, null],
      ['Vacuna de la rabia', '2027-01-01', { unit: 'years', every: 1, month: 1, day: 1 }, 'skip', null, null],
    ]);
    const doses = tables.reminders.find((x) => x.name === 'Antibiótico')!;
    expect(doses).toMatchObject({ nextTime: '00:00', time: '08:00', type: 'treatment' });
    for (const r of tables.reminders) {
      expect('schedule' in r).toBe(false);
      expect(r.updatedAt).toBe(before.reminders.find((x: { id: string }) => x.id === r.id).updatedAt);
    }
    expect(tables.completions).toHaveLength(9);
    expect(tables.completions.every((c) => c.doneTime === null)).toBe(true);
    expect(S.checkConsistency(tables).filter((p) => p.level === 'error')).toEqual([]);
  });

  it('keeps how each series moves on', async () => {
    const { tables } = await imported();
    const order = S.PREDEFINED_PETS.map((p) => p.id);
    const card = (name: string) => S.reminderCards(tables.reminders, order).find((c) => c.name === name)!;
    // Every 10 days, done 2 days late: 10 days from then.
    expect(S.completeCard(card('Arena'), card('Arena').petIds, '2026-12-07').nextDate).toBe('2026-12-17');
    // Mondays and Wednesdays: the dates gone by stay pending and never move.
    expect(S.pendingSlots(card('Pastilla del corazón'), '2026-12-18')).toEqual(['2026-12-14', '2026-12-16']);
    // Every 8 hours from 08:00: the dose after midnight is at 08:00.
    const doses = card('Antibiótico');
    expect(S.nextSlotAfter(doses, S.slotOf(doses), null)).toBe('2026-12-11T08:00');
    // The 31st of each month, and the last day when there is none.
    expect(S.occurrences(card('Pienso (saco 12 kg)'), '2027-01-01', '2027-03-31')).toEqual(['2027-01-31', '2027-02-28', '2027-03-31']);
  });

  it('gives both phones exactly the same records, so syncing them changes nothing', async () => {
    const [a, b] = [await imported(), await imported()];
    expect(S.canonical(a.tables)).toBe(S.canonical(b.tables));
    const plan = S.planMerge(a.tables, b.tables, null);
    expect(plan.conflicts).toEqual([]);
    expect([plan.added, plan.updated]).toEqual([0, 0]);
  });

  it('upgrades the phone\'s own database from version 3', async () => {
    S.db.close();
    await Dexie.delete('pet-health-record');
    const sample = JSON.parse(SAMPLE_3);
    const old = new Dexie('pet-health-record');
    old.version(1).stores(V1_STORES);
    old.version(2).stores({ reminderTypes: 'id, updatedAt' });
    old.version(3).stores({});
    await old.open();
    for (const [name, rows] of Object.entries(sample.tables as Record<string, unknown[]>)) if (rows.length) await old.table(name).bulkAdd(rows);
    old.close();

    await S.db.open();
    const file = await imported();
    const reminders = await S.db.reminders.toArray();
    for (const r of reminders) expect(S.Reminder.safeParse(r).success).toBe(true);
    expect(sortById(reminders)).toEqual(sortById(file.tables.reminders));
    expect(sortById(await S.db.completions.toArray())).toEqual(sortById(file.tables.completions));
    expect(sortById(await S.db.reminderTypes.toArray())).toEqual(sortById(file.tables.reminderTypes));
  });
});

describe('schema 4 → 5', async () => {
  const S = await import('../src/lib/schema');
  const sortById = <T extends { id: string }>(l: T[]) => [...l].sort((x, y) => x.id.localeCompare(y.id));
  const imported = async () => {
    const r = await S.readFile(SAMPLE_4);
    if (!r.ok) throw new Error('not imported: ' + r.errors.join('; '));
    return r.file;
  };

  it('turns grams per meal into grams per day, N meals into an end meal, and doses into takes', async () => {
    const before = JSON.parse(SAMPLE_4).tables;
    const { tables } = await imported();
    expect(tables.dietVariants.map((v) => [v.name, v.gramsPerDay])).toEqual([
      ['Pienso X + húmedo Y', 300],
      ['Pienso Z', 300],
      ['Húmeda', 80],
    ]);
    expect(tables.dietSegments.map((s) => [s.fromDate, s.fromMeal, s.toDate, s.toMeal, s.change])).toEqual([
      ['2026-12-01', 1, null, null, null],
      ['2026-12-03', 1, '2026-12-04', 6, null], // 4 meals: to the end of the 4th
      ['2026-12-07', 2, '2026-12-08', 6, 'split_in_3'], // 3 meals from the 7th's second
      ['2026-12-10', 2, null, null, null],
    ]);
    const takes = Object.fromEntries(tables.supplementDosages.map((d) => [d.id.slice(-1), d.takes]));
    expect(takes).toEqual({
      '1': [{ dose: 1, meal: 'all', days: { unit: 'days', every: 1 } }], // 1 × 2 a day with 2 meals a day
      '2': [{ dose: 1, meal: 'any', days: { unit: 'days', every: 1 } }],
      '3': [{ dose: 1, meal: 'any', days: { unit: 'days', every: 2 } }], // half a time a day
      '4': [{ dose: 1.5, meal: 'any', days: { unit: 'days', every: 1 } }], // 0.5 × 3 a day
    });
    // The same food and supplement cost as before: what changed is how it is stored.
    const day = (d: string) => S.resolveMeals(tables.dietSegments, 2, d, d).map((m) => m.variantId?.slice(-1) ?? '-').join('');
    expect(['2026-12-02', '2026-12-04', '2026-12-05', '2026-12-07', '2026-12-08', '2026-12-09'].map(day)).toEqual(['11', '22', '11', '11', '11', '11']);
    for (const k of ['dietVariants', 'dietSegments', 'supplementDosages'] as const)
      for (const r of tables[k]) expect(r.updatedAt).toBe(before[k].find((x: { id: string }) => x.id === r.id).updatedAt);
    expect(S.checkConsistency(tables).filter((p) => p.level === 'error')).toEqual([]);
  });

  it('gives both phones exactly the same records, so syncing them changes nothing', async () => {
    const [a, b] = [await imported(), await imported()];
    expect(S.canonical(a.tables)).toBe(S.canonical(b.tables));
    const plan = S.planMerge(a.tables, b.tables, null);
    expect(plan.conflicts).toEqual([]);
    expect([plan.added, plan.updated]).toEqual([0, 0]);
  });

  it('upgrades the phone\'s own database from version 4', async () => {
    S.db.close();
    await Dexie.delete('pet-health-record');
    const sample = JSON.parse(SAMPLE_4);
    const old = new Dexie('pet-health-record');
    old.version(1).stores(V1_STORES);
    old.version(2).stores({ reminderTypes: 'id, updatedAt' });
    old.version(3).stores({});
    old.version(4).stores({});
    await old.open();
    for (const [name, rows] of Object.entries(sample.tables as Record<string, unknown[]>)) if (rows.length) await old.table(name).bulkAdd(rows);
    old.close();

    await S.db.open();
    const file = await imported();
    expect(sortById(await S.db.dietVariants.toArray())).toEqual(sortById(file.tables.dietVariants));
    expect(sortById(await S.db.dietSegments.toArray())).toEqual(sortById(file.tables.dietSegments));
    expect(sortById(await S.db.supplementDosages.toArray())).toEqual(sortById(file.tables.supplementDosages));
    for (const d of await S.db.supplementDosages.toArray()) expect(S.SupplementDosage.safeParse(d).success).toBe(true);
  });
});

describe('schema 5 → 6', async () => {
  const S = await import('../src/lib/schema');
  const sortById = <T extends { id: string }>(l: T[]) => [...l].sort((x, y) => x.id.localeCompare(y.id));

  it('gives every history entry an empty list of documents and touches nothing else', async () => {
    const before = JSON.parse(SAMPLE_5).tables;
    const r = await S.readFile(SAMPLE_5);
    if (!r.ok) throw new Error(r.errors.join('; '));
    expect(r.file.schemaVersion).toBe(S.SCHEMA_VERSION);
    expect(r.file.tables.history).toEqual(before.history.map((h: object) => ({ ...h, documents: [] })));
    expect(r.file.tables.dietSegments).toEqual(before.dietSegments);
    // Both phones get the same records.
    const again = await S.readFile(SAMPLE_5);
    if (!again.ok) throw new Error('not imported');
    const plan = S.planMerge(r.file.tables, again.file.tables, null);
    expect([plan.added, plan.updated, plan.conflicts.length]).toEqual([0, 0, 0]);
  });

  it('upgrades the phone\'s own database from version 5', async () => {
    S.db.close();
    await Dexie.delete('pet-health-record');
    const sample = JSON.parse(SAMPLE_5);
    const old = new Dexie('pet-health-record');
    old.version(1).stores(V1_STORES);
    old.version(2).stores({ reminderTypes: 'id, updatedAt' });
    old.version(3).stores({});
    old.version(4).stores({});
    old.version(5).stores({});
    await old.open();
    for (const [name, rows] of Object.entries(sample.tables as Record<string, unknown[]>)) if (rows.length) await old.table(name).bulkAdd(rows);
    old.close();

    await S.db.open();
    const r = await S.readFile(SAMPLE_5);
    if (!r.ok) throw new Error('not imported');
    const history = await S.db.history.toArray();
    expect(history).toHaveLength(3);
    expect(sortById(history)).toEqual(sortById(r.file.tables.history));
    for (const h of history) expect(S.HistoryEntry.safeParse(h).success).toBe(true);
  });
});

describe('schema 6 → 7', async () => {
  const S = await import('../src/lib/schema');
  const sortById = <T extends { id: string }>(l: T[]) => [...l].sort((x, y) => x.id.localeCompare(y.id));
  const NAMES = ['healthLogs', 'healthLogEvents', 'bodyMarks', 'bodyMarkNotes'] as const;

  it('gives health tracking its new fields, empty, and touches nothing else', async () => {
    const before = JSON.parse(SAMPLE_6).tables;
    const r = await S.readFile(SAMPLE_6);
    if (!r.ok) throw new Error(r.errors.join('; '));
    const add = (name: string, extra: object) => before[name].map((x: object) => ({ ...x, ...extra }));
    expect(r.file.tables.healthLogs).toEqual(add('healthLogs', { title: '' }));
    expect(r.file.tables.healthLogEvents).toEqual(add('healthLogEvents', { durationSeconds: null, documents: [] }));
    expect(r.file.tables.bodyMarks).toEqual(add('bodyMarks', { documents: [] }));
    expect(r.file.tables.bodyMarkNotes).toEqual(add('bodyMarkNotes', { sizeMm: null, documents: [] }));
    expect(r.file.tables.history).toEqual(before.history);
    for (const n of NAMES) expect(r.file.tables[n].length, n).toBe(2);
    expect(S.checkConsistency(r.file.tables).filter((p) => p.level === 'error')).toEqual([]);
  });

  it('upgrades the phone\'s own database from version 6', async () => {
    S.db.close();
    await Dexie.delete('pet-health-record');
    const sample = JSON.parse(SAMPLE_6);
    const old = new Dexie('pet-health-record');
    old.version(1).stores(V1_STORES);
    old.version(2).stores({ reminderTypes: 'id, updatedAt' });
    for (const v of [3, 4, 5, 6]) old.version(v).stores({});
    await old.open();
    for (const [name, rows] of Object.entries(sample.tables as Record<string, unknown[]>)) if (rows.length) await old.table(name).bulkAdd(rows);
    old.close();

    await S.db.open();
    const r = await S.readFile(SAMPLE_6);
    if (!r.ok) throw new Error('not imported');
    for (const n of NAMES) expect(sortById((await S.db.table(n).toArray()) as { id: string }[]), n).toEqual(sortById(r.file.tables[n] as { id: string }[]));
  });
});
