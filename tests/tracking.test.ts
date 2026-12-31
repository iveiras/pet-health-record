import { beforeEach, describe, expect, it } from 'vitest';
import {
  bodyMarkStatus,
  db,
  EVENT_SUBTYPES,
  eventErrors,
  eventsOf,
  eventsPerPeriod,
  LOG_TYPES,
  logErrors,
  logForEvent,
  MARK_STATUSES,
  markErrors,
  markSizes,
  markTone,
  newRecord,
  noteErrors,
  seedPets,
  statusForKind,
  stretchLog,
  subtypeCounts,
  type BodyMarkNote,
  type HealthLog,
  type HealthLogEvent,
  type MarkInput,
} from '../src/lib/schema';
import {
  deleteBodyMark,
  deleteHealthLog,
  endHealthLog,
  noteEvent,
  saveBodyMark,
  saveBodyMarkNote,
  saveHealthLog,
  saveHealthLogEvent,
  undoNote,
} from '../src/lib/data';
import { countsText, durationText, logSpan, markTitle, sizeText, statusLabel, subtypeLabel } from '../src/lib/trackingText';
import { es, type MessageKey } from '../src/lib/i18n/es';

const t = (k: MessageKey, p: Record<string, string | number> = {}) => es[k].replace(/\{(\w+)\}/g, (_, x) => String(p[x]));
const [P1, P2] = seedPets([]).map((p) => p.id);
const DAY = '2026-12-31';
const log = (over: Partial<HealthLog> = {}): HealthLog => ({ ...newRecord(), petId: P1, type: 'digestive', title: '', startDate: '2026-12-01', endDate: null, note: '', ...over });
const event = (date: string, over: Partial<HealthLogEvent> = {}): HealthLogEvent => ({
  ...newRecord(),
  healthLogId: 'x',
  date,
  time: null,
  subtype: 'vomiting',
  durationSeconds: null,
  note: '',
  documents: [],
  ...over,
});
const markInput = (over: Partial<MarkInput> = {}): MarkInput => ({
  petId: P1,
  kind: 'lump',
  subtype: null,
  template: 'dog-v1',
  view: 'left',
  x: 0.5,
  y: 0.5,
  detectedDate: '2026-11-01',
  initialSizeMm: null,
  description: '',
  treatment: '',
  documents: [],
  ...over,
});

