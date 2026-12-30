<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import ConfirmDialog from '../lib/components/ConfirmDialog.svelte';
  import Icon from '../lib/components/Icon.svelte';
  import { deleteHistoryEntry, getHistoryEntry, petQuery, saveHistoryEntry } from '../lib/data';
  import { historyTypeLabel } from '../lib/historyText';
  import { t } from '../lib/i18n/index.svelte';
  import { back, href, replaceTo } from '../lib/router.svelte';
  import { HISTORY_TYPES, historyErrors, linkIn, MAX_DOCUMENTS, today, validLink, type HistoryInput } from '../lib/schema';

  let { id, entryId }: { id: string; entryId: string | null } = $props();

  const pet = $derived(petQuery(id));

  // The screen is rebuilt for another pet or entry (keyed in App), so its pet is fixed.
  let form = $state<HistoryInput>({
    petId: untrack(() => id),
    date: today(),
    endDate: null,
    type: 'consultation',
    title: '',
    dosage: '',
    description: '',
    clinic: '',
    relevant: false,
    documents: [],
  });
  let loaded = $state(false);
  let missing = $state(false);
  let submitted = $state(false);
  let saving = $state(false);
  let saveError = $state(false);
  let confirmDelete = $state(false);

  onMount(async () => {
    if (entryId) {
      const e = await getHistoryEntry(entryId);
      if (!e || e.petId !== id) missing = true;
      else form = { petId: id, date: e.date, endDate: e.endDate, type: e.type, title: e.title, dosage: e.dosage, description: e.description, clinic: e.clinic, relevant: e.relevant, documents: e.documents.map((d) => ({ ...d })) };
    }
    loaded = true;
  });

  const treatment = $derived(form.type === 'treatment');
  const errors = $derived(historyErrors(form));
  const leave = () => back(href.history(id));

  async function onSave(e: SubmitEvent) {
    e.preventDefault();
    submitted = true;
    if (errors.title || errors.date || errors.end || errors.documents) return;
    saving = true;
    saveError = false;
    try {
      await saveHistoryEntry($state.snapshot(form), entryId ?? undefined);
      leave();
    } catch {
      saveError = true;
    } finally {
      saving = false;
    }
  }

  async function onDelete() {
    if (!entryId) return;
    await deleteHistoryEntry(entryId);
    confirmDelete = false;
    leave();
  }
</script>

