<script lang="ts">
  import BackLink from '../lib/components/BackLink.svelte';
  import DietCalendar from '../lib/components/DietCalendar.svelte';
  import DietChangeSheet from '../lib/components/DietChangeSheet.svelte';
  import Icon from '../lib/components/Icon.svelte';
  import { dietQuery, petQuery, setMealsPerDay } from '../lib/data';
  import { amountText, changeLabel, everyDay, mealName, takeText } from '../lib/dietText';
  import { formatDate, formatEuros, formatNumber } from '../lib/format';
  import { locale, t } from '../lib/i18n/index.svelte';
  import { href, replaceTo } from '../lib/router.svelte';
  import {
    addDays,
    gramsOn,
    lastSupplementDate,
    lastVariantDate,
    MAX_MEALS,
    nextSupplementDate,
    petVariants,
    resolveMeals,
    takesOn,
    today,
    totalCost,
    unitCost,
    variantColours,
    variantDayCost,
    variantLabels,
    weeklyAmount,
    type Cost,
    type Meal,
    type SupplementDosage,
  } from '../lib/schema';
  import { keep, recall } from '../lib/viewMemory';

  let { id, view }: { id: string; view: 'diet' | 'calendar' } = $props();

  const pet = $derived(petQuery(id));
  const diet = dietQuery();
  const day0 = today();

  const perDay = $derived($pet?.mealsPerDay ?? 2);
  const variants = $derived(petVariants($diet?.variants ?? [], id));
  const labels = $derived(variantLabels(variants));
  const colours = $derived(variantColours(variants));
  const byId = $derived(new Map(variants.map((v) => [v.id, v])));
  const foods = $derived($diet?.foods ?? []);
  const segments = $derived(($diet?.segments ?? []).filter((s) => s.petId === id));
  const supplements = $derived(($diet?.supplements ?? []).filter((s) => s.petId === id).sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
  const supIds = $derived(new Set(supplements.map((s) => s.id)));
  const dosages = $derived(($diet?.dosages ?? []).filter((d) => supIds.has(d.supplementId)));

  /* ─── The day card ─── */
  let day = $state(recall<string | null>('day', null) ?? day0);
  keep('day', () => (day === day0 ? null : day));
  const dayMeals = $derived(resolveMeals(segments, perDay, day, day));
  const allSame = $derived(dayMeals.every((m) => m.variantId === dayMeals[0]?.variantId && m.change === dayMeals[0]?.change && m.note === dayMeals[0]?.note));
  const recorded = $derived(dayMeals.some((m) => m.variantId || m.change));
  const grams = $derived(Math.round(gramsOn(dayMeals, variants, perDay)));
  const dayTakes = $derived(takesOn(supplements, dosages, id, day, perDay));
  const supById = $derived(new Map(supplements.map((s) => [s.id, s])));
  const dayTitle = $derived.by(() => {
    const s = formatDate(day, locale(), { weekday: 'long', day: 'numeric', month: 'long' });
    const rel = day === day0 ? t('diet.today') : day === addDays(day0, 1) ? t('diet.tomorrow') : day === addDays(day0, -1) ? t('diet.yesterday') : '';
    return rel ? `${rel} · ${s}` : s;
  });
  const mealWhat = (m: Meal) =>
    m.change === 'other_food' && !m.variantId ? changeLabel('other_food', t) : m.variantId ? (byId.get(m.variantId)?.name ?? '?') : t('diet.nothing');

  /* ─── Lists ─── */
  const longMeals = $derived(resolveMeals(segments, perDay, addDays(day0, -365), day0));
  const lastEaten = $derived(lastVariantDate(longMeals, day0));
  const lastGiven = $derived(lastSupplementDate(dosages, day0));
  const nextGiven = $derived(nextSupplementDate(dosages, day0));
  const shortDate = (d: string) =>
    d === day0 ? t('diet.todayShort') : formatDate(d, locale(), d.slice(0, 4) === day0.slice(0, 4) ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' });
  const foodsOf = (vid: string) => foods.filter((f) => f.variantId === vid).sort((a, b) => b.percent - a.percent || a.createdAt.localeCompare(b.createdAt));
  const currentDosage = (sid: string): SupplementDosage | undefined =>
    dosages.filter((d) => d.supplementId === sid).sort((a, b) => b.fromDate.localeCompare(a.fromDate))[0];

  /* ─── Cost (last 30 days) ─── */
  const windowMeals = $derived(resolveMeals(segments, perDay, addDays(day0, -29), day0));
  const cost = $derived(totalCost({ meals: windowMeals, variants, foods, mealsPerDay: perDay, supplements, dosages, petId: id, from: addDays(day0, -29), to: day0 }));
  const noFood = $derived(!windowMeals.some((m) => m.variantId && m.change !== 'other_food'));
  const windowFed = $derived(windowMeals.filter((m) => m.variantId || m.change));
  const shares = $derived(
    variants
      .map((v) => ({ v, n: windowFed.filter((m) => m.variantId === v.id).length }))
      .filter((x) => x.n)
      .map((x) => ({ v: x.v, pct: Math.round((x.n / windowFed.length) * 100) })),
  );
  const money = (c: number) => formatEuros(Math.round(c), locale());
  const cell = (c: Cost | null, k: keyof Cost) => (c ? money(c[k]) : '—');
  const names = (l: string[]) => new Intl.ListFormat(locale(), { type: 'conjunction' }).format(l);
  // Rows marked with an asterisk: something in them has no price yet (or the food is not recorded).
  const costRows = $derived([
    { key: 'food', label: t('diet.costFood'), cost: cost.food, partial: cost.missing.food.length > 0 || noFood },
    { key: 'supplements', label: t('diet.costSupplements'), cost: cost.supplements, partial: cost.missing.supplements.length > 0 },
    { key: 'total', label: t('diet.costTotal'), cost: cost.total, partial: cost.missing.food.length > 0 || cost.missing.supplements.length > 0 || noFood },
  ]);

  /* ─── Change sheet ─── */
  let sheetOpen = $state(false);
  let sheetDate = $state(day0);
  function openSheet(d: string) {
    sheetDate = d;
    sheetOpen = true;
  }

  async function stepMeals(n: number) {
    const next = Math.min(MAX_MEALS, Math.max(1, perDay + n));
    if (next !== perDay) await setMealsPerDay(id, next);
  }
  // Folded lists of what is no longer given.
  let showVariants = $state(recall<boolean>('variants', false));
  let showSupplements = $state(recall<boolean>('supplements', false));
  keep('variants', () => showVariants);
  keep('supplements', () => showSupplements);
  const active = $derived(variants.filter((v) => v.active));
  const inactive = $derived(variants.filter((v) => !v.active));
  const activeSups = $derived(supplements.filter((s) => s.active));
  const inactiveSups = $derived(supplements.filter((s) => !s.active));
</script>

<main class="page">
  <BackLink href={href.pet(id)}>{$pet?.name ?? ''}</BackLink>
  <h1>{t('diet.title')}</h1>

  <div class="seg" role="group" aria-label={t('diet.title')}>
    <button type="button" aria-pressed={view === 'diet'} onclick={() => replaceTo(href.diet(id))}>{t('diet.tabDiet')}</button>
    <button type="button" aria-pressed={view === 'calendar'} onclick={() => replaceTo(href.dietCalendar(id))}>{t('diet.tabCalendar')}</button>
  </div>

  {#if $pet === null}
    <p class="muted">{t('pet.notFound')}</p>
  {:else if $pet && $diet}
    {#if view === 'calendar'}
      <div class="spacer"></div>
      <DietCalendar {segments} {perDay} {variants} {labels} {colours} onpick={openSheet} />
      <h2 class="section">{t('diet.last30')}</h2>
      {#if windowFed.length}
        <ul class="list summary">
          {#each shares as sh (sh.v.id)}
            <li class="row">
              <span class="name"><span class="sw" style:background="var(--variant-{colours.get(sh.v.id)}-bg)" style:color="var(--variant-{colours.get(sh.v.id)}-ink)">{labels.get(sh.v.id)}</span>{sh.v.name}</span>
              <span class="value">{t('diet.mealsShare', { pct: sh.pct })}</span>
            </li>
          {/each}
          <li class="row">
            <span class="name">{t('diet.mealsWithChanges')}</span>
            <span class="value">{windowFed.filter((m) => m.change).length}</span>
          </li>
        </ul>
      {:else}
        <p class="muted">{t('diet.nothingRecorded')}</p>
      {/if}
    {:else}
      <!-- What to give on a day -->
      <div class="day-head">
        <h2 class="section">{dayTitle}</h2>
        <div class="day-nav">
          <button type="button" aria-label={t('diet.prevDay')} onclick={() => (day = addDays(day, -1))}><Icon name="back" size={18} /></button>
          <button type="button" aria-label={t('diet.nextDay')} onclick={() => (day = addDays(day, 1))}><Icon name="chevron" size={18} /></button>
        </div>
      </div>
      <div class="card daycard">
        {#if !variants.length}
          <p class="muted">{t('diet.noVariants')}</p>
        {:else if !recorded}
          <p class="muted">{t('diet.notRecorded')}</p>
        {:else if allSame}
          {@const m = dayMeals[0]}
          <div class="food">
            {#if m.variantId}<span class="sw big" style:background="var(--variant-{colours.get(m.variantId)}-bg)" style:color="var(--variant-{colours.get(m.variantId)}-ink)">{labels.get(m.variantId)}</span>{/if}
            <span class="fname">{mealWhat(m)}</span>
            {#if grams}<span class="grams">{t('diet.gramsDay', { g: formatNumber(grams, locale()) })}</span>{/if}
          </div>
          <div class="sub">{perDay === 1 ? t('diet.oneMeal') : t('diet.inMeals', { n: perDay })}</div>
          {#if m.change && m.change !== 'other_food'}<div class="chg">{changeLabel(m.change, t)}{m.note ? ` · ${m.note}` : ''}</div>
          {:else if m.note}<div class="chg">{m.note}</div>{/if}
        {:else}
          <ul class="per-meal">
            {#each dayMeals as m (m.meal)}
              <li>
                <span class="mname">{mealName(m.meal, t)}</span>
                <span class="fname">
                  {#if m.variantId}<span class="sw" style:background="var(--variant-{colours.get(m.variantId)}-bg)" style:color="var(--variant-{colours.get(m.variantId)}-ink)">{labels.get(m.variantId)}</span>{/if}
                  {mealWhat(m)}{m.change && m.change !== 'other_food' ? ` · ${changeLabel(m.change, t)}` : ''}
                </span>
              </li>
            {/each}
          </ul>
          {#if grams}<div class="sub">{t('diet.gramsTotal', { g: formatNumber(grams, locale()), n: perDay })}</div>{/if}
        {/if}

        {#each dayTakes.meals as items, i (i)}
          {#if items.length}
            <div class="takes">
              <div class="pill">{mealName(i + 1, t)}{perDay > 1 && i === perDay - 1 ? ` · ${t('diet.last')}` : ''}</div>
              {#each items as it (it.supplementId)}
                {@const s = supById.get(it.supplementId)}
                {#if s}<div class="take"><span>{s.product}</span><span>{amountText(it.dose, s.unit, locale())}</span></div>{/if}
              {/each}
            </div>
          {/if}
        {/each}
        {#if dayTakes.free.length}
          <div class="takes">
            <div class="pill free">{t('diet.takeMeal.any')}</div>
            {#each dayTakes.free as it (it.supplementId)}
              {@const s = supById.get(it.supplementId)}
              {#if s}<div class="take"><span>{s.product}</span><span>{amountText(it.dose, s.unit, locale())}</span></div>{/if}
            {/each}
          </div>
        {/if}

        {#if variants.length}
          <button type="button" class="btn small change-btn" onclick={() => openSheet(day)}><Icon name="edit" size={18} />{t('diet.recordChange')}</button>
        {/if}
      </div>

      <div class="list meals-row">
        <div class="row">
          <span>
            <span class="label">{t('diet.mealsPerDay')}</span>
            <span class="sub block">{t('diet.mealsPerDayHint')}</span>
          </span>
          <span class="stepper">
            <button type="button" aria-label={t('diet.oneMealLessDay')} disabled={perDay <= 1} onclick={() => stepMeals(-1)}>−</button>
            <b aria-live="polite">{perDay}</b>
            <button type="button" aria-label={t('diet.oneMealMoreDay')} disabled={perDay >= MAX_MEALS} onclick={() => stepMeals(1)}>+</button>
          </span>
        </div>
      </div>

      <h2 class="section">{t('diet.variants')}</h2>
      {#if active.length}
        <ul class="cards">
          {#each active as v (v.id)}
            {@const c = variantDayCost(v, foods)}
            {@const last = lastEaten.get(v.id)}
            <li>
              <a class="card item" href={href.variantEdit(id, v.id)}>
                <span class="sw big" style:background="var(--variant-{colours.get(v.id)}-bg)" style:color="var(--variant-{colours.get(v.id)}-ink)">{labels.get(v.id)}</span>
                <span class="what">
                  <span class="name">{v.name}</span>
                  <span class="sub">{t('diet.gramsDay', { g: formatNumber(v.gramsPerDay, locale()) })} · {c.cents === null ? t('diet.noPrice') : c.missing.length ? t('diet.perDayPartial', { c: money(c.cents), list: names(c.missing) }) : t('diet.perDayCost', { c: money(c.cents) })}</span>
                  <span class="sub">{foodsOf(v.id).map((f) => `${f.product} ${formatNumber(f.percent, locale())} %`).join(' · ')}</span>
                  <span class="sub">{last ? t('diet.lastEaten', { date: shortDate(last) }) : t('diet.neverEaten')}</span>
                </span>
                <Icon name="chevron" size={18} />
              </a>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="muted">{t('diet.noVariantsYet')}</p>
      {/if}
      {#if inactive.length}
        <details class="inactive" bind:open={showVariants}>
          <summary>{t('diet.inactiveVariants', { n: inactive.length })}</summary>
          <ul class="cards">
            {#each inactive as v (v.id)}
              {@const last = lastEaten.get(v.id)}
              <li>
                <a class="card item off" href={href.variantEdit(id, v.id)}>
                  <span class="sw big" style:background="var(--variant-{colours.get(v.id)}-bg)" style:color="var(--variant-{colours.get(v.id)}-ink)">{labels.get(v.id)}</span>
                  <span class="what">
                    <span class="name">{v.name}</span>
                    <span class="sub">{last ? t('diet.lastEaten', { date: shortDate(last) }) : t('diet.neverEaten')}</span>
                  </span>
                  <Icon name="chevron" size={18} />
                </a>
              </li>
            {/each}
          </ul>
        </details>
      {/if}

      <h2 class="section">{t('diet.supplements')}</h2>
      {#if activeSups.length}
        <ul class="cards">
          {#each activeSups as s (s.id)}
            {@const d = currentDosage(s.id)}
            {@const u = unitCost(s)}
            {@const next = nextGiven.get(s.id)}
            <li>
              <a class="card item" href={href.supplementEdit(id, s.id)}>
                <span class="what">
                  <span class="name">{s.product}</span>
                  {#if d}
                    {#each d.takes as tk, i (i)}<span class="line">{takeText(tk, s.unit, t, locale())}</span>{/each}
                    {@const week = weeklyAmount(d.takes, perDay)}
                    <span class="sub">
                      {t('diet.perWeek', { n: amountText(Math.round(week * 10) / 10, s.unit, locale()) })} · {u === null ? t('diet.noPrice') : t('diet.perDayCost', { c: money((week / 7) * u) })}
                    </span>
                  {/if}
                  {#if next && d && !everyDay(d.takes)}<span class="sub">{t('diet.nextDose', { date: shortDate(next) })}</span>{/if}
                </span>
                <Icon name="chevron" size={18} />
              </a>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="muted">{t('diet.noSupplements')}</p>
      {/if}
      {#if inactiveSups.length}
        <details class="inactive" bind:open={showSupplements}>
          <summary>{t('diet.inactiveSupplements', { n: inactiveSups.length })}</summary>
          <ul class="cards">
            {#each inactiveSups as s (s.id)}
              {@const last = lastGiven.get(s.id)}
              <li>
                <a class="card item off" href={href.supplementEdit(id, s.id)}>
                  <span class="what">
                    <span class="name">{s.product}</span>
                    <span class="sub">{last ? t('diet.lastDose', { date: shortDate(last) }) : t('diet.neverGiven')}</span>
                  </span>
                  <Icon name="chevron" size={18} />
                </a>
              </li>
            {/each}
          </ul>
        </details>
      {/if}

      <h2 class="section">{t('diet.costTitle')}</h2>
      <div class="card costs">
        <table>
          <thead>
            <tr><th scope="col"></th><th scope="col">{t('diet.perDay')}</th><th scope="col">{t('diet.costPerWeek')}</th><th scope="col">{t('diet.perMonth')}</th></tr>
          </thead>
          <tbody>
            {#each costRows as r (r.key)}
              <tr class:total={r.key === 'total'}><th scope="row">{r.label}{#if r.partial}<span class="star">*</span>{/if}</th><td>{cell(r.cost, 'perDay')}</td><td>{cell(r.cost, 'perWeek')}</td><td>{cell(r.cost, 'perMonth')}</td></tr>
            {/each}
          </tbody>
        </table>
      </div>
      {#if cost.missing.food.length || cost.missing.supplements.length}
        <div class="warn" role="note">
          <p>* {t('diet.missingPrices')}</p>
          {#if cost.missing.food.length}<p><b>{t('diet.costFood')}:</b> {names(cost.missing.food)}.</p>{/if}
          {#if cost.missing.supplements.length}<p><b>{t('diet.costSupplements')}:</b> {names(cost.missing.supplements)}.</p>{/if}
          <p>{t('diet.missingHint')}</p>
        </div>
      {/if}
      {#if noFood}<div class="warn" role="note"><p>* {t('diet.costNeedsCalendar')}</p></div>{/if}
      <p class="note">{t('diet.costHint')}</p>

      <div class="form-actions">
        <a class="btn primary" href={href.variantNew(id)}><Icon name="plus" size={18} />{t('diet.newVariant')}</a>
        <a class="btn" href={href.supplementNew(id)}><Icon name="plus" size={18} />{t('diet.newSupplement')}</a>
      </div>
    {/if}
  {/if}
</main>

{#if $pet}
  <DietChangeSheet bind:open={sheetOpen} date={sheetDate} petId={id} {perDay} {variants} {labels} {colours} {segments} />
{/if}

<style>
  .spacer {
    height: 12px;
  }
  .day-head {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 8px;
  }
  .day-head h2.section {
    margin-bottom: 8px;
  }
  .day-nav {
    display: flex;
    gap: 4px;
    margin-bottom: 4px;
  }
  .day-nav button {
    width: 44px;
    height: 36px;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--surface);
    color: var(--accent);
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .daycard {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .daycard p {
    margin: 0;
  }
  .food {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .fname {
    font-weight: 700;
    flex: 1;
    min-width: 0;
  }
  .grams {
    font-weight: 700;
    white-space: nowrap;
  }
  .sub {
    font-size: 13px;
    color: var(--muted);
  }
  .block {
    display: block;
  }
  .chg {
    font-size: 14px;
    font-weight: 600;
    color: var(--warning);
  }
  .per-meal {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .per-meal li {
    display: flex;
    gap: 10px;
    align-items: center;
    padding: 4px 0;
  }
  .per-meal .fname {
    display: inline-flex;
    align-items: center;
    gap: 8px;
  }
  .mname {
    flex: 0 0 auto;
    font-size: 13px;
    color: var(--muted);
    min-width: 64px;
  }
  .takes {
    border-top: 1px solid var(--border);
    padding-top: 8px;
  }
  .pill {
    display: inline-block;
    background: var(--soft);
    color: var(--ink);
    font-size: 13px;
    font-weight: 700;
    border-radius: 8px;
    padding: 2px 10px;
    margin-bottom: 4px;
  }
  .pill.free {
    background: var(--seg-bg);
  }
  .take {
    display: flex;
    justify-content: space-between;
    gap: 10px;
    padding: 3px 0;
    font-size: 15px;
  }
  .take span:last-child {
    white-space: nowrap;
  }
  .change-btn {
    margin-top: 4px;
  }
  .meals-row {
    margin-top: 12px;
  }
  .stepper {
    display: flex;
    align-items: center;
    gap: 10px;
    flex: none;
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
  .stepper button:disabled {
    opacity: 0.4;
  }
  .stepper b {
    min-width: 2ch;
    text-align: center;
    font-size: 18px;
  }
  .cards {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .item {
    display: flex;
    align-items: center;
    gap: 12px;
    color: var(--ink);
    text-decoration: none;
  }
  .item.off {
    opacity: 0.75;
  }
  .item > :global(svg) {
    color: var(--muted);
    flex: none;
  }
  .what {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .name {
    font-weight: 700;
  }
  .line {
    font-size: 14px;
  }
  .sw {
    min-width: 26px;
    height: 22px;
    padding: 0 5px;
    box-sizing: border-box;
    border-radius: 6px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 12px;
    font-weight: 700;
    flex: none;
  }
  .sw.big {
    min-width: 34px;
    height: 34px;
    border-radius: 10px;
    font-size: 13px;
  }
  .inactive {
    margin-top: 10px;
  }
  .inactive summary {
    min-height: 44px;
    display: flex;
    align-items: center;
    color: var(--accent);
    font-weight: 600;
    cursor: pointer;
  }
  .summary .name {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-weight: 600;
  }
  .summary {
    list-style: none;
    margin: 0;
  }
  .costs {
    padding: 6px 12px;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 14px;
  }
  thead th {
    font-size: 12px;
    color: var(--muted);
    font-weight: 600;
    text-align: right;
    padding: 6px 4px;
  }
  tbody tr {
    border-top: 1px solid var(--border);
  }
  tbody th {
    text-align: left;
    font-weight: 500;
    padding: 8px 4px;
  }
  td {
    text-align: right;
    padding: 8px 4px;
    white-space: nowrap;
  }
  .total th,
  .total td {
    font-weight: 700;
  }
  .warn {
    margin-top: 8px;
    background: var(--warning-bg);
    border: 1px solid var(--warning-border);
    border-radius: 12px;
    padding: 10px 12px;
    font-size: 13px;
  }
  .warn p {
    margin: 0;
  }
  .warn p + p {
    margin-top: 4px;
  }
  .star {
    color: var(--warning);
    font-weight: 700;
  }
</style>
