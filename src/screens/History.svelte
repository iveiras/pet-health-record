<script lang="ts">
  import BackLink from '../lib/components/BackLink.svelte';
  import DocumentsSheet from '../lib/components/DocumentsSheet.svelte';
  import Icon from '../lib/components/Icon.svelte';
  import { clock } from '../lib/clock';
  import { completionsQuery, historyQuery, petQuery, remindersQuery } from '../lib/data';
  import { historyTypeLabel, itemDetail, itemTitle, whenText } from '../lib/historyText';
  import { locale, t } from '../lib/i18n/index.svelte';
  import { href } from '../lib/router.svelte';
  import { HISTORY_TYPES, historyTimeline, slotParts, type HistoryDocument, type HistoryType, type TimelineItem } from '../lib/schema';
  import { keep, recall } from '../lib/viewMemory';

  let { id }: { id: string } = $props();

  const pet = $derived(petQuery(id));
  const entries = historyQuery();
  const reminders = remindersQuery();
  const completions = completionsQuery();
  const loaded = $derived(!!$entries && !!$reminders && !!$completions);
  const day = $derived(slotParts($clock)[0]);
  const all = $derived(loaded ? historyTimeline($entries!, $reminders!, $completions!, id, day) : { timeline: [], current: [] });

  // Filters: a type (only the types in use) and "relevant only" (the entries marked as relevant).
  let type = $state<HistoryType | null>(recall<HistoryType | null>('type', null));
  let relevantOnly = $state(recall<boolean>('relevant', false));
  keep('type', () => type);
  keep('relevant', () => relevantOnly);
  const types = $derived(HISTORY_TYPES.filter((ty) => all.timeline.some((i) => i.type === ty)));
  $effect(() => {
    if (loaded && type && !types.includes(type)) type = null;
  });
  const shown = $derived(
    all.timeline.filter((i) => (!type || i.type === type) && (!relevantOnly || (i.kind === 'entry' && i.entry.relevant))),
  );

  // Documents of an entry: one opens directly; with several, a sheet to choose.
  const docsOf = (i: TimelineItem): HistoryDocument[] => (i.kind === 'entry' ? i.entry.documents : []);
  let docsOpen = $state(false);
  let docsTitle = $state('');
  let docs = $state<HistoryDocument[]>([]);
  function showDocs(i: TimelineItem) {
    docsTitle = itemTitle(i);
    docs = docsOf(i);
    docsOpen = true;
  }

  // An entry opens its form; a treatment series opens its reminder.
  const link = (i: TimelineItem) => (i.kind === 'entry' ? href.historyEdit(id, i.entry.id) : href.reminderEdit(i.reminder.id));
</script>

