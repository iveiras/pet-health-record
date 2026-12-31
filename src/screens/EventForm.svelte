<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import ConfirmDialog from '../lib/components/ConfirmDialog.svelte';
  import DocumentsEditor from '../lib/components/DocumentsEditor.svelte';
  import Icon from '../lib/components/Icon.svelte';
  import { deleteHealthLogEvent, getHealthLogEvent, petQuery, saveHealthLog, saveHealthLogEvent, trackingQuery } from '../lib/data';
  import { formatDate } from '../lib/format';
  import { locale, t } from '../lib/i18n/index.svelte';
  import { back, href } from '../lib/router.svelte';
  import { EVENT_SUBTYPES, eventErrors, isLogOpen, LOG_TYPES, logForEvent, nowSlot, slotParts, stretchLog, today, type EventInput, type LogType } from '../lib/schema';
  import { isKnownSubtype, logSpan, logTitle, logTypeLabel, subtypeLabel } from '../lib/trackingText';

  let { id, logId, eventId, presetType }: { id: string; logId: string | null; eventId: string | null; presetType: LogType | null } = $props();

  const NEW = 'new';
  const pet = $derived(petQuery(id));
  const tracking = trackingQuery();

  const [day, time] = slotParts(nowSlot());
  let form = $state<EventInput>({ healthLogId: untrack(() => logId) ?? '', date: day, time, subtype: '', durationSeconds: null, note: '', documents: [] });
  let type = $state<LogType>(untrack(() => presetType) ?? 'digestive');
  let own = $state(false); // written by hand instead of one of the list
  let minutes = $state('');
  let seconds = $state('');
  let loaded = $state(false);
  let missing = $state(false);
  let submitted = $state(false);
  let saving = $state(false);
  let saveError = $state(false);
  let confirmDelete = $state(false);

  onMount(async () => {
    if (eventId) {
      const e = await getHealthLogEvent(eventId);
      if (!e || e.healthLogId !== logId) missing = true;
      else {
        form = { healthLogId: e.healthLogId, date: e.date, time: e.time, subtype: e.subtype, durationSeconds: e.durationSeconds, note: e.note, documents: e.documents.map((d) => ({ ...d })) };
        own = !isKnownSubtype(e.subtype);
        if (e.durationSeconds) {
          minutes = String(Math.floor(e.durationSeconds / 60) || '');
          seconds = String(e.durationSeconds % 60 || '');
        }
      }
    }
    loaded = true;
  });

  const logs = $derived(($tracking?.healthLogs ?? []).filter((l) => l.petId === id));
  const from = $derived(logs.find((l) => l.id === logId));
  // Opened from a log, its type is fixed; otherwise it is chosen here, with the log that fits it.
  const kind = $derived(from?.type ?? type);
  const options = $derived(logs.filter((l) => l.type === kind).sort((a, b) => Number(isLogOpen(b)) - Number(isLogOpen(a)) || b.startDate.localeCompare(a.startDate)));
  let picked = $state<string | null>(null);
  const target = $derived(picked && (picked === NEW || options.some((l) => l.id === picked)) ? picked : (logId ?? logForEvent(logs, id, kind)?.id ?? NEW));
  const targetLog = $derived(options.find((l) => l.id === target));
  const stretched = $derived.by(() => {
    if (!targetLog || !form.date || form.date > today()) return false;
    const d = stretchLog(targetLog, form.date);
    return d.startDate !== targetLog.startDate || d.endDate !== targetLog.endDate;
  });

  const errors = $derived(eventErrors(form));
  const leave = () => back(logId ? href.log(id, logId) : href.health(id));
  const digits = (s: unknown) => Math.max(0, Math.floor(Number(s) || 0));

  async function onSave(e: SubmitEvent) {
    e.preventDefault();
    submitted = true;
    if (errors.subtype || errors.date || errors.documents) return;
    saving = true;
    saveError = false;
    try {
      const healthLogId = target === NEW ? await saveHealthLog({ petId: id, type: kind, title: '', startDate: form.date, endDate: null, note: '' }) : target;
      const durationSeconds = digits(minutes) * 60 + digits(seconds) || null;
      await saveHealthLogEvent({ ...$state.snapshot(form), healthLogId, durationSeconds }, eventId ?? undefined);
      leave();
    } catch {
      saveError = true;
    } finally {
      saving = false;
    }
  }
  async function onDelete() {
    if (!eventId) return;
    await deleteHealthLogEvent(eventId);
    confirmDelete = false;
    leave();
  }
  function setType(ty: LogType) {
    type = ty;
    picked = null;
    if (!own) form.subtype = '';
  }
</script>

