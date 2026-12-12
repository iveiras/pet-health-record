import { describe, expect, it } from 'vitest';
import * as S0 from '../src/lib/schema';
import { doseCalendarUrls, googleCalendarUrl, rrule } from '../src/lib/gcal';
import {
  completeCard,
  completeFixed,
  completionHistory,
  dueInfo,
  firstOnOrAfter,
  nextSlotAfter,
  pendingSlots,
  newRecord,
  occurrences,
  planReminderSave,
  PREDEFINED_PETS,
  Reminder,
  reminderCards,
  reminderTypeKey,
  skipCard,
  lastDatesByType,
  undoCompletion,
  type Completion,
  type ReminderDef,
  type Schedule,
} from '../src/lib/schema';

const [G1, G2, G3, P1, P2] = PREDEFINED_PETS.map((p) => p.id);
const ORDER = [G1, G2, G3, P1, P2];
const every = (n: number, unit: 'days' | 'weeks' | 'months' | 'years'): Schedule => ({ kind: 'interval', every: n, unit });
const ONCE: Schedule = { kind: 'once' };
const def = (over: Partial<ReminderDef> = {}): ReminderDef => ({
  name: 'Vacuna anual',
  type: 'vaccine',
  customTypeId: null,
  notes: '',
  schedule: every(1, 'years'),
  startDate: '2026-12-01',
  endDate: null,
  time: null,
  nextDate: '2026-12-01',
  ...over,
});
const cardsOf = (rs: Reminder[]) => reminderCards(rs, ORDER);

