<script lang="ts">
  import { onMount } from 'svelte';
  import ConfirmDialog from '../lib/components/ConfirmDialog.svelte';
  import Icon from '../lib/components/Icon.svelte';
  import { deleteVariant, dietQuery, getVariant, petQuery, saveVariant, type FoodInput } from '../lib/data';
  import { eurosInput, formatEuros, formatNumber, parseDecimal, parseEuros } from '../lib/format';
  import { locale, t } from '../lib/i18n/index.svelte';
  import { back, href, replaceTo } from '../lib/router.svelte';
  import { petVariants, variantColours, variantDayCost, variantLabels, type DietVariant, type VariantFood } from '../lib/schema';

  let { id, variantId, from }: { id: string; variantId: string | null; from: string | null } = $props();

  const pet = $derived(petQuery(id));
  const diet = dietQuery();

  type FoodRow = { key: string; id: string | null; product: string; percent: string; size: string; price: string };
  let name = $state('');
  let grams = $state('');
  let isActive = $state(true);
  let rows = $state<FoodRow[]>([]);
  let original = $state<DietVariant | null>(null);
  let loaded = $state(false);
  let missing = $state(false);
  let submitted = $state(false);
  let saving = $state(false);
  let saveError = $state(false);
  let confirmDelete = $state(false);
  let inUse = $state(false);
  let alsoOthers = $state(false);

  const key = () => Math.random().toString(36).slice(2);
  const rowOf = (f: VariantFood | null): FoodRow => ({
    key: key(),
    id: f?.id ?? null,
    product: f?.product ?? '',
    percent: f ? formatNumber(f.percent, locale()) : '100',
    size: f?.packageSizeG ? formatNumber(f.packageSizeG, locale()) : '',
    price: f ? eurosInput(f.packagePrice, locale()) : '',
  });

  onMount(async () => {
    const source = variantId ?? from;
    if (source) {
      const got = await getVariant(source, id);
      if (!got) {
        if (variantId) missing = true;
      } else {
        const { variant: v, foods: fs } = got;
        name = v.name;
        grams = formatNumber(v.gramsPerDay, locale());
        isActive = variantId ? v.active : true;
        // A copy starts with the same foods as new ones (another flavour usually has its own product name and price).
        rows = fs.map((f) => ({ ...rowOf(f), id: variantId ? f.id : null }));
        if (variantId) original = v;
      }
    }
    if (!rows.length) rows = [rowOf(null)];
    loaded = true;
  });

  /* ─── Validation ─── */
  const gramsN = $derived(parseDecimal(grams));
  const parsed = $derived(
    rows.map((r) => ({
      r,
      percent: parseDecimal(r.percent),
      size: r.size.trim() ? parseDecimal(r.size) : null,
      price: r.price.trim() ? parseEuros(r.price) : null,
      badSize: !!r.size.trim() && parseDecimal(r.size) === null,
      badPrice: !!r.price.trim() && parseEuros(r.price) === null,
    })),
  );
  const mix = $derived(Math.round(parsed.reduce((s, p) => s + (p.percent ?? 0), 0) * 100) / 100);
  const errors = $derived({
    name: !name.trim(),
    grams: gramsN === null,
    foods: parsed.some((p) => !p.r.product.trim() || p.percent === null || p.percent > 100 || p.badSize || p.badPrice),
    mix: mix !== 100,
  });
  const ok = $derived(!errors.name && !errors.grams && !errors.foods && !errors.mix);

  /* ─── Cost preview ─── */
  const previewCost = $derived.by(() => {
    if (!ok) return null;
    const v = { id: 'x', gramsPerDay: gramsN!, petId: id, name, active: true, createdAt: '', updatedAt: '', deletedAt: null };
    const fs = parsed.map((p, i) => ({ id: String(i), variantId: 'x', product: p.r.product, percent: p.percent!, packageSizeG: p.size, packagePrice: p.price, createdAt: '', updatedAt: '', deletedAt: null }));
    return variantDayCost(v, fs);
  });
  const preview = $derived(previewCost?.cents ?? null);
  const previewMissing = $derived(new Intl.ListFormat(locale(), { type: 'conjunction' }).format(previewCost?.missing ?? []));
  const perDay = $derived($pet?.mealsPerDay ?? 2);

  /* ─── Other variants of the pet with other grams (to apply the same amount to all) ─── */
  const siblings = $derived(petVariants($diet?.variants ?? [], id).filter((v) => v.active && v.id !== variantId));
  const differing = $derived(gramsN === null ? [] : siblings.filter((v) => v.gramsPerDay !== gramsN));
  const gramsChanged = $derived(!!original && gramsN !== null && original.gramsPerDay !== gramsN);
  const labels = $derived(variantLabels(petVariants($diet?.variants ?? [], id)));
  const colours = $derived(variantColours(petVariants($diet?.variants ?? [], id)));

  /* ─── Product suggestions: the same product used for any pet fills its package and price ─── */
  const known = $derived.by(() => {
    const m = new Map<string, VariantFood>();
    for (const f of [...($diet?.foods ?? [])].sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))) m.set(f.product.trim().toLocaleLowerCase(), f);
    return m;
  });
  function fillFromKnown(r: FoodRow) {
    const f = known.get(r.product.trim().toLocaleLowerCase());
    if (!f) return;
    if (!r.size.trim() && f.packageSizeG) r.size = formatNumber(f.packageSizeG, locale());
    if (!r.price.trim() && f.packagePrice !== null) r.price = eurosInput(f.packagePrice, locale());
  }

  function addRow() {
    rows.push({ ...rowOf(null), percent: mix < 100 ? formatNumber(Math.max(0, 100 - mix), locale()) : '' });
  }
  function removeRow(k: string) {
    rows = rows.filter((r) => r.key !== k);
  }

  const leave = () => back(href.diet(id));

  async function onSave(e: SubmitEvent) {
    e.preventDefault();
    submitted = true;
    if (!ok) return;
    saving = true;
    saveError = false;
    try {
      const foods: FoodInput[] = parsed.map((p) => ({ id: p.r.id, product: p.r.product, percent: p.percent!, packageSizeG: p.size, packagePrice: p.price }));
      await saveVariant(id, { name, gramsPerDay: gramsN!, active: isActive, foods }, variantId, alsoOthers && gramsChanged ? differing.map((v) => v.id) : []);
      leave();
    } catch {
      saveError = true;
    } finally {
      saving = false;
    }
  }

  async function onDelete() {
    if (!variantId) return;
    if (await deleteVariant(variantId)) {
      confirmDelete = false;
      leave();
    } else {
      confirmDelete = false;
      inUse = true;
    }
  }
