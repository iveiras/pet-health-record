import { readFileSync } from 'node:fs';
import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';

/** A real export made with schema 1 (phase 2, before fixed dates and the user's own types). */
const SAMPLE_1 = readFileSync(new URL('../samples/schema-1.json', import.meta.url), 'utf8');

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
    expect(r.file.schemaVersion).toBe(2);
    expect(tables.reminderTypes.map((x) => x.name).sort()).toEqual(['Collar', 'Peluquería']);
    const collarType = tables.reminderTypes.find((x) => x.name === 'Collar')!;
    expect(collarType.id).toBe(S.stableUuid('reminderType:collar'));
    expect(collarType).toMatchObject({ createdAt: '2020-01-01T00:00:00.000Z', updatedAt: '2020-01-01T00:00:00.000Z', deletedAt: null });

    const byName = (n: string) => tables.reminders.filter((x) => x.name === n);
    // Done on 4 Aug (scheduled 1 Aug), then skipped: the series started on 1 Aug, for both dogs.
    expect(byName('Collar antiparasitario').map((x) => [x.customTypeId, x.startDate, x.schedule])).toEqual([
      [collarType.id, '2026-08-01', { kind: 'interval', every: 4, unit: 'months' }],
      [collarType.id, '2026-08-01', { kind: 'interval', every: 4, unit: 'months' }],
    ]);
    // A group split over two dates shares the earliest start.
    expect(byName('Vacuna anual (polivalente)').map((x) => [x.startDate, x.nextDate]).sort()).toEqual([
      ['2026-12-01', '2026-12-01'],
      ['2026-12-01', '2027-12-09'],
    ]);
    expect(byName('Revisión dental')[0]).toMatchObject({ schedule: { kind: 'once' }, startDate: '2026-12-20', customTypeId: null });
    expect(tables.reminders.every((x) => x.endDate === null && x.time === null && !('repeat' in x) && !('customType' in x))).toBe(true);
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
