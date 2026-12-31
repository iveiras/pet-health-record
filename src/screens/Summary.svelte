<script lang="ts">
  import BackLink from '../lib/components/BackLink.svelte';
  import Icon from '../lib/components/Icon.svelte';
  import { clock } from '../lib/clock';
  import { allWeightsQuery, completionsQuery, historyQuery, petQuery, trackingQuery, reminderTypeNamesQuery, remindersQuery } from '../lib/data';
  import { formatDate, formatKg } from '../lib/format';
  import {
    currentText,
    historyTypeLabel,
    itemDetail,
    itemNotes,
    itemTitle,
    patientLine,
    problemText,
    summaryText,
    typeKeyLabel,
    whenText,
  } from '../lib/historyText';
  import { locale, t } from '../lib/i18n/index.svelte';
  import { href } from '../lib/router.svelte';
  import { petSummary, slotParts } from '../lib/schema';
  import { keep, recall } from '../lib/viewMemory';

  let { id }: { id: string } = $props();

  const pet = $derived(petQuery(id));
  const weights = allWeightsQuery();
  const reminders = remindersQuery();
  const completions = completionsQuery();
  const history = historyQuery();
  const problems = trackingQuery();
  const typeNames = reminderTypeNamesQuery();
  const day = $derived(slotParts($clock)[0]);

  const summary = $derived(
    $pet && $weights && $reminders && $completions && $history && $problems
      ? petSummary({ weights: $weights, reminders: $reminders, completions: $completions, history: $history, ...$problems }, $pet, day)
      : null,
  );

  let extended = $state(recall<boolean>('extended', false));
  keep('extended', () => extended);
  const fmt = (d: string) => formatDate(d, locale());
  const none = $derived(t('common.none'));

  /* ─── Sharing ─── */
  let status = $state<'copied' | 'failed' | null>(null);
  const text = () => (summary ? summaryText(summary, extended, t, locale(), $typeNames ?? new Map(), day) : '');

  // The system share sheet when there is one (WhatsApp, email…); otherwise the text is copied.
  async function shareText() {
    status = null;
    const body = text();
    if (!body) return;
    if (navigator.share) {
      try {
        await navigator.share({ title: t('sum.heading', { name: summary!.pet.name }), text: body });
        return;
      } catch (e) {
        if ((e as Error).name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(body);
      status = 'copied';
    } catch {
      status = 'failed';
    }
  }

  // PDF: the phone's print window, where "Save as PDF" is one of the printers. The page title
  // becomes the file name, so it is set for the occasion.
  function printPdf() {
    if (!summary) return;
    const before = document.title;
    document.title = t('sum.fileName', { name: summary.pet.name, date: day });
    addEventListener('afterprint', () => (document.title = before), { once: true });
    print();
  }
</script>

<main class="page">
  <BackLink href={href.history(id)} noPrint>{t('hist.title')}</BackLink>
  <div class="eyebrow no-print">{$pet?.name ?? ''}</div>
  <h1 class="no-print">{t('sum.title')}</h1>
  <!-- On paper: a heading that says whose summary it is and when it was made. -->
  {#if summary}
    <div class="print-only">
      <h1>{t('sum.heading', { name: summary.pet.name })}</h1>
      <p class="muted">{t('sum.asOf', { date: fmt(day) })}</p>
    </div>
  {/if}

  <div class="seg no-print" role="group" aria-label={t('sum.title')}>
    <button type="button" aria-pressed={!extended} onclick={() => (extended = false)}>{t('sum.short')}</button>
    <button type="button" aria-pressed={extended} onclick={() => (extended = true)}>{t('sum.extended')}</button>
  </div>

  {#if summary}
    <div class="card facts">
      <div class="fact">
        <div class="label">{t('sum.patient')}</div>
        <div>{patientLine(summary.pet, t, day)}</div>
      </div>
      <div class="fact">
        <div class="label">{t('sum.allergies')}</div>
        <div>{summary.pet.allergies || none}</div>
      </div>
      <div class="fact">
        <div class="label">{t('sum.current')}</div>
        {#if summary.current.length}
          <ul>
            {#each summary.current as i (i.key)}<li>{currentText(i, t, locale())}</li>{/each}
          </ul>
        {:else}
          <div>{none}</div>
        {/if}
      </div>
      <div class="fact">
        <div class="label">{t('sum.problems')}</div>
        {#if summary.problems.length}
          <ul>
            {#each summary.problems as p (p.kind === 'log' ? p.log.id : p.mark.id)}<li>{problemText(p, t, locale())}</li>{/each}
          </ul>
        {:else}
          <div>{none}</div>
        {/if}
      </div>
      {#if !extended}
        <div class="fact">
          <div class="label">{t('sum.milestones')}</div>
          {#if summary.milestones.length}
            <ul>
              {#each summary.milestones as i (i.key)}<li>{whenText(i, t, locale())} · {historyTypeLabel(i.type, t)} · {itemTitle(i)}</li>{/each}
            </ul>
          {:else}
            <div>{none}</div>
          {/if}
        </div>
      {/if}
      <div class="fact">
        <div class="label">{t('sum.weight')}</div>
        <div>
          {summary.latestWeight ? t('sum.weightValue', { kg: formatKg(summary.latestWeight.kg, locale()), date: fmt(summary.latestWeight.date) }) : none}
        </div>
      </div>
    </div>

    {#if extended}
      <h2 class="section">{t('sum.timeline')}</h2>
      {#if summary.timeline.length}
        <div class="card timeline">
          {#each summary.timeline as i (i.key)}
            <div class="event">
              <div class="meta">
                <span>{whenText(i, t, locale())}</span>
                <span class="type">{historyTypeLabel(i.type, t)}{i.ongoing ? ` · ${t('hist.ongoing')}` : ''}</span>
              </div>
              <div class="title">{itemTitle(i)}</div>
              {#if itemDetail(i, t, locale())}<div class="detail">{itemDetail(i, t, locale())}</div>{/if}
              {#if itemNotes(i)}<p class="notes">{itemNotes(i)}</p>{/if}
            </div>
          {/each}
        </div>
      {:else}
        <p class="muted">{none}</p>
      {/if}

      <h2 class="section">{t('sum.lastDates')}</h2>
      {#if summary.lastDates.length}
        <div class="list">
          {#each summary.lastDates as [key, date] (key)}
            <div class="row"><span class="label">{typeKeyLabel(key, t, $typeNames ?? new Map())}</span><span class="value">{fmt(date)}</span></div>
          {/each}
        </div>
      {:else}
        <p class="muted">{none}</p>
      {/if}
    {:else}
      <p class="note no-print">{t('sum.extHint')}</p>
    {/if}

    <div class="share no-print">
      <button type="button" class="btn primary" onclick={shareText}><Icon name="share" size={20} />{t('sum.shareText')}</button>
      <button type="button" class="btn" onclick={printPdf}><Icon name="print" size={20} />{t('sum.pdf')}</button>
      <p class="note">{t('sum.pdfHint')}</p>
      {#if status}
        <p class={status === 'copied' ? 'note done' : 'msg-error'} role="status">{t(status === 'copied' ? 'sum.copied' : 'sum.shareFailed')}</p>
      {/if}
    </div>
  {/if}
</main>

<style>
  .seg {
    margin-bottom: 12px;
  }
  .facts {
    padding: 4px 16px;
  }
  .fact {
    padding: 9px 0;
  }
  .fact + .fact {
    border-top: 1px solid var(--border);
  }
  .fact .label {
    font-size: 12px;
    color: var(--muted);
    margin-bottom: 2px;
  }
  .fact ul {
    margin: 0;
    padding-left: 18px;
  }
  .fact li + li {
    margin-top: 4px;
  }
  .timeline {
    padding: 0 16px;
  }
  .event {
    padding: 12px 0;
    break-inside: avoid;
  }
  .event + .event {
    border-top: 1px solid var(--border);
  }
  .meta {
    display: flex;
    justify-content: space-between;
    gap: 8px;
    font-size: 12px;
    color: var(--muted);
  }
  .meta .type {
    font-weight: 600;
    text-align: right;
  }
  .event .title {
    font-weight: 700;
    margin: 2px 0;
  }
  .detail {
    font-size: 14px;
    color: var(--muted);
  }
  .notes {
    margin: 4px 0 0;
    font-size: 14px;
    line-height: 1.45;
    white-space: pre-line;
  }
  .share {
    margin-top: 20px;
  }
  .done {
    color: var(--accent);
    font-weight: 600;
  }
  .print-only {
    display: none;
  }
  @media print {
    .print-only {
      display: block;
    }
    .print-only h1 {
      margin: 0;
    }
    .print-only p {
      margin: 2px 0 12px;
    }
  }
</style>
