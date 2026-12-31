import { describe, expect, it } from 'vitest';
import { href, parse, pickerModeOf, sameSection, tabOf } from '../src/lib/router.svelte';
import { contextPet, followRoute, setContextPet } from '../src/lib/petContext.svelte';

const ID = '549d108f-74d8-44f6-a776-fb10b68a3ec5';
const OTHER = '7f1dbafd-5faa-4605-a8a1-4a28a001fc70';
const r = (h: string) => parse(h);

describe('bottom bar', () => {
  it('lights the centre pet button on a pet screen and Overview elsewhere', () => {
    expect(tabOf(r(href.pet(ID)))).toBe('pet');
    expect(tabOf(r(href.weightNew(ID)))).toBe('pet');
    for (const h of [href.history(ID), href.historyNew(ID), href.historyEdit(ID, 'e1'), href.summary(ID)]) expect(tabOf(r(h))).toBe('pet');
    expect(tabOf(r(href.home))).toBe('home');
    expect(tabOf(r(href.weights))).toBe('home');
    expect(tabOf(r(href.petNew))).toBe('home');
    expect(tabOf(r(href.import))).toBe('settings');
    expect(tabOf(r(href.reminders))).toBe('reminders');
  });

  it('gives the centre button the right job on each screen', () => {
    expect(pickerModeOf(r(href.pet(ID)))).toBe('switch');
    expect(pickerModeOf(r(href.petWeight(ID)))).toBe('switch');
    expect(pickerModeOf(r(href.history(ID)))).toBe('switch');
    expect(pickerModeOf(r(href.summary(ID)))).toBe('switch');
    expect(pickerModeOf(r(href.historyNew(ID)))).toBe('disabled');
    expect(pickerModeOf(r(href.reminders))).toBe('filter');
    expect(pickerModeOf(r(href.sittings))).toBe('filter');
    expect(pickerModeOf(r(href.home))).toBe('open');
    expect(pickerModeOf(r(href.settings))).toBe('open');
    // Forms and flows: disabled so unsaved changes are never lost.
    for (const h of [href.petEdit(ID), href.weightNew(ID), href.weights, href.petNew, href.import]) expect(pickerModeOf(r(h))).toBe('disabled');
  });

  it('keeps the section when switching pets', () => {
    expect(sameSection(r(href.petWeight(ID)), OTHER)).toBe(href.petWeight(OTHER));
    expect(sameSection(r(href.pet(ID)), OTHER)).toBe(href.pet(OTHER));
    expect(sameSection(r(href.history(ID)), OTHER)).toBe(href.history(OTHER));
    expect(sameSection(r(href.summary(ID)), OTHER)).toBe(href.summary(OTHER));
    expect(sameSection(r(href.diet(ID)), OTHER)).toBe(href.diet(OTHER));
    expect(sameSection(r(href.dietCalendar(ID)), OTHER)).toBe(href.dietCalendar(OTHER));
  });
});

describe('diet routes', () => {
  it('parses the diet screens and keeps them under the pet', () => {
    expect(parse(href.diet(ID))).toEqual({ name: 'diet', id: ID, view: 'diet' });
    expect(parse(href.dietCalendar(ID))).toEqual({ name: 'diet', id: ID, view: 'calendar' });
    expect(parse(href.variantNew(ID))).toEqual({ name: 'variantForm', id: ID, variantId: null, from: null });
    expect(parse(href.variantNew(ID, 'v1'))).toEqual({ name: 'variantForm', id: ID, variantId: null, from: 'v1' });
    expect(parse(href.variantEdit(ID, 'v1'))).toEqual({ name: 'variantForm', id: ID, variantId: 'v1', from: null });
    expect(parse(href.supplementNew(ID))).toEqual({ name: 'supplementForm', id: ID, supplementId: null });
    expect(parse(href.supplementEdit(ID, 's1'))).toEqual({ name: 'supplementForm', id: ID, supplementId: 's1' });
    for (const h of [href.diet(ID), href.dietCalendar(ID), href.variantNew(ID), href.supplementEdit(ID, 's1')]) expect(tabOf(r(h))).toBe('pet');
    expect(pickerModeOf(r(href.diet(ID)))).toBe('switch');
    expect(pickerModeOf(r(href.dietCalendar(ID)))).toBe('switch');
    for (const h of [href.variantNew(ID), href.variantEdit(ID, 'v1'), href.supplementNew(ID)]) expect(pickerModeOf(r(h))).toBe('disabled');
  });
});

