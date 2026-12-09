<script lang="ts">
  import Icon from '../lib/components/Icon.svelte';
  import { applyImport, describeRecord, hasErrors, prepareImport, undoLastImport, type ImportPreview } from '../lib/backup';
  import { formatDateTime } from '../lib/format';
  import { locale, t, tMaybe } from '../lib/i18n/index.svelte';
  import type { MessageKey } from '../lib/i18n/es';
  import { href } from '../lib/router.svelte';
  import type { Problem } from '../lib/schema';

  type Step =
    | { kind: 'idle' }
    | { kind: 'reading' }
    | { kind: 'failed'; errors: string[] }
    | { kind: 'preview'; preview: ImportPreview }
    | { kind: 'done' }
    | { kind: 'undone' };

  // Raw state: the preview holds records that go straight into IndexedDB,
  // which cannot store Svelte's reactive proxies. Steps are always replaced whole.
  let step = $state.raw<Step>({ kind: 'idle' });
  let mode = $state<'merge' | 'replace'>('merge');
  let confirmReplace = $state(false);
  let choices = $state<Record<string, 'local' | 'incoming'>>({});
  let applying = $state(false);
  let input: HTMLInputElement | undefined = $state();

  const problems = $derived(step.kind === 'preview' ? step.preview.problems[mode] : []);
  const errors = $derived(problems.filter((p) => p.level === 'error'));
  const warnings = $derived(problems.filter((p) => p.level === 'warning'));
  const canApply = $derived(step.kind === 'preview' && !hasErrors(problems) && (mode === 'merge' || confirmReplace) && !applying);

  async function onFile(e: Event) {
    const file = (e.currentTarget as HTMLInputElement).files?.[0];
    if (!file) return;
    step = { kind: 'reading' };
    const res = await prepareImport(await file.text());
    if (!res.ok) {
      step = { kind: 'failed', errors: res.errors };
      return;
    }
    mode = 'merge';
    confirmReplace = false;
    choices = Object.fromEntries(res.preview.plan.conflicts.map((c) => [`${c.table}:${c.id}`, 'incoming' as const]));
    step = { kind: 'preview', preview: res.preview };
  }

  let applyError = $state(false);

  async function onApply() {
    if (step.kind !== 'preview') return;
    applying = true;
    applyError = false;
    try {
      await applyImport(step.preview, mode, $state.snapshot(choices));
      step = { kind: 'done' };
    } catch (e) {
      console.error(e);
      applyError = true;
    } finally {
      applying = false;
    }
  }

  async function onUndo() {
    if (await undoLastImport()) step = { kind: 'undone' };
  }

  function restart() {
    step = { kind: 'idle' };
    if (input) input.value = '';
  }

  const tableLabel = (table: string) => tMaybe(`table.${table}`);
  const problemText = (p: Problem) => tMaybe(p.message, p.params);
</script>

