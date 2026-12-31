<script lang="ts">
  import BackLink from '../lib/components/BackLink.svelte';
  import BodyMap from '../lib/components/BodyMap.svelte';
  import DocumentsButton from '../lib/components/DocumentsButton.svelte';
  import Icon from '../lib/components/Icon.svelte';
  import LogRow from '../lib/components/LogRow.svelte';
  import MarkStatusBadge from '../lib/components/MarkStatusBadge.svelte';
  import QuickNoteSheet from '../lib/components/QuickNoteSheet.svelte';
  import { petQuery, trackingQuery } from '../lib/data';
  import { formatDate } from '../lib/format';
  import { locale, t } from '../lib/i18n/index.svelte';
  import { href } from '../lib/router.svelte';
  import { bodyMarkStatus, eventsOf, isLogOpen, isMarkClosed, LOG_TYPES, markSizes, markTone, notesOf, templateOf, type LogType } from '../lib/schema';
  import { logTypeLabel, markTitle, sizeText, statusLabel, viewLabel } from '../lib/trackingText';
  import { keep, recall } from '../lib/viewMemory';

  let { id }: { id: string } = $props();

  const pet = $derived(petQuery(id));
  const tracking = trackingQuery();

  type Filter = 'all' | LogType | 'lump' | 'wound';
  let filter = $state<Filter>(recall<Filter>('filter', 'all'));
  let showClosed = $state(recall<boolean>('closed', false));
  keep('filter', () => filter);
  keep('closed', () => showClosed);
  let noting = $state(false);

  const logs = $derived(
    ($tracking?.healthLogs ?? [])
      .filter((l) => l.petId === id && (filter === 'all' || l.type === filter))
      .map((log) => ({ log, events: eventsOf($tracking!.healthLogEvents, log.id) }))
      .sort((a, b) => (b.events[0]?.date ?? b.log.startDate).localeCompare(a.events[0]?.date ?? a.log.startDate)),
  );
  const open = $derived(logs.filter((l) => isLogOpen(l.log)));
  const finished = $derived(logs.filter((l) => !isLogOpen(l.log)));

  // Lumps and wounds: the ones to follow first, then the harmless ones, then (if asked for) those that are gone.
  const ORDER = { alert: 0, watch: 1, calm: 2, done: 3 };
  const marks = $derived(
    ($tracking?.bodyMarks ?? [])
      .filter((m) => m.petId === id && (filter === 'all' || m.kind === filter))
      .map((mark) => {
        const status = bodyMarkStatus(mark, $tracking!.bodyMarkNotes);
        const documents = [...notesOf($tracking!.bodyMarkNotes, mark.id).flatMap((n) => n.documents), ...mark.documents];
        return { mark, status, tone: markTone(status), size: markSizes(mark, $tracking!.bodyMarkNotes).at(-1)?.mm ?? null, documents };
      })
      .sort((a, b) => ORDER[a.tone] - ORDER[b.tone] || b.mark.detectedDate.localeCompare(a.mark.detectedDate)),
  );
  const closed = $derived(marks.filter((m) => isMarkClosed(m.status)).length);
  const shown = $derived(marks.filter((m) => showClosed || !isMarkClosed(m.status)).map((m, i) => ({ ...m, n: i + 1 })));
  const onlyLogs = $derived((LOG_TYPES as readonly string[]).includes(filter));
  const nothing = $derived(!!$tracking && !logs.length && !marks.length);
</script>

<main class="page">
  <BackLink href={href.pet(id)}>{$pet?.name ?? t('common.back')}</BackLink>
  <h1>{t('track.title')}</h1>

  <label class="field">
    <span class="sr-only">{t('track.filter')}</span>
    <select bind:value={filter}>
      <option value="all">{t('track.all')}</option>
      {#each LOG_TYPES as ty (ty)}<option value={ty}>{logTypeLabel(ty, t)}</option>{/each}
      <option value="lump">{t('track.lumps')}</option>
      <option value="wound">{t('track.wounds')}</option>
    </select>
  </label>

  {#if nothing}
    <p class="muted">{t(filter === 'all' ? 'track.empty' : 'track.emptyFiltered')}</p>
  {/if}

  {#if open.length}
    <h2 class="section">{t('track.open')}</h2>
    <ul class="list entries">
      {#each open as l (l.log.id)}<li><LogRow log={l.log} events={l.events} /></li>{/each}
    </ul>
  {/if}

  {#if marks.length && $pet && !onlyLogs}
    <h2 class="section">{t(filter === 'lump' ? 'track.lumps' : filter === 'wound' ? 'track.wounds' : 'track.marks')}</h2>
    <BodyMap
      template={templateOf($pet.species)}
      marks={shown.map((m) => ({ mark: m.mark, n: m.n, tone: m.tone, href: href.mark(id, m.mark.id), label: `${m.n}. ${markTitle(m.mark, t)}: ${statusLabel(m.status, t)}` }))}
    />
    {#if shown.length}
      <ul class="list entries">
        {#each shown as m (m.mark.id)}
          <li>
            <a class="row-link" href={href.mark(id, m.mark.id)}>
              <span class="text">
                <MarkStatusBadge status={m.status} n={m.n} />
                <span class="title">{markTitle(m.mark, t)}</span>
                <span class="sub"
                  >{[viewLabel(m.mark.view, t), m.size ? sizeText(m.size, t, locale()) : '', t('track.detected', { date: formatDate(m.mark.detectedDate, locale()) })].filter(Boolean).join(' · ')}</span
                >
              </span>
            </a>
            <DocumentsButton documents={m.documents} title={markTitle(m.mark, t)} />
          </li>
        {/each}
      </ul>
    {/if}
    {#if closed}
      <label class="check-row closed"><input type="checkbox" bind:checked={showClosed} />{t('track.showClosed', { n: closed })}</label>
    {/if}
  {/if}

  {#if finished.length}
    <h2 class="section">{t('track.finished')}</h2>
    <ul class="list entries">
      {#each finished as l (l.log.id)}<li><LogRow log={l.log} events={l.events} /></li>{/each}
    </ul>
  {/if}

  <button type="button" class="fab" onclick={() => (noting = true)}><Icon name="plus" size={20} />{t('track.note')}</button>
</main>

<QuickNoteSheet bind:open={noting} petId={id} petName={$pet?.name ?? ''} />

<style>
  .page {
    padding-bottom: calc(var(--nav-h) + 100px);
  }
  .closed {
    margin: 4px 0 0;
    font-weight: 500;
  }
</style>
