<script lang="ts">
  import { onMount } from 'svelte';
  import ConfirmDialog from '../lib/components/ConfirmDialog.svelte';
  import Icon from '../lib/components/Icon.svelte';
  import { deleteSupplement, dietQuery, getSupplement, petQuery, saveSupplement, setSupplementActive } from '../lib/data';
  import { takeMealChip, takeText, unitFor } from '../lib/dietText';
  import { eurosInput, formatDate, formatEuros, formatNumber, parseDecimal, parseEuros } from '../lib/format';
  import { locale, t } from '../lib/i18n/index.svelte';
  import { weekdayName } from '../lib/reminderText';
  import { back, href } from '../lib/router.svelte';
  import { sameTakes, TAKE_MEALS, today, weeklyAmount, type Supplement, type SupplementDosage, type SupplementTake, type TakeMeal } from '../lib/schema';

  let { id, supplementId }: { id: string; supplementId: string | null } = $props();

  const pet = $derived(petQuery(id));
  const diet = dietQuery();
  const day0 = today();

  type DaysKind = 'daily' | 'every' | 'weekdays';
  type TakeRow = { key: string; dose: string; meal: TakeMeal; kind: DaysKind; every: string; days: number[] };

  let product = $state('');
  let unit = $state('');
  let units = $state('');
  let price = $state('');
  let rows = $state<TakeRow[]>([]);
  let fromDate = $state(day0);
  let note = $state('');
  let isActive = $state(true);
  let wasActive = $state(true);
  let current = $state<SupplementDosage | null>(null);
  let history = $state<SupplementDosage[]>([]);
  let loaded = $state(false);
  let missing = $state(false);
  let submitted = $state(false);
  let saving = $state(false);
  let saveError = $state(false);
  let confirmDelete = $state(false);

  const key = () => Math.random().toString(36).slice(2);
  const rowOf = (tk: SupplementTake | null): TakeRow => ({
    key: key(),
    dose: tk ? formatNumber(tk.dose, locale()) : '1',
    meal: tk?.meal ?? 'first',
    kind: !tk || (tk.days.unit === 'days' && tk.days.every === 1) ? 'daily' : tk.days.unit === 'days' ? 'every' : 'weekdays',
    every: tk && tk.days.unit === 'days' && tk.days.every > 1 ? String(tk.days.every) : '2',
    days: tk && tk.days.unit === 'weeks' ? [...tk.days.days] : [1, 3, 5, 7],
  });

  onMount(async () => {
    if (supplementId) {
      const got = await getSupplement(supplementId, id);
      if (!got) missing = true;
      else {
        const s = got.supplement;
        product = s.product;
        unit = s.unit;
        units = s.unitsPerPackage ? formatNumber(s.unitsPerPackage, locale()) : '';
        price = eurosInput(s.packagePrice, locale());
        isActive = wasActive = s.active;
        history = got.dosages;
        current = got.dosages.find((d) => d.toDate === null) ?? got.dosages[0] ?? null;
        rows = (current?.takes ?? []).map(rowOf);
        note = current?.note ?? '';
        fromDate = current && current.fromDate > day0 ? current.fromDate : day0;
      }
    }
    if (!rows.length) rows = [rowOf(null)];
    loaded = true;
  });

  /* ─── Takes ─── */
  const takes = $derived(
    rows.map((r): SupplementTake | null => {
      const dose = parseDecimal(r.dose);
      const every = Number(r.every);
      if (dose === null) return null;
      if (r.kind === 'every' && !(Number.isInteger(every) && every >= 2 && every <= 999)) return null;
      if (r.kind === 'weekdays' && !r.days.length) return null;
      const days: SupplementTake['days'] =
        r.kind === 'weekdays' ? { unit: 'weeks', days: [...r.days].sort((a, b) => a - b) } : { unit: 'days', every: r.kind === 'every' ? every : 1 };
      return { dose, meal: r.meal, days };
    }),
  );
  const validTakes = $derived(takes.every((x) => x !== null) ? (takes as SupplementTake[]) : null);
  const perDay = $derived($pet?.mealsPerDay ?? 2);
  const week = $derived(validTakes ? weeklyAmount(validTakes, perDay) : null);
  const takesChanged = $derived(!current || !validTakes || !sameTakes(current.takes, validTakes) || current.note !== note.trim());
  const editingTakes = $derived(isActive && wasActive);

  const unitsN = $derived(units.trim() ? parseDecimal(units) : null);
  const priceN = $derived(price.trim() ? parseEuros(price) : null);
  const errors = $derived({
    product: !product.trim(),
    unit: !unit.trim(),
    units: !!units.trim() && unitsN === null,
    price: !!price.trim() && priceN === null,
    takes: editingTakes && !validTakes,
    from: !fromDate || (!!current && current.toDate === null && fromDate < current.fromDate),
  });
  const ok = $derived(!Object.values(errors).some(Boolean));
  const dailyCost = $derived(week !== null && unitsN && priceN !== null ? (week / 7) * (priceN / unitsN) : null);

  /* ─── Suggestions: a product already used (by any pet) fills its unit, package and price ─── */
  const known = $derived.by(() => {
    const m = new Map<string, Supplement>();
    for (const s of [...($diet?.supplements ?? [])].sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))) m.set(s.product.trim().toLocaleLowerCase(), s);
    return m;
  });
  function fillFromKnown() {
    const s = known.get(product.trim().toLocaleLowerCase());
    if (!s) return;
    if (!unit.trim()) unit = s.unit;
    if (!units.trim() && s.unitsPerPackage) units = formatNumber(s.unitsPerPackage, locale());
    if (!price.trim() && s.packagePrice !== null) price = eurosInput(s.packagePrice, locale());
  }
  const UNITS = ['unit.capsule', 'unit.tablet', 'unit.g', 'unit.ml', 'unit.cm', 'unit.sachet', 'unit.drop'] as const;

  const toggleDay = (r: TakeRow, d: number) => (r.days = r.days.includes(d) ? r.days.filter((x) => x !== d) : [...r.days, d]);
  const leave = () => back(href.diet(id));

  async function onSave(e: SubmitEvent) {
    e.preventDefault();
    submitted = true;
    if (!ok) return;
    saving = true;
    saveError = false;
    try {
      const input = { product, unit, unitsPerPackage: unitsN, packagePrice: priceN };
      // An inactive one keeps its dosage history; reactivating reopens it with its last takes.
      const ts = editingTakes || !supplementId ? validTakes! : (current?.takes ?? validTakes!);
      const sid = await saveSupplement(id, input, ts, fromDate, editingTakes ? note : (current?.note ?? ''), supplementId);
      if (supplementId && isActive !== wasActive) await setSupplementActive(sid, isActive);
      leave();
    } catch {
      saveError = true;
    } finally {
      saving = false;
    }
  }

  async function onDelete() {
    if (!supplementId) return;
    await deleteSupplement(supplementId);
    confirmDelete = false;
    leave();
  }

  const shortDate = (d: string) => formatDate(d, locale(), { day: 'numeric', month: 'short', year: 'numeric' });
  const unitShown = $derived(unit.trim() || t('unit.unit'));
