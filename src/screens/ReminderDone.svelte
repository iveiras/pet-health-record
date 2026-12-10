<script lang="ts">
  import Icon from '../lib/components/Icon.svelte';
  import PetAvatar from '../lib/components/PetAvatar.svelte';
  import PetTag from '../lib/components/PetTag.svelte';
  import { completeReminders, petsQuery, photosQuery, photoSrc, remindersQuery, skipReminders } from '../lib/data';
  import { formatDate } from '../lib/format';
  import { locale, t } from '../lib/i18n/index.svelte';
  import { contextPet } from '../lib/petContext.svelte';
  import { delayText, repeatText, typeLabel } from '../lib/reminderText';
  import { back, href } from '../lib/router.svelte';
  import { addInterval, daysBetween, reminderCards, today, type ReminderCard } from '../lib/schema';

  let { reminderId }: { reminderId: string } = $props();

  const reminders = remindersQuery();
  const pets = petsQuery();
  const photos = photosQuery();
  const petMap = $derived(new Map(($pets ?? []).map((p) => [p.id, p])));
  const loaded = $derived(!!$reminders && !!$pets);

  // The card is fixed when the screen opens, so it does not change under the user's fingers.
  let card = $state.raw<ReminderCard | null>(null);
  let picked = $state<string[]>([]);
  let fromFilter = $state<string | null>(null);
  let date = $state(today());
  let note = $state('');
  // Done, or skip this repetition (repeating reminders only): the series then keeps its rhythm.
  let skip = $state(false);
  $effect(() => {
    if (card || !loaded) return;
    const c = reminderCards($reminders!, $pets!.map((p) => p.id)).find((x) => x.records.some((r) => r.id === reminderId));
    if (!c) return;
    card = c;
    // With the list filtered by a pet, only that pet comes ticked; otherwise all of them.
    const ctx = contextPet();
    fromFilter = ctx && c.petIds.includes(ctx) && c.petIds.length > 1 ? ctx : null;
    picked = fromFilter ? [fromFilter] : [...c.petIds];
  });

  const toggle = (id: string) => (picked = picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]);
  const fmt = (d: string) => formatDate(d, locale());
  const dateOk = $derived(/^\d{4}-\d{2}-\d{2}$/.test(date) && date <= today());
  const delay = $derived(card && dateOk ? daysBetween(card.nextDate, date) : 0);
  const next = $derived(card?.repeat && dateOk ? addInterval(date, card.repeat.every, card.repeat.unit) : null);
  const planned = $derived(card?.repeat ? addInterval(card.nextDate, card.repeat.every, card.repeat.unit) : null);
  const ready = $derived(!!picked.length && (skip || dateOk));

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
      if (skip) await skipReminders(card, picked, note);
      else await completeReminders(card, picked, date, note);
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
      <div class="sub">{typeLabel(card, t)} · {repeatText(card.repeat, t)}</div>
      <div class="tags">
        {#each card.petIds as id (id)}
          {@const p = petMap.get(id)}
          {#if p}<PetTag pet={p} />{/if}
        {/each}
      </div>
    </div>

    <form onsubmit={onConfirm} novalidate>
      {#if card.repeat}
        <div class="seg mode" role="group" aria-label={t('done.mode')}>
          <button type="button" aria-pressed={!skip} onclick={() => (skip = false)}>{t('done.modeDone')}</button>
          <button type="button" aria-pressed={skip} onclick={() => (skip = true)}>{t('done.modeSkip')}</button>
        </div>
      {/if}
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
                  <span class="sub">{picked.includes(id) ? t('done.scheduled', { date: fmt(card.nextDate) }) : t('done.stillPending', { date: fmt(card.nextDate) })}</span>
                </span>
              </label>
            {/if}
          {/each}
        </div>
        {#if submitted && !picked.length}<p class="msg-error">{t('done.petsRequired')}</p>{/if}
      {/if}

      {#if skip && planned}
        <div class="card shift date" role="status">{t('done.skipNext', { date: fmt(card.nextDate), next: fmt(planned) })}</div>
      {:else}
      <label class="field date">
        <span>{t('done.date')}</span>
        <input class="input" type="date" max={today()} bind:value={date} aria-invalid={!dateOk} />
        {#if !dateOk}<p class="msg-error">{t('done.dateFuture')}</p>{/if}
      </label>

      {#if dateOk}
        <div class="card shift" role="status">
          <div class="delay" class:late={delay > 0}>{delayText(delay, t)}</div>
          {#if next}
            <div>{next !== planned && planned ? t('done.nextShifted', { date: fmt(next), planned: fmt(planned) }) : t('done.next', { date: fmt(next) })}</div>
          {:else}
            <div>{t('done.onceEnds')}</div>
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
          {#if skip}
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