</script>

<main class="page">
  <button type="button" class="back" onclick={leave}><Icon name="back" size={20} />{t('common.cancel')}</button>
  <div class="eyebrow">{$pet?.name ?? ''}</div>
  <h1>{t(variantId ? 'variant.edit' : 'variant.new')}</h1>

  {#if missing}
    <p class="muted">{t('variant.notFound')}</p>
  {:else if loaded}
    <form onsubmit={onSave} novalidate>
      {#if variantId && labels.get(variantId)}
        <p class="label-line">
          <span class="sw" style:background="var(--variant-{colours.get(variantId)}-bg)" style:color="var(--variant-{colours.get(variantId)}-ink)">{labels.get(variantId)}</span>
          {t('variant.labelHint')}
        </p>
      {/if}
      <label class="field">
        <span>{t('variant.name')}</span>
        <input bind:value={name} maxlength="60" autocomplete="off" placeholder={t('variant.namePh')} aria-invalid={submitted && errors.name} />
        {#if submitted && errors.name}<p class="msg-error">{t('variant.nameRequired')}</p>{/if}
      </label>
      <label class="field">
        <span>{t('variant.gramsPerDay')}</span>
        <input bind:value={grams} inputmode="decimal" autocomplete="off" placeholder="850" aria-invalid={submitted && errors.grams} />
        <p class="note">{t('variant.gramsHint', { n: perDay })}</p>
        {#if submitted && errors.grams}<p class="msg-error">{t('variant.gramsRequired')}</p>{/if}
      </label>
      {#if gramsChanged && differing.length}
        <label class="check-row">
          <input type="checkbox" bind:checked={alsoOthers} />
          {t('variant.alsoOthers', { g: formatNumber(gramsN!, locale()), n: differing.length })}
        </label>
      {/if}

      <h2 class="section">{t('variant.foods')}</h2>
      <datalist id="known-products">
        {#each [...known.values()] as f (f.id)}<option value={f.product}></option>{/each}
      </datalist>
      <ul class="foods">
        {#each rows as r, i (r.key)}
          {@const p = parsed[i]}
          <li class="card">
            <div class="top">
              <label class="field grow">
                <span>{t('variant.product')}</span>
                <input bind:value={r.product} list="known-products" maxlength="60" autocomplete="off" onchange={() => fillFromKnown(r)} aria-invalid={submitted && !r.product.trim()} />
              </label>
              <label class="field pct">
                <span>%</span>
                <input bind:value={r.percent} inputmode="decimal" autocomplete="off" aria-invalid={submitted && (p?.percent === null || (p?.percent ?? 0) > 100)} />
              </label>
              {#if rows.length > 1}
                <button type="button" class="icon" aria-label={t('variant.removeFood', { name: r.product || String(i + 1) })} onclick={() => removeRow(r.key)}><Icon name="x" size={20} /></button>
              {/if}
            </div>
            <div class="grid2">
              <label class="field">
                <span>{t('variant.packageG')}</span>
                <input bind:value={r.size} inputmode="decimal" autocomplete="off" placeholder={t('common.optional')} aria-invalid={p?.badSize} />
              </label>
              <label class="field">
                <span>{t('variant.packagePrice')}</span>
                <input bind:value={r.price} inputmode="decimal" autocomplete="off" placeholder={t('common.optional')} aria-invalid={p?.badPrice} />
              </label>
            </div>
          </li>
        {/each}
      </ul>
      <button type="button" class="btn add" onclick={addRow}><Icon name="plus" size={18} />{t('variant.addFood')}</button>
      <p class="mix" class:bad={mix !== 100}>{mix === 100 ? t('variant.mixOk') : t('variant.mixBad', { n: formatNumber(mix, locale()) })}</p>
      {#if submitted && errors.foods}<p class="msg-error">{t('variant.foodsInvalid')}</p>{/if}

      <div class="list cost">
        <div class="row">
          <span class="label">{t('variant.costPerDay')}</span>
          <span class="value">{preview === null ? t('diet.noPrice') : previewMissing.length ? t('diet.perDayPartial', { c: formatEuros(Math.round(preview), locale()), list: previewMissing }) : t('diet.perDayCost', { c: formatEuros(Math.round(preview), locale()) })}</span>
        </div>
      </div>

      <h2 class="section">{t('variant.status')}</h2>
      <div class="seg" role="group" aria-label={t('variant.status')}>
        <button type="button" aria-pressed={isActive} onclick={() => (isActive = true)}>{t('variant.active')}</button>
        <button type="button" aria-pressed={!isActive} onclick={() => (isActive = false)}>{t('variant.inactive')}</button>
      </div>
      <p class="note">{t('variant.inactiveHint')}</p>

      <div class="form-actions">
        <button type="submit" class="btn primary" disabled={saving}>{t('common.save')}</button>
        {#if variantId}
          <a class="btn" href={href.variantNew(id, variantId)} onclick={(e) => (e.preventDefault(), replaceTo(href.variantNew(id, variantId)))}><Icon name="plus" size={18} />{t('variant.duplicate')}</a>
          <button type="button" class="btn danger" onclick={() => (confirmDelete = true)}><Icon name="trash" size={18} />{t('common.delete')}</button>
        {/if}
      </div>
      {#if inUse}<p class="msg-warning" role="alert">{t('variant.inUse')}</p>{/if}
      {#if saveError}<p class="msg-error" role="alert">{t('common.saveFailed')}</p>{/if}
    </form>
  {/if}
</main>

<ConfirmDialog bind:open={confirmDelete} title={t('variant.deleteTitle')} confirmLabel={t('common.delete')} danger onconfirm={onDelete}>
  <p>{t('variant.deleteBody', { name: name.trim() })}</p>
</ConfirmDialog>

<style>
  .label-line {
    display: flex;
    align-items: center;
    gap: 10px;
    margin: 0 0 14px;
    font-size: 13px;
    color: var(--muted);
  }
  .sw {
    min-width: 34px;
    height: 34px;
    padding: 0 5px;
    box-sizing: border-box;
    border-radius: 10px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 13px;
    font-weight: 700;
    flex: none;
  }
  .foods {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .foods .card {
    padding: 12px 14px 0;
  }
  .top {
    display: flex;
    gap: 10px;
    align-items: flex-start;
  }
  .grow {
    flex: 1;
    min-width: 0;
  }
  .pct {
    flex: 0 0 76px;
  }
  .icon {
    width: 44px;
    height: 44px;
    margin-top: 22px;
    border: 0;
    background: none;
    color: var(--muted);
    display: flex;
    align-items: center;
    justify-content: center;
    flex: none;
  }
  .add {
    margin-top: 10px;
  }
  .mix {
    margin: 10px 0 0;
    font-weight: 600;
    color: var(--ink);
  }
  .mix.bad {
    color: var(--danger);
  }
  .cost {
    margin-top: 14px;
  }
</style>
