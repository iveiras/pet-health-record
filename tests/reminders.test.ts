import { describe, expect, it } from 'vitest';
import * as S0 from '../src/lib/schema';
import { doseCalendarUrls, googleCalendarUrl, rrule } from '../src/lib/gcal';
import { en } from '../src/lib/i18n/en';
import { es, type MessageKey } from '../src/lib/i18n/es';
import { recurrencePresets, recurrenceText, recurrenceWithEnd, reminderSummary, sameRecurrence } from '../src/lib/reminderText';
import {
  cardRemaining,
  completeCard,
  completeFixed,
  completionCounts,
  completionHistory,
  defaultOnLate,
  dueInfo,
  firstSlot,
  nextSlotAfter,
  nthWeekday,
  pendingSlots,
  newRecord,
  occurrences,
  planReminderSave,
  PREDEFINED_PETS,
  Reminder,
  reminderCards,
  reminderTypeKey,
  ruleNext,
  skipCard,
  stepFrom,
  lastDatesByType,
  undoCompletion,
  weekOfMonth,
  type Completion,
  type Recurrence,
  type ReminderDef,
} from '../src/lib/schema';

const [G1, G2, G3, P1, P2] = PREDEFINED_PETS.map((p) => p.id);
const ORDER = [G1, G2, G3, P1, P2];
const YEARLY: Recurrence = { unit: 'years', every: 1, month: 12, day: 1 };
const MON_WED: Recurrence = { unit: 'weeks', every: 1, days: [1, 3] };
const def = (over: Partial<ReminderDef> = {}): ReminderDef => ({
  name: 'Vacuna anual',
  type: 'vaccine',
  customTypeId: null,
  notes: '',
  recurrence: YEARLY,
  onLate: 'shift',
  startDate: '2026-12-01',
  endDate: null,
  endCount: null,
  time: null,
  nextDate: '2026-12-01',
  ...over,
});
const ONCE: Partial<ReminderDef> = { recurrence: null };
const cardsOf = (rs: Reminder[]) => reminderCards(rs, ORDER);
/** A series as the rules read it (the form's fields), with its next date. */
const series = (over: Partial<ReminderDef> = {}) => {
  const d = def(over);
  return { ...d, nextTime: d.nextTime ?? null };
};
const translator = (dict: Record<MessageKey, string>) => (k: MessageKey, p: Record<string, string | number> = {}) =>
  dict[k].replace(/\{(\w+)\}/g, (_, n) => String(p[n]));
const tEs = translator(es);
const tEn = translator(en);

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

  it('applies name, type, notes and repetition to the whole group but the date only to the card', () => {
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

  it('stores the repetition, one way to end and the time, shared by the group; one-off reminders have no end', () => {
    const [w] = planReminderSave(
      def({ recurrence: { unit: 'weeks', every: 1, days: [3, 1, 3] }, onLate: 'skip', endDate: '2027-02-28', endCount: 5, time: '09:30', nextDate: '2026-12-07' }),
      [P1],
      null,
      [],
    );
    expect(w).toMatchObject({ recurrence: { unit: 'weeks', every: 1, days: [1, 3] }, onLate: 'skip', endDate: '2027-02-28', endCount: null, time: '09:30' });
    const [n] = planReminderSave(def({ endCount: 5 }), [P1], null, []);
    expect(n).toMatchObject({ endDate: null, endCount: 5 });
    const [o] = planReminderSave(def({ ...ONCE, endDate: '2027-02-28', endCount: 3, time: '' as unknown as null }), [P1], null, []);
    expect(o).toMatchObject({ recurrence: null, endDate: null, endCount: null, time: null });
  });

  it('moves the other cards of the group onto the dates of a series that keeps them, and finishes those past a new end', () => {
    let rs = planReminderSave(def(), [P1, P2], null, []);
    const done = completeCard(cardsOf(rs)[0], [P1], '2026-12-09'); // P1 next: Thu 9 Dec 2027
    rs = rs.map((r) => done.reminders.find((u) => u.id === r.id) ?? r);
    const p2 = cardsOf(rs).find((c) => c.petIds[0] === P2)!;
    const monday: Partial<ReminderDef> = { recurrence: { unit: 'weeks', every: 1, days: [1] }, nextDate: '2026-12-07' };
    let changed = planReminderSave(def({ ...monday, onLate: 'skip' }), [P2], p2, rs);
    expect(changed.find((r) => r.petId === P1)).toMatchObject({ nextDate: '2027-12-13', active: true }); // the Monday after
    changed = planReminderSave(def({ ...monday, onLate: 'shift' }), [P2], p2, rs);
    expect(changed.find((r) => r.petId === P1)).toMatchObject({ nextDate: '2027-12-09', active: true }); // shifting: kept
    changed = planReminderSave(def({ endDate: '2027-06-01', nextDate: '2026-12-01' }), [P2], p2, rs);
    expect(changed.find((r) => r.petId === P1)).toMatchObject({ endDate: '2027-06-01', active: false });
    expect(changed.find((r) => r.petId === P2)).toMatchObject({ active: true });
  });
});

