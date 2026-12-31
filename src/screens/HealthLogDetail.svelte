<script lang="ts">
  import BackLink from '../lib/components/BackLink.svelte';
  import DocumentsButton from '../lib/components/DocumentsButton.svelte';
  import EventChart from '../lib/components/EventChart.svelte';
  import Icon from '../lib/components/Icon.svelte';
  import QuickNoteSheet from '../lib/components/QuickNoteSheet.svelte';
  import { endHealthLog, petQuery, trackingQuery } from '../lib/data';
  import { formatDate } from '../lib/format';
  import { locale, t } from '../lib/i18n/index.svelte';
  import { back, href } from '../lib/router.svelte';
  import { eventsOf, eventsPerPeriod, isLogOpen, today } from '../lib/schema';
  import { countsText, durationText, logSpan, logTitle, logTypeLabel, subtypeLabel } from '../lib/trackingText';
  import { keep, recall } from '../lib/viewMemory';

  let { id, logId }: { id: string; logId: string } = $props();

  const pet = $derived(petQuery(id));
  const tracking = trackingQuery();
  const log = $derived($tracking?.healthLogs.find((l) => l.id === logId && l.petId === id));
  const events = $derived($tracking ? eventsOf($tracking.healthLogEvents, logId) : []);
  const open = $derived(!!log && isLogOpen(log));

  // Deleted from its form: this screen has nothing to show, so it goes back too.
  let seen = false;
  $effect(() => {
    if (log) seen = true;
    else if (seen && $tracking) {
      seen = false;
      back(href.health(id));
    }
  });

  let range = $state<'year' | 'all'>(recall<'year' | 'all'>('range', 'year'));
  keep('range', () => range);
  const year = $derived(eventsPerPeriod(events, 'year'));
  const all = $derived(eventsPerPeriod(events, 'all'));
  // Older events: the whole period is worth a look.
  const older = $derived(all[0].key.length === 4 || all.length > year.length);
  let noting = $state(false);
</script>

<main class="page">
  <div class="topbar">
    <BackLink href={href.health(id)}>{t('track.title')}</BackLink>
    {#if log}<a class="btn small" href={href.logEdit(id, logId)}><Icon name="edit" size={18} />{t('common.edit')}</a>{/if}
  </div>

  {#if log}
    <div class="eyebrow">{[$pet?.name, log.title ? logTypeLabel(log.type, t) : ''].filter(Boolean).join(' · ')}</div>
    <h1>{logTitle(log, t)}</h1>
    <div class="state">
      <span>{logSpan(log, t, locale())}</span>
      <button type="button" class="btn small" onclick={() => endHealthLog(logId, open ? today() : null)}
        ><Icon name={open ? 'check' : 'undo'} size={18} />{t(open ? 'track.finish' : 'track.reopen')}</button
      >
    </div>
    {#if log.note}<p class="card notes">{log.note}</p>{/if}

    {#if events.length}
      <h2 class="section">{t('track.perPeriod')}</h2>
      <div class="card chart">
        {#if older}
          <div class="seg" role="group" aria-label={t('track.perPeriod')}>
            <button type="button" aria-pressed={range === 'year'} onclick={() => (range = 'year')}>{t('track.last12')}</button>
            <button type="button" aria-pressed={range === 'all'} onclick={() => (range = 'all')}>{t('track.allTime')}</button>
          </div>
        {/if}
        <EventChart data={older && range === 'all' ? all : year} locale={locale()} label={t('track.perPeriod')} />
        <p class="note">{countsText(events, t)}</p>
      </div>

      <ul class="list entries">
        {#each events as e (e.id)}
          <li>
            <a class="row-link" href={href.eventEdit(id, logId, e.id)}>
              <span class="text">
                <span class="date">{formatDate(e.date, locale())}{#if e.time}{` · ${e.time}`}{/if}</span>
                <span class="title">{subtypeLabel(e.subtype, t)}{#if e.durationSeconds}<span class="dur">{` · ${durationText(e.durationSeconds, t)}`}</span>{/if}</span>
                {#if e.note}<span class="sub enote">{e.note}</span>{/if}
              </span>
            </a>
            <DocumentsButton documents={e.documents} title={subtypeLabel(e.subtype, t)} />
          </li>
        {/each}
      </ul>
    {:else}
      <p class="muted">{t('track.noEvents')}.</p>
    {/if}
    <a class="link-row" href={href.eventNew(id, logId)}><Icon name="calendar" size={18} />{t('track.addPast')}</a>

    {#if open}
      <button type="button" class="fab" onclick={() => (noting = true)}><Icon name="plus" size={20} />{t('track.note')}</button>
    {/if}
  {:else if $tracking}
    <p class="muted">{t('track.logMissing')}</p>
  {/if}
</main>

{#if log}<QuickNoteSheet bind:open={noting} petId={id} petName={$pet?.name ?? ''} {log} />{/if}

<style>
  .page {
    padding-bottom: calc(var(--nav-h) + 100px);
  }
  .topbar,
  .state {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
  }
  .state {
    margin: -6px 0 12px;
    color: var(--muted);
  }
  .notes {
    margin: 0;
    white-space: pre-line;
  }
  .chart {
    margin-bottom: 12px;
  }
  .chart .seg {
    margin-bottom: 10px;
  }
  .dur {
    font-weight: 500;
  }
  .enote {
    white-space: pre-line;
  }
</style>