<main class="page">
  <button type="button" class="back" onclick={leave}><Icon name="back" size={20} />{t('common.cancel')}</button>
  <div class="eyebrow">{[$pet?.name, from ? logTitle(from, t) : ''].filter(Boolean).join(' · ')}</div>
  <h1>{t(eventId ? 'track.eventEdit' : 'track.eventNew')}</h1>

  {#if missing || (logId && $tracking && !from)}
    <p class="muted">{t('track.eventMissing')}</p>
  {:else if loaded && $tracking}
    <form onsubmit={onSave} novalidate>
      {#if !logId}
        <div class="field">
          <span id="etype">{t('track.logType')}</span>
          <div class="choice" role="group" aria-labelledby="etype">
            {#each LOG_TYPES as ty (ty)}
              <button type="button" aria-pressed={kind === ty} onclick={() => setType(ty)}>{logTypeLabel(ty, t)}</button>
            {/each}
          </div>
        </div>
      {/if}
      <div class="field">
        <span id="ewhat">{t('track.eventWhat')}</span>
        <div class="choice" role="group" aria-labelledby="ewhat">
          {#each EVENT_SUBTYPES[kind] as s (s)}
            <button type="button" aria-pressed={!own && form.subtype === s} onclick={() => ((own = false), (form.subtype = s))}>{subtypeLabel(s, t)}</button>
          {/each}
          <button type="button" aria-pressed={own} onclick={() => own || ((own = true), (form.subtype = ''))}>{t('track.another')}</button>
        </div>
        {#if submitted && errors.subtype && !own}<p class="msg-error">{t('track.eventRequired')}</p>{/if}
      </div>
      {#if own}
        <label class="field">
          <span>{t('track.eventOther')}</span>
          <input bind:value={form.subtype} placeholder={t('track.eventOtherPh')} maxlength="60" autocomplete="off" aria-invalid={submitted && errors.subtype} />
          {#if submitted && errors.subtype}<p class="msg-error">{t('track.eventRequired')}</p>{/if}
        </label>
      {/if}

      <div class="grid2">
        <label class="field">
          <span>{t('track.eventDate')}</span>
          <input type="date" max={today()} bind:value={form.date} aria-invalid={submitted && errors.date} />
        </label>
        <label class="field">
          <span>{t('track.eventTime')}</span>
          <input type="time" bind:value={form.time} aria-invalid={submitted && errors.date} />
        </label>
      </div>
      {#if submitted && errors.date}<p class="msg-error field-msg">{t('track.eventFuture')}</p>{/if}

      <div class="field">
        <span id="edur">{t('track.eventDuration')}</span>
        <div class="duration" role="group" aria-labelledby="edur">
          <input class="input" type="number" inputmode="numeric" min="0" max="999" bind:value={minutes} aria-label={t('track.minutes')} /><span>{t('track.minutes')}</span>
          <input class="input" type="number" inputmode="numeric" min="0" max="59" bind:value={seconds} aria-label={t('track.seconds')} /><span>{t('track.seconds')}</span>
        </div>
      </div>

      <label class="field">
        <span>{t('track.logNote')}</span>
        <textarea bind:value={form.note} maxlength="2000" rows="3"></textarea>
      </label>

      {#if !logId || options.length > 1}
        <label class="field">
          <span>{t('track.eventLog')}</span>
          <select value={target} onchange={(e) => (picked = e.currentTarget.value)}>
            {#each options as l (l.id)}<option value={l.id}>{logTitle(l, t)} · {logSpan(l, t, locale())}</option>{/each}
            {#if !eventId}<option value={NEW}>{t('track.newLog')}</option>{/if}
          </select>
        </label>
      {/if}
      {#if stretched}<p class="note field-msg">{t('track.eventStretch')}</p>{/if}

      <DocumentsEditor bind:documents={form.documents} {submitted} />

      <div class="form-actions">
        <button type="submit" class="btn primary" disabled={saving}>{t('common.save')}</button>
        {#if eventId}
          <button type="button" class="btn danger" onclick={() => (confirmDelete = true)}><Icon name="trash" size={18} />{t('common.delete')}</button>
        {/if}
      </div>
      {#if saveError}<p class="msg-error" role="alert">{t('common.saveFailed')}</p>{/if}
    </form>
  {/if}
</main>

<ConfirmDialog bind:open={confirmDelete} title={t('track.eventDeleteTitle')} confirmLabel={t('common.delete')} danger onconfirm={onDelete}>
  <p>{t('track.eventDeleteBody', { what: subtypeLabel(form.subtype, t), date: form.date ? formatDate(form.date, locale()) : '' })}</p>
</ConfirmDialog>

<style>
  .field-msg {
    margin: -8px 0 12px;
  }
  .duration {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .duration .input {
    width: 84px;
  }
  .duration span {
    margin-right: 8px;
  }
</style>
