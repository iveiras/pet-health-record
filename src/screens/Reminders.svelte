<script lang="ts">
  import FilterChip from '../lib/components/FilterChip.svelte';
  import Icon from '../lib/components/Icon.svelte';
  import ReminderCalendar from '../lib/components/ReminderCalendar.svelte';
  import ReminderItem from '../lib/components/ReminderItem.svelte';
  import { petsQuery, reminderTypeNamesQuery, remindersQuery } from '../lib/data';
  import { locale, t } from '../lib/i18n/index.svelte';
  import type { MessageKey } from '../lib/i18n/es';
  import { contextPet, setContextPet } from '../lib/petContext.svelte';
  import { typeLabel } from '../lib/reminderText';
  import { href, replaceTo } from '../lib/router.svelte';
  import { clock } from '../lib/clock';
  import { dueInfo, dueTime, reminderCards, reminderTypeKey, type ReminderCard } from '../lib/schema';
  import { keep, recall } from '../lib/viewMemory';

  let { view }: { view: 'list' | 'calendar' } = $props();

  const reminders = remindersQuery();
  const pets = petsQuery();
  const typeNames = reminderTypeNamesQuery();
  const petMap = $derived(new Map(($pets ?? []).map((p) => [p.id, p])));
  const all = $derived(reminderCards($reminders ?? [], ($pets ?? []).map((p) => p.id)));

  // Filters: the pet from the centre button, and a type chip (only the types in use).
  let typeKey = $state<string | null>(recall<string | null>('type', null));
  keep('type', () => typeKey);
  // Going back finds the list filtered as it was, whatever pet was visited in between.
  setContextPet(recall('pet', contextPet()));
  keep('pet', contextPet);
  const types = $derived.by(() => {
    const seen = new Map<string, string>();
    for (const c of all) seen.set(reminderTypeKey(c), typeLabel(c, t, $typeNames ?? new Map()));
    return [...seen].sort((a, b) => a[1].localeCompare(b[1], locale()));
  });
  $effect(() => {
    if ($reminders && $pets && typeKey && !types.some(([k]) => k === typeKey)) typeKey = null;
  });
  const shown = $derived(
    all.filter((c) => (!contextPet() || c.petIds.includes(contextPet()!)) && (!typeKey || reminderTypeKey(c) === typeKey)),
  );
  const sections = $derived.by(() => {
    const s = { overdue: [] as ReminderCard[], today: [] as ReminderCard[], week: [] as ReminderCard[], later: [] as ReminderCard[] };
    for (const c of shown) s[dueInfo(c.nextDate, dueTime(c), $clock).bucket].push(c);
    return [
      { key: 'overdue', title: 'rem.overdue', hint: 'rem.overdueHint', cards: s.overdue },
      { key: 'today', title: 'rem.today', cards: s.today },
      { key: 'week', title: 'rem.thisWeek', cards: s.week },
      { key: 'later', title: 'rem.later', cards: s.later },
    ] as { key: string; title: MessageKey; hint?: MessageKey; cards: ReminderCard[] }[];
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
    <div class="filter-chips" role="group" aria-label={t('rem.typeFilter')}>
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
        {#if s.hint}<p class="note hint">{t(s.hint)}</p>{/if}
        {#each s.cards as c (c.key)}
          <ReminderItem card={c} pets={petMap} />
        {/each}
      {/if}
    {/each}
  {/if}

  <a class="fab" href={href.reminderNew}><Icon name="plus" size={20} />{t('rem.new')}</a>
</main>

<style>
  .hint {
    margin: -4px 0 8px;
  }
  .seg {
    margin-bottom: 10px;
  }
  .empty {
    margin-top: 16px;
  }
  .page {
    padding-bottom: calc(var(--nav-h) + 100px);
  }
</style>