describe('reminder cards', () => {
  it('creates one record per pet in a new group and shows them as one card', () => {
    const rs = planReminderSave(def(), [P2, P1], null, []);
    expect(rs).toHaveLength(2);
    expect(new Set(rs.map((r) => r.groupId)).size).toBe(1);
    const cards = cardsOf(rs);
    expect(cards).toHaveLength(1);
    expect(cards[0].petIds).toEqual([P1, P2]); // in the pets' order
  });

  it('splits a group into two cards when the pets are done on different days, and hides archived or deleted pets', () => {
    let rs = planReminderSave(def(), [P1, P2], null, []);
    const done = completeCard(cardsOf(rs)[0], [P1], '2026-12-09');
    rs = rs.map((r) => done.reminders.find((u) => u.id === r.id) ?? r);
    const cards = cardsOf(rs);
    expect(cards.map((c) => [c.nextDate, c.petIds])).toEqual([
      ['2026-12-01', [P2]],
      ['2027-12-09', [P1]],
    ]);
    expect(reminderCards(rs, [G1, P1])).toHaveLength(1); // P2 archived: its card is hidden
  });

  it('applies name, type, notes and repeat to the whole group but the date only to the card', () => {
    let rs = planReminderSave(def(), [P1, P2], null, []);
    const done = completeCard(cardsOf(rs)[0], [P1], '2026-12-09');
    rs = rs.map((r) => done.reminders.find((u) => u.id === r.id) ?? r);
    const overdue = cardsOf(rs)[0]; // P2 alone, 1 Dec
    const changed = planReminderSave(def({ name: 'Vacuna polivalente', nextDate: '2026-12-15' }), [P2], overdue, rs);
    rs = rs.map((r) => changed.find((u) => u.id === r.id) ?? r);
    const cards = cardsOf(rs);
    expect(cards.map((c) => [c.name, c.nextDate, c.petIds])).toEqual([
      ['Vacuna polivalente', '2026-12-15', [P2]],
      ['Vacuna polivalente', '2027-12-09', [P1]],
    ]);
  });

  it('adds and removes pets from the form', () => {
    let rs = planReminderSave(def(), [P1, P2], null, []);
    const card = cardsOf(rs)[0];
    const changed = planReminderSave(def(), [P1, G3], card, rs);
    const added = changed.find((r) => r.petId === G3)!;
    const removed = changed.find((r) => r.petId === P2)!;
    expect(added.groupId).toBe(card.records[0].groupId);
    expect(removed.deletedAt).not.toBeNull();
    rs = [...rs.map((r) => changed.find((u) => u.id === r.id) ?? r), added];
    expect(cardsOf(rs)[0].petIds).toEqual([G3, P1]);
  });

  it('gives old records without a group a group when another pet is added', () => {
    const lone = Reminder.parse({ ...newRecord(), petId: P1, groupId: null, ...def(), active: true });
    const changed = planReminderSave(def(), [P1, P2], cardsOf([lone])[0], [lone]);
    expect(changed).toHaveLength(2);
    expect(changed[0].groupId).not.toBeNull();
    expect(changed[0].groupId).toBe(changed[1].groupId);
  });

  it('only rewrites records that change', () => {
    const rs = planReminderSave(def(), [P1, P2], null, []);
    expect(planReminderSave(def(), [P1, P2], cardsOf(rs)[0], rs)).toHaveLength(0);
  });

  it('keeps the custom type only for "other" and filters by it', () => {
    const id = crypto.randomUUID();
    const [r] = planReminderSave(def({ type: 'other', customTypeId: id }), [G1], null, []);
    expect(r.customTypeId).toBe(id);
    expect(reminderTypeKey(r)).toBe(`other:${id}`);
    const [v] = planReminderSave(def({ customTypeId: id }), [G1], null, []);
    expect(v.customTypeId).toBeNull();
    expect(reminderTypeKey(v)).toBe('vaccine');
  });

  it('stores the schedule, end and time shared by the group, without an end for one-off reminders', () => {
    const [w] = planReminderSave(def({ schedule: { kind: 'weekly', days: [3, 1, 3] }, endDate: '2027-02-28', time: '09:30', nextDate: '2026-12-07' }), [P1], null, []);
    expect(w).toMatchObject({ schedule: { kind: 'weekly', days: [1, 3] }, endDate: '2027-02-28', time: '09:30' });
    const [o] = planReminderSave(def({ schedule: ONCE, endDate: '2027-02-28', time: '' as unknown as null }), [P1], null, []);
    expect(o).toMatchObject({ endDate: null, time: null });
  });

  it('moves the other cards of the group onto new fixed dates and finishes those past a new end', () => {
    let rs = planReminderSave(def(), [P1, P2], null, []);
    const done = completeCard(cardsOf(rs)[0], [P1], '2026-12-09'); // P1 next: Thu 9 Dec 2027
    rs = rs.map((r) => done.reminders.find((u) => u.id === r.id) ?? r);
    const p2 = cardsOf(rs).find((c) => c.petIds[0] === P2)!;
    let changed = planReminderSave(def({ schedule: { kind: 'weekly', days: [1] }, nextDate: '2026-12-07' }), [P2], p2, rs);
    expect(changed.find((r) => r.petId === P1)).toMatchObject({ nextDate: '2027-12-13', active: true }); // the Monday after
    changed = planReminderSave(def({ endDate: '2027-06-01', nextDate: '2026-12-01' }), [P2], p2, rs);
    expect(changed.find((r) => r.petId === P1)).toMatchObject({ endDate: '2027-06-01', active: false });
    expect(changed.find((r) => r.petId === P2)).toMatchObject({ active: true });
  });
});