</script>

<main class="page">
  <button type="button" class="back" onclick={leave}><Icon name="back" size={20} />{t('common.cancel')}</button>
  <div class="eyebrow">{$pet?.name ?? ''}</div>
  <h1>{t(supplementId ? 'supp.edit' : 'supp.new')}</h1>

  {#if missing}
    <p class="muted">{t('supp.notFound')}</p>
  {:else if loaded}
    <form onsubmit={onSave} novalidate>
      <datalist id="known-supplements">
        {#each [...known.values()] as s (s.id)}<option value={s.product}></option>{/each}
      </datalist>
      <datalist id="units">
        {#each UNITS as u (u)}<option value={t(u)}></option>{/each}
      </datalist>
      <label class="field">
        <span>{t('supp.product')}</span>
        <input bind:value={product} list="known-supplements" maxlength="60" autocomplete="off" onchange={fillFromKnown} aria-invalid={submitted && errors.product} />
        {#if submitted && errors.product}<p class="msg-error">{t('supp.productRequired')}</p>{/if}
      </label>
      <div class="grid2">
        <label class="field">
          <span>{t('supp.unit')}</span>
          <input bind:value={unit} list="units" maxlength="20" autocomplete="off" placeholder={t('unit.capsule')} aria-invalid={submitted && errors.unit} />
        </label>
        <label class="field">
          <span>{t('supp.unitsPerPackage')}</span>
          <input bind:value={units} inputmode="decimal" autocomplete="off" placeholder={t('common.optional')} aria-invalid={errors.units} />
        </label>
      </div>
      {#if submitted && errors.unit}<p class="msg-error field-msg">{t('supp.unitRequired')}</p>{/if}
      <label class="field">
        <span>{t('supp.packagePrice')}</span>
        <input bind:value={price} inputmode="decimal" autocomplete="off" placeholder={t('common.optional')} aria-invalid={errors.price} />
      </label>

      {#if editingTakes || !supplementId}
        <h2 class="section">{t('supp.dosage')}</h2>
        <ul class="takes">
          {#each rows as r, i (r.key)}
            {@const bad = submitted && takes[i] === null}
            <li class="card">
              <div class="top">
                <label class="dose">
                  <span>{t('supp.dose')}</span>
                  <input class="input" bind:value={r.dose} inputmode="decimal" autocomplete="off" aria-invalid={bad && parseDecimal(r.dose) === null} />
                </label>
                <span class="unit">{unitFor(unitShown, parseDecimal(r.dose) ?? 1, locale())}</span>
                {#if rows.length > 1}
                  <button type="button" class="icon" aria-label={t('supp.removeTake', { n: i + 1 })} onclick={() => (rows = rows.filter((x) => x.key !== r.key))}><Icon name="x" size={20} /></button>
                {/if}
              </div>
              <div class="lbl" id="meal-{r.key}">{t('supp.withMeal')}</div>
              <div class="chips" role="group" aria-labelledby="meal-{r.key}">
                {#each TAKE_MEALS as m (m)}
                  <button type="button" aria-pressed={r.meal === m} onclick={() => (r.meal = m)}>{takeMealChip(m, t)}</button>
                {/each}
              </div>
              <div class="lbl" id="days-{r.key}">{t('supp.onDays')}</div>
              <div class="chips" role="group" aria-labelledby="days-{r.key}">
                <button type="button" aria-pressed={r.kind === 'daily'} onclick={() => (r.kind = 'daily')}>{t('diet.everyDay')}</button>
                <button type="button" aria-pressed={r.kind === 'every'} onclick={() => (r.kind = 'every')}>{t('supp.everyN')}</button>
                <button type="button" aria-pressed={r.kind === 'weekdays'} onclick={() => (r.kind = 'weekdays')}>{t('supp.someDays')}</button>
              </div>
              {#if r.kind === 'every'}
                <label class="every">
                  <span>{t('supp.every')}</span>
                  <input class="input" bind:value={r.every} inputmode="numeric" autocomplete="off" aria-invalid={bad} />
                  <span>{t('supp.days')}</span>
                </label>
                <p class="note">{t('supp.everyHint', { date: shortDate(fromDate) })}</p>
              {:else if r.kind === 'weekdays'}
                <div class="weekdays" role="group" aria-label={t('supp.someDays')}>
                  {#each [1, 2, 3, 4, 5, 6, 7] as d (d)}
                    <button type="button" aria-pressed={r.days.includes(d)} aria-label={weekdayName(d, locale())} onclick={() => toggleDay(r, d)}>{weekdayName(d, locale(), 'narrow')}</button>
                  {/each}
                </div>
              {/if}
              {#if bad}<p class="msg-error">{t('supp.takeInvalid')}</p>{/if}
            </li>
          {/each}
        </ul>
        <button type="button" class="btn add" onclick={() => rows.push({ ...rowOf(null), meal: 'last' })}><Icon name="plus" size={18} />{t('supp.addTake')}</button>
        {#if week !== null}
          <p class="note">
            {t('supp.inTotal', { n: formatNumber(Math.round(week * 10) / 10, locale()), unit: unitFor(unitShown, week, locale()) })}{dailyCost !== null ? ` · ${t('diet.perDayCost', { c: formatEuros(Math.round(dailyCost), locale()) })}` : ''}
          </p>
        {/if}

        {#if !supplementId || takesChanged}
          <label class="field from">
            <span>{t(supplementId ? 'supp.changeFrom' : 'supp.from')}</span>
            <input type="date" bind:value={fromDate} min={current && current.toDate === null ? current.fromDate : undefined} aria-invalid={submitted && errors.from} />
            {#if supplementId}<p class="note">{t('supp.changeHint')}</p>{/if}
          </label>
        {/if}
        <label class="field">
          <span>{t('diet.noteOptional')}</span>
          <input bind:value={note} maxlength="200" autocomplete="off" />
        </label>
      {/if}

      {#if history.length}
        <h2 class="section">{t('supp.history')}</h2>
        <ul class="list hist">
          {#each history as d (d.id)}
            <li class="row">
              <span>
                <span class="label">{shortDate(d.fromDate)} → {d.toDate ? shortDate(d.toDate) : t('supp.now')}</span>
                {#each d.takes as tk, k (k)}<span class="sub block">{takeText(tk, unit || t('unit.unit'), t, locale())}</span>{/each}
              </span>
            </li>
          {/each}
        </ul>
      {/if}

      {#if supplementId}
        <h2 class="section">{t('variant.status')}</h2>
        <div class="seg" role="group" aria-label={t('variant.status')}>
          <button type="button" aria-pressed={isActive} onclick={() => (isActive = true)}>{t('supp.active')}</button>
          <button type="button" aria-pressed={!isActive} onclick={() => (isActive = false)}>{t('supp.inactive')}</button>
        </div>
        <p class="note">{t(wasActive ? 'supp.deactivateHint' : 'supp.reactivateHint')}</p>
      {/if}

      <div class="form-actions">
        <button type="submit" class="btn primary" disabled={saving}>{t('common.save')}</button>
        {#if supplementId}
          <button type="button" class="btn danger" onclick={() => (confirmDelete = true)}><Icon name="trash" size={18} />{t('common.delete')}</button>
        {/if}
      </div>
      {#if submitted && !ok}<p class="msg-error" role="alert">{t('supp.fixErrors')}</p>{/if}
      {#if saveError}<p class="msg-error" role="alert">{t('common.saveFailed')}</p>{/if}
    </form>
  {/if}
</main>

<ConfirmDialog bind:open={confirmDelete} title={t('supp.deleteTitle')} confirmLabel={t('common.delete')} danger onconfirm={onDelete}>
  <p>{t('supp.deleteBody', { name: product.trim() })}</p>
</ConfirmDialog>

<style>
  .field-msg {
    margin: -8px 0 12px;
  }
  .takes {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .takes .card {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .top {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .dose {
    display: flex;
    align-items: center;
    gap: 8px;
    font-weight: 600;
  }
  .dose .input {
    width: 72px;
    text-align: center;
    padding: 0 6px;
  }
  .unit {
    flex: 1;
    min-width: 0;
  }
  .icon {
    width: 44px;
    height: 44px;
    border: 0;
    background: none;
    color: var(--muted);
    display: flex;
    align-items: center;
    justify-content: center;
    flex: none;
  }
  .lbl {
    font-size: 13px;
    font-weight: 600;
    color: var(--muted);
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .chips button {
    min-height: 40px;
    padding: 0 12px;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-size: 14px;
  }
  .chips button[aria-pressed='true'] {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--on-accent);
    font-weight: 600;
  }
  .every {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .every .input {
    width: 72px;
    text-align: center;
    padding: 0 6px;
  }
  .weekdays {
    display: flex;
    gap: 6px;
  }
  .weekdays button {
    flex: 1;
    min-width: 0;
    height: 44px;
    padding: 0;
    border: 1px solid var(--border);
    border-radius: 50%;
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-weight: 700;
    text-transform: uppercase;
  }
  .weekdays button[aria-pressed='true'] {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--on-accent);
  }
  .add {
    margin-top: 10px;
  }
  .from {
    margin-top: 14px;
  }
  .block {
    display: block;
  }
  .hist .row {
    align-items: flex-start;
  }
  .note {
    margin-top: 6px;
  }
</style>
