<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import ConfirmDialog from '../lib/components/ConfirmDialog.svelte';
  import Icon from '../lib/components/Icon.svelte';
  import { deleteHealthLog, getHealthLog, petQuery, saveHealthLog, trackingQuery } from '../lib/data';
  import { t } from '../lib/i18n/index.svelte';
  import { back, href, replaceTo } from '../lib/router.svelte';
  import { eventsOf, LOG_TYPES, logErrors, today, type LogInput } from '../lib/schema';
  import { logTitle, logTypeLabel } from '../lib/trackingText';

  let { id, logId }: { id: string; logId: string | null } = $props();

  const pet = $derived(petQuery(id));
  const tracking = trackingQuery();
  let form = $state<LogInput>({ petId: untrack(() => id), type: 'digestive', title: '', startDate: today(), endDate: null, note: '' });
  let loaded = $state(false);
  let missing = $state(false);
  let submitted = $state(false);
  let saving = $state(false);
  let saveError = $state(false);
  let confirmDelete = $state(false);

  onMount(async () => {
    if (logId) {
      const l = await getHealthLog(logId);
      if (!l || l.petId !== id) missing = true;
      else form = { petId: id, type: l.type, title: l.title, startDate: l.startDate, endDate: l.endDate, note: l.note };
    }
    loaded = true;
  });

  const errors = $derived(logErrors(form));
  const events = $derived(logId && $tracking ? eventsOf($tracking.healthLogEvents, logId).length : 0);
  const leave = () => back(logId ? href.log(id, logId) : href.health(id));

  async function onSave(e: SubmitEvent) {
    e.preventDefault();
    submitted = true;
    if (errors.date || errors.end) return;
    saving = true;
    saveError = false;
    try {
      const saved = await saveHealthLog($state.snapshot(form), logId ?? undefined);
      if (logId) leave();
      else replaceTo(href.log(id, saved));
    } catch {
      saveError = true;
    } finally {
      saving = false;
    }
  }
  async function onDelete() {
    if (!logId) return;
    await deleteHealthLog(logId);
    confirmDelete = false;
    leave();
  }
</script>

<main class="page">
  <button type="button" class="back" onclick={leave}><Icon name="back" size={20} />{t('common.cancel')}</button>
  <div class="eyebrow">{$pet?.name ?? ''}</div>
  <h1>{t(logId ? 'track.logEdit' : 'track.newLog')}</h1>

  {#if missing}
    <p class="muted">{t('track.logMissing')}</p>
  {:else if loaded}
    <form onsubmit={onSave} novalidate>
      <div class="field">
        <span id="ltype">{t('track.logType')}</span>
        <div class="choice" role="group" aria-labelledby="ltype">
          {#each LOG_TYPES as ty (ty)}
            <button type="button" aria-pressed={form.type === ty} onclick={() => (form.type = ty)}>{logTypeLabel(ty, t)}</button>
          {/each}
        </div>
      </div>
      <label class="field">
        <span>{t('track.logTitle')}</span>
        <input bind:value={form.title} placeholder={t('track.logTitlePh')} maxlength="60" autocomplete="off" />
      </label>
      <div class="grid2">
        <label class="field">
          <span>{t('track.logStart')}</span>
          <input type="date" max={today()} bind:value={form.startDate} aria-invalid={submitted && errors.date} />
        </label>
        <label class="field">
          <span>{t('track.logEnd')}</span>
          <input type="date" min={form.startDate} bind:value={form.endDate} aria-invalid={submitted && errors.end} />
        </label>
      </div>
      {#if submitted && errors.date}<p class="msg-error field-msg">{t('track.dateInvalid')}</p>{/if}
      {#if submitted && errors.end}<p class="msg-error field-msg">{t('track.endInvalid')}</p>{/if}
      <p class="note field-msg">{t('track.logEndHint')}</p>
      <label class="field">
        <span>{t('track.logNote')}</span>
        <textarea bind:value={form.note} maxlength="2000" rows="4"></textarea>
      </label>

      <div class="form-actions">
        <button type="submit" class="btn primary" disabled={saving}>{t('common.save')}</button>
        {#if logId}
          <button type="button" class="btn danger" onclick={() => (confirmDelete = true)}><Icon name="trash" size={18} />{t('common.delete')}</button>
        {/if}
      </div>
      {#if saveError}<p class="msg-error" role="alert">{t('common.saveFailed')}</p>{/if}
    </form>
  {/if}
</main>

<ConfirmDialog bind:open={confirmDelete} title={t('track.logDeleteTitle')} confirmLabel={t('common.delete')} danger onconfirm={onDelete}>
  <p>{t('track.logDeleteBody', { title: logTitle(form, t), n: events })}</p>
</ConfirmDialog>

<style>
  .field-msg {
    margin: -8px 0 12px;
  }
</style>