describe('completing and undoing', () => {
  it('shifts the series by the delay and deactivates one-off reminders', () => {
    const rs = planReminderSave(def({ schedule: every(4, 'weeks') }), [P1], null, []);
    const d = completeCard(cardsOf(rs)[0], [P1], '2026-12-08');
    expect(d.delayDays).toBe(7);
    expect(d.nextDate).toBe('2027-01-05');
    expect(d.reminders[0].nextDate).toBe('2027-01-05');
    const once = planReminderSave(def({ schedule: ONCE }), [P1], null, []);
    const d2 = completeCard(cardsOf(once)[0], [P1], '2026-11-28');
    expect(d2.delayDays).toBe(-3);
    expect(d2.reminders[0].active).toBe(false);
    expect(d2.nextDate).toBeNull();
  });

  it('lists past completions per day and only lets the latest of each pet be undone', () => {
    let rs = planReminderSave(def(), [P1, P2], null, []);
    const completions: Completion[] = [];
    const doIt = (petIds: string[], date: string) => {
      const card = cardsOf(rs).find((c) => petIds.every((p) => c.petIds.includes(p)))!;
      const d = completeCard(card, petIds, date);
      rs = rs.map((r) => d.reminders.find((u) => u.id === r.id) ?? r);
      completions.push(...d.completions);
    };
    doIt([P1, P2], '2026-12-04'); // both, 3 days late
    doIt([P1], '2027-12-04');
    const h = completionHistory(rs, completions);
    expect(h.map((e) => [e.date, e.petIds.length, e.delayDays, e.undoable])).toEqual([
      ['2027-12-04', 1, 0, true],
      ['2026-12-04', 2, 3, false], // P1 has a later one
    ]);
    const c = completions.find((x) => x.date === '2027-12-04')!;
    const u = undoCompletion(c, rs.find((r) => r.id === c.reminderId)!);
    expect(u.completion.deletedAt).not.toBeNull();
    expect(u.reminder).toMatchObject({ nextDate: '2027-12-04', active: true });
  });
});

describe('dates', () => {
  it('sorts into overdue, this week and later', () => {
    const now = '2026-12-09T14:30';
    expect(dueInfo('2026-12-01', null, now)).toEqual({ days: -8, bucket: 'overdue' });
    expect(dueInfo('2026-12-09', null, now).bucket).toBe('week');
    expect(dueInfo('2026-12-16', null, now).bucket).toBe('week');
    expect(dueInfo('2026-12-17', null, now).bucket).toBe('later');
    // With a time, today's is overdue once that time has passed.
    expect(dueInfo('2026-12-09', '14:00', now)).toEqual({ days: 0, bucket: 'overdue' });
    expect(dueInfo('2026-12-09', '20:00', now).bucket).toBe('week');
  });

  it('projects repeating reminders into a month without drifting at month ends', () => {
    const monthly = { nextDate: '2026-01-31', schedule: every(1, 'months'), endDate: null, time: null };
    expect(occurrences(monthly, '2026-02-01', '2026-04-30')).toEqual(['2026-02-28', '2026-03-31', '2026-04-30']);
    expect(occurrences({ ...monthly, endDate: '2026-03-31' }, '2026-02-01', '2026-04-30')).toEqual(['2026-02-28', '2026-03-31']);
    expect(occurrences({ time: null, nextDate: '2026-12-10', schedule: ONCE, endDate: null }, '2026-12-01', '2026-12-31')).toEqual(['2026-12-10']);
    expect(occurrences({ time: null, nextDate: '2027-01-10', schedule: ONCE, endDate: null }, '2026-12-01', '2026-12-31')).toEqual([]);
    expect(occurrences({ time: null, nextDate: '2026-12-01', schedule: every(1, 'weeks'), endDate: null }, '2026-12-10', '2026-12-31')).toEqual(['2026-12-15', '2026-12-22', '2026-12-29']);
    const monWed = { nextDate: '2026-12-07', schedule: { kind: 'weekly', days: [1, 3] } as Schedule, endDate: '2026-12-16', time: null };
    expect(occurrences(monWed, '2026-12-01', '2026-12-31')).toEqual(['2026-12-07', '2026-12-09', '2026-12-14', '2026-12-16']);
  });
});

