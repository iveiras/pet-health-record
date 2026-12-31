<script lang="ts">
  import BackLink from '../lib/components/BackLink.svelte';
  import DocumentsButton from '../lib/components/DocumentsButton.svelte';
  import Icon from '../lib/components/Icon.svelte';
  import MarkStatusBadge from '../lib/components/MarkStatusBadge.svelte';
  import Silhouette from '../lib/components/Silhouette.svelte';
  import { petQuery, trackingQuery } from '../lib/data';
  import { formatDate } from '../lib/format';
  import { locale, t } from '../lib/i18n/index.svelte';
  import { back, href } from '../lib/router.svelte';
  import { bodyMarkStatus, markSizes, markTone, notesOf } from '../lib/schema';
  import { FRAME } from '../lib/silhouettes';
  import { markKindLabel, markTitle, sizeText, viewLabel, woundLabel } from '../lib/trackingText';

  let { id, markId }: { id: string; markId: string } = $props();

  const pet = $derived(petQuery(id));
  const tracking = trackingQuery();
  const mark = $derived($tracking?.bodyMarks.find((m) => m.id === markId && m.petId === id));
  const notes = $derived($tracking ? notesOf($tracking.bodyMarkNotes, markId) : []);
  const status = $derived(mark ? bodyMarkStatus(mark, $tracking!.bodyMarkNotes) : null);
  const sizes = $derived(mark ? markSizes(mark, $tracking!.bodyMarkNotes) : []);

  // Deleted from its form: this screen has nothing to show, so it goes back too.
  let seen = false;
  $effect(() => {
    if (mark) seen = true;
    else if (seen && $tracking) {
      seen = false;
      back(href.health(id));
    }
  });
</script>

<main class="page">
  <div class="topbar">
    <BackLink href={href.health(id)}>{t('track.title')}</BackLink>
    {#if mark}<a class="btn small" href={href.markEdit(id, markId)}><Icon name="edit" size={18} />{t('common.edit')}</a>{/if}
  </div>

  {#if mark && status}
    <div class="eyebrow">{[$pet?.name, markKindLabel(mark.kind, t), mark.subtype ? woundLabel(mark.subtype, t) : ''].filter(Boolean).join(' · ')}</div>
    <h1>{markTitle(mark, t)}</h1>
    <p class="state"><MarkStatusBadge {status} /></p>

    <figure>
      <Silhouette template={mark.template} view={mark.view} label={viewLabel(mark.view, t)}>
        <circle class="dot {markTone(status)}" cx={mark.x * FRAME.w} cy={mark.y * FRAME.h} r="7" />
      </Silhouette>
      <figcaption>{viewLabel(mark.view, t)}</figcaption>
    </figure>

    <div class="list facts">
      <div class="row"><span class="label">{t('track.markDate')}</span><span class="value">{formatDate(mark.detectedDate, locale())}</span></div>
      {#if sizes.length}
        <div class="row">
          <span class="label">{t('track.sizeNow')}</span>
          <span class="value"
            >{#each sizes as s, i}{#if i}{' → '}{/if}<span class="size" class:last={i === sizes.length - 1}
                >{sizeText(s.mm, t, locale())}{#if sizes.length > 1}{' '}<small>({formatDate(s.date, locale(), { day: 'numeric', month: 'short', year: '2-digit' })})</small>{/if}</span
              >{/each}</span
          >
        </div>
      {/if}
      {#if mark.treatment}<div class="row"><span class="label">{t('track.treatment')}</span><span class="value multi">{mark.treatment}</span></div>{/if}
      {#each mark.documents as d, i (i)}
        <a class="row doc" href={d.url} target="_blank" rel="noopener noreferrer"><Icon name="file" size={20} /><span>{d.name || t('hist.document')}</span><Icon name="open" size={18} /></a>
      {/each}
    </div>

    <h2 class="section">{t('track.notes')}</h2>
    {#if notes.length}
      <ul class="list entries">
        {#each notes as n (n.id)}
          <li>
            <a class="row-link" href={href.noteEdit(id, markId, n.id)}>
              <span class="text">
                <span class="date">{[formatDate(n.date, locale()), n.sizeMm ? sizeText(n.sizeMm, t, locale()) : ''].filter(Boolean).join(' · ')}</span>
                <span class="ntext">{n.text}</span>
                <MarkStatusBadge status={n.status} />
              </span>
            </a>
            <DocumentsButton documents={n.documents} title={formatDate(n.date, locale())} />
          </li>
        {/each}
      </ul>
    {:else}
      <p class="muted">{t('track.noNotes')}</p>
    {/if}

    <a class="fab" href={href.noteNew(id, markId)}><Icon name="plus" size={20} />{t('track.noteAdd')}</a>
  {:else if $tracking}
    <p class="muted">{t('track.markMissing')}</p>
  {/if}
</main>

<style>
  .page {
    padding-bottom: calc(var(--nav-h) + 100px);
  }
  .topbar {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .state {
    margin: -6px 0 12px;
  }
  figure {
    margin: 0 0 12px;
    padding: 8px 12px 6px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }
  figcaption {
    text-align: center;
    font-size: 13px;
    color: var(--muted);
  }
  .dot {
    stroke: var(--surface);
    stroke-width: 2.5;
  }
  .alert {
    fill: var(--mark-alert);
  }
  .watch {
    fill: var(--mark-watch);
  }
  .calm {
    fill: var(--mark-calm);
  }
  .done {
    fill: var(--mark-done);
  }
  .size.last {
    font-weight: 700;
  }
  .size small {
    font-weight: 400;
    color: var(--muted);
  }
  .multi {
    white-space: pre-line;
  }
  .doc {
    color: var(--ink);
    text-decoration: none;
    font-weight: 600;
  }
  .doc span {
    flex: 1;
  }
  .doc :global(svg) {
    flex: none;
    color: var(--accent);
  }
  .ntext {
    white-space: pre-line;
  }
</style>
