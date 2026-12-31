<script lang="ts">
  import Icon from './Icon.svelte';
  import { noteEvent, trackingQuery, undoNote, type QuickNote } from '../data';
  import { locale, t } from '../i18n/index.svelte';
  import { go, href } from '../router.svelte';
  import { EVENT_SUBTYPES, LOG_TYPES, type HealthLog, type LogType } from '../schema';
  import { sheet } from '../sheet';
  import { logSpan, logTitle, logTypeLabel, subtypeLabel } from '../trackingText';

  /**
   * "What happened?": one tap notes it at the current time, in the open log of its type (or a new one).
   * From a log's own screen (`log`) it goes to that log.
   */
  let { open = $bindable(false), petId, petName, log = null }: { open?: boolean; petId: string; petName: string; log?: HealthLog | null } = $props();

  const tracking = trackingQuery();
  // Newest event of the pet: its type is the one offered first.
  const latest = $derived.by(() => {
    const types = new Map(($tracking?.healthLogs ?? []).filter((l) => l.petId === petId).map((l) => [l.id, l.type]));
    const last = ($tracking?.healthLogEvents ?? []).filter((e) => types.has(e.healthLogId)).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    return last ? types.get(last.healthLogId)! : null;
  });
  let chosen = $state<LogType | null>(null);
  const type = $derived(log?.type ?? chosen ?? latest ?? 'digestive');

  let done = $state<(QuickNote & { subtype: string; time: string }) | null>(null);
  let busy = $state(false);
  let failed = $state(false);
  const doneLog = $derived(done ? $tracking?.healthLogs.find((l) => l.id === done!.logId) : undefined);

  let dialog: HTMLDialogElement | undefined = $state();
  $effect(() => {
    if (!dialog) return;
    if (open && !dialog.open) {
      done = null;
      failed = false;
      chosen = null;
      dialog.showModal();
    } else if (!open && dialog.open) dialog.close();
  });

  async function note(subtype: string) {
    if (busy) return;
    busy = true;
    failed = false;
    try {
      const n = await noteEvent(petId, type, subtype, undefined, log?.id);
      const now = new Date();
      done = { ...n, subtype, time: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}` };
    } catch {
      failed = true;
    } finally {
      busy = false;
    }
  }
  async function undo() {
    if (!done) return;
    await undoNote(done);
    done = null;
  }
  const leave = (to: string) => {
    open = false;
    go(to);
  };
</script>

<dialog bind:this={dialog} class="sheet" aria-labelledby="quick-title" onclose={() => (open = false)} use:sheet={{ grab: true }}>
  <div class="inner">
    <div class="eyebrow">{log ? `${petName} · ${logTitle(log, t)}` : petName}</div>
    {#if done}
      <h2 id="quick-title" role="status">{t('track.noted', { what: subtypeLabel(done.subtype, t).toLowerCase(), time: done.time })}</h2>
      {#if doneLog}
        <p class="muted where">
          {done.newLog ? t('track.inNewLog', { log: logTitle(doneLog, t).toLowerCase() }) : t('track.inLog', { log: logTitle(doneLog, t), span: logSpan(doneLog, t, locale()) })}
        </p>
      {/if}
      <button type="button" class="btn primary" onclick={() => (open = false)}>{t('common.close')}</button>
      <button type="button" class="btn" onclick={() => leave(href.eventEdit(petId, done!.logId, done!.eventId))}><Icon name="edit" size={18} />{t('track.addDetails')}</button>
      <div class="pair">
        <button type="button" class="link-row" onclick={undo}><Icon name="undo" size={18} />{t('track.undo')}</button>
        <button type="button" class="link-row" onclick={() => (done = null)}><Icon name="plus" size={18} />{t('track.noteAnother')}</button>
      </div>
    {:else}
      <h2 id="quick-title">{t('track.whatHappened')}</h2>
      {#if !log}
        <div class="filter-chips" role="group" aria-label={t('track.logType')}>
          {#each LOG_TYPES as ty (ty)}
            <button type="button" aria-pressed={type === ty} onclick={() => (chosen = ty)}>{logTypeLabel(ty, t)}</button>
          {/each}
        </div>
      {/if}
      <div class="what">
        {#each EVENT_SUBTYPES[type] as s (s)}
          <button type="button" disabled={busy} onclick={() => note(s)}>{subtypeLabel(s, t)}</button>
        {/each}
        <button type="button" class="other" onclick={() => leave(href.eventNew(petId, log?.id ?? null, log ? undefined : type))}>{t('track.another')}</button>
      </div>
      {#if failed}<p class="msg-error" role="alert">{t('track.saveFailed')}</p>{/if}
      <button type="button" class="link-row" onclick={() => leave(href.eventNew(petId, log?.id ?? null, log ? undefined : type))}
        ><Icon name="clock" size={18} />{t('track.withDetails')}</button
      >
      {#if !log}
        <h3 class="new">{t('track.new')}</h3>
        <div class="news">
          <button type="button" class="btn small" onclick={() => leave(href.markNew(petId, 'lump'))}>{t('track.newLump')}</button>
          <button type="button" class="btn small" onclick={() => leave(href.markNew(petId, 'wound'))}>{t('track.newWound')}</button>
          <button type="button" class="btn small" onclick={() => leave(href.logNew(petId))}>{t('track.newLog')}</button>
        </div>
      {/if}
    {/if}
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
    margin: 0 0 12px;
    font-size: 20px;
  }
  .where {
    margin: -6px 0 14px;
  }
  .what {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
    margin-top: 8px;
  }
  .what button {
    min-height: 52px;
    padding: 6px 10px;
    border: 1px solid var(--border);
    border-radius: 12px;
    background: var(--soft);
    color: var(--ink);
    font-weight: 600;
    line-height: 1.2;
  }
  .what .other {
    background: var(--surface);
    border-style: dashed;
    border-color: var(--muted);
    color: var(--muted);
  }
  .link-row {
    width: 100%;
    border: 0;
    background: none;
  }
  .pair {
    display: flex;
  }
  .new {
    margin: 8px 0;
    padding-top: 12px;
    border-top: 1px solid var(--border);
    font-size: 12px;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    color: var(--muted);
  }
  .news {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .news .btn {
    margin: 0;
  }
</style>
