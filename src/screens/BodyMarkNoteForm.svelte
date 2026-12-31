<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import ConfirmDialog from '../lib/components/ConfirmDialog.svelte';
  import DocumentsEditor from '../lib/components/DocumentsEditor.svelte';
  import Icon from '../lib/components/Icon.svelte';
  import { deleteBodyMarkNote, getBodyMark, getBodyMarkNote, petQuery, saveBodyMarkNote, trackingQuery } from '../lib/data';
  import { formatDate, formatNumber, parseDecimal } from '../lib/format';
  import { locale, t } from '../lib/i18n/index.svelte';
  import { back, href } from '../lib/router.svelte';
  import { bodyMarkStatus, MARK_STATUSES, noteErrors, today, type BodyMark, type NoteInput } from '../lib/schema';
  import { markTitle, statusLabel } from '../lib/trackingText';

  let { id, markId, noteId }: { id: string; markId: string; noteId: string | null } = $props();

  const pet = $derived(petQuery(id));
  const tracking = trackingQuery();
  let mark = $state.raw<BodyMark | null>(null);
  let form = $state<NoteInput>({ bodyMarkId: untrack(() => markId), date: today(), text: '', status: 'observation', sizeMm: null, documents: [] });
  let touched = $state(false); // a new note starts with the current status until another is chosen
  let size = $state('');
  let loaded = $state(false);
  let missing = $state(false);
  let submitted = $state(false);
  let saving = $state(false);
  let saveError = $state(false);
  let confirmDelete = $state(false);

  onMount(async () => {
    const m = await getBodyMark(markId);
    const n = noteId ? await getBodyMarkNote(noteId) : undefined;
    if (!m || m.petId !== id || (noteId && (!n || n.bodyMarkId !== markId))) missing = true;
    else {
      mark = m;
      if (n) {
        form = { bodyMarkId: markId, date: n.date, text: n.text, status: n.status, sizeMm: n.sizeMm, documents: n.documents.map((d) => ({ ...d })) };
        size = n.sizeMm ? formatNumber(n.sizeMm / 10, locale()) : '';
        touched = true;
      }
    }
    loaded = true;
  });
  $effect(() => {
    if (mark && $tracking && !touched) form.status = bodyMarkStatus(mark, $tracking.bodyMarkNotes);
  });

  const errors = $derived({ ...noteErrors(form, mark?.detectedDate ?? ''), size: !!size.trim() && parseDecimal(size) === null });
  const leave = () => back(href.mark(id, markId));

  async function onSave(e: SubmitEvent) {
    e.preventDefault();
    submitted = true;
    if (errors.text || errors.date || errors.early || errors.size || errors.documents) return;
    saving = true;
    saveError = false;
    try {
      const cm = parseDecimal(size);
      await saveBodyMarkNote({ ...$state.snapshot(form), sizeMm: cm === null ? null : Math.round(cm * 100) / 10 }, noteId ?? undefined);
      leave();
    } catch {
      saveError = true;
    } finally {
      saving = false;
    }
  }
  async function onDelete() {
    if (!noteId) return;
    await deleteBodyMarkNote(noteId);
    confirmDelete = false;
    leave();
  }
</script>

<main class="page">
  <button type="button" class="back" onclick={leave}><Icon name="back" size={20} />{t('common.cancel')}</button>
  <div class="eyebrow">{[$pet?.name, mark ? markTitle(mark, t) : ''].filter(Boolean).join(' · ')}</div>
  <h1>{t(noteId ? 'track.noteEdit' : 'track.noteAdd')}</h1>

  {#if missing}
    <p class="muted">{t('track.noteMissing')}</p>
  {:else if loaded && mark}
    <form onsubmit={onSave} novalidate>
      <label class="field">
        <span>{t('track.noteText')}</span>
        <textarea bind:value={form.text} placeholder={t('track.noteTextPh')} maxlength="2000" rows="3" aria-invalid={submitted && errors.text}></textarea>
        {#if submitted && errors.text}<p class="msg-error">{t('track.noteRequired')}</p>{/if}
      </label>
      <div class="field">
        <span id="nstatus">{t('track.noteStatus')}</span>
        <div class="choice" role="group" aria-labelledby="nstatus">
          {#each MARK_STATUSES[mark.kind] as s (s)}
            <button type="button" aria-pressed={form.status === s} onclick={() => ((touched = true), (form.status = s))}>{statusLabel(s, t)}</button>
          {/each}
        </div>
      </div>
      <div class="grid2">
        <label class="field">
          <span>{t('track.eventDate')}</span>
          <input type="date" min={mark.detectedDate} max={today()} bind:value={form.date} aria-invalid={submitted && (errors.date || errors.early)} />
        </label>
        <label class="field">
          <span>{t('track.size')}</span>
          <input inputmode="decimal" bind:value={size} maxlength="5" autocomplete="off" aria-invalid={submitted && errors.size} />
        </label>
      </div>
      {#if submitted && errors.date}<p class="msg-error field-msg">{t('track.dateInvalid')}</p>{/if}
      {#if submitted && errors.early}<p class="msg-error field-msg">{t('track.noteEarly', { date: formatDate(mark.detectedDate, locale()) })}</p>{/if}
      {#if submitted && errors.size}<p class="msg-error field-msg">{t('track.sizeInvalid')}</p>{/if}

      <DocumentsEditor bind:documents={form.documents} {submitted} />

      <div class="form-actions">
        <button type="submit" class="btn primary" disabled={saving}>{t('common.save')}</button>
        {#if noteId}
          <button type="button" class="btn danger" onclick={() => (confirmDelete = true)}><Icon name="trash" size={18} />{t('common.delete')}</button>
        {/if}
      </div>
      {#if saveError}<p class="msg-error" role="alert">{t('common.saveFailed')}</p>{/if}
    </form>
  {/if}
</main>

<ConfirmDialog bind:open={confirmDelete} title={t('track.noteDeleteTitle')} confirmLabel={t('common.delete')} danger onconfirm={onDelete}>
  <p>{t('track.noteDeleteBody', { date: form.date ? formatDate(form.date, locale()) : '' })}</p>
</ConfirmDialog>

<style>
  .field-msg {
    margin: -8px 0 12px;
  }
</style>
