<script lang="ts">
  import Icon from './Icon.svelte';
  import { addDietChange, deleteDietChange } from '../data';
  import { changeLabel, changeTag, mealName, mealShort } from '../dietText';
  import { formatDate } from '../format';
  import { locale, t } from '../i18n/index.svelte';
  import { sheet } from '../sheet';
  import {
    MAX_MEALS,
    mealsBetween,
    OFFERED_DIET_CHANGES,
    resolveMeals,
    segmentEnd,
    segmentsStartingOn,
    today,
    type DietChange,
    type DietSegment,
    type DietVariant,
  } from '../schema';

  /**
   * Sheet to record what a pet eats from a meal of a day on: a variant (each flavour is one),
   * an optional change, and until when. It also lists the changes that start that day, to undo them.
   */
  let {
    open = $bindable(false),
    date,
    petId,
    perDay,
    variants,
    labels,
    colours,
    segments,
  }: {
    open?: boolean;
    date: string;
    petId: string;
    perDay: number;
    variants: DietVariant[]; // all of the pet's (inactive ones only show when already recorded)
    labels: Map<string, string>;
    colours: Map<string, number>;
    segments: DietSegment[];
  } = $props();

  let dialog: HTMLDialogElement | undefined = $state();
  const titleId = `diet-sheet-${Math.random().toString(36).slice(2, 8)}`;

  type Until = 'next' | 'count' | 'today';
  let fromMeal = $state(1);
  let variantId = $state<string | null>(null);
  let change = $state<DietChange | null>(null);
  let until = $state<Until>('next');
  let count = $state(2);
  let note = $state('');
  let saving = $state(false);
  let tried = $state(false);

  const day = today();
  const when = $derived(date < day ? 'past' : date === day ? 'today' : 'future');
  const dayMeals = $derived(resolveMeals(segments, perDay, date, date));
  const starting = $derived(segmentsStartingOn(segments, petId, date));
  const byId = $derived(new Map(variants.map((v) => [v.id, v])));
  const offered = $derived(variants.filter((v) => v.active));

  // Every time it opens: the meal 1 of that day, with what is recorded there (or the first active variant).
  $effect(() => {
    if (!dialog) return;
    if (open && !dialog.open) {
      const first = resolveMeals(segments, perDay, date, date)[0];
      fromMeal = 1;
      variantId = first?.variantId && byId.get(first.variantId)?.active ? first.variantId : (offered[0]?.id ?? null);
      change = null;
      until = 'next';
      count = perDay;
      note = '';
      tried = false;
      dialog.showModal();
    } else if (!open && dialog.open) dialog.close();
  });

  const end = $derived.by(() => {
    if (until === 'next') return null;
    if (until === 'today') return { toDate: day, toMeal: MAX_MEALS };
    return segmentEnd(date, fromMeal, count, perDay);
  });
  const endText = $derived(
    end
      ? t('diet.untilMeal', {
          date: formatDate(end.toDate, locale(), { weekday: 'short', day: 'numeric', month: 'short' }),
          meal: (end.toMeal >= perDay ? t('diet.lastMeal') : mealName(end.toMeal, t)).toLocaleLowerCase(locale()),
        })
      : '',
  );
  const valid = $derived((variantId !== null || change === 'other_food') && (until !== 'today' || mealsBetween(date, fromMeal, day, perDay, perDay) >= 1));

  function pickChange(c: DietChange) {
    change = change === c ? null : c;
    // "Other food" is not one of the variants.
    if (change === 'other_food') variantId = null;
    // An exception usually lasts a while: offer a number of meals instead of "until the next change".
    if (change && until === 'next') until = 'count';
  }

  async function apply() {
    tried = true;
    if (!valid || saving) return;
    saving = true;
    try {
      await addDietChange(petId, {
        fromDate: date,
        fromMeal,
        toDate: end?.toDate ?? null,
        toMeal: end?.toMeal ?? null,
        variantId: change === 'other_food' ? null : variantId,
        change,
        note,
      });
      open = false;
    } finally {
      saving = false;
    }
  }

  const swatch = (id: string | null) => (id !== null && colours.has(id) ? colours.get(id)! : null);
  const title = $derived.by(() => {
    const s = formatDate(date, locale(), { weekday: 'long', day: 'numeric', month: 'long' });
    return s.charAt(0).toUpperCase() + s.slice(1);
  });
  const segText = (s: DietSegment) =>
    [mealShort(s.fromMeal, t), s.variantId ? (byId.get(s.variantId)?.name ?? '') : '', s.change ? changeLabel(s.change, t) : ''].filter(Boolean).join(' · ');