describe('skipping a repetition', () => {
  it('keeps the rhythm of the series, is listed as skipped, can be undone and does not count as done', () => {
    let rs = planReminderSave(def({ name: 'Collar', type: 'antiparasitic', nextDate: '2026-12-01', schedule: every(4, 'months') }), [P1, P2], null, []);
    const s = skipCard(cardsOf(rs)[0], [P1, P2], '2026-12-10', 'hace frío');
    expect(s.nextDate).toBe('2027-04-01'); // scheduled + 4 months, not the 10th + 4 months
    expect(s.completions.every((c) => c.skipped && c.scheduledDate === '2026-12-01' && c.note === 'hace frío')).toBe(true);
    rs = rs.map((r) => s.reminders.find((u) => u.id === r.id) ?? r);
    expect(cardsOf(rs).map((c) => [c.nextDate, c.petIds])).toEqual([['2027-04-01', [P1, P2]]]);
    const h = completionHistory(rs, s.completions);
    expect(h).toHaveLength(1);
    expect(h[0]).toMatchObject({ skipped: true, scheduledDate: '2026-12-01', undoable: true });
    expect(lastDatesByType(rs, s.completions, P1).size).toBe(0);
    const u = undoCompletion(s.completions[0], rs.find((r) => r.id === s.completions[0].reminderId)!);
    expect(u.reminder.nextDate).toBe('2026-12-01');
  });

  it('is not possible for one-off reminders', () => {
    const rs = planReminderSave(def({ schedule: ONCE }), [P1], null, []);
    expect(() => skipCard(cardsOf(rs)[0], [P1])).toThrow();
  });

  it('reads completions from before this field as not skipped', () => {
    const old = { ...newRecord(), reminderId: crypto.randomUUID(), date: '2026-01-01', scheduledDate: '2026-01-01', note: '' };
    expect(S0.Completion.parse(old).skipped).toBe(false);
  });
});

describe('Google Calendar link', () => {
  const link = (over: Partial<Parameters<typeof googleCalendarUrl>[0]> = {}) =>
    new URL(googleCalendarUrl({ title: 'x', date: '2026-12-31', time: null, details: '', schedule: ONCE, endDate: null, ...over })).searchParams;

  it('opens the event editor with an all-day event, details and the repeat rule', () => {
    const url = new URL(googleCalendarUrl({ title: 'Collar · Perro 1 y Perro 2', date: '2026-12-31', time: null, details: 'Antiparasitario · cada 4 meses', schedule: every(4, 'months'), endDate: null }));
    expect(url.origin + url.pathname).toBe('https://calendar.google.com/calendar/render');
    expect(url.searchParams.get('action')).toBe('TEMPLATE');
    expect(url.searchParams.get('text')).toBe('Collar · Perro 1 y Perro 2');
    expect(url.searchParams.get('dates')).toBe('20261231/20270101');
    expect(url.searchParams.get('recur')).toBe('RRULE:FREQ=MONTHLY;INTERVAL=4');
    expect(link().has('recur')).toBe(false);
    expect(link().has('ctz')).toBe(false);
  });

  it('gives a 30-minute event in the phone\'s time zone when there is a time', () => {
    const q = link({ time: '23:45', timeZone: 'Europe/Madrid' });
    expect(q.get('dates')).toBe('20261231T234500/20270101T001500');
    expect(q.get('ctz')).toBe('Europe/Madrid');
  });

  it('writes fixed dates and end dates as repeat rules', () => {
    expect(link({ schedule: { kind: 'weekly', days: [3, 1] }, endDate: '2027-02-28' }).get('recur')).toBe('RRULE:FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20270228');
    expect(link({ schedule: { kind: 'monthly', day: 15 } }).get('recur')).toBe('RRULE:FREQ=MONTHLY;BYMONTHDAY=15');
    expect(link({ schedule: { kind: 'monthly', day: 31 } }).get('recur')).toBe('RRULE:FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1');
    expect(link({ schedule: { kind: 'yearly', month: 1, day: 1 } }).get('recur')).toBe('RRULE:FREQ=YEARLY;BYMONTH=1;BYMONTHDAY=1');
    expect(link({ schedule: every(1, 'years'), endDate: '2030-01-01', time: '09:00' }).get('recur')).toBe('RRULE:FREQ=YEARLY;INTERVAL=1;UNTIL=20300101T235959Z');
  });
});

