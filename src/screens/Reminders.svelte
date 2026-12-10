<script lang="ts">
  import FilterChip from '../lib/components/FilterChip.svelte';
  import Icon from '../lib/components/Icon.svelte';
  import ReminderCalendar from '../lib/components/ReminderCalendar.svelte';
  import ReminderItem from '../lib/components/ReminderItem.svelte';
  import { petsQuery, remindersQuery } from '../lib/data';
  import { buildIcs } from '../lib/ics';
  import { locale, t } from '../lib/i18n/index.svelte';
  import type { MessageKey } from '../lib/i18n/es';
  import { contextPet } from '../lib/petContext.svelte';
  import { petNames, typeLabel } from '../lib/reminderText';
  import { href, replaceTo } from '../lib/router.svelte';
  import { dueInfo, reminderCards, reminderTypeKey, today, type ReminderCard } from '../lib/schema';
  import { shareOrDownload } from '../lib/share';

  let { view }: { view: 'list' | 'calendar' } = $props();

  const reminders = remindersQuery();
  const pets = petsQuery();
  const petMap = $derived(new Map(($pets ?? []).map((p) => [p.id, p])));
  const all = $derived(reminderCards($reminders ?? [], ($pets ?? []).map((p) => p.id)));

  // Filters: the pet from the centre button, and a type chip (only the types in use).
  let typeKey = $state<string | null>(null);
  const types = $derived.by(() => {
    const seen = new Map<string, string>();
    for (const c of all) seen.set(reminderTypeKey(c), typeLabel(c, t));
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
    for (const c of shown) s[dueInfo(c.nextDate).bucket].push(c);
    return [
      { key: 'overdue', title: 'rem.overdue', cards: s.overdue },
      { key: 'week', title: 'rem.thisWeek', cards: s.week },
      { key: 'later', title: 'rem.later', cards: s.later },
    ] as { key: string; title: MessageKey; cards: ReminderCard[] }[];
  });

  // Export to a calendar file: pick the reminders first.
  let menuOpen = $state(false);
  let exporting = $state(false);
  let picked = $state<string[]>([]);
  let exportMsg = $state('');
  function startExport() {
    menuOpen = false;
    exporting = true;
    picked = shown.map((c) => c.key);
    exportMsg = '';
  }
  const togglePick = (key: string) => (picked = picked.includes(key) ? picked.filter((k) => k !== key) : [...picked, key]);
  async function doExport() {
    const chosen = shown.filter((c) => picked.includes(c.key));
    const ics = buildIcs(
      chosen.map((c) => ({
        uid: c.key.replace('|', '-'),
        date: c.nextDate,
        summary: `${c.name} · ${petNames(c.petIds, petMap, locale())}`,
        description: [typeLabel(c, t), c.notes].filter(Boolean).join('\n'),
        repeat: c.repeat,
      })),
    );
    const outcome = await shareOrDownload(ics, `pet-health-record-reminders-${today()}.ics`, 'text/calendar');
    if (outcome !== 'cancelled') {
      exporting = false;
      exportMsg = t('rem.exported');
    }
  }
</script>

<main class="page" class:exporting>
  <div class="title-row">
    <h1>{t('nav.reminders')}</h1>
    <div class="menu-wrap">
      <button type="button" class="more" aria-label={t('rem.more')} aria-expanded={menuOpen} onclick={() => (menuOpen = !menuOpen)}>
        <Icon name="more" size={22} />
      </button>
      {#if menuOpen}
        <div class="menu" role="menu">
          <button type="button" role="menuitem" onclick={startExport}>{t('rem.export')}</button>
        </div>
      {/if}
    </div>
  </div>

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

  {#if exportMsg}<p class="note status-ok" role="status">{exportMsg}</p>{/if}

  {#if exporting}
    <div class="card export-head">
      <strong>{t('rem.exportTitle')}</strong>
      <p class="note">{t('rem.exportNote')}</p>
      <div class="pick-all">
        <button type="button" class="btn small" onclick={() => (picked = shown.map((c) => c.key))}>{t('rem.exportAll')}</button>
        <button type="button" class="btn small" onclick={() => (picked = [])}>{t('rem.exportNone')}</button>
      </div>
    </div>
  {/if}

  {#if view === 'calendar' && !exporting}
    <ReminderCalendar cards={shown} pets={petMap} />
  {:else if $reminders && $pets}
    {#if !shown.length}
      <p class="muted empty">{all.length ? t('rem.emptyFiltered') : t('rem.empty')}</p>
    {/if}
    {#each sections as s (s.key)}
      {#if s.cards.length}
        <h2 class="section">{t(s.title)}</h2>
        {#each s.cards as c (c.key)}
          <ReminderItem card={c} pets={petMap} selectable={exporting} selected={picked.includes(c.key)} onselect={() => togglePick(c.key)} />
        {/each}
      {/if}
    {/each}
  {/if}

  {#if exporting}
    <div class="export-bar">
      <button type="button" class="btn" onclick={() => (exporting = false)}>{t('common.cancel')}</button>
      <button type="button" class="btn primary" disabled={!picked.length} onclick={doExport}>
        {picked.length ? t('rem.exportN', { n: picked.length }) : t('rem.exportChoose')}
      </button>
    </div>
  {:else}
    <a class="fab" href={href.reminderNew}><Icon name="plus" size={20} />{t('rem.new')}</a>
  {/if}
</main>

<style>
  .title-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .menu-wrap {
    position: relative;
  }
  .more {
    width: 44px;
    height: 44px;
    border: 1px solid var(--border);
    border-radius: 12px;
    background: var(--surface);
    color: var(--ink);
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .menu {
    position: absolute;
    right: 0;
    top: 50px;
    z-index: 10;
    min-width: 250px;
    padding: 4px 0;
    border: 1px solid var(--border);
    border-radius: 12px;
    background: var(--surface);
  }
  .menu button {
    display: block;
    width: 100%;
    min-height: 48px;
    padding: 0 16px;
    border: 0;
    background: none;
    color: var(--ink);
    font: inherit;
    text-align: left;
  }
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
  .export-head {
    margin: 4px 0 8px;
  }
  .export-head .note {
    margin: 4px 0 8px;
  }
  .pick-all {
    display: flex;
    gap: 8px;
  }
  .pick-all .btn {
    width: auto;
    margin: 0;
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
  .export-bar {
    position: fixed;
    left: 0;
    right: 0;
    bottom: calc(var(--nav-h) + env(safe-area-inset-bottom));
    z-index: 15;
    display: flex;
    gap: 8px;
    padding: 10px 16px;
    background: var(--nav-bg);
    border-top: 1px solid var(--border);
  }
  .export-bar .btn {
    margin: 0;
  }
  .page {
    padding-bottom: calc(var(--nav-h) + 100px);
  }
</style>
