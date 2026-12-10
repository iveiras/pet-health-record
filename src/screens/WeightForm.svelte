<script lang="ts">
  import { onMount } from 'svelte';
  import Icon from '../lib/components/Icon.svelte';
  import KgInput from '../lib/components/KgInput.svelte';
  import { deleteWeight, getWeight, petQuery, saveWeight, weightsQuery } from '../lib/data';
  import { formatDate, formatKg } from '../lib/format';
  import { locale, t, tMaybe } from '../lib/i18n/index.svelte';
  import { back, href, replaceTo } from '../lib/router.svelte';
  import { lastWeightBefore, parseKg, today, weightWarnings } from '../lib/schema';

  let { id, weightId }: { id: string; weightId: string | null } = $props();

  const pet = $derived(petQuery(id));
  const weights = $derived(weightsQuery(id));

  let date = $state(today());
  let kgText = $state('');
  let note = $state('');
  let loaded = $state(false);
  let missing = $state(false);
  let submitted = $state(false);
  let saving = $state(false);
  let saveError = $state(false);
  let confirmDelete = $state(false);

  onMount(async () => {
    if (weightId) {
      const w = await getWeight(weightId);
      if (!w) missing = true;
      else {
        date = w.date;
        kgText = formatKg(w.kg, locale());
        note = w.note;
      }
    }
    loaded = true;
  });

  // New entries preview the last weight before the chosen date; tapping the field copies it.
  const draft = $derived(weightId || !loaded || !date ? null : lastWeightBefore($weights ?? [], id, date));

  const kg = $derived(parseKg(kgText));
  const kgError = $derived(kg === null);
  const dateError = $derived(!date || date > today());
  const warnings = $derived(kg === null || dateError ? [] : weightWarnings($weights ?? [], { petId: id, date, kg, id: weightId ?? undefined }));
  const leave = () => back(href.petWeight(id));

  async function onSave(e: SubmitEvent) {
    e.preventDefault();
    submitted = true;
    if (kg === null || dateError) return;
    saving = true;
    saveError = false;
    try {
      await saveWeight({ petId: id, date, kg, note }, weightId ?? undefined);
      leave();
    } catch {
      saveError = true;
    } finally {
      saving = false;
    }
  }

  async function onDelete() {
    if (!weightId) return;
    if (!confirmDelete) {
      confirmDelete = true;
      return;
    }
    await deleteWeight(weightId);
    leave();
  }
</script>

<main class="page">
  <button type="button" class="back" onclick={leave}><Icon name="back" size={20} />{t('common.cancel')}</button>
  <div class="eyebrow">{$pet?.name ?? ''}</div>
  <h1>{t(weightId ? 'weight.edit' : 'weight.new')}</h1>

  {#if missing}
    <p class="muted">{t('pet.notFound')}</p>
  {:else if loaded}
    <form onsubmit={onSave} novalidate>
      <div class="grid2">
        <label class="field">
          <span>{t('weight.date')}</span>
          <input type="date" max={today()} bind:value={date} aria-invalid={submitted && dateError} />
        </label>
        <label class="field">
          <span>{t('weight.kg')}</span>
          <KgInput bind:value={kgText} draftKg={draft?.kg ?? null} aria-invalid={submitted && kgError} aria-describedby="kg-draft" />
        </label>
      </div>
      {#if draft}
        <p class="note draft" id="kg-draft">
          {t('weight.draftHint', { kg: formatKg(draft.kg, locale()), date: formatDate(draft.date, locale()) })}
        </p>
      {/if}
      {#if submitted && dateError}<p class="msg-error">{t('weight.dateInFuture')}</p>{/if}
      {#if submitted && kgError}<p class="msg-error">{t('weight.invalid')}</p>{/if}
      {#each warnings as w (w)}<p class="msg-warning">{tMaybe(w)}</p>{/each}

      <label class="field note-field">
        <span>{t('weight.note')}</span>
        <input bind:value={note} autocomplete="off" maxlength="120" />
      </label>

      <div class="form-actions">
        <button type="submit" class="btn primary" disabled={saving}>{t('common.save')}</button>
        {#if weightId}
          <button type="button" class="btn danger" onclick={onDelete}>
            <Icon name="trash" size={18} />{t(confirmDelete ? 'common.confirmDelete' : 'common.delete')}
          </button>
        {/if}
      </div>
      {#if saveError}<p class="msg-error" role="alert">{t('common.saveFailed')}</p>{/if}
    </form>
    {#if !weightId}
      <!-- Weighing several pets: carry on in the multi-pet form with what is already typed. -->
      <a
        class="link-row"
        href={href.weightsFrom(id, date, kgText)}
        onclick={(e) => {
          e.preventDefault();
          replaceTo(href.weightsFrom(id, date, kgText));
        }}><Icon name="scale" size={20} />{t('weight.recordMany')}<Icon name="chevron" size={16} /></a
      >
    {/if}
  {/if}
</main>

<style>
  .note-field {
    margin-top: 14px;
  }
  .draft {
    margin: -6px 0 0;
  }
</style>
