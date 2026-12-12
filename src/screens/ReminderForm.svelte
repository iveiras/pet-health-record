<script lang="ts">
  import ConfirmDialog from '../lib/components/ConfirmDialog.svelte';
  import Icon from '../lib/components/Icon.svelte';
  import PetToggles from '../lib/components/PetToggles.svelte';
  import {
    completionsQuery,
    deleteReminderCard,
    deleteReminderType,
    petsQuery,
    reminderTypeNamesQuery,
    reminderTypesQuery,
    remindersQuery,
    renameReminderType,
    saveReminder,
    undoCompletions,
  } from '../lib/data';
  import { formatDate } from '../lib/format';
  import { locale, t } from '../lib/i18n/index.svelte';
  import type { MessageKey } from '../lib/i18n/es';
  import { contextPet } from '../lib/petContext.svelte';
  import { doseCalendarUrls, googleCalendarUrl } from '../lib/gcal';
  import { delayText, monthName, petNames, reminderSummary, weekdayName } from '../lib/reminderText';
  import { back, href } from '../lib/router.svelte';
  import {
    completionHistory,
    doseTimes,
    firstSlot,
    firstSlotOnOrAfter,
    INTERVAL_UNITS,
    isFixed,
    slotKey,
    slotParts,
    REMINDER_TYPES,
    reminderCards,
    today,
    type CompletionEntry,
    type ReminderType,
    type Schedule,
  } from '../lib/schema';

  /** `null` creates a reminder; otherwise any record id of the card being edited. */
  let { reminderId }: { reminderId: string | null } = $props();

  const reminders = remindersQuery();
  const completions = completionsQuery();
  const pets = petsQuery();
  const userTypes = reminderTypesQuery();
  const typeNames = reminderTypeNamesQuery();
  const petMap = $derived(new Map(($pets ?? []).map((p) => [p.id, p])));
  const loaded = $derived(!!$reminders && !!$pets && !!$userTypes);
  const card = $derived(
    reminderId && loaded ? reminderCards($reminders!, $pets!.map((p) => p.id)).find((c) => c.records.some((r) => r.id === reminderId)) : undefined,
  );
  const group = $derived(card ? ($reminders ?? []).filter((r) => (r.groupId ?? r.id) === card.groupKey) : []);
  const elsewhere = $derived(group.filter((r) => r.active && !card!.petIds.includes(r.petId) && petMap.has(r.petId)).map((r) => r.petId));
  const history = $derived(card ? completionHistory(group, $completions ?? []) : []);
  // Once something has been done, the start is history: only the next date can change.
  const started = $derived(history.length > 0);

  const BUILT_IN = REMINDER_TYPES.filter((x) => x !== 'other');
  const FIXED = ['hourly', 'weekly', 'monthly', 'yearly'] as const;
  const DOSE_CHOICES = [24, 12, 8, 6, 4] as const;
  const MAX_DAY = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

  type Form = {
    name: string;
    type: ReminderType;
    customTypeId: string | null;
    newType: string | null; // a type of the user's own, created on saving
    notes: string;
    petIds: string[];
    rep: 'once' | 'interval' | 'fixed';
    every: string;
    unit: (typeof INTERVAL_UNITS)[number];
    fixed: (typeof FIXED)[number];
    days: number[];
    monthDay: string;
    yearDay: string;
    yearMonth: number;
    doseEvery: number; // doses: every N hours, from the first dose (`time`)
    startDate: string;
    endDate: string; // '' = no end
    timed: boolean;
    time: string;
    nextDate: string; // started series: the next date (changed with "Change")
    nextTime: string; // started dose series: the time of the next dose
  };
  let form = $state<Form | null>(null);
  let fromFilter = $state<string | null>(null);
  let changeNext = $state(false);

  const isoWeekday = (d: string) => ((new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7) + 1;
  const ymd = (d: string) => d.split('-').map(Number);

  // Fill once: from the card when editing; when creating, with the filtered pet already chosen.
  $effect(() => {
    if (form || !loaded) return;
    if (reminderId === null) {
      const ctx = contextPet();
      const pre = ctx && petMap.has(ctx) ? ctx : null;
      fromFilter = pre;
      const d = today();
      const [, m, day] = ymd(d);
      form = {
        name: '',
        type: 'vaccine',
        customTypeId: null,
        newType: null,
        notes: '',
        petIds: pre ? [pre] : [],
        rep: 'interval',
        every: '1',
        unit: 'years',
        fixed: 'weekly',
        days: [isoWeekday(d)],
        monthDay: String(day),
        yearDay: String(day),
        yearMonth: m,
        doseEvery: 8,
        startDate: d,
        endDate: '',
        timed: false,
        time: '09:00',
        nextDate: d,
        nextTime: '09:00',
      };
    } else if (card) {
      const s = card.schedule;
      const [, m, day] = ymd(card.startDate);
      form = {
        name: card.name,
        type: card.type,
        customTypeId: card.customTypeId,
        newType: null,
        notes: card.notes,
        petIds: [...card.petIds],
        rep: s.kind === 'once' ? 'once' : s.kind === 'interval' ? 'interval' : 'fixed',
        every: String(s.kind === 'interval' ? s.every : 1),
        unit: s.kind === 'interval' ? s.unit : 'years',
        fixed: isFixed(s) ? s.kind : 'weekly',
        days: s.kind === 'weekly' ? [...s.days] : [isoWeekday(card.nextDate)],
        monthDay: String(s.kind === 'monthly' ? s.day : s.kind === 'yearly' ? s.day : day),
        yearDay: String(s.kind === 'yearly' ? s.day : s.kind === 'monthly' ? s.day : day),
        yearMonth: s.kind === 'yearly' ? s.month : m,
        doseEvery: s.kind === 'hourly' ? s.every : 8,
        startDate: card.startDate,
        endDate: card.endDate ?? '',
        timed: !!card.time && s.kind !== 'hourly',
        time: card.time ?? '09:00',
        nextDate: card.nextDate,
        nextTime: card.nextTime ?? card.time ?? '09:00',
      };
    }
  });

  /* ─── Types: the built-in ones, the user's own (plus the one in use, even if deleted), a new one ─── */
  const ownTypes = $derived(($userTypes ?? []).filter((x) => !x.deletedAt || x.id === card?.customTypeId));
  let addingType = $state(false);
  let newTypeName = $state('');
  function pickBuiltIn(ty: ReminderType) {
    if (!form) return;
    form.type = ty;
    form.customTypeId = null;
    form.newType = null;
  }
  function pickOwn(id: string) {
    if (!form) return;
    form.type = 'other';
    form.customTypeId = id;
    form.newType = null;
  }
  function addType() {
    if (!form || !newTypeName.trim()) return;
    const name = newTypeName.trim();
    const same = ($userTypes ?? []).find((x) => !x.deletedAt && x.name.toLocaleLowerCase() === name.toLocaleLowerCase());
    if (same) pickOwn(same.id);
    else {
      form.type = 'other';
      form.customTypeId = null;
      form.newType = name;
    }
    addingType = false;
    newTypeName = '';
  }

  // Renaming (or deleting, when unused) the selected type of the user's own: it changes everywhere at once.
  let renameOpen = $state(false);
  let renameTo = $state('');
  let renameError = $state<MessageKey | null>(null);
  const selectedOwn = $derived(form?.type === 'other' && form.customTypeId ? ownTypes.find((x) => x.id === form!.customTypeId) : undefined);
  const uses = $derived(selectedOwn ? new Set(($reminders ?? []).filter((r) => r.customTypeId === selectedOwn.id).map((r) => r.groupId ?? r.id)).size : 0);
  function openRename() {
    renameTo = selectedOwn?.name ?? '';
    renameError = null;
    renameOpen = true;
  }
  async function confirmRename() {
    if (!selectedOwn) return;
    if (!renameTo.trim()) return (renameError = 'remForm.customTypeRequired');
    if (!(await renameReminderType(selectedOwn.id, renameTo))) return (renameError = 'remForm.typeExists');
    renameOpen = false;
  }
  async function confirmDeleteType() {
    if (!selectedOwn || !(await deleteReminderType(selectedOwn.id))) return;
    renameOpen = false;
    pickBuiltIn('vaccine');
  }

  /* ─── Schedule and dates ─── */
  const everyN = $derived(form ? Number(form.every) : NaN);
  const monthDayN = $derived(form ? Number(form.monthDay) : NaN);
  const yearDayN = $derived(form ? Number(form.yearDay) : NaN);
  const isDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);
  const isTime = (x: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(x);
  const dosing = $derived(form?.rep === 'fixed' && form.fixed === 'hourly');
  const schedule = $derived.by((): Schedule | null => {
    if (!form) return null;
    if (form.rep === 'once') return { kind: 'once' };
    if (form.rep === 'interval') return Number.isInteger(everyN) && everyN >= 1 && everyN <= 999 ? { kind: 'interval', every: everyN, unit: form.unit } : null;
    if (form.fixed === 'hourly') return isTime(form.time) ? { kind: 'hourly', every: form.doseEvery } : null;
    if (form.fixed === 'weekly') return form.days.length ? { kind: 'weekly', days: [...form.days].sort() } : null;
    if (form.fixed === 'monthly') return Number.isInteger(monthDayN) && monthDayN >= 1 && monthDayN <= 31 ? { kind: 'monthly', day: monthDayN } : null;
    return Number.isInteger(yearDayN) && yearDayN >= 1 && yearDayN <= MAX_DAY[form.yearMonth - 1] ? { kind: 'yearly', month: form.yearMonth, day: yearDayN } : null;
  });
  // When the series will be due once saved (a date, or a date and time for doses): fixed ones always fall on the schedule.
  const nextSlot = $derived.by(() => {
    if (!form || !schedule) return null;
    const from = started ? form.nextDate : form.startDate;
    if (!isDate(from)) return null;
    if (!started) return firstSlot(schedule, form.time, from);
    if (!isFixed(schedule)) return from;
    return firstSlotOnOrAfter(schedule, form.time, slotKey(from, dosing && isTime(form.nextTime) ? form.nextTime : null));
  });
  const nextDate = $derived(nextSlot && slotParts(nextSlot)[0]);
  const doseList = $derived(dosing && form && isTime(form.time) ? doseTimes(form.doseEvery, form.time) : []);
  const toggleDay = (d: number) => form && (form.days = form.days.includes(d) ? form.days.filter((x) => x !== d) : [...form.days, d]);

  let submitted = $state(false);
  let saving = $state(false);
  let saveError = $state(false);
  const errors = $derived.by(() => {
    if (!form) return {};
    const fixedError = form.rep !== 'fixed' ? null : form.fixed === 'weekly' ? 'remForm.daysRequired' : 'remForm.dayInvalid';
    return {
      name: !form.name.trim() ? 'remForm.nameRequired' : null,
      customType: form.type === 'other' && !form.customTypeId && !form.newType ? 'remForm.customTypeRequired' : null,
      pets: !form.petIds.length ? 'remForm.petsRequired' : null,
      schedule: !schedule && !dosing ? (form.rep === 'interval' ? 'remForm.everyInvalid' : fixedError) : null,
      date: !isDate(started ? form.nextDate : form.startDate) ? 'remForm.dateRequired' : null,
      end: form.rep !== 'once' && form.endDate && nextDate && nextDate > form.endDate ? 'remForm.endTooEarly' : null,
      time: (form.timed || dosing) && !isTime(form.time) ? 'remForm.timeRequired' : null,
    } as Record<string, MessageKey | null>;
  });
  const valid = $derived(Object.values(errors).every((e) => !e));

  async function onSave(e: SubmitEvent) {
    e.preventDefault();
    submitted = true;
    if (!form || !valid || !schedule || !nextSlot) return;
    saving = true;
    saveError = false;
    try {
      const f = $state.snapshot(form);
      await saveReminder(
        {
          name: f.name,
          type: f.type,
          customTypeId: f.customTypeId,
          notes: f.notes,
          schedule: $state.snapshot(schedule) as Schedule,
          startDate: started ? card!.startDate : f.startDate,
          endDate: f.rep !== 'once' && f.endDate ? f.endDate : null,
          time: f.timed || dosing ? f.time : null,
          nextDate: slotParts(nextSlot)[0],
          nextTime: slotParts(nextSlot)[1],
        },
        f.petIds,
        card ?? null,
        f.type === 'other' && !f.customTypeId ? f.newType : null,
      );
      back(href.reminders);
    } catch {
      saveError = true;
    } finally {
      saving = false;
    }
  }

  let undoing = $state<CompletionEntry | null>(null);
  let undoOpen = $state(false);
  let deleteOpen = $state(false);
  let busy = $state(false);
  async function confirmUndo() {
    if (!undoing) return;
    busy = true;
    await undoCompletions(undoing.completionIds);
    busy = false;
    undoOpen = false;
    back(href.reminders);
  }
  async function confirmDelete() {
    if (!card) return;
    busy = true;
    await deleteReminderCard(card);
    back(href.reminders);
  }
  const fmt = (d: string) => formatDate(d, locale());
  /** A date, or a date and time for doses. */
  const fmtSlot = (s: string) => {
    const [d, time] = slotParts(s);
    return fmt(d) + (time ? ` · ${time}` : '');
  };
  // Google Calendar copy of the saved series (one at a time), from its next date. Doses: one daily series per dose time.
  const gcal = $derived.by((): { time: string | null; url: string }[] => {
    if (!card) return [];
    const title = `${card.name} · ${petNames(card.petIds, petMap, locale())}`;
    const details = [reminderSummary(card, t, locale(), $typeNames ?? new Map()), card.notes].filter(Boolean).join('\n');
    const s = card.schedule;
    if (s.kind === 'hourly')
      return doseCalendarUrls({ title, date: card.nextDate, time: card.nextTime ?? card.time ?? '00:00', first: card.time ?? '00:00', every: s.every, details, endDate: card.endDate });
    return [{ time: null, url: googleCalendarUrl({ title, date: card.nextDate, time: card.time, details, schedule: s, endDate: card.endDate }) }];
  });
</script>

<main class="page">
  <button type="button" class="back" onclick={() => back(href.reminders)}><Icon name="back" size={20} />{t('common.cancel')}</button>

  {#if reminderId && loaded && !card && !form}
    <p class="muted">{t('remForm.notFound')}</p>
  {:else if form}
    <h1>{t(reminderId ? 'remForm.edit' : 'remForm.new')}</h1>
    <form onsubmit={onSave} novalidate>
      <label class="field">
        <span>{t('remForm.name')}</span>
        <input class="input" bind:value={form.name} placeholder={t('remForm.namePh')} maxlength="80" autocomplete="off" aria-invalid={submitted && !!errors.name} />
        {#if submitted && errors.name}<p class="msg-error">{t(errors.name)}</p>{/if}
      </label>

      <div class="field">
        <span id="type-label">{t('remForm.type')}</span>
        <div class="chips" role="group" aria-labelledby="type-label">
          {#each BUILT_IN as ty (ty)}
            <button type="button" aria-pressed={form.type === ty} onclick={() => pickBuiltIn(ty)}>{t(`remType.${ty}` as MessageKey)}</button>
          {/each}
          {#each ownTypes as ty (ty.id)}
            <button type="button" aria-pressed={form.type === 'other' && form.customTypeId === ty.id} onclick={() => pickOwn(ty.id)}>{ty.name}</button>
          {/each}
          {#if form.newType}
            <button type="button" aria-pressed={form.type === 'other' && !form.customTypeId} onclick={() => form && ((form.type = 'other'), (form.customTypeId = null))}>{form.newType}</button>
          {/if}
          <button type="button" class="dashed" aria-expanded={addingType} onclick={() => (addingType = !addingType)}><Icon name="plus" size={16} />{t('remForm.newType')}</button>
        </div>
        {#if addingType}
          <div class="add-type">
            <label class="field grow">
              <span>{t('remForm.newTypeName')}</span>
              <!-- svelte-ignore a11y_autofocus -->
              <input
                class="input"
                bind:value={newTypeName}
                maxlength="40"
                autocomplete="off"
                autofocus
                onkeydown={(e) => e.key === 'Enter' && (e.preventDefault(), addType())}
              />
            </label>
            <button type="button" class="btn primary small" disabled={!newTypeName.trim()} onclick={addType}>{t('remForm.add')}</button>
          </div>
        {/if}
        {#if selectedOwn}
          <button type="button" class="link rename" onclick={openRename}><Icon name="edit" size={16} />{t('remForm.rename', { name: selectedOwn.name })}</button>
        {/if}
        {#if submitted && errors.customType}<p class="msg-error">{t(errors.customType)}</p>{/if}
      </div>

      <div class="field">
        <span>{t('remForm.pets')}</span>
        {#if fromFilter && petMap.get(fromFilter)}
          <p class="note from"><Icon name="funnel" size={14} />{t('remForm.fromFilter', { name: petMap.get(fromFilter)!.name })}</p>
        {/if}
        <PetToggles pets={$pets ?? []} bind:selected={form.petIds} label={t('remForm.pets')} />
        {#if submitted && errors.pets}<p class="msg-error">{t(errors.pets)}</p>{/if}
        {#if elsewhere.length}<p class="note">{t(elsewhere.length === 1 ? 'remForm.otherDates1' : 'remForm.otherDates', { names: petNames(elsewhere, petMap, locale()) })}</p>{/if}
      </div>

      <div class="field">
        <span id="rep-label">{t('remForm.repetition')}</span>
        <div class="seg" role="group" aria-labelledby="rep-label">
          <button type="button" aria-pressed={form.rep === 'once'} onclick={() => form && (form.rep = 'once')}>{t('remForm.repOnce')}</button>
          <button type="button" aria-pressed={form.rep === 'interval'} onclick={() => form && (form.rep = 'interval')}>{t('remForm.repInterval')}</button>
          <button type="button" aria-pressed={form.rep === 'fixed'} onclick={() => form && (form.rep = 'fixed')}>{t('remForm.repFixed')}</button>
        </div>
      </div>

      {#if form.rep === 'interval'}
        <div class="grid2">
          <label class="field">
            <span>{t('remForm.every')}</span>
            <input class="input" bind:value={form.every} inputmode="numeric" maxlength="3" aria-invalid={submitted && !!errors.schedule} />
          </label>
          <label class="field">
            <span>{t('remForm.unit')}</span>
            <select class="input" bind:value={form.unit}>
              {#each INTERVAL_UNITS as u (u)}<option value={u}>{t(`unit.${u}` as MessageKey)}</option>{/each}
            </select>
          </label>
        </div>
        {#if submitted && errors.schedule}<p class="msg-error up">{t(errors.schedule)}</p>{/if}
        <p class="note up">{t('remForm.intervalHint')}</p>
      {:else if form.rep === 'fixed'}
        <div class="seg kinds" role="group" aria-label={t('remForm.fixedKind')}>
          {#each FIXED as k (k)}
            <button type="button" aria-pressed={form.fixed === k} onclick={() => form && (form.fixed = k)}>{t(`remForm.${k}` as MessageKey)}</button>
          {/each}
        </div>
        {#if form.fixed === 'hourly'}
          <!-- Doses: every N hours from the first dose, the same clock times every day. -->
          <div class="grid2">
            <label class="field">
              <span>{t('remForm.every')}</span>
              <select class="input" bind:value={form.doseEvery}>
                {#each DOSE_CHOICES as h (h)}<option value={h}>{h === 24 ? t('remForm.hours24') : t('remForm.hoursN', { n: h })}</option>{/each}
              </select>
            </label>
            <label class="field">
              <span>{t('remForm.firstDose')}</span>
              <input class="input" type="time" bind:value={form.time} aria-invalid={submitted && !!errors.time} />
            </label>
          </div>
          {#if submitted && errors.time}<p class="msg-error up">{t(errors.time)}</p>{/if}
          {#if doseList.length > 1}<p class="note up doses">{t('remForm.doseTimes', { times: new Intl.ListFormat(locale(), { type: 'conjunction' }).format(doseList) })}</p>{/if}
        {:else if form.fixed === 'weekly'}
          <div class="field">
            <span id="days-label">{t('remForm.weekdays')}</span>
            <div class="weekdays" role="group" aria-labelledby="days-label">
              {#each [1, 2, 3, 4, 5, 6, 7] as d (d)}
                <button type="button" aria-pressed={form.days.includes(d)} aria-label={weekdayName(d, locale())} onclick={() => toggleDay(d)}>
                  {weekdayName(d, locale(), 'narrow')}
                </button>
              {/each}
            </div>
          </div>
        {:else if form.fixed === 'monthly'}
          <div class="month-day">
            <label class="field">
              <span>{t('remForm.dayOfMonth')}</span>
              <input class="input" bind:value={form.monthDay} inputmode="numeric" maxlength="2" aria-invalid={submitted && !!errors.schedule} />
            </label>
            <span class="of">{t('remForm.ofEachMonth')}</span>
          </div>
          {#if monthDayN > 28 && monthDayN <= 31}<p class="note up">{t('remForm.lastDayHint', { d: monthDayN })}</p>{/if}
        {:else}
          <div class="grid2">
            <label class="field">
              <span>{t('remForm.day')}</span>
              <input class="input" bind:value={form.yearDay} inputmode="numeric" maxlength="2" aria-invalid={submitted && !!errors.schedule} />
            </label>
            <label class="field">
              <span>{t('remForm.month')}</span>
              <select class="input" bind:value={form.yearMonth}>
                {#each MAX_DAY as _, i (i)}<option value={i + 1}>{monthName(i + 1, locale())}</option>{/each}
              </select>
            </label>
          </div>
          {#if form.yearMonth === 2 && yearDayN === 29}<p class="note up">{t('remForm.lastDayHint', { d: 29 })}</p>{/if}
        {/if}
        {#if submitted && errors.schedule}<p class="msg-error up">{t(errors.schedule)}</p>{/if}
        <p class="note up">{t(dosing ? 'remForm.doseHint' : 'remForm.fixedHint')}</p>
      {/if}

      <div class:grid2={form.rep !== 'once'} class="dates">
        {#if started}
          <div class="field">
            <span>{t('remForm.startDate')}</span>
            <span class="started">{t('remForm.started', { date: fmt(card!.startDate) })}</span>
          </div>
        {:else}
          <label class="field">
            <span>{t(form.rep === 'once' ? 'remForm.date' : 'remForm.startDate')}</span>
            <input class="input" type="date" bind:value={form.startDate} aria-invalid={submitted && !!errors.date} />
          </label>
        {/if}
        {#if form.rep !== 'once'}
          <label class="field">
            <span>{t('remForm.endDate')}</span>
            <input class="input" type="date" bind:value={form.endDate} min={nextDate ?? undefined} aria-invalid={!!errors.end} />
          </label>
        {/if}
      </div>
      {#if submitted && errors.date && !started}<p class="msg-error up">{t(errors.date)}</p>{/if}
      {#if errors.end}<p class="msg-error up">{t(errors.end)}</p>{/if}
      {#if !started && nextSlot && (dosing || nextSlot !== form.startDate)}
        <p class="note up">{t(dosing ? 'remForm.firstDoseOn' : 'remForm.firstDate', { date: fmtSlot(nextSlot) })}</p>
      {/if}
      {#if form.rep !== 'once'}
        {#if form.endDate}
          <button type="button" class="link up" onclick={() => form && (form.endDate = '')}>{t('remForm.removeEnd')}</button>
        {:else}
          <p class="note up">{t('remForm.noEnd')}</p>
        {/if}
      {/if}

      {#if started}
        {#if changeNext}
          <div class:grid2={dosing} class="next">
            <label class="field">
              <span>{t('remForm.nextDate')}</span>
              <input class="input" type="date" bind:value={form.nextDate} aria-invalid={submitted && !!errors.date} />
            </label>
            {#if dosing}
              <label class="field">
                <span>{t('remForm.nextDose')}</span>
                <select class="input" bind:value={form.nextTime}>
                  {#each doseList as x (x)}<option value={x}>{x}</option>{/each}
                </select>
              </label>
            {/if}
          </div>
          {#if submitted && errors.date}<p class="msg-error up">{t(errors.date)}</p>{/if}
          {#if nextSlot && nextSlot !== slotKey(form.nextDate, dosing ? form.nextTime : null)}
            <p class="note up">{t(dosing ? 'remForm.firstDoseOn' : 'remForm.firstDate', { date: fmtSlot(nextSlot) })}</p>
          {/if}
        {:else}
          <div class="next-row next">
            <span>{t('remForm.nextLabel')}: <strong>{nextSlot ? fmtSlot(nextSlot) : '—'}</strong></span>
            <button type="button" class="link" onclick={() => (changeNext = true)}>{t('remForm.change')}</button>
          </div>
        {/if}
      {/if}

      {#if !dosing}
        <div class="field">
          <span id="time-label">{t('remForm.time')}</span>
          <div class="seg" role="group" aria-labelledby="time-label">
            <button type="button" aria-pressed={!form.timed} onclick={() => form && (form.timed = false)}>{t('remForm.allDay')}</button>
            <button type="button" aria-pressed={form.timed} onclick={() => form && (form.timed = true)}>{t('remForm.atTime')}</button>
          </div>
        </div>
        {#if form.timed}
          <label class="field time">
            <span class="sr-only">{t('remForm.time')}</span>
            <input class="input" type="time" bind:value={form.time} aria-invalid={submitted && !!errors.time} />
            {#if submitted && errors.time}<p class="msg-error">{t(errors.time)}</p>{/if}
          </label>
        {/if}
      {/if}

      <label class="field">
        <span>{t('remForm.notes')}</span>
        <textarea bind:value={form.notes} rows="2"></textarea>
      </label>

      <div class="form-actions">
        <button type="submit" class="btn primary" disabled={saving}>
          {reminderId ? t('common.save') : form.petIds.length > 1 ? t('remForm.createN', { n: form.petIds.length }) : t('remForm.create1')}
        </button>
      </div>
      {#if saveError}<p class="msg-error" role="alert">{t('common.saveFailed')}</p>{/if}
    </form>

    <ConfirmDialog bind:open={renameOpen} title={t('remForm.rename', { name: selectedOwn?.name ?? '' })} confirmLabel={t('common.save')} onconfirm={confirmRename}>
      <label class="field">
        <span>{t('remForm.customType')}</span>
        <input class="input" bind:value={renameTo} maxlength="40" autocomplete="off" aria-invalid={!!renameError} />
        {#if renameError}<p class="msg-error">{t(renameError)}</p>{/if}
      </label>
      <p>{uses === 0 ? t('remForm.renameUses0') : uses === 1 ? t('remForm.renameUses1') : t('remForm.renameUses', { n: uses })}</p>
      {#if uses === 0}
        <button type="button" class="link danger" onclick={confirmDeleteType}><Icon name="trash" size={16} />{t('remForm.deleteType')}</button>
      {/if}
    </ConfirmDialog>

    {#if card}
      {#if gcal.length}
        <div class="gcal">
          {#each gcal as g (g.time)}
            <a class="btn" href={g.url} target="_blank" rel="noopener">
              <Icon name="calendar" size={20} />{g.time && gcal.length > 1 ? t('remForm.gcalAt', { time: g.time }) : t('remForm.gcal')}
            </a>
          {/each}
        </div>
        <p class="note">{t(gcal.length > 1 ? 'remForm.gcalDosesNote' : 'remForm.gcalNote')}</p>
      {/if}

      {#if history.length}
        <h2 class="section">{t('remForm.history')}</h2>
        <ul class="list history">
          {#each history as h (h.date + h.scheduledDate + h.skipped)}
            <li class="row">
              <span>
                <span class="label">{fmt(h.skipped || h.scheduledTime ? h.scheduledDate : h.date)}{h.scheduledTime ? ` · ${h.scheduledTime}` : ''}</span>
                <span class="sub">{petNames(h.petIds, petMap, locale())}</span>
              </span>
              <span class="right">
                {#if h.skipped}
                  <span class="delay skipped">{t('remForm.skipped')}</span>
                {:else}
                  <!-- Fixed dates are marked on their own day: "Done" says it better than "On time". -->
                  <span class="delay" class:late={h.delayDays > 0}>{h.delayDays === 0 && isFixed(card.schedule) ? t('done.dateDone') : delayText(h.delayDays, t)}</span>
                {/if}
                {#if h.undoable}
                  <button type="button" class="link" onclick={() => ((undoing = h), (undoOpen = true))}>{t('remForm.undo')}</button>
                {/if}
              </span>
            </li>
          {/each}
        </ul>
      {/if}

      <button type="button" class="btn danger delete" onclick={() => (deleteOpen = true)}><Icon name="trash" size={20} />{t('remForm.delete')}</button>

      <ConfirmDialog
        bind:open={undoOpen}
        title={undoing ? (undoing.skipped ? t('remForm.undoSkipTitle', { date: fmt(undoing.scheduledDate) }) : t('remForm.undoTitle', { date: fmt(undoing.date) })) : ''}
        confirmLabel={t('remForm.undo')}
        {busy}
        onconfirm={confirmUndo}
      >
        {#if undoing}<p>{t('remForm.undoText', { date: fmt(undoing.scheduledDate) })}</p>{/if}
      </ConfirmDialog>
      <ConfirmDialog bind:open={deleteOpen} title={t('remForm.deleteTitle', { name: card.name })} confirmLabel={t('common.delete')} danger {busy} onconfirm={confirmDelete}>
        <p>{t('remForm.deleteText', { pets: petNames(card.petIds, petMap, locale()) })}</p>
      </ConfirmDialog>
    {/if}
  {/if}
</main>

<style>
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .chips button {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-height: 40px;
    padding: 0 12px;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-size: 14px;
  }
  .chips button[aria-pressed='true'] {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--on-accent);
    font-weight: 600;
  }
  .chips .dashed {
    border-style: dashed;
    border-color: var(--muted);
    color: var(--muted);
  }
  .add-type {
    display: flex;
    align-items: flex-end;
    gap: 8px;
    margin-top: 10px;
  }
  .add-type .grow {
    flex: 1;
    margin: 0;
  }
  .add-type .btn {
    min-height: 48px;
  }
  .rename {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 44px;
    margin-top: 2px;
    text-decoration: none;
  }
  .from {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 0 0 8px;
  }
  .up {
    margin: -8px 0 14px;
  }
  .kinds {
    margin-bottom: 14px;
  }
  .weekdays {
    display: flex;
    gap: 6px;
  }
  .weekdays button {
    flex: 1;
    min-width: 0;
    height: 44px;
    padding: 0;
    border: 1px solid var(--border);
    border-radius: 50%;
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-weight: 700;
    text-transform: uppercase;
  }
  .weekdays button[aria-pressed='true'] {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--on-accent);
  }
  .month-day {
    display: flex;
    align-items: flex-end;
    gap: 10px;
  }
  .month-day .field {
    width: 120px;
  }
  .of {
    min-height: 48px;
    display: flex;
    align-items: center;
    margin-bottom: 14px;
  }
  .started {
    min-height: 48px;
    display: flex;
    align-items: center;
    color: var(--muted);
  }
  .next-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    min-height: 48px;
    padding: 0 14px;
    border: 1px solid var(--border);
    border-radius: 12px;
    background: var(--surface);
    margin-bottom: 14px;
  }
  .time {
    max-width: 180px;
  }
  select.input {
    appearance: auto;
  }
  .history {
    margin: 0;
    padding: 0 16px;
    list-style: none;
  }
  .history .row {
    align-items: center;
  }
  .history .label,
  .history .sub {
    display: block;
  }
  .right {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 2px;
  }
  .delay {
    font-size: 13px;
    font-weight: 600;
    color: var(--accent);
  }
  .delay.late {
    color: var(--danger);
  }
  .delay.skipped {
    color: var(--muted);
  }
  .gcal {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-top: 20px;
  }
  .gcal .btn {
    margin: 0;
  }
  .link {
    min-height: 32px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--accent);
    font: inherit;
    font-size: 14px;
    font-weight: 600;
    text-decoration: underline;
  }
  .link.danger {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 44px;
    color: var(--danger);
    text-decoration: none;
  }
  .delete {
    margin-top: 20px;
  }
</style>
