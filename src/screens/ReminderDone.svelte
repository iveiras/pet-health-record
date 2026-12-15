<script lang="ts">
  import { untrack } from 'svelte';
  import Icon from '../lib/components/Icon.svelte';
  import PetAvatar from '../lib/components/PetAvatar.svelte';
  import PetTag from '../lib/components/PetTag.svelte';
  import {
    completeFixedReminders,
    completeReminders,
    completionCountsQuery,
    petsQuery,
    photosQuery,
    photoSrc,
    reminderTypeNamesQuery,
    remindersQuery,
    skipReminders,
  } from '../lib/data';
  import { formatDate } from '../lib/format';
  import { locale, t } from '../lib/i18n/index.svelte';
  import { contextPet } from '../lib/petContext.svelte';
  import { delayText, reminderSummary } from '../lib/reminderText';
  import { back, href } from '../lib/router.svelte';
  import {
    cardRemaining,
    daysBetween,
    isHourly,
    keepsDates,
    nextSlotAfter,
    nowSlot,
    pendingSlots,
    reminderCards,
    slotKey,
    slotOf,
    slotParts,
    today,
    type ReminderCard,
  } from '../lib/schema';

  // startSkip: opened from the list's "Skip", so it starts in skip mode.
  let { reminderId, startSkip = false }: { reminderId: string; startSkip?: boolean } = $props();

  const reminders = remindersQuery();
  const pets = petsQuery();
  const photos = photosQuery();
  const typeNames = reminderTypeNamesQuery();
  const doneCounts = completionCountsQuery();
  const petMap = $derived(new Map(($pets ?? []).map((p) => [p.id, p])));
  const loaded = $derived(!!$reminders && !!$pets && !!$doneCounts);

  // The card is fixed when the screen opens, so it does not change under the user's fingers.
  let card = $state.raw<ReminderCard | null>(null);
  let picked = $state<string[]>([]);
  let fromFilter = $state<string | null>(null);
  let date = $state(today());
  // Hourly series that shift are counted from the time of the dose: asked, now by default.
  let time = $state(slotParts(nowSlot())[1] ?? '00:00');
  let note = $state('');
  // Done, or skip this one: a series keeps its rhythm, a one-off reminder ends.
  let skip = $state(untrack(() => startSkip));
  // Fixed dates (or doses): the pending ones, all ticked to begin with.
  let dates = $state<string[]>([]);
  let ticked = $state<string[]>([]);
  $effect(() => {
    if (card || !loaded) return;
    const c = reminderCards($reminders!, $pets!.map((p) => p.id)).find((x) => x.records.some((r) => r.id === reminderId));
    if (!c) return;
    card = c;
    // With the list filtered by a pet, only that pet comes ticked; otherwise all of them.
    const ctx = contextPet();
    fromFilter = ctx && c.petIds.includes(ctx) && c.petIds.length > 1 ? ctx : null;
    picked = fromFilter ? [fromFilter] : [...c.petIds];
    dates = keepsDates(c) ? pendingSlots(c, nowSlot(), cardRemaining(c, $doneCounts!)) : [];
    ticked = [...dates];
  });
  const fixed = $derived(!!card && keepsDates(card));
  const doses = $derived(!!card && isHourly(card));
  // Times left (series that end after N times): when this is the last, the series ends.
  const left = $derived(card ? cardRemaining(card, $doneCounts ?? new Map()) : Infinity);

  const toggle = (id: string) => (picked = picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]);
  const fmt = (d: string) => formatDate(d, locale());
  /** A date, or a date and time for doses: "12 dic 2026 · 20:00". */
  const fmtSlot = (s: string, opts?: Intl.DateTimeFormatOptions) => {
    const [d, time] = slotParts(s);
    return formatDate(d, locale(), opts) + (time ? ` · ${time}` : '');
  };
  const timeOk = $derived(!doses || /^([01]\d|2[0-3]):[0-5]\d$/.test(time));
  const dateOk = $derived(/^\d{4}-\d{2}-\d{2}$/.test(date) && date <= today() && timeOk);
  const actual = $derived(slotKey(date, doses ? time : null));
  const delay = $derived(card && dateOk ? daysBetween(card.nextDate, date) : 0);
  const next = $derived(card && dateOk && left > 1 ? nextSlotAfter(card, slotOf(card), actual) : null);
  const planned = $derived(card && left > 1 ? nextSlotAfter(card, slotOf(card), null) : null);
  // Fixed dates: unticked dates before the last ticked one end up skipped; later ones stay pending.
  const lastTicked = $derived([...ticked].sort().at(-1) ?? null);
  const fixedNext = $derived(card && lastTicked && left > dates.filter((d) => d <= lastTicked).length ? nextSlotAfter(card, lastTicked, null) : null);
  const counts = $derived.by(() => {
    const upTo = lastTicked ? dates.filter((d) => d <= lastTicked).length : 0;
    const done = skip ? 0 : ticked.length;
    return { done, skipped: upTo - done };
  });
  const confirmFixed = $derived(
    t('done.confirmList', {
      list: new Intl.ListFormat(locale(), { type: 'conjunction' }).format(
        [
          counts.done ? (counts.done === 1 ? t('done.nDone1') : t('done.nDone', { n: counts.done })) : '',
          counts.skipped ? (counts.skipped === 1 ? t('done.nSkipped1') : t('done.nSkipped', { n: counts.skipped })) : '',
        ].filter(Boolean),
      ),
    }),
  );
  const dateStatus = (d: string) =>
    ticked.includes(d)
      ? t(skip ? 'done.dateSkipped' : 'done.dateDone')
      : lastTicked && d < lastTicked
        ? t('done.willSkip')
        : t('done.stillPendingDate');
  const tick = (d: string) => (ticked = ticked.includes(d) ? ticked.filter((x) => x !== d) : [...ticked, d]);
  const ready = $derived(!!picked.length && (fixed ? !!ticked.length : skip || dateOk));

  let submitted = $state(false);
  let saving = $state(false);
  let saveError = $state(false);
  async function onConfirm(e: SubmitEvent) {
    e.preventDefault();
    submitted = true;
    if (!card || !ready) return;
    saving = true;
    saveError = false;
    try {
      if (fixed) await completeFixedReminders(card, picked, ticked, skip, note);
      else if (skip) await skipReminders(card, picked, note);
      else await completeReminders(card, picked, actual, note);
      back(href.reminders);
    } catch {
      saveError = true;
    } finally {
      saving = false;
    }
  }
