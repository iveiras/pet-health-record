/** Customisable pets: add, edit species and colour, archive, delete in cascade, sync. */
import { beforeEach, describe, expect, it } from 'vitest';
import { applyImport, prepareImport } from '../src/lib/backup';
import {
  createPet,
  deletePet,
  deletionImpact,
  initData,
  saveWeight,
  setArchived,
  setPhoto,
  suggestedPalette,
  updatePetDetails,
  type PetDetails,
} from '../src/lib/data';
import * as S from '../src/lib/schema';

const { db } = S;
const [cat, , , dog] = S.PREDEFINED_PETS;

async function freshPhone() {
  await db.transaction('rw', db.tables, async () => {
    for (const t of db.tables) await t.clear();
  });
  await initData();
}
beforeEach(freshPhone);

const details = (over: Partial<PetDetails> = {}): PetDetails => ({
  name: 'Kiwi', species: 'dog', theme: 'teal', breed: '', sex: 'female', neutered: false, birthDate: null,
  microchip: null, allergies: '', chronicMedication: '', ...over,
});

describe('default pets', () => {
  it('are created on the first run only', async () => {
    expect(await db.pets.count()).toBe(5);
    await deletePet(cat.id);
    await initData(); // later start
    expect((await db.pets.get(cat.id))?.deletedAt).toBeTruthy();
    expect((await db.pets.toArray()).filter((p) => !p.deletedAt)).toHaveLength(4);
  });
});

describe('adding and editing', () => {
  it('adds a pet at the end with an unused colour', async () => {
    expect(await suggestedPalette()).toBe('teal');
    const id = await createPet(details());
    const pet = await db.pets.get(id);
    expect(pet).toMatchObject({ name: 'Kiwi', species: 'dog', theme: 'teal', order: 5, archived: false, mealsPerDay: 2 });
    expect(await suggestedPalette()).toBe('rose');
  });
  it('changes species and colour without touching other records', async () => {
    await saveWeight({ petId: cat.id, date: '2026-12-01', kg: 4.4, note: '' });
    const p = (await db.pets.get(cat.id))!;
    await updatePetDetails(cat.id, { ...p, species: 'dog', theme: 'slate', breed: '' });
    expect(await db.pets.get(cat.id)).toMatchObject({ species: 'dog', theme: 'slate' });
    expect(await db.weights.count()).toBe(1);
  });
  it('rejects an unknown species', async () => {
    await expect(createPet(details({ species: 'rabbit' as never }))).rejects.toThrow();
  });
});

describe('archiving', () => {
  it('keeps every record and can be undone', async () => {
    await saveWeight({ petId: dog.id, date: '2026-12-01', kg: 24, note: '' });
    await setArchived(dog.id, true);
    expect((await db.pets.get(dog.id))?.archived).toBe(true);
    expect((await db.weights.toArray())[0].deletedAt).toBeNull();
    await setArchived(dog.id, false);
    expect((await db.pets.get(dog.id))?.archived).toBe(false);
  });
});

describe('deleting', () => {
  async function withData() {
    await saveWeight({ petId: dog.id, date: '2026-12-01', kg: 24, note: '' });
    await saveWeight({ petId: dog.id, date: '2026-12-02', kg: 24.2, note: '' });
    await saveWeight({ petId: cat.id, date: '2026-12-02', kg: 4.4, note: '' });
    await setPhoto(dog.id, { mime: 'image/webp', data: 'AAAA', size: 512 });
    const reminder = { ...S.newRecord(), petId: dog.id, groupId: null, type: 'vaccine' as const, customTypeId: null, name: 'Rabies', notes: '', recurrence: null, onLate: 'shift' as const, startDate: '2027-01-01', endDate: null, endCount: null, time: null, nextDate: '2027-01-01', nextTime: null, active: true };
    await db.reminders.add(reminder);
    await db.completions.add({ ...S.newRecord(), reminderId: reminder.id, date: '2026-01-01', scheduledDate: '2026-01-01', note: '', skipped: false, scheduledTime: null, doneTime: null });
    const base = { ...S.newRecord(), mode: 'at_home' as const, sitterName: 'Ana', sitterContact: '', startDate: '2026-12-20', endDate: '2026-12-27', instructions: '', observations: '' };
    await db.sittings.bulkAdd([{ ...base, petIds: [dog.id, cat.id] }, { ...base, id: crypto.randomUUID(), petIds: [dog.id] }]);
  }

  it('reports what will be deleted', async () => {
    await withData();
    expect(await deletionImpact(dog.id)).toEqual({ weights: 2, photos: 1, reminders: 1, completions: 1, sittings: 2 });
  });

  it('deletes the pet and its records in cascade, keeping other pets intact', async () => {
    await withData();
    await deletePet(dog.id);
    const live = async <T extends { deletedAt: string | null }>(rows: Promise<T[]>) => (await rows).filter((r) => !r.deletedAt);
    expect((await db.pets.get(dog.id))?.deletedAt).toBeTruthy();
    expect((await live(db.weights.toArray())).map((w) => w.petId)).toEqual([cat.id]);
    expect(await live(db.photos.toArray())).toHaveLength(0);
    expect(await live(db.reminders.toArray())).toHaveLength(0);
    expect(await live(db.completions.toArray())).toHaveLength(0);
    const sittings = await live(db.sittings.toArray());
    expect(sittings.map((s) => s.petIds)).toEqual([[cat.id]]);
    expect(S.checkConsistency(await S.readAll()).filter((p) => p.level === 'error')).toEqual([]);
  });

  it('syncs: data added on the other phone for a deleted pet is deleted on import', async () => {
    // Phone A deletes the dog and exports.
    await deletePet(dog.id);
    const fromA = JSON.stringify(await S.exportAll());
    // Phone B (fresh) had recorded a weight for the dog meanwhile.
    await freshPhone();
    await saveWeight({ petId: dog.id, date: '2026-12-09', kg: 25, note: '' });
    const res = await prepareImport(fromA);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.preview.problems.merge.filter((p) => p.level === 'error')).toEqual([]);
    await applyImport(res.preview, 'merge', {});
    expect((await db.pets.get(dog.id))?.deletedAt).toBeTruthy();
    expect((await db.weights.toArray()).every((w) => w.deletedAt)).toBe(true);
  });
});

describe('body marks after a species change', () => {
  it('only warn: a mark keeps the silhouette it was drawn on', () => {
    const pets = S.seedPets([]).map((p) => (p.id === cat.id ? { ...p, species: 'dog' as const } : p));
    const mark = { ...S.newRecord(), petId: cat.id, kind: 'lump' as const, subtype: null, template: 'cat-v1', view: 'left' as const, x: 0.5, y: 0.5, detectedDate: '2026-12-01', initialSizeMm: null, description: '', treatment: '' };
    const tables = { ...Object.fromEntries(Object.keys(S.SCHEMAS).map((k) => [k, []])), pets, bodyMarks: [mark] } as unknown as S.Tables;
    const problems = S.checkConsistency(tables);
    expect(problems.find((p) => p.message === 'check.templateSpecies')?.level).toBe('warning');
    expect(problems.filter((p) => p.level === 'error')).toEqual([]);
  });
});