describe('health tracking routes', () => {
  it('parses its screens and keeps them under the pet', () => {
    expect(parse(href.health(ID))).toEqual({ name: 'health', id: ID });
    expect(parse(href.logNew(ID))).toEqual({ name: 'logForm', id: ID, logId: null });
    expect(parse(href.log(ID, 'l1'))).toEqual({ name: 'log', id: ID, logId: 'l1' });
    expect(parse(href.logEdit(ID, 'l1'))).toEqual({ name: 'logForm', id: ID, logId: 'l1' });
    expect(parse(href.eventNew(ID, null, 'urinary'))).toEqual({ name: 'eventForm', id: ID, logId: null, eventId: null, type: 'urinary' });
    expect(parse(href.eventNew(ID, null) + '?type=nope')).toEqual({ name: 'eventForm', id: ID, logId: null, eventId: null, type: null });
    expect(parse(href.eventNew(ID, 'l1'))).toEqual({ name: 'eventForm', id: ID, logId: 'l1', eventId: null, type: null });
    expect(parse(href.eventEdit(ID, 'l1', 'e1'))).toEqual({ name: 'eventForm', id: ID, logId: 'l1', eventId: 'e1', type: null });
    expect(parse(href.markNew(ID, 'wound'))).toEqual({ name: 'markForm', id: ID, markId: null, kind: 'wound' });
    expect(parse(href.mark(ID, 'm1'))).toEqual({ name: 'mark', id: ID, markId: 'm1' });
    expect(parse(href.markEdit(ID, 'm1'))).toMatchObject({ name: 'markForm', id: ID, markId: 'm1' });
    expect(parse(href.noteNew(ID, 'm1'))).toEqual({ name: 'noteForm', id: ID, markId: 'm1', noteId: null });
    expect(parse(href.noteEdit(ID, 'm1', 'n1'))).toEqual({ name: 'noteForm', id: ID, markId: 'm1', noteId: 'n1' });
    const screens = [href.health(ID), href.log(ID, 'l1'), href.mark(ID, 'm1')];
    const forms = [href.logNew(ID), href.logEdit(ID, 'l1'), href.eventNew(ID, 'l1'), href.markNew(ID, 'lump'), href.markEdit(ID, 'm1'), href.noteNew(ID, 'm1')];
    for (const h of [...screens, ...forms]) {
      expect(tabOf(r(h)), h).toBe('pet');
      setContextPet(null);
      followRoute(r(h)); // e.g. opened from the Overview
      expect(contextPet(), h).toBe(ID);
    }
    for (const h of forms) expect(pickerModeOf(r(h)), h).toBe('disabled');
    // Another pet has its own logs and marks: switching goes to its list.
    for (const h of screens) expect([pickerModeOf(r(h)), sameSection(r(h), OTHER)], h).toEqual(['switch', href.health(OTHER)]);
  });
});

describe('pet in context', () => {
  it('follows pet screens, survives every other screen and is cleared only by the Overview', () => {
    setContextPet(null);
    followRoute(r(href.petWeight(ID)));
    expect(contextPet()).toBe(ID);
    for (const h of [href.reminders, href.sittings, href.weights, href.settings, href.import, href.reminderNew]) followRoute(r(h));
    expect(contextPet()).toBe(ID);
    followRoute(r(href.home));
    expect(contextPet()).toBeNull();
    setContextPet(OTHER);
    followRoute(r(href.pet(ID)));
    expect(contextPet()).toBe(ID);
    for (const h of [href.history, href.summary, href.diet, href.dietCalendar, href.variantNew, href.supplementNew]) {
      setContextPet(OTHER);
      followRoute(r(h(ID)));
      expect(contextPet(), h(ID)).toBe(ID);
    }
  });
});

describe('reminder and weight routes', () => {
  it('parses the reminder screens and keeps them under the Reminders tab', () => {
    expect(parse(href.reminders)).toEqual({ name: 'reminders', view: 'list' });
    expect(parse(href.remindersCalendar)).toEqual({ name: 'reminders', view: 'calendar' });
    expect(parse(href.reminderNew)).toEqual({ name: 'reminderNew', type: null });
    expect(parse(href.reminderNewTreatment)).toEqual({ name: 'reminderNew', type: 'treatment' });
    expect(parse(href.historyEdit(ID, 'e1'))).toEqual({ name: 'historyForm', id: ID, entryId: 'e1' });
    expect(parse(href.historyNew(ID))).toEqual({ name: 'historyForm', id: ID, entryId: null });
    expect(parse(href.reminderEdit('r1'))).toEqual({ name: 'reminderEdit', reminderId: 'r1' });
    expect(parse(href.reminderDone('r1'))).toEqual({ name: 'reminderDone', reminderId: 'r1', skip: false });
    expect(parse(href.reminderSkip('r1'))).toEqual({ name: 'reminderDone', reminderId: 'r1', skip: true });
    expect(tabOf(parse(href.reminderDone('r1')))).toBe('reminders');
    expect(pickerModeOf(parse(href.remindersCalendar))).toBe('filter');
    expect(pickerModeOf(parse(href.reminderNew))).toBe('disabled');
  });

  it('carries a typed single weight into the multi-pet form', () => {
    expect(parse(href.weightsFrom(ID, '2026-12-09', '24,6'))).toEqual({ name: 'weights', from: { petId: ID, date: '2026-12-09', kg: '24,6' } });
  });
});