{#snippet docsButton(i: TimelineItem)}
  {@const ds = docsOf(i)}
  {#if ds.length === 1}
    <a class="docs" href={ds[0].url} target="_blank" rel="noopener noreferrer" aria-label={t('hist.openDocument', { name: ds[0].name || t('hist.document'), title: itemTitle(i) })}><Icon name="file" size={22} /></a>
  {:else if ds.length}
    <button type="button" class="docs" aria-label={t('hist.openDocuments', { n: ds.length, title: itemTitle(i) })} onclick={() => showDocs(i)}><Icon name="file" size={22} /><span class="count">{ds.length}</span></button>
  {/if}
{/snippet}

<main class="page">
  <BackLink href={href.pet(id)}>{$pet?.name ?? t('common.back')}</BackLink>
  <h1>{t('hist.title')}</h1>

  <a class="btn summary-btn" href={href.summary(id)}><Icon name="file" size={20} />{t('hist.summary')}</a>

  {#if all.current.length}
    <h2 class="section">{t('hist.current')}</h2>
    <ul class="list items">
      {#each all.current as i (i.key)}
        <li>
          <a class="row-link" href={link(i)}>
            <span class="text">
              <span class="date">{whenText(i, t, locale())}</span>
              <span class="title">{itemTitle(i)}</span>
              {#if itemDetail(i, t, locale())}<span class="sub">{itemDetail(i, t, locale())}</span>{/if}
            </span>
            <span class="side">
              <span class="badge" class:soon={!i.ongoing}>{t(i.ongoing ? 'hist.ongoing' : 'hist.upcoming')}</span>
            </span>
          </a>
          {@render docsButton(i)}
        </li>
      {/each}
    </ul>
  {/if}

  <h2 class="section">{t('hist.timeline')}</h2>
  {#if types.length > 1}
    <div class="filter-chips" role="group" aria-label={t('hist.filterType')}>
      <button type="button" aria-pressed={type === null} onclick={() => (type = null)}>{t('hist.all')}</button>
      {#each types as ty (ty)}
        <button type="button" aria-pressed={type === ty} onclick={() => (type = type === ty ? null : ty)}>{historyTypeLabel(ty, t)}</button>
      {/each}
    </div>
  {/if}
  {#if all.timeline.length}
    <label class="check-row relevant">
      <input type="checkbox" bind:checked={relevantOnly} />
      {t('hist.relevantOnly')}
    </label>
  {/if}

  {#if loaded}
    {#if shown.length}
      <ul class="list items">
        {#each shown as i (i.key)}
          <li>
            <a class="row-link" href={link(i)}>
              <span class="text">
                <span class="date">{whenText(i, t, locale())}</span>
                <span class="title">{itemTitle(i)}</span>
                {#if itemDetail(i, t, locale())}<span class="sub">{itemDetail(i, t, locale())}</span>{/if}
              </span>
              <span class="side">
                <span class="type">{historyTypeLabel(i.type, t)}</span>
                {#if i.ongoing}
                  <span class="badge">{t('hist.ongoing')}</span>
                {:else if i.kind === 'treatment'}
                  <span class="tag"><Icon name="repeat" size={14} />{t('hist.fromReminder')}</span>
                {:else if i.entry.relevant}
                  <span class="tag">{t('hist.relevant')}</span>
                {/if}
              </span>
            </a>
            {@render docsButton(i)}
          </li>
        {/each}
      </ul>
    {:else}
      <p class="muted empty">{all.timeline.length ? t('hist.emptyFiltered') : t('hist.empty')}</p>
    {/if}
  {/if}

  <a class="fab" href={href.historyNew(id)}><Icon name="plus" size={20} />{t('hist.new')}</a>
</main>

<DocumentsSheet bind:open={docsOpen} title={docsTitle} documents={docs} />

<style>
  .page {
    padding-bottom: calc(var(--nav-h) + 100px);
  }
  .summary-btn {
    margin-top: 4px;
  }
  .relevant {
    margin: 0 0 8px;
    font-weight: 500;
  }
  .items {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .items li + li {
    border-top: 1px solid var(--border);
  }
  .items li {
    display: flex;
  }
  .docs {
    position: relative;
    flex: none;
    width: 52px;
    border: 0;
    border-left: 1px solid var(--border);
    padding: 0;
    background: none;
    color: var(--accent);
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .count {
    position: absolute;
    top: calc(50% - 20px);
    right: 6px;
    min-width: 17px;
    height: 17px;
    padding: 0 4px;
    box-sizing: border-box;
    border-radius: 999px;
    background: var(--accent);
    color: var(--on-accent);
    font-size: 11px;
    font-weight: 700;
    line-height: 17px;
    text-align: center;
  }
  .row-link {
    flex: 1;
    min-width: 0;
    display: flex;
    justify-content: space-between;
    gap: 10px;
    padding: 11px 16px;
    min-height: 56px;
    color: var(--ink);
    text-decoration: none;
  }
  .text {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }
  .date,
  .sub {
    font-size: 13px;
    color: var(--muted);
  }
  .title {
    font-weight: 700;
  }
  .side {
    flex: none;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 4px;
    text-align: right;
    max-width: 40%;
  }
  .type {
    font-size: 12px;
    font-weight: 600;
  }
  .badge {
    font-size: 12px;
    font-weight: 700;
    color: var(--accent);
  }
  .badge.soon {
    color: var(--muted);
  }
  .tag {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    font-size: 12px;
    color: var(--muted);
  }
  .empty {
    margin-top: 12px;
  }
</style>
