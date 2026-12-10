<script lang="ts">
  import ConfirmDialog from '../lib/components/ConfirmDialog.svelte';
  import Icon from '../lib/components/Icon.svelte';
  import PetToggles from '../lib/components/PetToggles.svelte';
  import { completionsQuery, deleteReminderCard, petsQuery, remindersQuery, saveReminder, undoCompletions } from '../lib/data';
  import { formatDate } from '../lib/format';
  import { locale, t } from '../lib/i18n/index.svelte';
  import type { MessageKey } from '../lib/i18n/es';
  import { contextPet } from '../lib/petContext.svelte';
  import { googleCalendarUrl } from '../lib/gcal';
  import { delayText, petNames, repeatText, typeLabel } from '../lib/reminderText';
  import { back, href } from '../lib/router.svelte';
  import {
    completionHistory,
    REMINDER_TYPES,
    reminderCards,
    today,
    type CompletionEntry,
    type ReminderType,
  } from '../lib/schema';

  /** `null` creates a reminder; otherwise any record id of the card being edited. */
  let { reminderId }: { reminderId: string | null } = $props();

  const reminders = remindersQuery();
  const completions = completionsQuery();
  const pets = petsQuery();
  const petMap = $derived(new Map(($pets ?? []).map((p) => [p.id, p])));
  const loaded = $derived(!!$reminders && !!$pets);
  const card = $derived(
    reminderId && loaded ? reminderCards($reminders!, $pets!.map((p) => p.id)).find((c) => c.records.some((r) => r.id === reminderId)) : undefined,
  );
  const group = $derived(card ? ($reminders ?? []).filter((r) => (r.groupId ?? r.id) === card.groupKey) : []);
  const elsewhere = $derived(group.filter((r) => r.active && !card!.petIds.includes(r.petId) && petMap.has(r.petId)).map((r) => r.petId));
  const history = $derived(card ? completionHistory(group, $completions ?? []) : []);
  const customTypes = $derived([...new Set(($reminders ?? []).filter((r) => r.type === 'other' && r.customType).map((r) => r.customType))]);
  const UNITS = ['days', 'weeks', 'months', 'years'] as const;

  type Form = {
    name: string;
    type: ReminderType;
    customType: string;
    notes: string;
    nextDate: string;
    repeats: boolean;
    every: string;
    unit: (typeof UNITS)[number];
    petIds: string[];
  };
  let form = $state<Form | null>(null);
  let fromFilter = $state<string | null>(null);

  // Fill once: from the card when editing; when creating, with the filtered pet already chosen.
  $effect(() => {
    if (form || !loaded) return;
    if (reminderId === null) {
      const ctx = contextPet();
      const pre = ctx && petMap.has(ctx) ? ctx : null;
      fromFilter = pre;
      form = { name: '', type: 'vaccine', customType: '', notes: '', nextDate: today(), repeats: true, every: '1', unit: 'years', petIds: pre ? [pre] : [] };
    } else if (card) {
      form = {
        name: card.name,
        type: card.type,
        customType: card.customType,
        notes: card.notes,
        nextDate: card.nextDate,
        repeats: !!card.repeat,
        every: String(card.repeat?.every ?? 1),
        unit: card.repeat?.unit ?? 'years',
        petIds: [...card.petIds],
      };
    }
  });

  let submitted = $state(false);
  let saving = $state(false);
  let saveError = $state(false);
  const everyN = $derived(form ? Number(form.every) : NaN);
  const errors = $derived.by(() => {
    if (!form) return {};
    return {
      name: !form.name.trim() ? 'remForm.nameRequired' : null,
      customType: form.type === 'other' && !form.customType.trim() ? 'remForm.customTypeRequired' : null,
      pets: !form.petIds.length ? 'remForm.petsRequired' : null,
      date: !/^\d{4}-\d{2}-\d{2}$/.test(form.nextDate) ? 'remForm.dateRequired' : null,
      every: form.repeats && !(Number.isInteger(everyN) && everyN >= 1 && everyN <= 999) ? 'remForm.everyInvalid' : null,
    } as Record<string, MessageKey | null>;
  });
  const valid = $derived(Object.values(errors).every((e) => !e));

  async function onSave(e: SubmitEvent) {
    e.preventDefault();
    submitted = true;
    if (!form || !valid) return;
    saving = true;
    saveError = false;
    try {
      const f = $state.snapshot(form);
      await saveReminder(
        { name: f.name, type: f.type, customType: f.customType, notes: f.notes, nextDate: f.nextDate, repeat: f.repeats ? { every: everyN, unit: f.unit } : null },
        f.petIds,
        card ?? null,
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
  // Google Calendar copy of the saved series (one at a time), on its next date.
  const gcal = $derived(
    card
      ? googleCalendarUrl({
          title: `${card.name} · ${petNames(card.petIds, petMap, locale())}`,
          date: card.nextDate,
          details: [`${typeLabel(card, t)} · ${repeatText(card.repeat, t)}`, card.notes].filter(Boolean).join('\n'),
          repeat: card.repeat,
        })
      : null,
  );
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
          {#each REMINDER_TYPES as ty (ty)}
            <button type="button" aria-pressed={form.type === ty} onclick={() => form && (form.type = ty)}>{t(`remType.${ty}` as MessageKey)}</button>
          {/each}
        </div>
      </div>
      {#if form.type === 'other'}
        <label class="field">
          <span>{t('remForm.customType')}</span>
          <input class="input" bind:value={form.customType} maxlength="40" autocomplete="off" aria-invalid={submitted && !!errors.customType} />
          {#if submitted && errors.customType}<p class="msg-error">{t(errors.customType)}</p>{/if}
        </label>
        {#if customTypes.length}
          <div class="chips suggest">
            {#each customTypes as c (c)}
              <button type="button" aria-pressed={form.customType.trim() === c} onclick={() => form && (form.customType = c)}>{c}</button>
            {/each}
          </div>
        {/if}
      {/if}

      <div class="field">
        <span>{t('remForm.pets')}</span>
        {#if fromFilter && petMap.get(fromFilter)}
          <p class="note from"><Icon name="funnel" size={14} />{t('remForm.fromFilter', { name: petMap.get(fromFilter)!.name })}</p>
        {/if}
        <PetToggles pets={$pets ?? []} bind:selected={form.petIds} label={t('remForm.pets')} />
        {#if submitted && errors.pets}<p class="msg-error">{t(errors.pets)}</p>{/if}
        {#if elsewhere.length}<p class="note">{t(elsewhere.length === 1 ? 'remForm.otherDates1' : 'remForm.otherDates', { names: petNames(elsewhere, petMap, locale()) })}</p>{/if}
      </div>

      <label class="field">
        <span>{t('remForm.nextDate')}</span>
        <input class="input" type="date" bind:value={form.nextDate} aria-invalid={submitted && !!errors.date} />
        {#if submitted && errors.date}<p class="msg-error">{t(errors.date)}</p>{/if}
      </label>

      <div class="field">
        <span id="rep-label">{t('remForm.repetition')}</span>
        <div class="seg" role="group" aria-labelledby="rep-label">
          <button type="button" aria-pressed={form.repeats} onclick={() => form && (form.repeats = true)}>{t('remForm.repeats')}</button>
          <button type="button" aria-pressed={!form.repeats} onclick={() => form && (form.repeats = false)}>{t('remForm.once')}</button>
        </div>
      </div>
      {#if form.repeats}
        <div class="grid2">
          <label class="field">
            <span>{t('remForm.every')}</span>
            <input class="input" bind:value={form.every} inputmode="numeric" maxlength="3" aria-invalid={submitted && !!errors.every} />
          </label>
          <label class="field">
            <span>{t('remForm.unit')}</span>
            <select class="input" bind:value={form.unit}>
              {#each UNITS as u (u)}<option value={u}>{t(`unit.${u}` as MessageKey)}</option>{/each}
            </select>
          </label>
        </div>
        {#if submitted && errors.every}<p class="msg-error every">{t(errors.every)}</p>{/if}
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

    {#if card}
      {#if gcal}
        <a class="btn gcal" href={gcal} target="_blank" rel="noopener"><Icon name="calendar" size={20} />{t('remForm.gcal')}</a>
        <p class="note">{t('remForm.gcalNote')}</p>
      {/if}

      {#if history.length}
        <h2 class="section">{t('remForm.history')}</h2>
        <ul class="list history">
          {#each history as h (h.date + h.scheduledDate + h.skipped)}
            <li class="row">
              <span>
                <span class="label">{fmt(h.skipped ? h.scheduledDate : h.date)}</span>
                <span class="sub">{petNames(h.petIds, petMap, locale())}</span>
              </span>
              <span class="right">
                {#if h.skipped}
                  <span class="delay skipped">{t('remForm.skipped')}</span>
                {:else}
                  <span class="delay" class:late={h.delayDays > 0}>{delayText(h.delayDays, t)}</span>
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
  .suggest {
    margin: -6px 0 14px;
  }
  .from {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 0 0 8px;
  }
  .every {
    margin: -8px 0 12px;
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
    margin-top: 20px;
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
  .delete {
    margin-top: 20px;
  }
</style>
