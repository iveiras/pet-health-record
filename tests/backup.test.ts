/**
 * End-to-end sync scenario on an in-memory database: two "phones" share files,
 * edit the same pet, merge with a conflict, and undo.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { applyImport, prepareImport, undoLastImport } from '../src/lib/backup';
import { initData } from '../src/lib/data';
import * as S from '../src/lib/schema';

const { db } = S;

async function resetPhone() {
  await db.transaction('rw', db.tables, async () => {
    for (const t of db.tables) await t.clear();
  });
  await initData();
}

const exportJson = async () => JSON.stringify(await S.exportAll());
const at = (minute: number) => `2026-12-08T10:${String(minute).padStart(2, '0')}:00.000Z`;

beforeEach(resetPhone);

describe('start-up', () => {
  it('seeds the 5 pets once', async () => {
    await initData();
    expect(await db.pets.count()).toBe(5);
    expect(await db.meta.get('deviceId')).toBeTruthy();
  });

  it('stores language and appearance per device, outside the exported data', async () => {
    expect(await S.readAppearance()).toBe('system');
    expect(await S.readLanguage()).toBe('es');
    await S.saveAppearance('dark');
    await S.saveLanguage('en');
    expect(await S.readAppearance()).toBe('dark');
    expect(await S.readLanguage()).toBe('en');
    const file = await S.exportAll();
    expect(JSON.stringify(file)).not.toContain('appearance');
  });
});

describe('export and import', () => {
  it('round-trips a backup with nothing to change', async () => {
    const res = await prepareImport(await exportJson());
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.preview.sameDevice).toBe(true);
    expect(res.preview.plan.added).toBe(0);
    expect(res.preview.plan.unchanged).toBe(5);
    expect(res.preview.problems.merge).toEqual([]);
  });

  it('merges a file from the other phone, resolves a conflict and can undo', async () => {
    const petId = S.PREDEFINED_PETS[0].id;

    // Phone B: renames the pet and adds a weight, then exports.
    await db.pets.update(petId, { name: 'Luna (B)', updatedAt: at(5) });
    await db.weights.add({ ...S.newRecord(), petId, date: '2026-12-08', kg: 4.2, note: '' });
    await db.meta.put({ key: 'deviceId', value: 'phone-b' });
    const fileFromB = await exportJson();

    // Phone A: synced at 10:00, then renamed the same pet at 10:03.
    await resetPhone();
    await db.meta.put({ key: 'lastSync', value: at(0) });
    await db.pets.update(petId, { name: 'Luna (A)', updatedAt: at(3) });

    const res = await prepareImport(fileFromB);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const { plan } = res.preview;
    expect(plan.added).toBe(1); // the weight
    expect(plan.conflicts.map((c) => c.id)).toEqual([petId]);

    // The user keeps this phone's name.
    await applyImport(res.preview, 'merge', { [`pets:${petId}`]: 'local' });
    expect((await db.pets.get(petId))?.name).toBe('Luna (A)');
    expect(await db.weights.count()).toBe(1);
    expect(await db.meta.get('undoAt')).toBeTruthy();

    // Undo restores the previous state and the previous lastSync.
    expect(await undoLastImport()).toBe(true);
    expect(await db.weights.count()).toBe(0);
    expect((await db.meta.get('lastSync'))?.value).toBe(at(0));
    expect(await db.meta.get('undoAt')).toBeUndefined();
  });

  it('replace-all does not bring back the default pets (they are only seeded on the first run)', async () => {
    const empty = Object.fromEntries(Object.keys(S.SCHEMAS).map((k) => [k, []])) as unknown as S.Tables;
    const file = { app: S.APP_ID, schemaVersion: 1, exportedAt: S.now(), deviceId: 'x', hash: await S.computeHash(empty), tables: empty };
    const res = await prepareImport(JSON.stringify(file));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    await applyImport(res.preview, 'replace', {});
    expect(await db.pets.count()).toBe(0);
  });

  it('refuses to apply a state with errors', async () => {
    const tables = JSON.parse(await exportJson()).tables as S.Tables;
    tables.weights = [{ ...S.newRecord(), petId: '00000000-0000-4000-8000-000000000000', date: '2026-12-08', kg: 3, note: '' }];
    const file = { app: S.APP_ID, schemaVersion: 1, exportedAt: S.now(), deviceId: 'x', hash: await S.computeHash(tables), tables };
    const res = await prepareImport(JSON.stringify(file));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.preview.problems.merge.some((p) => p.message === 'check.brokenReference')).toBe(true);
    await expect(applyImport(res.preview, 'merge', {})).rejects.toThrow('import.blockedByErrors');
  });
});