</script>

<main class="page">
  <button type="button" class="back" onclick={() => back(href.reminders)}><Icon name="back" size={20} />{t('common.cancel')}</button>

  {#if loaded && !card}
    <p class="muted">{t('remForm.notFound')}</p>
  {:else if card}
    <h1>{t(skip ? 'done.modeSkip' : 'rem.markDone')}</h1>
    <div class="card summary">
      <h2>{card.name}</h2>
      <div class="sub">{reminderSummary(card, t, locale(), $typeNames ?? new Map())}</div>
      <div class="tags">
        {#each card.petIds as id (id)}
          {@const p = petMap.get(id)}
          {#if p}<PetTag pet={p} />{/if}
        {/each}
      </div>
    </div>

    <form onsubmit={onConfirm} novalidate>
      <div class="seg mode" role="group" aria-label={t('done.mode')}>
        <button type="button" aria-pressed={!skip} onclick={() => (skip = false)}>{t('done.modeDone')}</button>
        <button type="button" aria-pressed={skip} onclick={() => (skip = true)}>{t('done.modeSkip')}</button>
      </div>
      {#if card.petIds.length > 1}
        <h2 class="section">{t('done.pets')}</h2>
        {#if fromFilter && petMap.get(fromFilter)}
          <p class="note from"><Icon name="funnel" size={14} />{t('done.fromFilter', { name: petMap.get(fromFilter)!.name })}</p>
        {/if}
        <div class="list checks">
          {#each card.petIds as id (id)}
            {@const p = petMap.get(id)}
            {#if p}
              <label class="check">
                <input type="checkbox" checked={picked.includes(id)} onchange={() => toggle(id)} />
                <PetAvatar pet={p} photo={photoSrc($photos?.get(id))} size={36} />
                <span>
                  <span class="name">{p.name}</span>
                  {#if !fixed}
                    <span class="sub">{picked.includes(id) ? t('done.scheduled', { date: fmt(card.nextDate) }) : t('done.stillPending', { date: fmt(card.nextDate) })}</span>
                  {/if}
                </span>
              </label>
            {/if}
          {/each}
        </div>
        {#if submitted && !picked.length}<p class="msg-error">{t('done.petsRequired')}</p>{/if}
      {/if}

      {#if fixed}
        <h2 class="section">{t(doses ? 'done.pendingDoses' : 'done.pendingDates')}</h2>
        <div class="list checks">
          {#each dates as d (d)}
            <label class="check">
              <input type="checkbox" checked={ticked.includes(d)} onchange={() => tick(d)} />
              <span>
                <span class="name">{fmtSlot(d, { weekday: 'long', day: 'numeric', month: 'short' })}</span>
                <span class="sub">{dateStatus(d)}</span>
              </span>
            </label>
          {/each}
        </div>
        {#if !ticked.length}
          <p class="msg-error">{t(doses ? 'done.dosesRequired' : 'done.datesRequired')}</p>
        {:else}
          <div class="card shift date" role="status">
            {#if doses}
              {fixedNext ? t('done.fixedNextDose', { date: fmtSlot(fixedNext) }) : t('done.seriesEndsDose')}
            {:else}
              {fixedNext ? t('done.fixedNext', { date: fmt(fixedNext) }) : t('done.seriesEnds')}
            {/if}
          </div>
        {/if}
      {:else if skip}
        <div class="card shift date" role="status">
          {#if planned}
            {t('done.skipNext', { date: fmtSlot(slotOf(card)), next: fmtSlot(planned) })}
          {:else}
            {t(card.recurrence ? 'done.skipEnds' : 'done.skipOnce', { date: fmtSlot(slotOf(card)) })}
          {/if}
        </div>
      {:else}
      <div class:grid2={doses}>
        <label class="field date">
          <span>{t('done.date')}</span>
          <input class="input" type="date" max={today()} bind:value={date} aria-invalid={!dateOk} />
        </label>
        {#if doses}
          <label class="field">
            <span>{t('done.time')}</span>
            <input class="input" type="time" bind:value={time} aria-invalid={!timeOk} />
          </label>
        {/if}
      </div>
      {#if !dateOk}<p class="msg-error">{t(timeOk ? 'done.dateFuture' : 'remForm.timeRequired')}</p>{/if}

      {#if dateOk}
        <div class="card shift" role="status">
          <div class="delay" class:late={delay > 0}>{delayText(delay, t)}</div>
          {#if next}
            <div>{next !== planned && planned ? t('done.nextShifted', { date: fmtSlot(next), planned: fmtSlot(planned) }) : t('done.next', { date: fmtSlot(next) })}</div>
          {:else}
            <div>{card.recurrence ? t('done.seriesEnds') : t('done.onceEnds')}</div>
          {/if}
        </div>
      {/if}
      {/if}

      <label class="field">
        <span>{t('done.note')}</span>
        <input class="input" bind:value={note} placeholder={t('done.notePh')} maxlength="200" autocomplete="off" />
      </label>

      <div class="form-actions">
        <button type="submit" class="btn primary" disabled={saving || !ready}>
          {#if fixed}
            {confirmFixed}
          {:else if skip}
            {picked.length === 1 ? t('done.skipConfirm1') : t('done.skipConfirmN', { n: picked.length })}
          {:else}
            {picked.length === 1 ? t('done.confirm1') : t('done.confirmN', { n: picked.length })}
          {/if}
        </button>
      </div>
      {#if saveError}<p class="msg-error" role="alert">{t('common.saveFailed')}</p>{/if}
    </form>
  {/if}
</main>

<style>
  .summary {
    padding: 12px;
  }
  .summary h2 {
    margin: 0;
    font-size: 17px;
  }
  .sub {
    display: block;
    font-size: 13px;
    color: var(--muted);
    margin: 2px 0 6px;
  }
  .tags {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .from {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 0 0 8px;
  }
  .checks {
    padding: 0;
  }
  .check {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 60px;
    padding: 6px 14px;
  }
  .check + .check {
    border-top: 1px solid var(--border);
  }
  .check input {
    width: 22px;
    height: 22px;
    margin: 0;
    flex: none;
    accent-color: var(--accent);
  }
  .check .name {
    display: block;
    font-weight: 700;
  }
  .check .sub {
    margin: 0;
  }
  .date {
    margin-top: 16px;
  }
  .mode {
    margin: 16px 0 0;
  }
  .shift {
    padding: 12px;
    margin-bottom: 14px;
    font-size: 14px;
  }
  .delay {
    font-weight: 700;
    color: var(--accent);
  }
  .delay.late {
    color: var(--danger);
  }
</style>
