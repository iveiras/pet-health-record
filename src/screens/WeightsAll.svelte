<script lang="ts">
  import Icon from '../lib/components/Icon.svelte';
  import KgInput from '../lib/components/KgInput.svelte';
  import PetAvatar from '../lib/components/PetAvatar.svelte';
  import { addWeights, allWeightsQuery, petsQuery, photosQuery, photoSrc } from '../lib/data';
  import { formatDate, formatKg } from '../lib/format';
  import { locale, t, tMaybe } from '../lib/i18n/index.svelte';
  import { untrack } from 'svelte';
  import { back, href } from '../lib/router.svelte';
  import { lastWeightBefore, parseKg, today, weightWarnings } from '../lib/schema';

  const pets = petsQuery();
  const photos = photosQuery();
  const all = allWeightsQuery();

  /** Coming from a single weight: its date and the weight already typed come along. */
  let { from = null }: { from?: { petId: string; date: string; kg: string } | null } = $props();
  const start = untrack(() => from);

  let date = $state(start?.date ?? today());
  let values = $state<Record<string, string>>(start?.kg ? { [start.petId]: start.kg } : {});
  let saving = $state(false);
  let savedCount = $state<number | null>(null);

  const dateError = $derived(!date || date > today());
  // Per pet: empty, a valid weight (with warnings) or an invalid entry.
  const rows = $derived(
    ($pets ?? []).map((p) => {
      const text = (values[p.id] ?? '').trim();
      const kg = text ? parseKg(text) : null;
      return {
        pet: p,
        // Previewed in the empty field; copied in only when the user taps it.
        last: dateError ? null : lastWeightBefore($all ?? [], p.id, date),
        empty: !text,
        kg,
        invalid: !!text && kg === null,
        warnings: kg === null || dateError ? [] : weightWarnings($all ?? [], { petId: p.id, date, kg }),
      };
    }),
  );
  const ready = $derived(rows.filter((r) => r.kg !== null));
  const blocked = $derived(dateError || rows.some((r) => r.invalid) || ready.length === 0);

  async function onSave(e: SubmitEvent) {
    e.preventDefault();
    if (blocked) return;
    saving = true;
    try {
      savedCount = await addWeights(date, ready.map((r) => ({ petId: r.pet.id, kg: r.kg! })));
      values = {};
    } finally {
      saving = false;
    }
  }

  const saveLabel = $derived(
    ready.length === 0 ? t('weights.saveNone') : ready.length === 1 ? t('weights.saveOne') : t('weights.save', { n: ready.length }),
  );
</script>

<main class="page">
  <button type="button" class="back" onclick={() => back(start ? href.petWeight(start.petId) : href.home)}><Icon name="back" size={20} />{t('common.back')}</button>
  <h1>{t('weights.title')}</h1>
  <p class="note intro">{t('weights.note')}</p>

  <form onsubmit={onSave} novalidate>
    <label class="field">
      <span>{t('weight.date')}</span>
      <input type="date" max={today()} bind:value={date} aria-invalid={dateError} />
      {#if dateError}<p class="msg-error">{t('weight.dateInFuture')}</p>{/if}
    </label>

    <ul class="pets">
      {#each rows as r (r.pet.id)}
        <li data-pet-theme={r.pet.theme}>
          <label class="pet-row" for="kg-{r.pet.id}">
            <PetAvatar pet={r.pet} photo={photoSrc($photos?.get(r.pet.id))} size={40} />
            <span class="who">
              <span class="name">{r.pet.name}</span>
              <span class="sub">
                {r.last
                  ? t('weights.last', { kg: `${formatKg(r.last.kg, locale())} kg`, date: formatDate(r.last.date, locale(), { day: 'numeric', month: 'short' }) })
                  : t('weights.lastNone')}
              </span>
            </span>
          </label>
          <span class="kg">
            <KgInput
              id="kg-{r.pet.id}"
              class="input"
              bind:value={values[r.pet.id]}
              draftKg={r.last?.kg ?? null}
              aria-invalid={r.invalid}
              aria-describedby="msg-{r.pet.id}"
            />
            <span class="unit">kg</span>
          </span>
          <div id="msg-{r.pet.id}" class="msgs">
            {#if r.invalid}<p class="msg-error">{t('weight.invalid')}</p>{/if}
            {#each r.warnings as w (w)}<p class="msg-warning">{tMaybe(w)}</p>{/each}
          </div>
        </li>
      {/each}
    </ul>

    <div class="form-actions">
      <button type="submit" class="btn primary" disabled={blocked || saving}>{saveLabel}</button>
    </div>
    {#if savedCount !== null}
      <p class="status-ok saved" role="status"><Icon name="check" size={18} /> {t('weights.saved', { n: savedCount })}</p>
    {/if}
  </form>
</main>

<style>
  .intro {
    margin: -6px 0 14px;
  }
  .pets {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .pets li {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: center;
    gap: 4px 12px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 10px 12px;
  }
  .pet-row {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }
  .who {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .name {
    font-weight: 600;
  }
  .sub {
    font-size: 12px;
    color: var(--muted);
  }
  .kg {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .kg :global(.input) {
    width: 84px;
    text-align: right;
    padding: 0 10px;
  }
  .unit {
    color: var(--muted);
    font-size: 13px;
  }
  .msgs {
    grid-column: 1 / -1;
  }
  .msgs:empty {
    display: none;
  }
  .msgs p {
    margin: 0;
  }
  .saved {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-top: 10px;
  }
</style>
