<script lang="ts">
  import BackLink from '../lib/components/BackLink.svelte';
  import Icon from '../lib/components/Icon.svelte';
  import WeightChart from '../lib/components/WeightChart.svelte';
  import { petQuery, weightsQuery } from '../lib/data';
  import { formatDate, formatDelta, formatKg } from '../lib/format';
  import { locale, t } from '../lib/i18n/index.svelte';
  import { href } from '../lib/router.svelte';
  import { addDays, today } from '../lib/schema';
  import { keep, recall } from '../lib/viewMemory';

  let { id }: { id: string } = $props();

  const pet = $derived(petQuery(id));
  const weights = $derived(weightsQuery(id));

  type Range = '6m' | '1y' | 'all';
  let range = $state<Range>(recall<Range>('range', '1y'));
  keep('range', () => range);
  const RANGES: { id: Range; label: 'weight.range6m' | 'weight.range1y' | 'weight.rangeAll'; days: number | null }[] = [
    { id: '6m', label: 'weight.range6m', days: 183 },
    { id: '1y', label: 'weight.range1y', days: 365 },
    { id: 'all', label: 'weight.rangeAll', days: null },
  ];

  const inRange = $derived.by(() => {
    const all = $weights ?? [];
    const days = RANGES.find((r) => r.id === range)!.days;
    return days === null ? all : all.filter((w) => w.date >= addDays(today(), -days));
  });
  // Newest first for the list, with the change from the previous record.
  const rows = $derived(
    [...($weights ?? [])]
      .map((w, i, arr) => ({ w, delta: i > 0 ? w.kg - arr[i - 1].kg : null }))
      .filter((r) => inRange.includes(r.w))
      .reverse(),
  );
  const chartLabel = $derived(
    $pet && inRange.length
      ? t('weight.chartLabel', {
          name: $pet.name,
          n: inRange.length,
          first: formatDate(inRange[0].date, locale()),
          last: formatDate(inRange[inRange.length - 1].date, locale()),
          kg: `${formatKg(inRange[inRange.length - 1].kg, locale())} kg`,
        })
      : '',
  );
</script>

<main class="page">
  <BackLink href={href.pet(id)}>{$pet?.name ?? t('common.back')}</BackLink>
  <h1>{t('weight.title')}</h1>

  <div class="seg" role="group" aria-label={t('weight.title')}>
    {#each RANGES as r (r.id)}
      <button type="button" aria-pressed={range === r.id} onclick={() => (range = r.id)}>{t(r.label)}</button>
    {/each}
  </div>

  <div class="card chart-card">
    {#if inRange.length}
      <WeightChart points={inRange} locale={locale()} label={chartLabel} />
    {:else}
      <p class="muted empty">{($weights?.length ?? 0) ? t('weight.noneInRange') : t('weight.none')}</p>
    {/if}
  </div>
  {#if inRange.length > 1}<p class="note">{t('weight.chartHint')}</p>{/if}

  <div class="actions">
    <a class="btn primary" href={href.weightNew(id)}><Icon name="plus" size={20} />{t('weight.add')}</a>
    <a class="link-row" href={href.weightsFrom(id, today(), '')}><Icon name="scale" size={20} />{t('weight.recordMany')}<Icon name="chevron" size={16} /></a>
  </div>

  {#if rows.length}
    <h2 class="section">{t('weight.records')}</h2>
    <ul class="list records">
      {#each rows as { w, delta } (w.id)}
        <li>
          <a class="row" href={href.weightEdit(id, w.id)}>
            <span>
              <span class="label">{formatDate(w.date, locale())}</span>
              {#if w.note}<span class="sub">{w.note}</span>{/if}
            </span>
            <span class="value">
              <strong>{t('weight.kgValue', { kg: formatKg(w.kg, locale()) })}</strong>
              {#if delta !== null}<span class="sub">{formatDelta(delta, locale())}</span>{/if}
            </span>
          </a>
        </li>
      {/each}
    </ul>
  {/if}
</main>

<style>
  .chart-card {
    margin-top: 12px;
    padding: 14px 12px 8px;
  }
  .empty {
    margin: 24px 0;
    text-align: center;
  }
  .actions {
    margin-top: 14px;
  }
  .records {
    list-style: none;
    margin: 0;
  }
  .records li + li {
    border-top: 1px solid var(--border);
  }
  .records a {
    text-decoration: none;
  }
  .row .label,
  .row .sub {
    display: block;
  }
  .value {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
  }
</style>
