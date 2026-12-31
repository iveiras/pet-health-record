<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import BodyPicker from '../lib/components/BodyPicker.svelte';
  import ConfirmDialog from '../lib/components/ConfirmDialog.svelte';
  import DocumentsEditor from '../lib/components/DocumentsEditor.svelte';
  import Icon from '../lib/components/Icon.svelte';
  import { deleteBodyMark, getBodyMark, petQuery, saveBodyMark, trackingQuery } from '../lib/data';
  import { formatNumber, parseDecimal } from '../lib/format';
  import { locale, t } from '../lib/i18n/index.svelte';
  import { back, href, replaceTo } from '../lib/router.svelte';
  import { markErrors, notesOf, templateOf, today, WOUND_SUBTYPES, type MarkInput, type MarkKind } from '../lib/schema';
  import { markKindLabel, markTitle, woundLabel } from '../lib/trackingText';

  let { id, markId, presetKind }: { id: string; markId: string | null; presetKind: MarkKind } = $props();

  const pet = $derived(petQuery(id));
  const tracking = trackingQuery();
  type Form = Omit<MarkInput, 'x' | 'y' | 'template'> & { x: number | null; y: number | null };
  let form = $state<Form>({
    petId: untrack(() => id),
    kind: untrack(() => presetKind),
    subtype: null,
    view: 'left',
    x: null,
    y: null,
    detectedDate: today(),
    initialSizeMm: null,
    description: '',
    treatment: '',
    documents: [],
  });
  /** A mark keeps the silhouette it was drawn on; a new one takes that of the species. */
  let kept = $state<string | null>(null);
  const template = $derived(kept ?? templateOf($pet?.species ?? 'dog'));
  let size = $state('');
  let loaded = $state(false);
  let missing = $state(false);
  let submitted = $state(false);
  let saving = $state(false);
  let saveError = $state(false);
  let confirmDelete = $state(false);
  let place: HTMLElement | undefined = $state();

  onMount(async () => {
    if (markId) {
      const m = await getBodyMark(markId);
      if (!m || m.petId !== id) missing = true;
      else {
        const { template: tpl, id: _id, createdAt: _c, updatedAt: _u, deletedAt: _d, ...rest } = m;
        form = { ...rest, documents: m.documents.map((d) => ({ ...d })) };
        kept = tpl;
        size = m.initialSizeMm ? formatNumber(m.initialSizeMm / 10, locale()) : '';
      }
    }
    loaded = true;
  });

  const errors = $derived({ ...markErrors({ ...form, template }), size: !!size.trim() && parseDecimal(size) === null });
  const notes = $derived(markId && $tracking ? notesOf($tracking.bodyMarkNotes, markId).length : 0);
  const leave = () => back(markId ? href.mark(id, markId) : href.health(id));

  async function onSave(e: SubmitEvent) {
    e.preventDefault();
    submitted = true;
    if (errors.place) return place?.scrollIntoView({ block: 'center' });
    if (errors.date || errors.size || errors.documents) return;
    saving = true;
    saveError = false;
    try {
      const cm = parseDecimal(size);
      const input = { ...$state.snapshot(form), template, initialSizeMm: cm === null ? null : Math.round(cm * 100) / 10 } as MarkInput;
      const saved = await saveBodyMark(input, markId ?? undefined);
      if (markId) leave();
      else replaceTo(href.mark(id, saved));
    } catch {
      saveError = true;
    } finally {
      saving = false;
    }
  }
  async function onDelete() {
    if (!markId) return;
    await deleteBodyMark(markId);
    confirmDelete = false;
    leave();
  }
  const lump = $derived(form.kind === 'lump');
</script>

<main class="page">
  <button type="button" class="back" onclick={leave}><Icon name="back" size={20} />{t('common.cancel')}</button>
  <div class="eyebrow">{$pet?.name ?? ''}</div>
  <h1>{t(markId ? (lump ? 'track.markEditLump' : 'track.markEditWound') : lump ? 'track.newLump' : 'track.newWound')}</h1>

  {#if missing}
    <p class="muted">{t('track.markMissing')}</p>
  {:else if loaded && $pet}
    <form onsubmit={onSave} novalidate>
      <div class="field">
        <span id="mkind">{t('track.markKind')}</span>
        <div class="seg" role="group" aria-labelledby="mkind">
          {#each ['lump', 'wound'] as const as k (k)}
            <button type="button" aria-pressed={form.kind === k} onclick={() => (form.kind = k)}>{markKindLabel(k, t)}</button>
          {/each}
        </div>
      </div>
      {#if !lump}
        <div class="field">
          <span id="mwound">{t('track.woundKind')}</span>
          <div class="choice" role="group" aria-labelledby="mwound">
            {#each WOUND_SUBTYPES as s (s)}
              <button type="button" aria-pressed={form.subtype === s} onclick={() => (form.subtype = form.subtype === s ? null : s)}>{woundLabel(s, t)}</button>
            {/each}
          </div>
        </div>
      {/if}

      <div class="place" bind:this={place}>
        <span class="plabel">{t('track.markPlace')}</span>
        <BodyPicker {template} bind:view={form.view} bind:x={form.x} bind:y={form.y} invalid={submitted && errors.place} />
        {#if submitted && errors.place}<p class="msg-error field-msg">{t('track.placeRequired')}</p>{/if}
      </div>

      <label class="field">
        <span>{t(lump ? 'track.markDescription' : 'track.woundDescription')}</span>
        <input bind:value={form.description} placeholder={t(lump ? 'track.markDescriptionPh' : 'track.woundDescriptionPh')} maxlength="200" autocomplete="off" />
      </label>
      <div class="grid2">
        <label class="field">
          <span>{t('track.markDate')}</span>
          <input type="date" max={today()} bind:value={form.detectedDate} aria-invalid={submitted && errors.date} />
        </label>
        <label class="field">
          <span>{t('track.size')}</span>
          <input inputmode="decimal" bind:value={size} maxlength="5" autocomplete="off" aria-invalid={submitted && errors.size} />
        </label>
      </div>
      {#if submitted && errors.date}<p class="msg-error field-msg">{t('track.dateInvalid')}</p>{/if}
      {#if submitted && errors.size}<p class="msg-error field-msg">{t('track.sizeInvalid')}</p>{/if}
      <label class="field">
        <span>{t('track.markTreatment')}</span>
        <textarea bind:value={form.treatment} maxlength="1000" rows="2"></textarea>
      </label>

      <DocumentsEditor bind:documents={form.documents} {submitted} />

      <div class="form-actions">
        <button type="submit" class="btn primary" disabled={saving}>{t('common.save')}</button>
        {#if markId}
          <button type="button" class="btn danger" onclick={() => (confirmDelete = true)}><Icon name="trash" size={18} />{t('common.delete')}</button>
        {/if}
      </div>
      {#if saveError}<p class="msg-error" role="alert">{t('common.saveFailed')}</p>{/if}
    </form>
  {/if}
</main>

<ConfirmDialog bind:open={confirmDelete} title={t('track.markDeleteTitle')} confirmLabel={t('common.delete')} danger onconfirm={onDelete}>
  <p>{t('track.markDeleteBody', { title: markTitle(form, t), n: notes })}</p>
</ConfirmDialog>

<style>
  .plabel {
    display: block;
    margin-bottom: 4px;
    font-size: 13px;
    color: var(--muted);
  }
  .field-msg {
    margin: -8px 0 12px;
  }
</style>
