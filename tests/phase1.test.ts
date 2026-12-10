/** Phase 1: profile editing, photo and weights. */
import { beforeEach, describe, expect, it } from 'vitest';
import { applyImport, prepareImport } from '../src/lib/backup';
import {
  addWeights,
  deleteWeight,
  getWeight,
  initData,
  removePhoto,
  saveWeight,
  setPhoto,
  updatePetDetails,
  type PetDetails,
} from '../src/lib/data';
import * as S from '../src/lib/schema';

const { db } = S;
const [cat, , , dog] = S.PREDEFINED_PETS;

beforeEach(async () => {
  await db.transaction('rw', db.tables, async () => {
    for (const t of db.tables) await t.clear();
  });
  await initData();
});

describe('age', () => {
  it('counts whole years and months', () => {
    expect(S.ageOn('2020-03-14', '2026-12-09')).toEqual({ years: 6, months: 8 });
    expect(S.ageOn('2026-11-10', '2026-12-09')).toEqual({ years: 0, months: 0 });
    expect(S.ageOn('2025-12-09', '2026-12-09')).toEqual({ years: 1, months: 0 });
    expect(S.ageOn(null)).toBeNull();
    expect(S.ageOn('2030-01-01', '2026-12-09')).toBeNull();
  });
});

describe('weight input', () => {
  it('accepts comma or dot and rounds to 2 decimals', () => {
    expect(S.parseKg('4,5')).toBe(4.5);
    expect(S.parseKg(' 24.567 ')).toBe(24.57);
    expect(S.parseKg('0')).toBeNull();
    expect(S.parseKg('abc')).toBeNull();
    expect(S.parseKg('-3')).toBeNull();
    expect(S.parseKg('250')).toBeNull();
  });
  it('warns about unusual values and a second weight on the same day', () => {
    const existing: S.WeightEntry[] = [{ ...S.newRecord(), petId: dog.id, date: '2026-12-09', kg: 24.5, note: '' }];
    expect(S.weightWarnings(existing, { petId: dog.id, date: '2026-12-09', kg: 150 })).toEqual(['check.unusualWeight', 'check.duplicateWeight']);
    expect(S.weightWarnings(existing, { petId: dog.id, date: '2026-12-09', kg: 24.6, id: existing[0].id })).toEqual([]);
    expect(S.weightWarnings(existing, { petId: cat.id, date: '2026-12-09', kg: 4.2 })).toEqual([]);
  });
});

describe('profile', () => {
  const details: PetDetails = {
    name: '  Luna ', species: 'cat', theme: 'cat1', breed: 'Común europeo', sex: 'female', neutered: true, birthDate: '2020-03-14',
    microchip: ' 941000012345678 ', allergies: '', chronicMedication: '',
  };
  it('saves trimmed details and marks the record as modified', async () => {
    const before = await db.pets.get(cat.id);
    await updatePetDetails(cat.id, details);
    const after = await db.pets.get(cat.id);
    expect(after).toMatchObject({ name: 'Luna', microchip: '941000012345678', sex: 'female', neutered: true, species: 'cat', theme: 'cat1' });
    expect(after!.updatedAt > before!.updatedAt).toBe(true);
  });
  it('rejects an empty name', async () => {
    await expect(updatePetDetails(cat.id, { ...details, name: '   ' })).rejects.toThrow();
    expect((await db.pets.get(cat.id))?.name).toBe('Gato 1');
  });
});

describe('photo', () => {
  const photo = (data: string) => ({ mime: 'image/webp' as const, data, size: 512 });
  it('keeps a single live record per pet and soft-deletes on removal', async () => {
    await setPhoto(dog.id, photo('AAAA'));
    const first = await db.photos.toArray();
    await setPhoto(dog.id, photo('BBBB'));
    const second = await db.photos.toArray();
    expect(second).toHaveLength(1);
    expect(second[0].id).toBe(first[0].id);
    expect(second[0].data).toBe('BBBB');
    await removePhoto(dog.id);
    expect((await db.photos.get(first[0].id))?.deletedAt).toBeTruthy();
    await setPhoto(dog.id, photo('CCCC'));
    expect((await db.photos.toArray()).filter((p) => !p.deletedAt)).toHaveLength(1);
  });

  it('reaches the other phone on import', async () => {
    await setPhoto(dog.id, photo('UklGRg=='));
    await saveWeight({ petId: dog.id, date: '2026-12-09', kg: 24.5, note: '' });
    const file = JSON.stringify(await S.exportAll());

    // The other phone starts empty.
    await db.transaction('rw', db.tables, async () => {
      for (const t of db.tables) await t.clear();
    });
    await initData();
    const res = await prepareImport(file);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.preview.plan.added).toBe(2);
    await applyImport(res.preview, 'merge', {});
    expect((await db.photos.toArray())[0]).toMatchObject({ petId: dog.id, data: 'UklGRg==' });
    expect(await db.weights.count()).toBe(1);
  });
});

