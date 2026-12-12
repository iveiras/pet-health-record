import { describe, expect, it } from 'vitest';
import * as S from '../src/lib/schema';

const R = () => S.newRecord();
const pets = S.seedPets([]);
const pet = pets[3];

const variant = (name: string): S.DietVariant => ({ ...R(), petId: pet.id, name, gramsPerMeal: 150, active: true });
const food = (v: S.DietVariant, percent: number, packagePrice: number, packageSizeG: number): S.VariantFood => ({
  ...R(), variantId: v.id, product: 'x', percent, packagePrice, packageSizeG,
});
const segment = (fromDate: string, fromMeal: number, meals: number | null, v: S.DietVariant | null, change: S.DietSegment['change'] = null): S.DietSegment => ({
  ...R(), petId: pet.id, fromDate, fromMeal, meals, variantId: v?.id ?? null, change, note: '',
});
const emptyTables = () => Object.fromEntries(Object.keys(S.SCHEMAS).map((k) => [k, []])) as unknown as S.Tables;

describe('predefined pets', () => {
  it('seeds 5 valid pets with fixed ids', () => {
    expect(pets).toHaveLength(5);
    for (const p of pets) expect(S.Pet.safeParse(p).success).toBe(true);
    expect(pets.map((p) => p.id)).toEqual(S.PREDEFINED_PETS.map((p) => p.id));
  });
  it('only creates the missing ones', () => {
    expect(S.seedPets(pets.slice(0, 3))).toHaveLength(2);
    expect(S.seedPets(pets)).toHaveLength(0);
  });
});

describe('dates and reminders', () => {
  it('adds months clamping to the end of the month', () => {
    expect(S.addInterval('2026-01-31', 1, 'months')).toBe('2026-02-28');
    expect(S.addInterval('2028-01-31', 1, 'months')).toBe('2028-02-29');
  });
  it('shifts the series by the delay', () => {
    const r: S.Reminder = {
      ...R(), petId: pet.id, groupId: null, type: 'vaccine', customTypeId: null, name: 'Annual vaccine', notes: '',
      recurrence: { unit: 'years', every: 1, month: 11, day: 28 }, onLate: 'shift', startDate: '2026-11-28', endDate: null, endCount: null, time: null,
      nextDate: '2026-11-28', nextTime: null, active: true,
    };
    const c = S.completeReminder(r, '2026-12-05');
    expect(c.delayDays).toBe(7);
    expect(c.updated.nextDate).toBe('2027-12-05');
    expect(c.completion.scheduledDate).toBe('2026-11-28');
  });
});

describe('diet', () => {
  const vA = variant('A');
  const vB = variant('B');
  const foods = [food(vA, 70, 5400, 12000), food(vA, 30, 210, 400), food(vB, 100, 4000, 12000)];
  const segs = [segment('2026-12-01', 1, null, vA), segment('2026-12-03', 1, 4, vB), segment('2026-12-07', 2, 1, vA, 'easy_digest')];
  const meals = S.resolveMeals(segs, 2, '2026-12-01', '2026-12-08');

  it('overlays segments and reverts to the previous one', () => {
    const s = meals.map((m) => (m.variantId === vA.id ? 'A' : 'B') + (m.change ? '*' : '')).join(' ');
    expect(s).toBe('A A A A B B B B A A A A A A* A A');
  });
  it('knows the last date of each variant', () => {
    expect(S.lastVariantDate(meals, '2026-12-08').get(vB.id)).toBe('2026-12-04');
  });
  it('adds supplements to the total cost', () => {
    const sup: S.Supplement = { ...R(), petId: pet.id, product: 'Omega 3', unit: 'capsule', unitsPerPackage: 60, packagePrice: 720, active: true };
    const first: S.SupplementDosage = { ...R(), supplementId: sup.id, fromDate: '2026-06-15', toDate: null, dose: 2, timesPerDay: 1, note: '' };
    const { closed, created } = S.changeDosage(first, { supplementId: sup.id, fromDate: '2026-09-03', toDate: null, dose: 1, timesPerDay: 1, note: '' });
    expect(closed?.toDate).toBe('2026-09-02');
    const total = S.totalCost({ meals, variants: [vA, vB], foods, mealsPerDay: 2, supplements: [sup], dosages: [closed!, created], petId: pet.id, from: '2026-12-01', to: '2026-12-08' });
    expect(total.supplements.perDay).toBe(12);
    expect(total.total.perDay).toBeCloseTo(total.food.perDay + 12);
  });
});

describe('body marks', () => {
  it('takes the status of the latest note', () => {
    const m: S.BodyMark = { ...R(), petId: pet.id, kind: 'wound', subtype: 'cut', template: 'dog-v1', view: 'right', x: 0.3, y: 0.8, detectedDate: '2026-12-02', initialSizeMm: 12, description: '', treatment: '' };
    const note = (date: string, status: S.BodyMarkNote['status']): S.BodyMarkNote => ({ ...R(), bodyMarkId: m.id, date, text: 'x', status });
    expect(S.bodyMarkStatus(m, [])).toBe('open');
    expect(S.bodyMarkStatus(m, [note('2026-12-02', 'open'), note('2026-12-08', 'healing')])).toBe('healing');
  });
});

describe('consistency', () => {
  it('finds no errors in the seed data', () => {
    const t = { ...emptyTables(), pets };
    expect(S.checkConsistency(t).filter((p) => p.level === 'error')).toEqual([]);
  });
  it('detects a mix that does not add up to 100 %', () => {
    const v = variant('C');
    const t = { ...emptyTables(), pets, dietVariants: [v], variantFoods: [food(v, 60, 100, 100)] };
    expect(S.checkConsistency(t).map((p) => p.message)).toContain('check.mixNot100');
  });
});

describe('export file', () => {
  const file = async (tables: S.Tables, schemaVersion = 1) => ({
    app: S.APP_ID, schemaVersion, exportedAt: S.now(), deviceId: 'phone-a', hash: await S.computeHash(tables), tables,
  });
  it('accepts a valid file', async () => {
    const r = await S.readFile(JSON.stringify(await file({ ...emptyTables(), pets })));
    expect(r.ok).toBe(true);
  });
  it('rejects a tampered file', async () => {
    const f = await file({ ...emptyTables(), pets });
    (f.tables.pets[0] as { name: string }).name = 'X';
    expect(await S.readFile(JSON.stringify(f))).toEqual({ ok: false, errors: ['import.hashMismatch'] });
  });
  it('rejects a newer version and non-JSON content', async () => {
    expect(await S.readFile(JSON.stringify(await file(emptyTables(), 99)))).toEqual({ ok: false, errors: ['import.newerVersion'] });
    expect(await S.readFile('not json')).toEqual({ ok: false, errors: ['import.invalidJson'] });
  });
});
