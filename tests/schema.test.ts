import { describe, expect, it } from 'vitest';
import * as S from '../src/lib/schema';

const R = () => S.newRecord();
const pets = S.seedPets([]);
const pet = pets[3];

const variant = (name: string, gramsPerDay = 300): S.DietVariant => ({ ...R(), petId: pet.id, name, gramsPerDay, active: true });
const food = (v: S.DietVariant, percent: number, packagePrice: number | null, packageSizeG: number | null): S.VariantFood => ({
  ...R(), variantId: v.id, product: 'x', percent, packagePrice, packageSizeG,
});
/** A segment of N meals (null: until a later change), with 2 meals a day. */
const segment = (fromDate: string, fromMeal: number, meals: number | null, v: S.DietVariant | null, change: S.DietSegment['change'] = null): S.DietSegment => ({
  ...R(), petId: pet.id, fromDate, fromMeal, ...(meals === null ? { toDate: null, toMeal: null } : S.segmentEnd(fromDate, fromMeal, meals, 2)), variantId: v?.id ?? null, change, note: '',
});
const supplement = (product: string, unit: string, unitsPerPackage: number | null, packagePrice: number | null): S.Supplement => ({
  ...R(), petId: pet.id, product, unit, unitsPerPackage, packagePrice, active: true,
});
const daily = { unit: 'days', every: 1 } as const;
const dosage = (s: S.Supplement, fromDate: string, takes: S.SupplementTake[], toDate: string | null = null): S.SupplementDosage => ({
  ...R(), supplementId: s.id, fromDate, toDate, takes, note: '',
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
  it('stores where a segment ends, so changing the meals a day does not move it', () => {
    // Ending at the day's last meal means the whole day (6), so a meal added later is still covered.
    expect(S.segmentEnd('2026-12-03', 1, 4, 2)).toEqual({ toDate: '2026-12-04', toMeal: 6 });
    expect(S.segmentEnd('2026-12-07', 2, 2, 2)).toEqual({ toDate: '2026-12-08', toMeal: 1 });
    // With 3 meals a day the same B segment still covers the 3rd and 4th (whole days), and no more.
    const three = S.resolveMeals(segs, 3, '2026-12-02', '2026-12-05').map((m) => (m.variantId === vB.id ? 'B' : 'A')).join('');
    expect(three).toBe('AAA' + 'BBB' + 'BBB' + 'AAA');
    expect(S.mealsBetween('2026-12-03', 1, '2026-12-04', 2, 2)).toBe(4);
  });
  it('knows the last date of each variant', () => {
    expect(S.lastVariantDate(meals, '2026-12-08').get(vB.id)).toBe('2026-12-04');
  });
  it('costs a day of each variant from its daily grams, with the prices known', () => {
    // 300 g a day: 70 % at 0.45 c/g + 30 % at 0.525 c/g.
    expect(S.variantDayCost(vA, foods).cents).toBeCloseTo(300 * 0.7 * 0.45 + 300 * 0.3 * 0.525);
    expect(S.variantDayCost(vA, foods).missing).toEqual([]);
    expect(S.variantDayCost(vA, [food(vA, 100, null, 1000)])).toEqual({ cents: null, missing: ['x'] });
    // Half of the mix without its package size: the other half is still counted.
    const half = S.variantDayCost(vA, [food(vA, 50, 100, 100), { ...food(vA, 50, 200, null), product: 'Sobre' }]);
    expect(half).toEqual({ cents: 150, missing: ['Sobre'] });
  });
  it('averages the food per day, week and month', () => {
    const { cost, missing } = S.foodCost(meals, [vA, vB], foods);
    const [a, b] = [vA, vB].map((v) => S.variantDayCost(v, foods).cents!);
    expect(cost!.perDay).toBeCloseTo((a * 12 + b * 4) / 16);
    expect(cost!.perWeek).toBeCloseTo(cost!.perDay * 7);
    expect(cost!.perMonth).toBeCloseTo(cost!.perDay * S.DAYS_PER_MONTH);
    expect(missing).toEqual([]);
    expect(S.foodCost([], [vA], foods)).toEqual({ cost: null, missing: [] });
  });
  it('leaves a variant without its price out of the food average, instead of counting it as free', () => {
    const noB = [...foods.slice(0, 2), { ...food(vB, 100, null, 12000), product: 'Pavo' }];
    const r = S.foodCost(meals, [vA, vB], noB);
    expect(r.cost!.perDay).toBeCloseTo(S.variantDayCost(vA, foods).cents!);
    expect(r.missing).toEqual(['Pavo']);
    // A variant with only part of its mix priced counts only while none is complete.
    const partA = [food(vA, 50, 100, 100), { ...food(vA, 50, null, null), product: 'Sobre' }];
    expect(S.foodCost(meals, [vA, vB], [...partA, food(vB, 100, 100, 100)]).cost!.perDay).toBeCloseTo(300);
    expect(S.foodCost(meals, [vA, vB], [...partA, noB[2]])).toMatchObject({ cost: { perDay: 150 }, missing: ['Sobre', 'Pavo'] });
    // Only what was eaten in the period is missing.
    expect(S.foodCost(meals.slice(0, 2), [vA, vB], noB).missing).toEqual([]);
  });
  it('gives short labels that tell flavours apart', () => {
    const names = ['Nutricione pollo', 'Nutricione toro y conejo', 'Nutricione pavo y boquerón', 'Nutricione ternera y pollo', 'Nutricione pavo y codorniz'];
    expect([...S.variantLabels(names.map((n) => variant(n))).values()]).toEqual(['Po', 'TC', 'PB', 'TP', 'PC']);
    const dog = ['Food4Joe pollo', 'Food4Joe pavo', 'Food4Joe cerdo', 'Food4Joe pescado'].map((n) => variant(n));
    expect([...S.variantLabels(dog).values()]).toEqual(['Po', 'Pa', 'Ce', 'Pe']);
    expect([...S.variantLabels([variant('Húmeda + Food4Joe pollo'), variant('Húmeda + Food4Joe pavo')]).values()]).toEqual(['Po', 'Pa']);
    expect([...S.variantLabels([variant('Pienso'), variant('Pienso')]).values()]).toEqual(['Pi', 'Pi2']);
  });
  it('adds supplements to the total cost', () => {
    const sup = supplement('Omega 3', 'cápsula', 60, 720);
    const first = dosage(sup, '2026-06-15', [{ dose: 2, meal: 'any', days: daily }]);
    const { closed, created } = S.changeDosage(first, { supplementId: sup.id, fromDate: '2026-09-03', takes: [{ dose: 1, meal: 'first', days: daily }], note: '' });
    expect(closed?.toDate).toBe('2026-09-02');
    const total = S.totalCost({ meals, variants: [vA, vB], foods, mealsPerDay: 2, supplements: [sup], dosages: [closed!, created], petId: pet.id, from: '2026-12-01', to: '2026-12-08' });
    expect(total.supplements!.perDay).toBe(12);
    expect(total.total!.perDay).toBeCloseTo(total.food!.perDay + 12);
    expect(total.missing).toEqual({ food: [], supplements: [] });
    // One without price: the total goes on with the rest and says what it leaves out.
    const noPrice = { ...sup, packagePrice: null };
    const t2 = S.totalCost({ meals, variants: [vA, vB], foods, mealsPerDay: 2, supplements: [noPrice], dosages: [created], petId: pet.id, from: '2026-12-01', to: '2026-12-08' });
    expect(t2.supplements).toBeNull();
    expect(t2.total).toEqual(t2.food);
    expect(t2.missing).toEqual({ food: [], supplements: ['Omega 3'] });
    const malt = supplement('Malta', 'cm', 50, 500);
    const maltDays = dosage(malt, '2026-12-01', [{ dose: 1, meal: 'any', days: { unit: 'days', every: 2 } }]);
    const args = { variants: [vA, vB], foods, mealsPerDay: 2, supplements: [noPrice, malt], dosages: [created, maltDays], petId: pet.id, from: '2026-12-01', to: '2026-12-08' };
    const t3 = S.totalCost({ ...args, meals });
    expect(t3.supplements!.perDay).toBe(5); // 10 c every 2 days
    expect(t3.total!.perDay).toBeCloseTo(t3.food!.perDay + 5);
    expect(t3.missing.supplements).toEqual(['Omega 3']);
    // Nothing recorded in the calendar: the supplements alone. Nothing at all: no total.
    expect(S.totalCost({ ...args, meals: [] })).toMatchObject({ food: null, total: { perDay: 5 } });
    expect(S.totalCost({ ...args, meals: [], supplements: [], dosages: [] })).toMatchObject({ food: null, supplements: { perDay: 0 }, total: null });
  });
  it('replaces a dosage changed on the day it started', () => {
    const sup = supplement('Malta', 'cm', null, null);
    const d = dosage(sup, '2026-12-25', [{ dose: 1, meal: 'any', days: { unit: 'days', every: 2 } }]);
    const r = S.changeDosage(d, { supplementId: sup.id, fromDate: '2026-12-25', takes: [{ dose: 2, meal: 'any', days: daily }], note: '' });
    expect(r.closed).toBeNull();
    expect(r.created).toMatchObject({ id: d.id, fromDate: '2026-12-25', takes: [{ dose: 2 }] });
  });
});

