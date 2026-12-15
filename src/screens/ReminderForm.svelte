<script lang="ts">
  import { untrack } from 'svelte';
  import ConfirmDialog from '../lib/components/ConfirmDialog.svelte';
  import Icon from '../lib/components/Icon.svelte';
  import PetToggles from '../lib/components/PetToggles.svelte';
  import RecurrencePicker from '../lib/components/RecurrencePicker.svelte';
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
  import { delayText, doseText, petNames, recurrencePresets, reminderSummary, sameRecurrence } from '../lib/reminderText';
  import { back, href } from '../lib/router.svelte';
  import {
    anchoredAt,
    cardRemaining,
    completionCounts,
    completionHistory,
    defaultOnLate,
    doseTimes,
    firstSlot,
    keepsDates,
    REMINDER_TYPES,
    reminderCards,
    ruleNext,
    slotKey,
    slotParts,
    today,
    type CompletionEntry,
    type OnLate,
    type Recurrence,
    type ReminderType,
  } from '../lib/schema';

  /** `null` creates a reminder; otherwise any record id of the card being edited. */
  // presetType: a new reminder of that type (e.g. a treatment, from the medical history).
  let { reminderId, presetType = null }: { reminderId: string | null; presetType?: 'treatment' | null } = $props();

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

  type Form = {
    name: string;
    type: ReminderType;
    customTypeId: string | null;
    newType: string | null; // a type of the user's own, created on saving
    notes: string;
    petIds: string[];
    allDay: boolean;
    time: string; // the time of day, or the first dose (hours)
    startDate: string;
    recurrence: Recurrence | null;
    endDate: string | null;
    endCount: number | null;
    onLate: OnLate;
    onLateChosen: boolean; // chosen by hand: a type change no longer sets it
    nextDate: string; // started series: the next date (changed with "Change")
    nextTime: string; // started hourly series: the time of the next dose
  };
  let form = $state<Form | null>(null);
  let fromFilter = $state<string | null>(null);
  let changeNext = $state(false);

  // Fill once: from the card when editing; when creating, with the filtered pet already chosen.
  $effect(() => {
    if (form || !loaded) return;
    if (reminderId === null) {
      const ctx = contextPet();
      const pre = ctx && petMap.has(ctx) ? ctx : null;
      fromFilter = pre;
      const d = today();
      form = {
        name: '',
        type: presetType ?? 'vaccine',
        customTypeId: null,
        newType: null,
        notes: '',
        petIds: pre ? [pre] : [],
        allDay: true,
        time: '09:00',
        startDate: d,
        recurrence: null,
        endDate: null,
        endCount: null,
        onLate: defaultOnLate(presetType ?? 'vaccine'),
        onLateChosen: false,
        nextDate: d,
        nextTime: '09:00',
      };
    } else if (card) {
      const rec = card.recurrence && $state.snapshot(card.recurrence);
      form = {
        name: card.name,
        type: card.type,
        customTypeId: card.customTypeId,
        newType: null,
        notes: card.notes,
        petIds: [...card.petIds],
        allDay: !card.time,
        time: card.time ?? '09:00',
        startDate: card.startDate,
        // A series that shifts shows its rule on the next date ("every year, on 9 December" once done on the 9th).
        recurrence: rec && card.onLate === 'shift' ? anchoredAt(rec, card.nextDate) : rec,
        endDate: card.endDate,
        endCount: card.endCount,
        onLate: card.onLate,
        onLateChosen: true,
        nextDate: card.nextDate,
        nextTime: card.nextTime ?? card.time ?? '09:00',
      };
    }
  });

  /* ─── Types: the built-in ones, the user's own (plus the one in use, even if deleted), a new one ─── */
  const ownTypes = $derived(($userTypes ?? []).filter((x) => !x.deletedAt || x.id === card?.customTypeId));
  let addingType = $state(false);
  let newTypeName = $state('');
  // What happens when late follows the type (treatments are skipped, the rest shift) until chosen by hand.
  const followType = (ty: ReminderType) => form && !form.onLateChosen && (form.onLate = defaultOnLate(ty));
  function pickBuiltIn(ty: ReminderType) {
    if (!form) return;
    form.type = ty;
    form.customTypeId = null;
    form.newType = null;
    followType(ty);
  }
  function pickOwn(id: string) {
    if (!form) return;
    form.type = 'other';
    form.customTypeId = id;
    form.newType = null;
    followType('other');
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
      followType('other');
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

  /* ─── When ─── */
  const isDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);
  const isTime = (x: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(x);
  const hourly = $derived(form?.recurrence?.unit === 'hours');
  // Every N hours is counted from a start time: never all day.
  $effect(() => {
    if (form && hourly && form.allDay) form.allDay = false;
  });
  const startTime = $derived(form && !form.allDay && isTime(form.time) ? form.time : null);
  // When the series will be due once saved (a date, or a date and time for hourly series).
  const nextSlot = $derived.by(() => {
    if (!form) return null;
    const rec = form.recurrence;
    const from = started ? form.nextDate : form.startDate;
    if (!isDate(from)) return null;
    if (!started) return firstSlot({ recurrence: rec, time: startTime }, from);
    const at = slotKey(from, hourly && isTime(form.nextTime) ? form.nextTime : null);
    return rec && keepsDates(form) ? ruleNext(rec, card!.startDate, startTime, at, false) : at;
  });
  // The repetitions offered are made from the date shown: the start, or the next date once started.
  const refDate = $derived(form ? (started ? (nextSlot ? slotParts(nextSlot)[0] : form.nextDate) : form.startDate) : today());
  // The repetition follows the date, as in Google Calendar: a usual one ("every week on Saturday")
  // moves to the new date's day. In a series that shifts the day only says where it is now, so any
  // rule moves with the date.
  let lastRef: string | null = null;
  $effect(() => {
    const ref = refDate;
    if (!form || !isDate(ref)) return;
    const prev = lastRef;
    lastRef = ref;
    const rec = untrack(() => (form?.recurrence ? $state.snapshot(form.recurrence) : null));
    if (!prev || prev === ref || !rec) return;
    const i = recurrencePresets(prev).findIndex((p) => sameRecurrence(p, rec));
    if (i >= 0) form.recurrence = recurrencePresets(ref)[i];
    else if (untrack(() => form!.onLate) === 'shift') form.recurrence = anchoredAt(rec, ref);
  });
  const doseList = $derived(hourly && form?.recurrence && startTime ? doseTimes(form.recurrence.every, startTime) : []);
  const counts = $derived(completionCounts($completions ?? []));

  let submitted = $state(false);
  let saving = $state(false);
  let saveError = $state(false);
  const errors = $derived.by(() => {
    if (!form) return {};
    const next = nextSlot && slotParts(nextSlot)[0];
    return {
      name: !form.name.trim() ? 'remForm.nameRequired' : null,
      customType: form.type === 'other' && !form.customTypeId && !form.newType ? 'remForm.customTypeRequired' : null,
      pets: !form.petIds.length ? 'remForm.petsRequired' : null,
      date: !isDate(started ? form.nextDate : form.startDate) ? 'remForm.dateRequired' : null,
      end: form.recurrence && form.endDate && next && next > form.endDate ? 'remForm.endTooEarly' : null,
      time: (!form.allDay || hourly) && !isTime(form.time) ? 'remForm.timeRequired' : null,
    } as Record<string, MessageKey | null>;
  });
  const valid = $derived(Object.values(errors).every((e) => !e));

  async function onSave(e: SubmitEvent) {
    e.preventDefault();
    submitted = true;
    if (!form || !valid || !nextSlot) return;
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
          recurrence: f.recurrence,
          onLate: f.onLate,
          startDate: started ? card!.startDate : f.startDate,
          endDate: f.endDate,
          endCount: f.endCount,
          time: f.allDay ? null : f.time,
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
    const rec = card.recurrence;
    const left = cardRemaining(card, counts);
    if (rec?.unit === 'hours')
      return doseCalendarUrls({ title, date: card.nextDate, time: card.nextTime ?? card.time ?? '00:00', first: card.time ?? '00:00', every: rec.every, details, endDate: card.endDate, count: left });
    // The event starts at the next date, so the rule must fall on it (a series that shifts may have moved).
    const recurrence = rec && card.onLate === 'shift' ? anchoredAt(rec, card.nextDate) : rec;
    return [{ time: null, url: googleCalendarUrl({ title, date: card.nextDate, time: card.time, details, recurrence, endDate: card.endDate, count: left }) }];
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

      <!-- When: as in Google Calendar, a date (all day or at a time) that may repeat. -->
      <div class="field">
        <span id="when-label">{t('remForm.when')}</span>
        <div class="when card" role="group" aria-labelledby="when-label">
          <div class="when-row">
            <Icon name="clock" size={22} />
            <span id="allday-label" class="grow">{t('remForm.allDay')}</span>
            <button
              type="button"
              role="switch"
              class="switch"
              aria-checked={form.allDay}
              aria-labelledby="allday-label"
              disabled={hourly}
              onclick={() => form && (form.allDay = !form.allDay)}
            ></button>
          </div>
          {#if started}
            <div class="when-row muted">
              <span class="pad"></span><span class="grow">{t('remForm.started', { date: fmt(card!.startDate) })}</span>
            </div>
            {#if changeNext}
              <div class="when-row">
                <span class="pad"></span>
                <input class="input grow" type="date" bind:value={form.nextDate} aria-label={t('remForm.nextDate')} aria-invalid={submitted && !!errors.date} />
                {#if hourly && doseList.length}
                  <select class="input clock" bind:value={form.nextTime} aria-label={t('remForm.nextDose')}>
                    {#each doseList as x (x)}<option value={x}>{x}</option>{/each}
                  </select>
                {:else if hourly}
                  <input class="input clock" type="time" bind:value={form.nextTime} aria-label={t('remForm.nextDose')} />
                {/if}
              </div>
            {:else}
              <div class="when-row">
                <span class="pad"></span>
                <span class="grow">{t('remForm.nextLabel')}: <strong>{nextSlot ? fmtSlot(nextSlot) : '—'}</strong></span>
                <button type="button" class="link" onclick={() => (changeNext = true)}>{t('remForm.change')}</button>
              </div>
            {/if}
            {#if !form.allDay}
              <div class="when-row">
                <span class="pad"></span>
                <span class="grow">{t(hourly ? 'remForm.firstDose' : 'remForm.time')}</span>
                <input class="input clock" type="time" bind:value={form.time} aria-label={t(hourly ? 'remForm.firstDose' : 'remForm.time')} aria-invalid={submitted && !!errors.time} />
              </div>
            {/if}
          {:else}
            <div class="when-row">
              <span class="pad"></span>
              <input class="input grow" type="date" bind:value={form.startDate} aria-label={t('remForm.date')} aria-invalid={submitted && !!errors.date} />
              {#if !form.allDay}
                <input class="input clock" type="time" bind:value={form.time} aria-label={t(hourly ? 'remForm.firstDose' : 'remForm.time')} aria-invalid={submitted && !!errors.time} />
              {/if}
            </div>
          {/if}
          <RecurrencePicker
            bind:recurrence={form.recurrence}
            bind:endDate={form.endDate}
            bind:endCount={form.endCount}
            {refDate}
            time={startTime}
            sub={hourly && form.recurrence && startTime && form.recurrence.every < 24 ? t('remForm.doseTimes', { times: doseText(form.recurrence.every, startTime, t, locale()) }) : ''}
            onhours={() => form && (form.allDay = false)}
          />
        </div>
        {#if submitted && errors.date}<p class="msg-error">{t(errors.date)}</p>{/if}
        {#if submitted && errors.time}<p class="msg-error">{t(errors.time)}</p>{/if}
        {#if errors.end}<p class="msg-error">{t(errors.end)}</p>{/if}
        {#if !started && nextSlot && nextSlot !== form.startDate}
          <p class="note">{t(hourly ? 'remForm.firstDoseOn' : 'remForm.firstDate', { date: fmtSlot(nextSlot) })}</p>
        {:else if started && changeNext && nextSlot && nextSlot !== slotKey(form.nextDate, hourly ? form.nextTime : null)}
          <p class="note">{t(hourly ? 'remForm.firstDoseOn' : 'remForm.firstDate', { date: fmtSlot(nextSlot) })}</p>
        {/if}
      </div>

      {#if form.recurrence}
        <div class="field">
          <span id="late-label">{t('late.title')}</span>
          <div class="late card" role="radiogroup" aria-labelledby="late-label">
            {#each ['skip', 'shift'] as const as v (v)}
              <button type="button" role="radio" aria-checked={form.onLate === v} onclick={() => form && ((form.onLate = v), (form.onLateChosen = true))}>
                <span class="dot"></span>{t(`late.${v}`)}
              </button>
            {/each}
          </div>
        </div>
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
          {#each history as h (h.completionIds[0])}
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
                  <span class="delay" class:late={h.delayDays > 0}>{h.delayDays === 0 && keepsDates(card) ? t('done.dateDone') : delayText(h.delayDays, t)}</span>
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
  .when {
    padding: 0;
    overflow: hidden;
  }
  .when-row {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 56px;
    padding: 6px 14px;
  }
  .when-row + .when-row {
    border-top: 1px solid var(--border);
  }
  .when-row > :global(svg) {
    color: var(--muted);
    flex: none;
  }
  .when-row.muted {
    color: var(--muted);
  }
  .pad {
    width: 22px;
    flex: none;
  }
  .grow {
    flex: 1;
    min-width: 0;
  }
  .when .input {
    min-height: 44px;
  }
  .clock {
    flex: 0 0 116px;
  }
  .switch {
    position: relative;
    width: 48px;
    height: 28px;
    flex: none;
    border: 0;
    border-radius: 999px;
    background: var(--border-strong, var(--muted));
    padding: 0;
  }
  .switch::after {
    content: '';
    position: absolute;
    top: 3px;
    left: 3px;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    background: var(--surface);
    transition: left 0.15s;
  }
  .switch[aria-checked='true'] {
    background: var(--accent);
  }
  .switch[aria-checked='true']::after {
    left: 23px;
  }
  .switch:disabled {
    opacity: 0.5;
  }
  .late {
    padding: 0;
    overflow: hidden;
  }
  .late [role='radio'] {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    min-height: 52px;
    padding: 0 14px;
    border: 0;
    background: none;
    color: var(--ink);
    font: inherit;
    text-align: left;
  }
  .late [role='radio'] + [role='radio'] {
    border-top: 1px solid var(--border);
  }
  .late .dot {
    width: 22px;
    height: 22px;
    flex: none;
    box-sizing: border-box;
    border: 2px solid var(--muted);
    border-radius: 50%;
  }
  .late [aria-checked='true'] {
    font-weight: 700;
  }
  .late [aria-checked='true'] .dot {
    border-color: var(--accent);
    background: radial-gradient(var(--accent) 0 5px, transparent 6px);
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
