import { describe, expect, it } from 'vitest';
import * as S0 from '../src/lib/schema';
import { googleCalendarUrl } from '../src/lib/gcal';
import {
  completeCard,
  completionHistory,
  dueInfo,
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
} from '../src/lib/schema';

const [G1, G2, G3, P1, P2] = PREDEFINED_PETS.map((p) => p.id);
const ORDER = [G1, G2, G3, P1, P2];
const def = (over: Partial<ReminderDef> = {}): ReminderDef => ({
  name: 'Vacuna anual',
  type: 'vaccine',
  customType: '',
  notes: '',
  nextDate: '2026-12-01',
  repeat: { every: 1, unit: 'years' },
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
    const [r] = planReminderSave(def({ type: 'other', customType: '  Collar ' }), [G1], null, []);
    expect(r.customType).toBe('Collar');
    expect(reminderTypeKey(r)).toBe('other:Collar');
    const [v] = planReminderSave(def({ customType: 'ignored' }), [G1], null, []);
    expect(v.customType).toBe('');
    expect(reminderTypeKey(v)).toBe('vaccine');
  });
});

describe('completing and undoing', () => {
  it('shifts the series by the delay and deactivates one-off reminders', () => {
    const rs = planReminderSave(def({ repeat: { every: 4, unit: 'weeks' } }), [P1], null, []);
    const d = completeCard(cardsOf(rs)[0], [P1], '2026-12-08');
    expect(d.delayDays).toBe(7);
    expect(d.nextDate).toBe('2027-01-05');
    expect(d.reminders[0].nextDate).toBe('2027-01-05');
    const once = planReminderSave(def({ repeat: null }), [P1], null, []);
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
    expect(dueInfo('2026-12-01', '2026-12-09')).toEqual({ days: -8, bucket: 'overdue' });
    expect(dueInfo('2026-12-09', '2026-12-09').bucket).toBe('week');
    expect(dueInfo('2026-12-16', '2026-12-09').bucket).toBe('week');
    expect(dueInfo('2026-12-17', '2026-12-09').bucket).toBe('later');
  });

  it('projects repeating reminders into a month without drifting at month ends', () => {
    const monthly = { nextDate: '2026-01-31', repeat: { every: 1, unit: 'months' as const } };
    expect(occurrences(monthly, '2026-02-01', '2026-04-30')).toEqual(['2026-02-28', '2026-03-31', '2026-04-30']);
    expect(occurrences({ nextDate: '2026-12-10', repeat: null }, '2026-12-01', '2026-12-31')).toEqual(['2026-12-10']);
    expect(occurrences({ nextDate: '2027-01-10', repeat: null }, '2026-12-01', '2026-12-31')).toEqual([]);
    expect(occurrences({ nextDate: '2026-12-01', repeat: { every: 1, unit: 'weeks' } }, '2026-12-10', '2026-12-31')).toEqual(['2026-12-15', '2026-12-22', '2026-12-29']);
  });
});

describe('skipping a repetition', () => {
  it('keeps the rhythm of the series, is listed as skipped, can be undone and does not count as done', () => {
    let rs = planReminderSave(def({ name: 'Collar', type: 'antiparasitic', nextDate: '2026-12-01', repeat: { every: 4, unit: 'months' } }), [P1, P2], null, []);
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
    const rs = planReminderSave(def({ repeat: null }), [P1], null, []);
    expect(() => skipCard(cardsOf(rs)[0], [P1])).toThrow();
  });

  it('reads completions from before this field as not skipped', () => {
    const old = { ...newRecord(), reminderId: crypto.randomUUID(), date: '2026-01-01', scheduledDate: '2026-01-01', note: '' };
    expect(S0.Completion.parse(old).skipped).toBe(false);
  });
});

describe('Google Calendar link', () => {
  it('opens the event editor with an all-day event, details and the repeat rule', () => {
    const url = new URL(googleCalendarUrl({ title: 'Collar · Perro 1 y Perro 2', date: '2026-12-31', details: 'Antiparasitario · cada 4 meses', repeat: { every: 4, unit: 'months' } }));
    expect(url.origin + url.pathname).toBe('https://calendar.google.com/calendar/render');
    expect(url.searchParams.get('action')).toBe('TEMPLATE');
    expect(url.searchParams.get('text')).toBe('Collar · Perro 1 y Perro 2');
    expect(url.searchParams.get('dates')).toBe('20261231/20270101');
    expect(url.searchParams.get('recur')).toBe('RRULE:FREQ=MONTHLY;INTERVAL=4');
    expect(new URL(googleCalendarUrl({ title: 'x', date: '2026-12-01', details: '', repeat: null })).searchParams.has('recur')).toBe(false);
  });
});

describe('reminders in the database', async () => {
  const { completeReminders, deleteReminderCard, initData, saveReminder, undoCompletions } = await import('../src/lib/data');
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

  it('accepts cards held in Svelte-like proxies (plain copies are stored)', async () => {
    await fresh();
    await saveReminder(def(), [P1], null);
    const [card] = await cards();
    const proxied = new Proxy(card, {});
    await completeReminders(proxied, [P1], '2026-12-01', '');
    expect((await db.completions.toArray())).toHaveLength(1);
  });
});