describe('doses several times a day', () => {
  const h8: Schedule = { kind: 'hourly', every: 8 };
  const doseDef = (over: Partial<ReminderDef> = {}) =>
    def({ name: 'Antibiótico', type: 'treatment', schedule: h8, time: '08:00', startDate: '2026-12-12', nextDate: '2026-12-12', nextTime: '08:00', endDate: '2026-12-14', ...over });
  const card = (over: Partial<ReminderDef> = {}) => cardsOf(planReminderSave(doseDef(over), [P1, P2], null, []))[0];

  it('gives the same clock times every day, from the first dose', () => {
    expect(S0.doseTimes(8, '08:00')).toEqual(['00:00', '08:00', '16:00']);
    expect(S0.doseTimes(12, '21:30')).toEqual(['09:30', '21:30']);
    expect(S0.doseTimes(24, '09:00')).toEqual(['09:00']);
    expect(S0.doseTimes(4, '06:00')).toHaveLength(6);
    expect(S0.Schedule.safeParse({ kind: 'hourly', every: 5 }).success).toBe(false);
  });

  it('stores the next dose only for doses', () => {
    expect(card()).toMatchObject({ nextDate: '2026-12-12', nextTime: '08:00', time: '08:00' });
    expect(cardsOf(planReminderSave(def({ nextTime: '08:00' }), [P1], null, []))[0].nextTime).toBeNull();
  });

  it('goes from dose to dose, across midnight, until the end date', () => {
    const r = { schedule: h8, time: '08:00', endDate: '2026-12-13' };
    expect(nextSlotAfter(r, '2026-12-12T08:00', null)).toBe('2026-12-12T16:00');
    expect(nextSlotAfter(r, '2026-12-12T16:00', null)).toBe('2026-12-13T00:00');
    expect(nextSlotAfter(r, '2026-12-13T16:00', null)).toBeNull();
    expect(S0.firstSlotOnOrAfter(h8, '08:00', '2026-12-12T09:15')).toBe('2026-12-12T16:00');
    expect(S0.firstSlotOnOrAfter(h8, '08:00', '2026-12-12')).toBe('2026-12-12T00:00');
    expect(S0.firstSlot(h8, '08:00', '2026-12-12')).toBe('2026-12-12T08:00'); // the series starts at the first dose
  });

  it('lists the doses gone by without being marked, up to the current time', () => {
    expect(pendingSlots(card(), '2026-12-12T17:00')).toEqual(['2026-12-12T08:00', '2026-12-12T16:00']);
    expect(pendingSlots(card(), '2026-12-12T07:00')).toEqual(['2026-12-12T08:00']);
  });

  it('a dose not given is skipped when a later one is marked, and the next ones do not move', () => {
    const c = card();
    const r = completeFixed(c, [P1], ['2026-12-12T16:00'], false, '', '2026-12-12T17:00');
    expect(r.completions.map((x) => [x.scheduledDate, x.scheduledTime, x.skipped])).toEqual([
      ['2026-12-12', '08:00', true],
      ['2026-12-12', '16:00', false],
    ]);
    expect(r).toMatchObject({ nextDate: '2026-12-13T00:00', done: 1, skipped: 1 });
    expect(r.reminders[0]).toMatchObject({ nextDate: '2026-12-13', nextTime: '00:00', active: true });
    // History and undo know the dose.
    const rs = c.records.map((x) => r.reminders.find((u) => u.id === x.id) ?? x);
    const h = completionHistory(rs, r.completions);
    expect(h.map((e) => [e.scheduledTime, e.skipped, e.undoable])).toEqual([
      ['16:00', false, true],
      ['08:00', true, false],
    ]);
    const last = r.completions.find((x) => x.scheduledTime === '16:00')!;
    expect(undoCompletion(last, rs.find((x) => x.id === last.reminderId)!).reminder).toMatchObject({ nextDate: '2026-12-12', nextTime: '16:00' });
    // The last dose ends the series.
    const end = completeFixed(card({ nextDate: '2026-12-14', nextTime: '16:00' }), [P1], ['2026-12-14T16:00'], false, '', '2026-12-14T17:00');
    expect(end.nextDate).toBeNull();
    expect(end.reminders[0].active).toBe(false);
  });

  it('sorts by the dose time and is late once that time has passed', () => {
    const night = cardsOf(planReminderSave(doseDef({ name: 'Noche', nextTime: '21:00', time: '09:00', schedule: { kind: 'hourly', every: 12 } }), [P1], null, []))[0];
    const morning = card();
    expect(reminderCards([...night.records, ...morning.records], ORDER).map((c) => c.name)).toEqual(['Antibiótico', 'Noche']);
    expect(dueInfo(morning.nextDate, S0.dueTime(morning), '2026-12-12T09:00').bucket).toBe('overdue');
    expect(dueInfo(night.nextDate, S0.dueTime(night), '2026-12-12T09:00').bucket).toBe('week');
  });

  it('shows on every day of the calendar until the end', () => {
    expect(occurrences(card(), '2026-12-01', '2026-12-31')).toEqual(['2026-12-12', '2026-12-13', '2026-12-14']);
  });

  it('goes to Google Calendar as one daily series per dose time', () => {
    expect(rrule(h8, '2026-12-14', true)).toBe('FREQ=DAILY;UNTIL=20261214T235959Z');
    const links = doseCalendarUrls({ title: 'x', date: '2026-12-12', time: '16:00', first: '08:00', every: 8, details: '', endDate: '2026-12-14', timeZone: 'Europe/Madrid' });
    expect(links.map((l) => [l.time, new URL(l.url).searchParams.get('dates')])).toEqual([
      ['00:00', '20261213T000000/20261213T003000'],
      ['08:00', '20261213T080000/20261213T083000'],
      ['16:00', '20261212T160000/20261212T163000'],
    ]);
    expect(doseCalendarUrls({ title: 'x', date: '2026-12-14', time: '16:00', first: '08:00', every: 8, details: '', endDate: '2026-12-14' }).map((l) => l.time)).toEqual(['16:00']);
  });

  it('needs the first dose and the next one', () => {
    const [r] = planReminderSave(doseDef(), [P1], null, []);
    const tables = Object.fromEntries(Object.keys(S0.SCHEMAS).map((k) => [k, []])) as unknown as S0.Tables;
    tables.reminders = [{ ...r, nextTime: null }];
    expect(S0.checkConsistency(tables).some((p) => p.message === 'check.doseTimeMissing')).toBe(true);
  });
});