<main class="page">
  <a class="back" href={href.settings}><Icon name="back" size={20} />{t('nav.settings')}</a>
  <h1>{t('import.title')}</h1>

  <input bind:this={input} id="import-file" class="sr-only" type="file" accept=".json,application/json" onchange={onFile} />

  {#if step.kind === 'idle' || step.kind === 'failed'}
    <p class="muted intro">{t('import.chooseNote')}</p>
    <label for="import-file" class="btn primary"><Icon name="upload" size={20} />{t('import.choose')}</label>
    {#if step.kind === 'failed'}
      <h2 class="section">{t('import.failedTitle')}</h2>
      <div class="card error">
        {#each step.errors as e (e)}
          <p><Icon name="alert" size={18} /> {tMaybe(e)}</p>
        {/each}
      </div>
    {/if}
  {:else if step.kind === 'reading'}
    <p class="muted" role="status">{t('import.reading')}</p>
  {:else if step.kind === 'preview'}
    {@const pv = step.preview}
    <h2 class="section">{t('import.fileInfo')}</h2>
    <div class="list">
      <div class="row"><span class="label">{t('import.exportedAt')}</span><span class="value">{formatDateTime(pv.file.exportedAt, locale())}</span></div>
      <div class="row">
        <span class="label">{t('import.fromDevice')}</span>
        <span class="value">{pv.sameDevice ? t('import.sameDevice') : pv.file.deviceId.slice(0, 8)}</span>
      </div>
    </div>

    <h2 class="section">{t('import.checks')}</h2>
    <div class="list">
      <div class="row"><span>{t('import.checkFormat')}</span><span class="status-ok"><Icon name="check" size={20} /></span></div>
      <div class="row"><span>{t('import.checkHash')}</span><span class="status-ok"><Icon name="check" size={20} /></span></div>
      <div class="row">
        <span>{errors.length ? t('import.checkConsistencyFail') : t('import.checkConsistency')}</span>
        <span class={errors.length ? 'status-error' : 'status-ok'}><Icon name={errors.length ? 'alert' : 'check'} size={20} /></span>
      </div>
    </div>

    <h2 class="section">{t('import.mode')}</h2>
    <div class="seg" role="group" aria-label={t('import.mode')}>
      <button type="button" aria-pressed={mode === 'merge'} onclick={() => (mode = 'merge')}>{t('import.merge')}</button>
      <button type="button" aria-pressed={mode === 'replace'} onclick={() => (mode = 'replace')}>{t('import.replace')}</button>
    </div>
    <p class="note">{t(mode === 'merge' ? 'import.mergeNote' : 'import.replaceNote')}</p>

    {#if mode === 'merge'}
      <h2 class="section">{t('import.summary')}</h2>
      <div class="counters">
        {#each [['import.added', pv.plan.added], ['import.updated', pv.plan.updated], ['import.unchanged', pv.plan.unchanged], ['import.conflicts', pv.plan.conflicts.length]] as [k, n] (k)}
          <div class="counter" class:warn={k === 'import.conflicts' && Number(n) > 0}>
            <span class="n">{n}</span><span class="k">{t(k as MessageKey)}</span>
          </div>
        {/each}
      </div>
      {#if pv.plan.keptLocal}
        <p class="note">{t('import.keptLocal')}: {pv.plan.keptLocal}</p>
      {/if}

      {#if pv.plan.conflicts.length}
        <h2 class="section">{t('import.conflicts')}</h2>
        <p class="note top">{t('import.conflictsNote')}</p>
        <div class="list">
          {#each pv.plan.conflicts as c (c.table + c.id)}
            {@const key = `${c.table}:${c.id}`}
            <div class="row conflict">
              <div>
                <div class="label">{describeRecord(c.incoming)}</div>
                <div class="sub">{tableLabel(c.table)}</div>
              </div>
              <div class="seg small" role="group" aria-label={describeRecord(c.incoming)}>
                <button type="button" aria-pressed={choices[key] === 'local'} onclick={() => (choices[key] = 'local')}>{t('import.keepLocal')}</button>
                <button type="button" aria-pressed={choices[key] === 'incoming'} onclick={() => (choices[key] = 'incoming')}>{t('import.keepIncoming')}</button>
              </div>
            </div>
          {/each}
        </div>
      {/if}
    {/if}

    {#if errors.length || warnings.length}
      <h2 class="section">{t('import.problems')}</h2>
      {#if errors.length}
        <div class="card error">
          <p class="status-error">{t('import.errors')}</p>
          {#each errors as p (p.table + p.id + p.message)}
            <p>{tableLabel(p.table)}: {problemText(p)}</p>
          {/each}
        </div>
      {/if}
      {#if warnings.length}
        <div class="card warning">
          <p class="status-warning">{t('import.warnings')}</p>
          {#each warnings as p (p.table + p.id + p.message)}
            <p>{tableLabel(p.table)}: {problemText(p)}</p>
          {/each}
        </div>
      {/if}
    {/if}

    {#if mode === 'replace'}
      <label class="confirm">
        <input type="checkbox" bind:checked={confirmReplace} />
        <span>{t('import.replaceConfirm')}</span>
      </label>
    {/if}

    <div class="apply">
      <button type="button" class="btn primary" disabled={!canApply} onclick={onApply}>{t('import.apply')}</button>
      <button type="button" class="btn" onclick={restart}>{t('common.cancel')}</button>
    </div>
    {#if applyError}
      <p class="status-error" role="alert">{t('import.applyFailed')}</p>
    {/if}
    <p class="note">{t('import.backupNote')}</p>
  {:else if step.kind === 'done'}
    <div class="card done" role="status">
      <p class="status-ok"><Icon name="check" size={20} /> {t('import.done')}</p>
    </div>
    <div class="apply">
      <button type="button" class="btn" onclick={onUndo}><Icon name="undo" size={20} />{t('import.undo')}</button>
      <a class="btn" href={href.home}>{t('nav.home')}</a>
    </div>
  {:else if step.kind === 'undone'}
    <div class="card done" role="status"><p class="status-ok">{t('settings.undone')}</p></div>
    <div class="apply"><button type="button" class="btn" onclick={restart}>{t('import.another')}</button></div>
  {/if}
</main>

<style>
  .back {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-height: 44px;
    color: var(--accent);
    font-weight: 600;
    text-decoration: none;
    margin-left: -6px;
  }
  .intro {
    margin: 0 0 14px;
  }
  label.btn {
    cursor: pointer;
  }
  .card p {
    margin: 4px 0;
    display: flex;
    gap: 6px;
    align-items: flex-start;
  }
  .card.error {
    border-color: var(--error-border);
    background: var(--error-bg);
  }
  .card.warning {
    border-color: var(--warning-border);
    background: var(--warning-bg);
    margin-top: 10px;
  }
  .counters {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 8px;
  }
  .counter {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 12px;
    padding: 8px 4px;
    text-align: center;
    display: flex;
    flex-direction: column;
  }
  .counter .n {
    font-size: 20px;
    font-weight: 700;
  }
  .counter .k {
    font-size: 11px;
    color: var(--muted);
  }
  .counter.warn .n {
    color: var(--warning);
  }
  .note.top {
    margin: 0 0 8px;
  }
  .row.conflict {
    flex-wrap: wrap;
  }
  .seg.small button {
    min-height: 36px;
    padding: 0 10px;
    font-size: 13px;
  }
  .confirm {
    display: flex;
    gap: 10px;
    align-items: flex-start;
    margin-top: 16px;
    min-height: 44px;
  }
  .confirm input {
    width: 22px;
    height: 22px;
    accent-color: var(--accent);
    flex: none;
  }
  .apply {
    margin-top: 16px;
  }
  .done p {
    margin: 0;
  }
</style>