describe('supplement takes', () => {
  // Lume: Omega 3 with the last meal every day, and with the first on Mon, Wed, Fri and Sun.
  const omega = supplement('Omega 3', 'cápsula', 60, 1200);
  const omegaTakes: S.SupplementTake[] = [
    { dose: 1, meal: 'last', days: daily },
    { dose: 1, meal: 'first', days: { unit: 'weeks', days: [1, 3, 5, 7] } },
  ];
  const broth = supplement('Caldo de huesos', 'g', 500, null);
  const malt = supplement('Malta', 'cm', null, null);
  const ds = [dosage(omega, '2026-12-25', omegaTakes), dosage(broth, '2026-12-25', [{ dose: 60, meal: 'first', days: daily }]), dosage(malt, '2026-12-25', [{ dose: 1, meal: 'any', days: { unit: 'days', every: 2 } }])];
  const sups = [omega, broth, malt];

  it('counts 11 capsules a week', () => {
    expect(S.weeklyAmount(omegaTakes, 2)).toBe(11);
    expect(S.weeklyAmount([{ dose: 1, meal: 'all', days: daily }], 3)).toBe(21);
  });
  it('says what goes with each meal on a day: the last meal follows the meals a day', () => {
    // Friday 25 Dec 2026, 3 meals: first gets broth and Omega 3, the third (last) Omega 3; malt with no set meal.
    const fri = S.takesOn(sups, ds, pet.id, '2026-12-25', 3);
    expect(fri.meals.map((m) => m.map((x) => `${sups.find((s) => s.id === x.supplementId)!.product} ${x.dose}`).sort())).toEqual([
      ['Caldo de huesos 60', 'Omega 3 1'],
      [],
      ['Omega 3 1'],
    ]);
    expect(fri.free.map((x) => x.supplementId)).toEqual([malt.id]);
    // Saturday: no Omega 3 with the first meal, no malt (every 2 days from Friday).
    const sat = S.takesOn(sups, ds, pet.id, '2026-12-26', 2);
    expect(sat.meals[0].map((x) => x.supplementId)).toEqual([broth.id]);
    expect(sat.free).toEqual([]);
    // One meal a day: first and last are the same meal, so both capsules go with it.
    expect(S.takesOn(sups, ds, pet.id, '2026-12-25', 1).meals[0].find((x) => x.supplementId === omega.id)?.dose).toBe(2);
  });
  it('finds the next and the last day of each supplement', () => {
    expect(S.nextSupplementDate(ds, '2026-12-26').get(malt.id)).toBe('2026-12-27');
    expect(S.lastSupplementDate(ds, '2026-12-28').get(malt.id)).toBe('2026-12-27');
    expect(S.lastSupplementDate(ds, '2026-12-24').has(malt.id)).toBe(false);
  });
  it('costs a day from the amount given that day', () => {
    // Friday: 2 capsules at 20 c each.
    expect(S.supplementsDailyCost([omega], ds, pet.id, '2026-12-25', 2)).toEqual({ cents: 40, missing: [] });
    expect(S.supplementsDailyCost([omega], ds, pet.id, '2026-12-26', 2)).toEqual({ cents: 20, missing: [] });
    expect(S.supplementsDailyCost(sups, ds, pet.id, '2026-12-25', 2)).toEqual({ cents: 40, missing: ['Caldo de huesos', 'Malta'] });
    // Every 2 days: on the other days there is no malt to miss.
    expect(S.supplementsDailyCost([malt], ds, pet.id, '2026-12-26', 2)).toEqual({ cents: null, missing: [] });
  });
});

