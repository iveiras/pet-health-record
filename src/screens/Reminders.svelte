<script lang="ts">
  import FilterChip from '../lib/components/FilterChip.svelte';
  import Icon from '../lib/components/Icon.svelte';
  import ReminderCalendar from '../lib/components/ReminderCalendar.svelte';
  import ReminderItem from '../lib/components/ReminderItem.svelte';
  import { petsQuery, reminderTypeNamesQuery, remindersQuery } from '../lib/data';
  import { locale, t } from '../lib/i18n/index.svelte';
  import type { MessageKey } from '../lib/i18n/es';
  import { contextPet } from '../lib/petContext.svelte';
  import { typeLabel } from '../lib/reminderText';
  import { href, replaceTo } from '../lib/router.svelte';
  import { clock } from '../lib/clock';
  import { dueInfo, dueTime, reminderCards, reminderTypeKey, type ReminderCard } from '../lib/schema';

  let { view }: { view: 'list' | 'calendar' } = $props();

  const reminders = remindersQuery();
  const pets = petsQuery();
  const typeNames = reminderTypeNamesQuery();
  const petMap = $derived(new Map(($pets ?? []).map((p) => [p.id, p])));
  const all = $derived(reminderCards($reminders ?? [], ($pets ?? []).map((p) => p.id)));

  // Filters: the pet from the centre button, and a type chip (only the types in use).
  let typeKey = $state<string | null>(null);
  const types = $derived.by(() => {
    const seen = new Map<string, string>();
    for (const c of all) seen.set(reminderTypeKey(c), typeLabel(c, t, $typeNames ?? new Map()));
    return [...seen].sort((a, b) => a[1].localeCompare(b[1], locale()));
  });
  $effect(() => {
    if (typeKey && !types.some(([k]) => k === typeKey)) typeKey = null;
  });
  const shown = $derived(
    all.filter((c) => (!contextPet() || c.petIds.includes(contextPet()!)) && (!typeKey || reminderTypeKey(c) === typeKey)),
  );
  const sections = $derived.by(() => {
    const s = { overdue: [] as ReminderCard[], week: [] as ReminderCard[], later: [] as ReminderCard[] };
    for (const c of shown) s[dueInfo(c.nextDate, dueTime(c), $clock).bucket].push(c);
    return [
      { key: 'overdue', title: 'rem.overdue', cards: s.overdue },
      { key: 'week', title: 'rem.thisWeek', cards: s.week },
      { key: 'later', title: 'rem.later', cards: s.later },
    ] as { key: string; title: MessageKey; cards: ReminderCard[] }[];
  });

</script>

<main class="page">
  <h1>{t('nav.reminders')}</h1>

  <FilterChip />

  <div class="seg" role="group" aria-label={t('rem.views')}>
    <button type="button" aria-pressed={view === 'list'} onclick={() => replaceTo(href.reminders)}>{t('rem.viewList')}</button>
    <button type="button" aria-pressed={view === 'calendar'} onclick={() => replaceTo(href.remindersCalendar)}>{t('rem.viewCalendar')}</button>
  </div>

  {#if types.length > 1}
    <div class="chips" role="group" aria-label={t('rem.typeFilter')}>
      <button type="button" aria-pressed={typeKey === null} onclick={() => (typeKey = null)}>{t('rem.allTypes')}</button>
      {#each types as [k, name] (k)}
        <button type="button" aria-pressed={typeKey === k} onclick={() => (typeKey = typeKey === k ? null : k)}>{name}</button>
      {/each}
    </div>
  {/if}

  {#if view === 'calendar'}
    <ReminderCalendar cards={shown} pets={petMap} />
  {:else if $reminders && $pets}
    {#if !shown.length}
      <p class="muted empty">{all.length ? t('rem.emptyFiltered') : t('rem.empty')}</p>
    {/if}
    {#each sections as s (s.key)}
      {#if s.cards.length}
        <h2 class="section">{t(s.title)}</h2>
        {#each s.cards as c (c.key)}
          <ReminderItem card={c} pets={petMap} />
        {/each}
      {/if}
    {/each}
  {/if}

  <a class="fab" href={href.reminderNew}><Icon name="plus" size={20} />{t('rem.new')}</a>
</main>

<style>
  .seg {
    margin-bottom: 10px;
  }
  .chips {
    display: flex;
    gap: 6px;
    overflow-x: auto;
    padding-bottom: 4px;
    margin-bottom: 4px;
    scrollbar-width: none;
  }
  .chips button {
    flex: none;
    min-height: 40px;
    padding: 0 12px;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-size: 14px;
    white-space: nowrap;
  }
  .chips button[aria-pressed='true'] {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--on-accent);
    font-weight: 600;
  }
  .empty {
    margin-top: 16px;
  }
  .fab {
    position: fixed;
    right: 16px;
    bottom: calc(var(--nav-h) + env(safe-area-inset-bottom) + 16px);
    z-index: 15;
    display: flex;
    align-items: center;
    gap: 6px;
    min-height: 52px;
    padding: 0 20px;
    border-radius: 26px;
    background: var(--accent);
    color: var(--on-accent);
    font-weight: 700;
    text-decoration: none;
    box-shadow: 0 4px 12px rgb(0 0 0 / 0.2);
  }
  .page {
    padding-bottom: calc(var(--nav-h) + 100px);
  }
</style>