describe('health logs', () => {
  it('a quick note goes to the open log of its type started last', () => {
    const old = log({ startDate: '2026-01-01' });
    const recent = log({ startDate: '2026-12-10' });
    const logs = [old, recent, log({ startDate: '2026-12-20', endDate: '2026-12-22' }), log({ startDate: '2026-12-25', endDate: DAY }), log({ petId: P2, startDate: '2026-12-30' })];
    expect(logForEvent(logs, P1, 'digestive', DAY)).toBe(recent);
    expect(logForEvent(logs, P1, 'urinary', DAY)).toBeUndefined();
  });

  it('stretch to cover an event outside their dates', () => {
    const l = { startDate: '2026-12-05', endDate: '2026-12-10' };
    expect(stretchLog(l, '2026-12-07')).toEqual(l);
    expect(stretchLog(l, '2026-12-01')).toEqual({ ...l, startDate: '2026-12-01' });
    expect(stretchLog(l, '2026-12-12')).toEqual({ ...l, endDate: '2026-12-12' });
    expect(stretchLog({ ...l, endDate: null }, '2026-12-12').endDate).toBeNull();
  });

  it('list their events newest first', () => {
    const es = [event('2026-12-01', { time: '08:00' }), event('2026-12-02'), event('2026-12-01', { time: '21:30' }), event('2026-12-01'), event('2026-12-03', { healthLogId: 'y' })];
    expect(eventsOf(es, 'x').map((e) => [e.date, e.time])).toEqual([['2026-12-02', null], ['2026-12-01', '21:30'], ['2026-12-01', '08:00'], ['2026-12-01', null]]);
  });

  it('count events per month in the last year, and per year when they span more than two', () => {
    const es = ['2021-07-29', '2024-01-19', '2026-02-01', '2026-03-31', '2026-03-31'].map((d) => event(d));
    const year = eventsPerPeriod(es, 'year', DAY);
    expect(year).toHaveLength(12);
    expect([year[0].key, year[11].key]).toEqual(['2026-01', '2026-12']);
    expect(year.filter((p) => p.n)).toEqual([{ key: '2026-02', n: 1 }, { key: '2026-03', n: 2 }]);
    expect(eventsPerPeriod(es, 'all', DAY)).toEqual([
      { key: '2021', n: 1 }, { key: '2022', n: 0 }, { key: '2023', n: 0 }, { key: '2024', n: 1 }, { key: '2025', n: 0 }, { key: '2026', n: 3 },
    ]);
    const months = eventsPerPeriod([event('2025-06-10')], 'all', DAY);
    expect([months.length, months[0], months.at(-1)!.key]).toEqual([19, { key: '2025-06', n: 1 }, '2026-12']);
    expect(eventsPerPeriod([], 'all', '2027-01-05')[0].key).toBe('2026-02');
  });

  it('have a translated name for every type and event', () => {
    for (const ty of LOG_TYPES) for (const s of EVENT_SUBTYPES[ty]) expect(es, s).toHaveProperty([`track.event.${s}`]);
    expect(new Set(Object.values(EVENT_SUBTYPES).flat()).size).toBe(Object.values(EVENT_SUBTYPES).flat().length);
    expect(subtypeLabel('cough', t)).toBe('Tos');
    expect(subtypeLabel('Se rasca la oreja', t)).toBe('Se rasca la oreja');
    expect(countsText([event(DAY), event(DAY, { subtype: 'diarrhoea' }), event(DAY)], t)).toBe('2 × vómito, 1 × diarrea');
    expect(subtypeCounts([event(DAY)])).toEqual([['vomiting', 1]]);
  });

  it('say how long an event was and the period of a log', () => {
    expect([60, 45, 90].map((s) => durationText(s, t))).toEqual(['1 min', '45 s', '1 min 30 s']);
    expect(logSpan(log(), t, 'es-ES')).toBe('desde el 1 dic 2026');
    expect(logSpan(log({ endDate: '2026-12-05' }), t, 'es-ES')).toBe('1 dic 2026 → 5 dic 2026');
    expect(logSpan(log({ endDate: '2026-12-01' }), t, 'es-ES')).toBe('1 dic 2026');
  });

  it('need valid dates, not in the future', () => {
    const input = { petId: P1, type: 'other' as const, title: '', startDate: DAY, endDate: null, note: '' };
    expect(logErrors(input, DAY)).toEqual({ date: false, end: false });
    expect(logErrors({ ...input, startDate: '2027-01-01' }, DAY).date).toBe(true);
    expect(logErrors({ ...input, endDate: '2026-12-01' }, DAY).end).toBe(true);
    const e = { healthLogId: 'x', date: DAY, time: '10:00', subtype: 'cough', durationSeconds: null, note: '', documents: [] };
    expect(eventErrors(e, `${DAY}T10:00`)).toEqual({ subtype: false, date: false, documents: false });
    expect(eventErrors({ ...e, time: '10:01', subtype: ' ' }, `${DAY}T10:00`)).toMatchObject({ subtype: true, date: true });
  });
});

describe('lumps and wounds', () => {
  it('have a colour for every status', () => {
    expect(MARK_STATUSES.lump.map(markTone)).toEqual(['watch', 'alert', 'calm', 'done', 'done']);
    expect(MARK_STATUSES.wound.map(markTone)).toEqual(['alert', 'watch', 'done']);
    for (const s of [...MARK_STATUSES.lump, ...MARK_STATUSES.wound]) expect(es, s).toHaveProperty([`sum.status.${s}`]);
    expect(statusLabel('benign', t)).toBe('Benigno');
  });

  it('turn their status into the closest one of the other kind', () => {
    for (const kind of ['lump', 'wound'] as const)
      for (const s of [...MARK_STATUSES.lump, ...MARK_STATUSES.wound]) {
        const r = statusForKind(s, kind);
        expect(MARK_STATUSES[kind] as readonly string[], `${s} → ${kind}`).toContain(r);
        if (markTone(s) === 'done') expect(markTone(r)).toBe('done');
      }
  });

  it('follow their size over time', () => {
    const m = { ...newRecord(), ...markInput({ initialSizeMm: 10 }) };
    const note = (date: string, sizeMm: number | null): BodyMarkNote => ({ ...newRecord(), bodyMarkId: m.id, date, text: 'x', status: 'observation', sizeMm, documents: [] });
    expect(markSizes(m, [note('2026-12-20', 13), note('2026-12-01', null), note('2026-11-20', 12)])).toEqual([
      { date: '2026-11-01', mm: 10 },
      { date: '2026-11-20', mm: 12 },
      { date: '2026-12-20', mm: 13 },
    ]);
    expect(sizeText(13, t, 'es-ES')).toBe('1,3 cm');
    expect(markTitle(markInput(), t)).toBe('Bulto');
    expect(markTitle(markInput({ kind: 'wound', subtype: 'cut' }), t)).toBe('Herida: corte');
  });

  it('need a place on the body, valid dates and, in each note, what was seen', () => {
    expect(markErrors(markInput(), DAY)).toEqual({ place: false, date: false, documents: false });
    expect(markErrors({ ...markInput({ detectedDate: '2027-01-01' }), x: null, y: null }, DAY)).toMatchObject({ place: true, date: true });
    const n = { bodyMarkId: 'x', date: '2026-11-02', text: 'Igual', status: 'observation' as const, sizeMm: null, documents: [] };
    expect(noteErrors(n, '2026-11-01', DAY)).toEqual({ text: false, date: false, early: false, documents: false });
    expect(noteErrors({ ...n, text: ' ', date: '2026-10-01' }, '2026-11-01', DAY)).toMatchObject({ text: true, early: true });
  });
});