describe('fixed dates', () => {
  const monWed: Schedule = { kind: 'weekly', days: [1, 3] };
  const card = (over: Partial<ReminderDef> = {}) =>
    cardsOf(planReminderSave(def({ name: 'Pastilla', schedule: monWed, startDate: '2026-12-07', nextDate: '2026-12-07', ...over }), [P1, P2], null, []))[0];

  it('finds the next date of each kind of schedule', () => {
    expect(firstOnOrAfter(monWed, '2026-12-10')).toBe('2026-12-14'); // Thursday → Monday
    expect(firstOnOrAfter(monWed, '2026-12-14')).toBe('2026-12-14');
    const d31 = { kind: 'monthly', day: 31 } as const;
    expect(firstOnOrAfter(d31, '2027-02-01')).toBe('2027-02-28'); // no 31st: the last day
    expect(nextSlotAfter({ time: null, schedule: d31, endDate: null }, '2027-02-28', null)).toBe('2027-03-31'); // and back to the 31st
    expect(firstOnOrAfter({ kind: 'monthly', day: 5 }, '2026-12-06')).toBe('2027-01-05');
    const feb29 = { kind: 'yearly', month: 2, day: 29 } as const;
    expect(firstOnOrAfter(feb29, '2027-01-01')).toBe('2027-02-28');
    expect(firstOnOrAfter(feb29, '2027-03-01')).toBe('2028-02-29');
  });

  it('ends the series after the end date', () => {
    expect(nextSlotAfter({ time: null, schedule: monWed, endDate: '2026-12-16' }, '2026-12-14', null)).toBe('2026-12-16');
    expect(nextSlotAfter({ time: null, schedule: monWed, endDate: '2026-12-16' }, '2026-12-16', null)).toBeNull();
    expect(nextSlotAfter({ time: null, schedule: every(1, 'months'), endDate: '2027-01-15' }, '2026-12-01', '2026-12-20')).toBeNull();
    expect(nextSlotAfter({ time: null, schedule: ONCE, endDate: null }, '2026-12-01', '2026-12-01')).toBeNull();
  });

  it('lists the dates gone by without being marked', () => {
    expect(pendingSlots(card(), '2026-12-11')).toEqual(['2026-12-07', '2026-12-09']);
    expect(pendingSlots(card(), '2026-12-05')).toEqual(['2026-12-07']); // always at least the next one
    expect(pendingSlots(card({ endDate: '2026-12-07' }), '2026-12-11')).toEqual(['2026-12-07']);
  });

  it('marking a later date skips the earlier pending ones; later ones stay pending; dates never move', () => {
    const c = card();
    // Only Wednesday: Monday becomes skipped, the next is the following Monday.
    let r = completeFixed(c, [P1], ['2026-12-09'], false, '', '2026-12-11');
    expect(r.completions.map((x) => [x.scheduledDate, x.date, x.skipped])).toEqual([
      ['2026-12-07', '2026-12-07', true],
      ['2026-12-09', '2026-12-09', false],
    ]);
    expect(r).toMatchObject({ nextDate: '2026-12-14', done: 1, skipped: 1 });
    expect(r.reminders.map((x) => x.petId)).toEqual([P1]);
    // Only Monday: Wednesday stays pending and becomes the next date.
    r = completeFixed(c, [P1, P2], ['2026-12-07'], false, '', '2026-12-11');
    expect(r.completions).toHaveLength(2);
    expect(r).toMatchObject({ nextDate: '2026-12-09', done: 1, skipped: 0 });
    // Skipping both.
    r = completeFixed(c, [P1], ['2026-12-07', '2026-12-09'], true, 'Sin pastillas', '2026-12-11');
    expect(r.completions.every((x) => x.skipped && x.note === 'Sin pastillas')).toBe(true);
    expect(r).toMatchObject({ nextDate: '2026-12-14', done: 0, skipped: 2 });
  });

  it('can mark the next date early, and finishes at the end date', () => {
    let r = completeFixed(card({ nextDate: '2026-12-14' }), [P1], ['2026-12-14'], false, '', '2026-12-11');
    expect(r.completions[0]).toMatchObject({ scheduledDate: '2026-12-14', date: '2026-12-11' });
    expect(r.nextDate).toBe('2026-12-16');
    r = completeFixed(card({ endDate: '2026-12-09' }), [P1], ['2026-12-09'], false, '', '2026-12-11');
    expect(r.nextDate).toBeNull();
    expect(r.reminders[0].active).toBe(false);
  });

  it('undoes the latest date first, back to that date', () => {
    const c = card();
    const r = completeFixed(c, [P1], ['2026-12-09'], false, '', '2026-12-11');
    const rs = c.records.map((x) => r.reminders.find((u) => u.id === x.id) ?? x);
    const h = completionHistory(rs, r.completions);
    expect(h.map((e) => [e.scheduledDate, e.skipped, e.undoable])).toEqual([
      ['2026-12-09', false, true],
      ['2026-12-07', true, false],
    ]);
    const last = r.completions.find((x) => x.scheduledDate === '2026-12-09')!;
    expect(undoCompletion(last, rs.find((x) => x.id === last.reminderId)!).reminder.nextDate).toBe('2026-12-09');
  });

  it('is only for fixed-date series, with at least one date', () => {
    expect(() => completeFixed(card(), [P1], [], false)).toThrow();
    expect(() => completeFixed(cardsOf(planReminderSave(def(), [P1], null, []))[0], [P1], ['2026-12-01'], false)).toThrow();
  });
});