<main class="page">
  <button type="button" class="back" onclick={leave}><Icon name="back" size={20} />{t('common.cancel')}</button>
  <div class="eyebrow">{$pet?.name ?? ''}</div>
  <h1>{t(entryId ? 'hist.edit' : 'hist.new')}</h1>

  {#if missing}
    <p class="muted">{t('hist.notFound')}</p>
  {:else if loaded}
    <form onsubmit={onSave} novalidate>
      <div class="field">
        <span id="htype-label">{t('hist.fieldType')}</span>
        <div class="chips" role="group" aria-labelledby="htype-label">
          {#each HISTORY_TYPES as ty (ty)}
            <button type="button" aria-pressed={form.type === ty} onclick={() => (form.type = ty)}>{historyTypeLabel(ty, t)}</button>
          {/each}
        </div>
      </div>

      {#if treatment}
        <div class="card hint" role="note">
          <p>{t('hist.treatmentHint')}</p>
          <a class="link-row" href={href.reminderNewTreatment} onclick={(e) => (e.preventDefault(), replaceTo(href.reminderNewTreatment))}
            ><Icon name="repeat" size={20} />{t('hist.treatmentLink')}<Icon name="chevron" size={16} /></a
          >
        </div>
      {/if}

      <label class="field">
        <span>{t('hist.fieldTitle')}</span>
        <input bind:value={form.title} placeholder={t('hist.titlePh')} maxlength="100" autocomplete="off" aria-invalid={submitted && errors.title} />
        {#if submitted && errors.title}<p class="msg-error">{t('hist.titleRequired')}</p>{/if}
      </label>

      <div class:grid2={treatment}>
        <label class="field">
          <span>{t(treatment ? 'hist.fieldFrom' : 'hist.fieldDate')}</span>
          <input type="date" max={today()} bind:value={form.date} aria-invalid={submitted && errors.date} />
        </label>
        {#if treatment}
          <label class="field">
            <span>{t('hist.fieldUntil')}</span>
            <input type="date" min={form.date} bind:value={form.endDate} aria-invalid={submitted && errors.end} />
          </label>
        {/if}
      </div>
      {#if submitted && errors.date}<p class="msg-error field-msg">{t('hist.dateInvalid')}</p>{/if}
      {#if submitted && errors.end}<p class="msg-error field-msg">{t('hist.endBeforeStart')}</p>{/if}

      {#if treatment}
        <label class="field">
          <span>{t('hist.fieldDosage')}</span>
          <input bind:value={form.dosage} placeholder={t('hist.dosagePh')} maxlength="100" autocomplete="off" />
        </label>
      {/if}

      <label class="field">
        <span>{t('hist.fieldDescription')}</span>
        <textarea bind:value={form.description} placeholder={t('hist.descriptionPh')} maxlength="2000" rows="4"></textarea>
      </label>

      <label class="field">
        <span>{t('hist.fieldClinic')}</span>
        <input bind:value={form.clinic} maxlength="80" autocomplete="off" />
      </label>

      <h2 class="section" id="docs-title">{t('hist.documents')}</h2>
      <p class="note docs-note">{t('hist.documentsHint')}</p>
      {#if form.documents.length}
        <ul class="docs" aria-labelledby="docs-title">
          {#each form.documents as d, i (d)}
            {@const bad = submitted && (d.url.trim() ? !validLink(d.url) : !!d.name.trim())}
            <li class="card">
              <div class="doc-top">
                <label class="field">
                  <span>{t('hist.documentName')}</span>
                  <input bind:value={d.name} placeholder={t('hist.documentNamePh')} maxlength="60" autocomplete="off" />
                </label>
                <button type="button" class="icon" aria-label={t('hist.documentRemove', { name: d.name.trim() || String(i + 1) })} onclick={() => form.documents.splice(i, 1)}><Icon name="x" size={20} /></button>
              </div>
              <label class="field">
                <span>{t('hist.documentUrl')}</span>
                <input type="url" inputmode="url" bind:value={d.url} placeholder="https://drive.google.com/…" autocomplete="off" aria-invalid={bad} />
                {#if bad}<p class="msg-error">{t('hist.documentInvalid')}</p>{/if}
              </label>
              {#if validLink(d.url)}
                <a class="link-row open" href={linkIn(d.url)} target="_blank" rel="noopener noreferrer"><Icon name="open" size={18} />{t('hist.documentOpen')}</a>
              {/if}
            </li>
          {/each}
        </ul>
      {/if}
      {#if form.documents.length < MAX_DOCUMENTS}
        <button type="button" class="btn add" onclick={() => form.documents.push({ name: '', url: '' })}><Icon name="plus" size={18} />{t('hist.documentAdd')}</button>
      {/if}

      <label class="check-row">
        <input type="checkbox" bind:checked={form.relevant} />
        {t('hist.fieldRelevant')}
      </label>

      <div class="form-actions">
        <button type="submit" class="btn primary" disabled={saving}>{t('common.save')}</button>
        {#if entryId}
          <button type="button" class="btn danger" onclick={() => (confirmDelete = true)}><Icon name="trash" size={18} />{t('common.delete')}</button>
        {/if}
      </div>
      {#if saveError}<p class="msg-error" role="alert">{t('common.saveFailed')}</p>{/if}
    </form>
  {/if}
</main>

<ConfirmDialog bind:open={confirmDelete} title={t('hist.deleteTitle')} confirmLabel={t('common.delete')} danger onconfirm={onDelete}>
  <p>{t('hist.deleteBody', { title: form.title.trim() })}</p>
</ConfirmDialog>

<style>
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
  .hint {
    margin-bottom: 14px;
    padding: 12px 14px 4px;
  }
  .hint p {
    margin: 0;
    font-size: 14px;
  }
  .hint .link-row {
    justify-content: flex-start;
  }
  .docs-note {
    margin: 0 0 8px;
  }
  .docs {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .docs .card {
    padding: 12px 14px 4px;
  }
  .doc-top {
    display: flex;
    gap: 6px;
    align-items: flex-start;
  }
  .doc-top .field {
    flex: 1;
    min-width: 0;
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
  .open {
    justify-content: flex-start;
    margin-top: -8px;
  }
  .add {
    margin: 10px 0 14px;
  }
  .field-msg {
    margin: -8px 0 12px;
  }
</style>