describe('saving health tracking', () => {
  const live = async (table: 'healthLogs' | 'healthLogEvents' | 'bodyMarks' | 'bodyMarkNotes') => (await db.table(table).toArray()).filter((r) => !r.deletedAt);
  beforeEach(async () => {
    await db.open();
    for (const n of ['healthLogs', 'healthLogEvents', 'bodyMarks', 'bodyMarkNotes']) await db.table(n).clear();
  });

  it('a quick note opens a log when there is none, joins it afterwards and can be undone', async () => {
    const a = await noteEvent(P1, 'digestive', 'vomiting', `${DAY}T08:30`);
    expect(a.newLog).toBe(true);
    expect((await live('healthLogEvents'))[0]).toMatchObject({ healthLogId: a.logId, date: DAY, time: '08:30', subtype: 'vomiting' });
    const b = await noteEvent(P1, 'digestive', 'diarrhoea', `${DAY}T09:00`);
    expect([b.newLog, b.logId]).toEqual([false, a.logId]);
    await undoNote(b);
    expect([(await live('healthLogs')).length, (await live('healthLogEvents')).length]).toEqual([1, 1]);
    await undoNote(a);
    expect([(await live('healthLogs')).length, (await live('healthLogEvents')).length]).toEqual([0, 0]);
    expect(await db.healthLogs.count()).toBe(1); // soft delete
  });

  it('a chosen log takes the note, whatever is open', async () => {
    const asthma = await saveHealthLog({ petId: P1, type: 'respiratory', title: ' Asma ', startDate: '2026-09-15', endDate: null, note: '' });
    await saveHealthLog({ petId: P1, type: 'respiratory', title: 'Catarro', startDate: '2026-12-20', endDate: null, note: '' });
    expect((await noteEvent(P1, 'respiratory', 'cough', `${DAY}T08:30`, asthma)).logId).toBe(asthma);
    expect((await db.healthLogs.get(asthma))!.title).toBe('Asma');
  });

  it('an event outside its log stretches it; deleting the log takes its events', async () => {
    const id = await saveHealthLog({ petId: P1, type: 'urinary', title: '', startDate: '2026-12-09', endDate: null, note: '' });
    await endHealthLog(id, '2026-12-20');
    await saveHealthLogEvent({ healthLogId: id, date: '2026-12-08', time: '', subtype: ' accident ', durationSeconds: null, note: '', documents: [{ name: '', url: '' }] } as never);
    expect(await db.healthLogs.get(id)).toMatchObject({ startDate: '2026-12-08', endDate: '2026-12-20' });
    expect((await live('healthLogEvents'))[0]).toMatchObject({ subtype: 'accident', time: null, documents: [] });
    await endHealthLog(id, null);
    expect((await db.healthLogs.get(id))!.endDate).toBeNull();
    await deleteHealthLog(id);
    expect([(await live('healthLogs')).length, (await live('healthLogEvents')).length]).toEqual([0, 0]);
  });

  it('a lump that turns out to be a wound keeps valid notes; deleting it takes them', async () => {
    const id = await saveBodyMark(markInput({ subtype: 'cut' }));
    expect((await db.bodyMarks.get(id))!.subtype).toBeNull();
    await saveBodyMarkNote({ bodyMarkId: id, date: '2026-11-10', text: ' Igual ', status: 'study', sizeMm: 13, documents: [] });
    await saveBodyMark(markInput({ kind: 'wound', subtype: 'bite' }), id);
    const mark = (await db.bodyMarks.get(id))!;
    const notes = await db.bodyMarkNotes.toArray();
    expect([mark.subtype, notes[0].text, bodyMarkStatus(mark, notes)]).toEqual(['bite', 'Igual', 'open']);
    await deleteBodyMark(id);
    expect([(await live('bodyMarks')).length, (await live('bodyMarkNotes')).length]).toEqual([0, 0]);
  });
});