</script>

<dialog bind:this={dialog} class="sheet" aria-labelledby={titleId} onclose={() => (open = false)} use:sheet={{ grab: true }}>
  <div class="inner">
    <div class="eyebrow">{t(when === 'past' ? 'diet.sheetPast' : when === 'today' ? 'diet.sheetToday' : 'diet.sheetFuture')}</div>
    <h2 id={titleId}>{title}</h2>

    <div class="now" aria-label={t('diet.recorded')}>
      {#each dayMeals as m (m.meal)}
        {@const c = swatch(m.variantId)}
        <span class="pill" style:--sw-bg={c === null ? null : `var(--variant-${c}-bg)`} style:--sw-ink={c === null ? null : `var(--variant-${c}-ink)`} class:empty={!m.variantId && !m.change}>
          <b>{mealShort(m.meal, t)}</b>
          {m.change === 'other_food' && !m.variantId ? t('diet.tag.other_food') : m.variantId ? (labels.get(m.variantId) ?? '?') : t('diet.nothing')}{m.change && m.variantId ? ` · ${changeTag(m.change, t)}` : ''}
        </span>
      {/each}
    </div>

    {#if starting.length}
      <h3>{t('diet.startingHere')}</h3>
      <ul class="starting">
        {#each starting as s (s.id)}
          <li>
            <span>{segText(s)}</span>
            <button type="button" class="icon" aria-label={t('diet.undoChange', { what: segText(s) })} onclick={() => deleteDietChange(s.id)}><Icon name="trash" size={18} /></button>
          </li>
        {/each}
      </ul>
    {/if}

    {#if perDay > 1}
      <h3 id="{titleId}-meal">{t('diet.fromMeal')}</h3>
      <div class="seg" role="group" aria-labelledby="{titleId}-meal">
        {#each Array.from({ length: perDay }, (_, i) => i + 1) as k (k)}
          <button type="button" aria-pressed={fromMeal === k} onclick={() => (fromMeal = k)}>{mealShort(k, t)}</button>
        {/each}
      </div>
    {/if}

    <h3 id="{titleId}-what">{t('diet.whatEats')}</h3>
    {#if offered.length}
      <div class="chips" role="group" aria-labelledby="{titleId}-what">
        {#each offered as v (v.id)}
          {@const c = swatch(v.id)}
          <button type="button" aria-pressed={variantId === v.id} onclick={() => ((variantId = v.id), change === 'other_food' && (change = null))}>
            <span class="sw" style:background={c === null ? null : `var(--variant-${c}-bg)`} style:color={c === null ? null : `var(--variant-${c}-ink)`}>{labels.get(v.id)}</span>
            {v.name}
          </button>
        {/each}
      </div>
    {:else}
      <p class="muted small">{t('diet.noActiveVariants')}</p>
    {/if}

    <h3 id="{titleId}-change">{t('diet.changeOptional')}</h3>
    <div class="chips" role="group" aria-labelledby="{titleId}-change">
      {#each OFFERED_DIET_CHANGES as c (c)}
        <button type="button" aria-pressed={change === c} onclick={() => pickChange(c)}>{changeLabel(c, t)}</button>
      {/each}
    </div>

    <h3 id="{titleId}-until">{t('diet.until')}</h3>
    <div class="seg wrap" role="group" aria-labelledby="{titleId}-until">
      <button type="button" aria-pressed={until === 'next'} onclick={() => (until = 'next')}>{t('diet.untilNext')}</button>
      <button type="button" aria-pressed={until === 'count'} onclick={() => (until = 'count')}>{t('diet.untilCount')}</button>
      {#if when !== 'future'}
        <button type="button" aria-pressed={until === 'today'} onclick={() => (until = 'today')}>{t('diet.untilToday')}</button>
      {/if}
    </div>
    {#if until === 'count'}
      <div class="stepper">
        <button type="button" aria-label={t('diet.oneMealLess')} disabled={count <= 1} onclick={() => (count = Math.max(1, count - 1))}>−</button>
        <b aria-live="polite">{count}</b>
        <button type="button" aria-label={t('diet.oneMealMore')} disabled={count >= 999} onclick={() => (count = Math.min(999, count + 1))}>+</button>
        <span class="muted small">{t(count === 1 ? 'diet.meal1' : 'diet.meals')}</span>
      </div>
    {/if}
    {#if endText}<p class="muted small end">{endText}</p>{/if}
    {#if until === 'next'}<p class="muted small end">{t('diet.untilNextHint')}</p>{/if}

    <label class="field">
      <span>{t('diet.noteOptional')}</span>
      <input bind:value={note} maxlength="200" autocomplete="off" placeholder={t('diet.notePh')} />
    </label>
    {#if tried && !valid}<p class="msg-error" role="alert">{t('diet.pickVariant')}</p>{/if}

    <button type="button" class="btn primary" onclick={apply} disabled={saving}>{t('common.save')}</button>
    <button type="button" class="btn" onclick={() => (open = false)}>{t('common.cancel')}</button>
  </div>
</dialog>

<style>
  dialog {
    border: 0;
    background: var(--surface);
    color: var(--ink);
    padding: 0;
  }
  dialog::backdrop {
    background: var(--scrim);
  }
  .sheet {
    width: 100%;
    max-width: 520px;
    margin: auto auto 0;
    border-radius: 20px 20px 0 0;
    max-height: 90vh;
    overflow: auto;
  }
  .inner {
    padding: 0 20px calc(16px + env(safe-area-inset-bottom));
  }
  h2 {
    margin: 0 0 10px;
    font-size: 20px;
  }
  h3 {
    margin: 16px 0 6px;
    font-size: 13px;
    font-weight: 600;
    color: var(--muted);
  }
  .small {
    font-size: 13px;
  }
  .now {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .pill {
    display: inline-flex;
    gap: 6px;
    align-items: center;
    padding: 4px 10px;
    border-radius: 999px;
    font-size: 14px;
    background: var(--sw-bg, var(--seg-bg));
    color: var(--sw-ink, var(--ink));
  }
  .pill.empty {
    color: var(--muted);
  }
  .starting {
    list-style: none;
    margin: 0;
    padding: 0;
    border: 1px solid var(--border);
    border-radius: 12px;
  }
  .starting li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 2px 4px 2px 12px;
    font-size: 14px;
  }
  .starting li + li {
    border-top: 1px solid var(--border);
  }
  .icon {
    width: 44px;
    height: 44px;
    border: 0;
    background: none;
    color: var(--danger);
    display: flex;
    align-items: center;
    justify-content: center;
    flex: none;
  }
  .seg.wrap {
    flex-wrap: wrap;
  }
  .seg.wrap button {
    flex: 1 1 auto;
    padding: 0 10px;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .chips button {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 40px;
    padding: 0 12px 0 6px;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-size: 14px;
  }
  .chips button:not(:has(.sw)) {
    padding: 0 12px;
  }
  .chips button[aria-pressed='true'] {
    border-color: var(--accent);
    box-shadow: inset 0 0 0 1px var(--accent);
    font-weight: 700;
  }
  .sw {
    min-width: 28px;
    height: 28px;
    padding: 0 4px;
    box-sizing: border-box;
    border-radius: 999px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 12px;
    font-weight: 700;
    background: var(--seg-bg);
  }
  .stepper {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-top: 10px;
  }
  .stepper button {
    width: 44px;
    height: 44px;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--surface);
    color: var(--accent);
    font-size: 20px;
  }
  .stepper b {
    min-width: 2ch;
    text-align: center;
    font-size: 18px;
  }
  .end {
    margin: 6px 0 0;
  }
  .field {
    margin-top: 16px;
  }
  .btn.primary {
    margin-top: 16px;
  }
</style>