describe('weights', () => {
  it('adds, edits and soft-deletes one weight', async () => {
    await saveWeight({ petId: dog.id, date: '2026-12-01', kg: 24, note: ' after walk ' });
    const [w] = await db.weights.toArray();
    expect(w.note).toBe('after walk');
    await saveWeight({ petId: dog.id, date: '2026-12-02', kg: 24.3, note: '' }, w.id);
    expect(await getWeight(w.id)).toMatchObject({ date: '2026-12-02', kg: 24.3 });
    await deleteWeight(w.id);
    expect(await getWeight(w.id)).toBeNull();
    expect(await db.weights.count()).toBe(1); // kept, marked deleted
  });
  it('records several pets at once', async () => {
    const n = await addWeights('2026-12-09', [{ petId: cat.id, kg: 4.6 }, { petId: dog.id, kg: 24.6 }]);
    expect(n).toBe(2);
    expect((await db.weights.toArray()).map((w) => w.date)).toEqual(['2026-12-09', '2026-12-09']);
  });
});

describe('routes and formatting', async () => {
  const { parse, tabOf, petOf } = await import('../src/lib/router.svelte');
  const { formatAge, formatDelta, formatKg } = await import('../src/lib/format');
  it('parses the new pet and weight routes', () => {
    expect(parse('#/pet/abc/edit')).toEqual({ name: 'petEdit', id: 'abc' });
    expect(parse('#/pet/abc/weight')).toEqual({ name: 'petWeight', id: 'abc' });
    expect(parse('#/pet/abc/weight/new')).toEqual({ name: 'weightForm', id: 'abc', weightId: null });
    expect(parse('#/pet/abc/weight/w1')).toEqual({ name: 'weightForm', id: 'abc', weightId: 'w1' });
    expect(parse('#/weights')).toEqual({ name: 'weights', from: null });
    expect(tabOf(parse('#/pet/abc/weight/new'))).toBe('pet'); // pet screens light the centre pet button
    expect(petOf(parse('#/pet/abc/edit'))).toBe('abc');
    expect(petOf(parse('#/weights'))).toBeUndefined();
  });
  it('formats weights and ages per language', () => {
    expect(formatKg(24.5, 'es-ES')).toBe('24,5');
    expect(formatKg(24.5, 'en-GB')).toBe('24.5');
    expect(formatDelta(0.3, 'es-ES')).toBe('+0,3');
    expect(formatDelta(-1.25, 'en-GB')).toBe('−1.25');
    const fake = (k: string, p?: Record<string, string | number>) => `${k}${p ? JSON.stringify(p) : ''}`;
    expect(formatAge({ years: 6, months: 8 }, fake)).toBe('age.years{"n":6}');
    expect(formatAge({ years: 1, months: 3 }, fake)).toBe('age.and{"a":"age.year","b":"age.months{\\"n\\":3}"}');
    expect(formatAge({ years: 0, months: 0 }, fake)).toBe('age.lessThanMonth');
  });
});

describe('weight draft', () => {
  it('proposes the last weight strictly before the chosen date', () => {
    const w = (date: string, kg: number): S.WeightEntry => ({ ...S.newRecord(), petId: dog.id, date, kg, note: '' });
    const list = [w('2026-10-15', 24.3), w('2026-06-01', 23.8), w('2026-12-09', 24.5), { ...w('2026-11-20', 30), deletedAt: S.now() }];
    expect(S.lastWeightBefore(list, dog.id, '2026-12-09')?.kg).toBe(24.3);
    expect(S.lastWeightBefore(list, dog.id, '2026-12-10')?.kg).toBe(24.5);
    expect(S.lastWeightBefore(list, dog.id, '2026-06-01')).toBeNull();
    expect(S.lastWeightBefore(list, cat.id, '2026-12-10')).toBeNull();
  });
});