describe('reminders in the database', async () => {
  const { completeFixedReminders, completeReminders, deleteReminderCard, deleteReminderType, initData, renameReminderType, saveReminder, undoCompletions } =
    await import('../src/lib/data');
  const S = await import('../src/lib/schema');
  const { db } = S;
  const fresh = async () => {
    await db.transaction('rw', db.tables, async () => {
      for (const tb of db.tables) await tb.clear();
    });
    await initData();
  };
  const cards = async () => reminderCards((await db.reminders.toArray()).filter((r) => !r.deletedAt), ORDER);

  it('creates, completes, undoes and deletes with no record left pointing to a deleted one', async () => {
    await fresh();
    await saveReminder(def(), [P1, P2], null);
    let [card] = await cards();
    await completeReminders(card, [P1], '2026-12-09', ' Lote 42 ');
    const c = (await db.completions.toArray())[0];
    expect(c).toMatchObject({ date: '2026-12-09', scheduledDate: '2026-12-01', note: 'Lote 42' });
    expect((await cards()).map((x) => x.petIds)).toEqual([[P2], [P1]]);
    await undoCompletions([c.id]);
    expect((await cards()).map((x) => x.petIds)).toEqual([[P1, P2]]);
    [card] = await cards();
    await completeReminders(card, [P1, P2], '2026-12-02', '');
    [card] = await cards();
    await deleteReminderCard(card);
    expect(await cards()).toHaveLength(0);
    const all = await S.readAll();
    expect(all.completions.every((x) => x.deletedAt)).toBe(true);
    expect(S.checkConsistency(all).filter((p) => p.level === 'error')).toEqual([]);
  });

  it('creates the user\'s own types once, renames them and only deletes unused ones', async () => {
    await fresh();
    const other = def({ name: 'Collar', type: 'other', customTypeId: null });
    await saveReminder(other, [P1], null, ' Collar ');
    await saveReminder({ ...other, name: 'Collar 2' }, [P2], null, 'collar'); // same type, any case
    const types = await db.reminderTypes.toArray();
    expect(types.map((x) => x.name)).toEqual(['Collar']);
    const rs = (await db.reminders.toArray()).filter((r) => !r.deletedAt);
    expect(rs.every((r) => r.type === 'other' && r.customTypeId === types[0].id)).toBe(true);
    expect(await renameReminderType(types[0].id, 'Collar antiparasitario')).toBe(true);
    await saveReminder({ ...other, name: 'Corte' }, [G1], null, 'Peluquería');
    const pelu = (await db.reminderTypes.toArray()).find((x) => x.name === 'Peluquería')!;
    expect(await renameReminderType(pelu.id, 'collar ANTIPARASITARIO')).toBe(false); // name taken
    expect(await deleteReminderType(pelu.id)).toBe(false); // in use
    for (const c of (await cards()).filter((x) => x.customTypeId === pelu.id)) await deleteReminderCard(c);
    expect(await deleteReminderType(pelu.id)).toBe(true);
    expect((await db.reminderTypes.get(pelu.id))!.deletedAt).not.toBeNull();
    expect(S.checkConsistency(await S.readAll()).filter((p) => p.level === 'error')).toEqual([]);
  });

  it('marks fixed dates in the database', async () => {
    await fresh();
    await saveReminder(def({ schedule: { kind: 'weekly', days: [1, 3] }, startDate: '2026-12-07', nextDate: '2026-12-07' }), [P1], null);
    const [card] = await cards();
    await completeFixedReminders(card, [P1], ['2026-12-09'], false, '');
    expect((await db.completions.toArray()).map((c) => [c.scheduledDate, c.skipped]).sort()).toEqual([
      ['2026-12-07', true],
      ['2026-12-09', false],
    ]);
    expect((await cards())[0].nextDate).toBe('2026-12-14');
  });

  it('accepts cards held in Svelte-like proxies (plain copies are stored)', async () => {
    await fresh();
    await saveReminder(def(), [P1], null);
    const [card] = await cards();
    const proxied = new Proxy(card, {});
    await completeReminders(proxied, [P1], '2026-12-01', '');
    expect((await db.completions.toArray())).toHaveLength(1);
  });
});