describe('body marks', () => {
  it('takes the status of the latest note', () => {
    const m: S.BodyMark = { ...R(), petId: pet.id, kind: 'wound', subtype: 'cut', template: 'dog-v1', view: 'right', x: 0.3, y: 0.8, detectedDate: '2026-12-02', initialSizeMm: 12, description: '', treatment: '', documents: [] };
    const note = (date: string, status: S.BodyMarkNote['status']): S.BodyMarkNote => ({ ...R(), bodyMarkId: m.id, date, text: 'x', status, sizeMm: null, documents: [] });
    expect(S.bodyMarkStatus(m, [])).toBe('open');
    expect(S.bodyMarkStatus(m, [note('2026-12-02', 'open'), note('2026-12-08', 'healing')])).toBe('healing');
  });
});

describe('consistency', () => {
  it('finds no errors in the seed data', () => {
    const t = { ...emptyTables(), pets };
    expect(S.checkConsistency(t).filter((p) => p.level === 'error')).toEqual([]);
  });
  it('checks where diet segments end', () => {
    const v = variant('C');
    const bad = { ...segment('2026-12-05', 2, null, v), toDate: '2026-12-05', toMeal: 1 };
    const half = { ...segment('2026-12-05', 1, null, v), toDate: '2026-12-06' };
    const t = { ...emptyTables(), pets, dietVariants: [v], variantFoods: [food(v, 100, 100, 100)], dietSegments: [bad, half] };
    expect(S.checkConsistency(t).map((p) => p.message).sort()).toEqual(['check.endBeforeStart', 'check.segmentEndIncomplete']);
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