describe('completing and undoing', () => {
  it('shifts the series by the delay and deactivates one-off reminders', () => {
    const rs = planReminderSave(def({ recurrence: { unit: 'weeks', every: 4, days: [2] } }), [P1], null, []);
    const d = completeCard(cardsOf(rs)[0], [P1], '2026-12-08');
    expect(d.delayDays).toBe(7);
    expect(d.nextDate).toBe('2027-01-05');
    expect(d.reminders[0].nextDate).toBe('2027-01-05');
    const once = planReminderSave(def(ONCE), [P1], null, []);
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
  it('sorts into overdue, today, this week and later', () => {
    const now = '2026-12-09T14:30';
    expect(dueInfo('2026-12-01', null, now)).toEqual({ days: -8, bucket: 'overdue' });
    expect(dueInfo('2026-12-09', null, now).bucket).toBe('today');
    expect(dueInfo('2026-12-10', null, now).bucket).toBe('week');
    expect(dueInfo('2026-12-16', null, now).bucket).toBe('week');
    expect(dueInfo('2026-12-17', null, now).bucket).toBe('later');
    // With a time, today's is overdue once that time has passed.
    expect(dueInfo('2026-12-09', '14:00', now)).toEqual({ days: 0, bucket: 'overdue' });
    expect(dueInfo('2026-12-09', '20:00', now).bucket).toBe('today');
  });

  it('projects repeating reminders into a month without drifting at month ends', () => {
    const d31: Recurrence = { unit: 'months', every: 1, day: 31 };
    const monthly = series({ recurrence: d31, startDate: '2026-01-31', nextDate: '2026-01-31' });
    expect(occurrences(monthly, '2026-02-01', '2026-04-30')).toEqual(['2026-02-28', '2026-03-31', '2026-04-30']);
    expect(occurrences({ ...monthly, onLate: 'skip' }, '2026-02-01', '2026-04-30')).toEqual(['2026-02-28', '2026-03-31', '2026-04-30']);
    expect(occurrences({ ...monthly, endDate: '2026-03-31' }, '2026-02-01', '2026-04-30')).toEqual(['2026-02-28', '2026-03-31']);
    expect(occurrences(series({ ...ONCE, nextDate: '2026-12-10' }), '2026-12-01', '2026-12-31')).toEqual(['2026-12-10']);
    expect(occurrences(series({ ...ONCE, nextDate: '2027-01-10' }), '2026-12-01', '2026-12-31')).toEqual([]);
    const weekly = series({ recurrence: { unit: 'weeks', every: 1, days: [2] } });
    expect(occurrences(weekly, '2026-12-10', '2026-12-31')).toEqual(['2026-12-15', '2026-12-22', '2026-12-29']);
    const monWed = series({ recurrence: MON_WED, onLate: 'skip', startDate: '2026-12-07', nextDate: '2026-12-07', endDate: '2026-12-16' });
    expect(occurrences(monWed, '2026-12-01', '2026-12-31')).toEqual(['2026-12-07', '2026-12-09', '2026-12-14', '2026-12-16']);
  });

  it('stops after the times left', () => {
    const monWed = series({ recurrence: MON_WED, onLate: 'skip', startDate: '2026-12-07', nextDate: '2026-12-07' });
    expect(occurrences(monWed, '2026-12-01', '2026-12-31', 3)).toEqual(['2026-12-07', '2026-12-09', '2026-12-14']);
    expect(occurrences(series({ recurrence: { unit: 'days', every: 1 } }), '2026-12-01', '2026-12-31', 2)).toEqual(['2026-12-01', '2026-12-02']);
  });
});

describe('skipping a repetition', () => {
  it('keeps the rhythm of the series, is listed as skipped, can be undone and does not count as done', () => {
    const def4 = def({ name: 'Collar', type: 'antiparasitic', nextDate: '2026-12-01', recurrence: { unit: 'months', every: 4, day: 1 } });
    let rs = planReminderSave(def4, [P1, P2], null, []);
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

  it('ends a reminder that does not repeat, which can be undone', () => {
    const once = planReminderSave(def(ONCE), [P1, P2], null, []);
    const s = skipCard(cardsOf(once)[0], [P1], '2026-12-03', 'ya no hace falta');
    expect(s.nextDate).toBeNull();
    expect(s.reminders).toHaveLength(1);
    expect(s.reminders[0]).toMatchObject({ petId: P1, active: false });
    expect(s.completions[0]).toMatchObject({ skipped: true, scheduledDate: '2026-12-01', date: '2026-12-03', note: 'ya no hace falta' });
    const rs = once.map((r) => s.reminders.find((u) => u.id === r.id) ?? r);
    expect(cardsOf(rs).map((c) => c.petIds)).toEqual([[P2]]); // P2 still pending
    expect(undoCompletion(s.completions[0], s.reminders[0]).reminder).toMatchObject({ active: true, nextDate: '2026-12-01' });
  });

  it('is not how series that keep their dates are skipped (they mark dates as skipped)', () => {
    const kept = planReminderSave(def({ onLate: 'skip' }), [P1], null, []);
    expect(() => skipCard(cardsOf(kept)[0], [P1])).toThrow();
  });

  it('reads completions from before these fields as not skipped and without a time', () => {
    const old = { ...newRecord(), reminderId: crypto.randomUUID(), date: '2026-01-01', scheduledDate: '2026-01-01', note: '' };
    expect(S0.Completion.parse(old)).toMatchObject({ skipped: false, scheduledTime: null, doneTime: null });
  });
});

describe('repetitions as in Google Calendar', () => {
  it('offers the usual repetitions of a date: daily, its weekday, its day or nth weekday of the month, its day of the year', () => {
    expect(recurrencePresets('2026-12-12')).toEqual([
      { unit: 'days', every: 1 },
      { unit: 'weeks', every: 1, days: [6] },
      { unit: 'months', every: 1, day: 12 },
      { unit: 'months', every: 1, week: 2, weekday: 6 },
      { unit: 'years', every: 1, month: 12, day: 12 },
    ]);
    expect(recurrencePresets('2026-12-29')[3]).toEqual({ unit: 'months', every: 1, week: -1, weekday: 2 }); // fifth Tuesday: the last
    for (const r of recurrencePresets('2026-12-29')) expect(S0.Recurrence.safeParse(r).success).toBe(true);
  });

  it('says them as Google Calendar does', () => {
    const say = (r: Recurrence | null, full = true) => recurrenceText(r, tEs, 'es-ES', full);
    expect([null, ...recurrencePresets('2026-12-12')].map((r) => say(r))).toEqual([
      'No se repite',
      'Cada día',
      'Cada semana, el sábado',
      'Cada mes, el día 12',
      'Cada mes, el segundo sábado',
      'Cada año, el 12 de diciembre',
    ]);
    expect(say({ unit: 'weeks', every: 2, days: [3, 1] })).toBe('Cada 2 semanas, lunes y miércoles');
    expect(say({ unit: 'months', every: 1, week: -1, weekday: 5 })).toBe('Cada mes, el último viernes');
    expect(say({ unit: 'hours', every: 8 })).toBe('Cada 8 horas');
    expect(say({ unit: 'days', every: 10 })).toBe('Cada 10 días');
    // Series that shift take the day they are done: the day is left out, except for several weekdays.
    expect(say({ unit: 'years', every: 1, month: 12, day: 1 }, false)).toBe('Cada año');
    expect(say({ unit: 'months', every: 4, day: 1 }, false)).toBe('Cada 4 meses');
    expect(say({ unit: 'weeks', every: 1, days: [1, 3] }, false)).toBe('Cada semana, lunes y miércoles');
    expect(recurrenceText({ unit: 'months', every: 1, week: 2, weekday: 6 }, tEn, 'en-GB')).toBe('Every month on the second Saturday');
    const fmt = (d: string) => d;
    const withEnd = (over: Partial<ReminderDef>) => recurrenceWithEnd({ recurrence: YEARLY, endDate: null, endCount: null, ...over }, tEs, 'es-ES', fmt);
    expect(withEnd({ endCount: 10 })).toBe('Cada año, el 1 de diciembre, 10 veces');
    expect(withEnd({ endDate: '2030-12-01' })).toBe('Cada año, el 1 de diciembre, hasta el 2030-12-01');
    expect(withEnd({ recurrence: null, endCount: 3 })).toBe('No se repite');
    expect(sameRecurrence({ unit: 'weeks', every: 1, days: [3, 1] }, MON_WED)).toBe(true);
    expect(sameRecurrence(MON_WED, { unit: 'weeks', every: 2, days: [1, 3] })).toBe(false);
  });

  it('sums a reminder up under its name', () => {
    const names = new Map<string, string>();
    const sum = (over: Partial<ReminderDef>) => reminderSummary(def(over), tEs, 'es-ES', names);
    expect(sum({})).toBe('Vacuna · Cada año');
    expect(sum({ onLate: 'skip' })).toBe('Vacuna · Cada año, el 1 de diciembre');
    expect(sum({ type: 'treatment', recurrence: { unit: 'hours', every: 8 }, onLate: 'skip', time: '08:00' })).toBe('Tratamiento · Cada 8 horas · 00:00, 08:00 y 16:00');
    expect(sum({ type: 'treatment', recurrence: { unit: 'hours', every: 5 }, onLate: 'skip', time: '08:00' })).toBe('Tratamiento · Cada 5 horas · desde las 08:00');
  });

  it('skips by default only treatments', () => {
    expect(defaultOnLate('treatment')).toBe('skip');
    expect(['vaccine', 'antiparasitic', 'vet', 'other'].map((t) => defaultOnLate(t as S0.ReminderType))).toEqual(['shift', 'shift', 'shift', 'shift']);
  });

  it('finds the nth weekday of a month and which one a date is', () => {
    expect(nthWeekday(2026, 12, 2, 6)).toBe('2026-12-12');
    expect(nthWeekday(2027, 1, 2, 6)).toBe('2027-01-09');
    expect(nthWeekday(2027, 1, -1, 5)).toBe('2027-01-29');
    expect(nthWeekday(2027, 2, 4, 7)).toBe('2027-02-28');
    expect([weekOfMonth('2026-12-07'), weekOfMonth('2026-12-12'), weekOfMonth('2026-12-28'), weekOfMonth('2026-12-29')]).toEqual([1, 2, 4, -1]);
  });

  it('a late date moves the next ones when the series shifts, and not when it skips', () => {
    const saturday: Partial<ReminderDef> = { recurrence: { unit: 'weeks', every: 1, days: [6] }, startDate: '2026-12-12', nextDate: '2026-12-12' };
    const shift = cardsOf(planReminderSave(def({ ...saturday, onLate: 'shift' }), [P1], null, []))[0];
    expect(completeCard(shift, [P1], '2026-12-14').nextDate).toBe('2026-12-21'); // a week after the Monday it was done
    const skip = cardsOf(planReminderSave(def({ ...saturday, onLate: 'skip' }), [P1], null, []))[0];
    expect(completeFixed(skip, [P1], ['2026-12-12'], false, '', '2026-12-14').nextDate).toBe('2026-12-19'); // still Saturdays
  });

  it('counts the shift from when it was done', () => {
    expect(stepFrom({ unit: 'hours', every: 8 }, '2026-12-12T09:30')).toBe('2026-12-12T17:30');
    expect(stepFrom({ unit: 'hours', every: 8 }, '2026-12-12T20:00')).toBe('2026-12-13T04:00');
    expect(stepFrom({ unit: 'days', every: 10 }, '2026-12-25')).toBe('2027-01-04');
    expect(stepFrom({ unit: 'weeks', every: 3, days: [2] }, '2026-12-12')).toBe('2027-01-02');
    expect(stepFrom(MON_WED, '2026-12-10')).toBe('2026-12-14'); // several weekdays: the next of them
    expect(stepFrom(MON_WED, '2026-12-09', 2)).toBe('2026-12-16');
    expect(stepFrom({ unit: 'months', every: 1, week: 2, weekday: 6 }, '2026-12-14')).toBe('2027-01-14');
    expect(stepFrom({ unit: 'months', every: 1, day: 31 }, '2027-01-31')).toBe('2027-02-28');
    expect(stepFrom(YEARLY, '2026-12-09', 2)).toBe('2028-12-09');
  });

  it('moves a rule onto a date (a series that shifts is shown and exported at its next date)', () => {
    expect(S0.anchoredAt(YEARLY, '2027-12-09')).toEqual({ unit: 'years', every: 1, month: 12, day: 9 });
    expect(S0.anchoredAt({ unit: 'weeks', every: 3, days: [2] }, '2026-12-12')).toEqual({ unit: 'weeks', every: 3, days: [6] });
    expect(S0.anchoredAt(MON_WED, '2026-12-12')).toEqual(MON_WED); // several weekdays stay
    expect(S0.anchoredAt({ unit: 'months', every: 4, day: 1 }, '2026-12-29')).toEqual({ unit: 'months', every: 4, day: 29 });
    expect(S0.anchoredAt({ unit: 'months', every: 1, week: 1, weekday: 1 }, '2026-12-29')).toEqual({ unit: 'months', every: 1, week: -1, weekday: 2 });
    expect(S0.anchoredAt({ unit: 'days', every: 10 }, '2026-12-29')).toEqual({ unit: 'days', every: 10 });
  });

  it('keeps fixed dates for every kind of rule, never before the start', () => {
    const every2: Recurrence = { unit: 'weeks', every: 2, days: [1, 4] };
    const seq = (rec: Recurrence, start: string, n: number) => {
      const out = [ruleNext(rec, start, null, start, false)];
      while (out.length < n) out.push(ruleNext(rec, start, null, out.at(-1)!, true));
      return out;
    };
    expect(seq(every2, '2026-12-09', 4)).toEqual(['2026-12-10', '2026-12-21', '2026-12-24', '2027-01-04']); // from a Wednesday
    expect(seq({ unit: 'days', every: 3 }, '2026-12-30', 3)).toEqual(['2026-12-30', '2027-01-02', '2027-01-05']);
    expect(seq({ unit: 'months', every: 1, week: 2, weekday: 6 }, '2026-12-12', 3)).toEqual(['2026-12-12', '2027-01-09', '2027-02-13']);
    expect(seq({ unit: 'months', every: 2, day: 15 }, '2026-12-20', 2)).toEqual(['2027-02-15', '2027-04-15']);
    expect(seq({ unit: 'years', every: 2, month: 3, day: 1 }, '2026-12-12', 2)).toEqual(['2028-03-01', '2030-03-01']);
    expect(ruleNext({ unit: 'days', every: 3 }, '2026-12-01', null, '2026-12-05', false)).toBe('2026-12-07');
  });
});

describe('Google Calendar link', () => {
  const link = (over: Partial<Parameters<typeof googleCalendarUrl>[0]> = {}) =>
    new URL(googleCalendarUrl({ title: 'x', date: '2026-12-31', time: null, details: '', recurrence: null, endDate: null, ...over })).searchParams;

  it('opens the event editor with an all-day event, details and the repeat rule', () => {
    const url = new URL(
      googleCalendarUrl({ title: 'Collar · Perro 1 y Perro 2', date: '2026-12-31', time: null, details: 'Antiparasitario · cada 4 meses', recurrence: { unit: 'months', every: 4, day: 31 }, endDate: null }),
    );
    expect(url.origin + url.pathname).toBe('https://calendar.google.com/calendar/render');
    expect(url.searchParams.get('action')).toBe('TEMPLATE');
    expect(url.searchParams.get('text')).toBe('Collar · Perro 1 y Perro 2');
    expect(url.searchParams.get('dates')).toBe('20261231/20270101');
    expect(url.searchParams.get('recur')).toBe('RRULE:FREQ=MONTHLY;INTERVAL=4;BYMONTHDAY=28,29,30,31;BYSETPOS=-1');
    expect(link().has('recur')).toBe(false);
    expect(link().has('ctz')).toBe(false);
  });

  it('gives a 30-minute event in the phone\'s time zone when there is a time', () => {
    const q = link({ time: '23:45', timeZone: 'Europe/Madrid' });
    expect(q.get('dates')).toBe('20261231T234500/20270101T001500');
    expect(q.get('ctz')).toBe('Europe/Madrid');
  });

  it('writes every kind of repetition and end as a repeat rule', () => {
    const recur = (over: Partial<Parameters<typeof googleCalendarUrl>[0]>) => link(over).get('recur');
    expect(recur({ recurrence: { unit: 'weeks', every: 1, days: [3, 1] }, endDate: '2027-02-28' })).toBe('RRULE:FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20270228');
    expect(recur({ recurrence: { unit: 'weeks', every: 2, days: [6] } })).toBe('RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=SA');
    expect(recur({ recurrence: { unit: 'days', every: 1 }, count: 10 })).toBe('RRULE:FREQ=DAILY;COUNT=10');
    expect(recur({ recurrence: { unit: 'days', every: 3 }, count: Infinity })).toBe('RRULE:FREQ=DAILY;INTERVAL=3');
    expect(recur({ recurrence: { unit: 'months', every: 1, day: 15 } })).toBe('RRULE:FREQ=MONTHLY;BYMONTHDAY=15');
    expect(recur({ recurrence: { unit: 'months', every: 1, day: 31 } })).toBe('RRULE:FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1');
    expect(recur({ recurrence: { unit: 'months', every: 1, week: 2, weekday: 6 } })).toBe('RRULE:FREQ=MONTHLY;BYDAY=2SA');
    expect(recur({ recurrence: { unit: 'months', every: 3, week: -1, weekday: 5 } })).toBe('RRULE:FREQ=MONTHLY;INTERVAL=3;BYDAY=-1FR');
    expect(recur({ recurrence: { unit: 'years', every: 1, month: 1, day: 1 } })).toBe('RRULE:FREQ=YEARLY;BYMONTH=1;BYMONTHDAY=1');
    expect(recur({ recurrence: YEARLY, endDate: '2030-01-01', time: '09:00' })).toBe('RRULE:FREQ=YEARLY;BYMONTH=12;BYMONTHDAY=1;UNTIL=20300101T235959Z');
    expect(rrule({ unit: 'hours', every: 5 })).toBeNull(); // no daily series for doses that move every day
  });
});

describe('doses several times a day', () => {
  const h8: Recurrence = { unit: 'hours', every: 8 };
  const doseDef = (over: Partial<ReminderDef> = {}) =>
    def({
      name: 'Antibiótico',
      type: 'treatment',
      recurrence: h8,
      onLate: 'skip',
      time: '08:00',
      startDate: '2026-12-12',
      nextDate: '2026-12-12',
      nextTime: '08:00',
      endDate: '2026-12-14',
      ...over,
    });
  const card = (over: Partial<ReminderDef> = {}) => cardsOf(planReminderSave(doseDef(over), [P1, P2], null, []))[0];

  it('gives the same clock times every day, from the first dose, when the hours divide a day', () => {
    expect(S0.doseTimes(8, '08:00')).toEqual(['00:00', '08:00', '16:00']);
    expect(S0.doseTimes(12, '21:30')).toEqual(['09:30', '21:30']);
    expect(S0.doseTimes(24, '09:00')).toEqual(['09:00']);
    expect(S0.doseTimes(4, '06:00')).toHaveLength(6);
    expect(S0.doseTimes(5, '08:00')).toEqual([]);
  });

  it('stores the next dose only for doses', () => {
    expect(card()).toMatchObject({ nextDate: '2026-12-12', nextTime: '08:00', time: '08:00' });
    expect(cardsOf(planReminderSave(def({ nextTime: '08:00' }), [P1], null, []))[0].nextTime).toBeNull();
  });

  it('goes from dose to dose, across midnight, until the end date', () => {
    const r = series({ recurrence: h8, onLate: 'skip', startDate: '2026-12-12', time: '08:00', endDate: '2026-12-13' });
    expect(nextSlotAfter(r, '2026-12-12T08:00', null)).toBe('2026-12-12T16:00');
    expect(nextSlotAfter(r, '2026-12-12T16:00', null)).toBe('2026-12-13T00:00');
    expect(nextSlotAfter(r, '2026-12-13T16:00', null)).toBeNull();
    expect(ruleNext(h8, '2026-12-12', '08:00', '2026-12-12T09:15', false)).toBe('2026-12-12T16:00');
    expect(ruleNext(h8, '2026-12-12', '08:00', '2026-12-13', false)).toBe('2026-12-13T00:00');
    expect(ruleNext(h8, '2026-12-12', '08:00', '2026-12-12', false)).toBe('2026-12-12T08:00'); // never before the first dose
    expect(firstSlot({ recurrence: h8, time: '08:00' }, '2026-12-12')).toBe('2026-12-12T08:00');
  });

  it('can repeat every few hours that do not divide a day, and can shift', () => {
    const h5 = series({ recurrence: { unit: 'hours', every: 5 }, onLate: 'skip', startDate: '2026-12-12', time: '08:00' });
    expect(nextSlotAfter(h5, '2026-12-12T23:00', null)).toBe('2026-12-13T04:00');
    const shift = series({ recurrence: h8, onLate: 'shift', startDate: '2026-12-12', time: '08:00' });
    expect(nextSlotAfter(shift, '2026-12-12T08:00', '2026-12-12T09:30')).toBe('2026-12-12T17:30');
    const c = cardsOf(planReminderSave(doseDef({ onLate: 'shift' }), [P1], null, []))[0];
    const done = completeCard(c, [P1], '2026-12-12T09:30');
    expect(done.completions[0]).toMatchObject({ date: '2026-12-12', doneTime: '09:30', scheduledTime: '08:00' });
    expect(done.reminders[0]).toMatchObject({ nextDate: '2026-12-12', nextTime: '17:30' });
  });

  it('lists the doses gone by without being marked, up to the current time and the times left', () => {
    expect(pendingSlots(card(), '2026-12-12T17:00')).toEqual(['2026-12-12T08:00', '2026-12-12T16:00']);
    expect(pendingSlots(card(), '2026-12-12T07:00')).toEqual(['2026-12-12T08:00']);
    expect(pendingSlots(card(), '2026-12-12T17:00', 1)).toEqual(['2026-12-12T08:00']);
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
    const night = cardsOf(planReminderSave(doseDef({ name: 'Noche', nextTime: '21:00', time: '09:00', recurrence: { unit: 'hours', every: 12 } }), [P1], null, []))[0];
    const morning = card();
    expect(reminderCards([...night.records, ...morning.records], ORDER).map((c) => c.name)).toEqual(['Antibiótico', 'Noche']);
    expect(dueInfo(morning.nextDate, S0.dueTime(morning), '2026-12-12T09:00').bucket).toBe('overdue');
    expect(dueInfo(night.nextDate, S0.dueTime(night), '2026-12-12T09:00').bucket).toBe('today');
  });

  it('shows on every day of the calendar until the end', () => {
    expect(occurrences(card(), '2026-12-01', '2026-12-31')).toEqual(['2026-12-12', '2026-12-13', '2026-12-14']);
  });

  it('goes to Google Calendar as one daily series per dose time, or as one event when the hours do not divide a day', () => {
    expect(rrule(h8, { date: '2026-12-14' }, true)).toBe('FREQ=DAILY;UNTIL=20261214T235959Z');
    const links = doseCalendarUrls({ title: 'x', date: '2026-12-12', time: '16:00', first: '08:00', every: 8, details: '', endDate: '2026-12-14', timeZone: 'Europe/Madrid' });
    expect(links.map((l) => [l.time, new URL(l.url).searchParams.get('dates')])).toEqual([
      ['00:00', '20261213T000000/20261213T003000'],
      ['08:00', '20261213T080000/20261213T083000'],
      ['16:00', '20261212T160000/20261212T163000'],
    ]);
    expect(doseCalendarUrls({ title: 'x', date: '2026-12-14', time: '16:00', first: '08:00', every: 8, details: '', endDate: '2026-12-14' }).map((l) => l.time)).toEqual(['16:00']);
    // Ending after a number of doses: they are shared out from the next one.
    const recur = (l: { url: string }) => new URL(l.url).searchParams.get('recur');
    const counted = (date: string, time: string, count: number) =>
      doseCalendarUrls({ title: 'x', date, time, first: '08:00', every: 8, details: '', endDate: null, count }).map((l) => [l.time, recur(l)]);
    expect(counted('2026-12-13', '00:00', 19)).toEqual([
      ['00:00', 'RRULE:FREQ=DAILY;COUNT=7'],
      ['08:00', 'RRULE:FREQ=DAILY;COUNT=6'],
      ['16:00', 'RRULE:FREQ=DAILY;COUNT=6'],
    ]);
    expect(counted('2026-12-12', '16:00', 2)).toEqual([
      ['00:00', 'RRULE:FREQ=DAILY;COUNT=1'],
      ['16:00', 'RRULE:FREQ=DAILY;COUNT=1'],
    ]);
    const odd = doseCalendarUrls({ title: 'x', date: '2026-12-12', time: '13:00', first: '08:00', every: 5, details: '', endDate: null });
    expect(odd).toHaveLength(1);
    expect(new URL(odd[0].url).searchParams.has('recur')).toBe(false);
  });

  it('needs the first dose and the next one', () => {
    const [r] = planReminderSave(doseDef(), [P1], null, []);
    const tables = Object.fromEntries(Object.keys(S0.SCHEMAS).map((k) => [k, []])) as unknown as S0.Tables;
    tables.reminders = [{ ...r, nextTime: null }];
    expect(S0.checkConsistency(tables).some((p) => p.message === 'check.doseTimeMissing')).toBe(true);
  });
});

describe('series that keep their dates', () => {
  const card = (over: Partial<ReminderDef> = {}) =>
    cardsOf(planReminderSave(def({ name: 'Pastilla', recurrence: MON_WED, onLate: 'skip', startDate: '2026-12-07', nextDate: '2026-12-07', ...over }), [P1, P2], null, []))[0];

  it('finds the next date of each kind of rule', () => {
    expect(ruleNext(MON_WED, '2026-12-07', null, '2026-12-10', false)).toBe('2026-12-14'); // Thursday → Monday
    expect(ruleNext(MON_WED, '2026-12-07', null, '2026-12-14', false)).toBe('2026-12-14');
    const d31: Recurrence = { unit: 'months', every: 1, day: 31 };
    expect(ruleNext(d31, '2027-01-31', null, '2027-02-01', false)).toBe('2027-02-28'); // no 31st: the last day
    expect(nextSlotAfter(series({ recurrence: d31, onLate: 'skip', startDate: '2027-01-31' }), '2027-02-28', null)).toBe('2027-03-31'); // and back to the 31st
    expect(ruleNext({ unit: 'months', every: 1, day: 5 }, '2026-12-05', null, '2026-12-06', false)).toBe('2027-01-05');
    const feb29: Recurrence = { unit: 'years', every: 1, month: 2, day: 29 };
    expect(ruleNext(feb29, '2024-02-29', null, '2027-01-01', false)).toBe('2027-02-28');
    expect(ruleNext(feb29, '2024-02-29', null, '2027-03-01', false)).toBe('2028-02-29');
  });

  it('ends the series after the end date', () => {
    const monWed = series({ recurrence: MON_WED, onLate: 'skip', startDate: '2026-12-07', endDate: '2026-12-16' });
    expect(nextSlotAfter(monWed, '2026-12-14', null)).toBe('2026-12-16');
    expect(nextSlotAfter(monWed, '2026-12-16', null)).toBeNull();
    expect(nextSlotAfter(series({ recurrence: { unit: 'months', every: 1, day: 1 }, endDate: '2027-01-15' }), '2026-12-01', '2026-12-20')).toBeNull();
    expect(nextSlotAfter(series(ONCE), '2026-12-01', '2026-12-01')).toBeNull();
  });

  it('lists the dates gone by without being marked', () => {
    expect(pendingSlots(card(), '2026-12-11')).toEqual(['2026-12-07', '2026-12-09']);
    expect(pendingSlots(card(), '2026-12-05')).toEqual(['2026-12-07']); // always at least the next one
    expect(pendingSlots(card({ endDate: '2026-12-07' }), '2026-12-11')).toEqual(['2026-12-07']);
    expect(pendingSlots(card({ onLate: 'shift' }), '2026-12-11')).toEqual(['2026-12-07']); // shifting: only the next one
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

  it('is only for series that keep their dates, with at least one date', () => {
    expect(() => completeFixed(card(), [P1], [], false)).toThrow();
    expect(() => completeFixed(cardsOf(planReminderSave(def(), [P1], null, []))[0], [P1], ['2026-12-01'], false)).toThrow();
  });
});

describe('ending after a number of times', () => {
  it('counts the completions (done or skipped) of each pet, not the deleted ones', () => {
    const rs = planReminderSave(def({ recurrence: { unit: 'days', every: 1 }, endCount: 3 }), [P1, P2], null, []);
    const c = cardsOf(rs)[0];
    const d = completeCard(c, [P1], '2026-12-01');
    const counts = completionCounts([...d.completions, { ...d.completions[0], id: crypto.randomUUID(), deletedAt: S0.now() }]);
    expect(counts.get(rs[0].id)).toBe(1);
    expect(cardRemaining(c, counts)).toBe(2); // P1: 2 left, P2: 3 left
    expect(cardRemaining(c, new Map())).toBe(3);
    expect(cardRemaining(cardsOf(planReminderSave(def(), [P1], null, []))[0], counts)).toBe(Infinity);
  });

  it('finishes a series that shifts after the last time, done or skipped', () => {
    let rs = planReminderSave(def({ recurrence: { unit: 'days', every: 1 }, endCount: 2 }), [P1], null, []);
    const first = completeCard(cardsOf(rs)[0], [P1], '2026-12-01', '', new Map());
    expect(first).toMatchObject({ nextDate: '2026-12-02' });
    expect(first.reminders[0].active).toBe(true);
    rs = first.reminders;
    const counts = completionCounts(first.completions);
    const last = completeCard(cardsOf(rs)[0], [P1], '2026-12-02', '', counts);
    expect(last.nextDate).toBeNull();
    expect(last.reminders[0].active).toBe(false);
    const skipped = skipCard(cardsOf(rs)[0], [P1], '2026-12-02', '', counts);
    expect(skipped.nextDate).toBeNull();
    expect(skipped.reminders[0].active).toBe(false);
  });

  it('finishes a series that keeps its dates when the pending dates use up the times left', () => {
    const c = cardsOf(planReminderSave(def({ recurrence: MON_WED, onLate: 'skip', startDate: '2026-12-07', nextDate: '2026-12-07', endCount: 3 }), [P1], null, []))[0];
    expect(pendingSlots(c, '2026-12-20', 3)).toEqual(['2026-12-07', '2026-12-09', '2026-12-14']);
    const r = completeFixed(c, [P1], ['2026-12-14'], false, '', '2026-12-20');
    expect(r).toMatchObject({ nextDate: null, done: 1, skipped: 2 });
    expect(r.reminders[0].active).toBe(false);
    const early = completeFixed(c, [P1], ['2026-12-07'], false, '', '2026-12-07');
    expect(early.nextDate).toBe('2026-12-09');
  });
});

describe('reminders in the database', async () => {
  const { completeFixedReminders, completeReminders, deleteReminderCard, deleteReminderType, initData, renameReminderType, saveReminder, skipReminders, undoCompletions } =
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
    expect(c).toMatchObject({ date: '2026-12-09', scheduledDate: '2026-12-01', note: 'Lote 42', doneTime: null });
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

  it('marks the dates of a series that keeps them', async () => {
    await fresh();
    await saveReminder(def({ recurrence: MON_WED, onLate: 'skip', startDate: '2026-12-07', nextDate: '2026-12-07' }), [P1], null);
    const [card] = await cards();
    await completeFixedReminders(card, [P1], ['2026-12-09'], false, '');
    expect((await db.completions.toArray()).map((c) => [c.scheduledDate, c.skipped]).sort()).toEqual([
      ['2026-12-07', true],
      ['2026-12-09', false],
    ]);
    expect((await cards())[0].nextDate).toBe('2026-12-14');
  });

  it('counts the times already done from the database, undone ones excluded', async () => {
    await fresh();
    await saveReminder(def({ recurrence: { unit: 'days', every: 1 }, endCount: 2 }), [P1], null);
    await completeReminders((await cards())[0], [P1], '2026-12-01', '');
    const [first] = await db.completions.toArray();
    await undoCompletions([first.id]);
    await completeReminders((await cards())[0], [P1], '2026-12-01', '');
    expect(await cards()).toHaveLength(1); // the undone one does not count
    await skipReminders((await cards())[0], [P1], '');
    expect(await cards()).toHaveLength(0);
    expect((await db.reminders.toArray())[0].active).toBe(false);
  });

  it('accepts cards held in Svelte-like proxies (plain copies are stored)', async () => {
    await fresh();
    await saveReminder(def(), [P1], null);
    const [card] = await cards();
    const proxied = new Proxy(card, {});
    await completeReminders(proxied, [P1], '2026-12-01', '');
    expect(await db.completions.toArray()).toHaveLength(1);
  });
});
