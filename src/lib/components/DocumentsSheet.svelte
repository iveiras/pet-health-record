<script lang="ts">
  import Icon from './Icon.svelte';
  import { t } from '../i18n/index.svelte';
  import { sheet } from '../sheet';
  import type { HistoryDocument } from '../schema';

  /**
   * Sheet to choose which document of a history entry to open (entries with one open it directly).
   * It stays open, so coming back from Drive the next one is at hand.
   */
  let { open = $bindable(false), title, documents }: { open?: boolean; title: string; documents: HistoryDocument[] } = $props();

  let dialog: HTMLDialogElement | undefined = $state();
  const titleId = `docs-sheet-${Math.random().toString(36).slice(2, 8)}`;
  $effect(() => {
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  });
</script>

<dialog bind:this={dialog} class="sheet" aria-labelledby={titleId} onclose={() => (open = false)} use:sheet={{ grab: true }}>
  <div class="inner">
    <div class="eyebrow">{t('hist.documents')}</div>
    <h2 id={titleId}>{title}</h2>
    <ul class="list">
      {#each documents as d, i (i)}
        <li>
          <a href={d.url} target="_blank" rel="noopener noreferrer"><Icon name="file" size={20} /><span>{d.name || t('hist.document')}</span><Icon name="open" size={18} /></a>
        </li>
      {/each}
    </ul>
    <button type="button" class="btn" onclick={() => (open = false)}>{t('common.close')}</button>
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
  ul {
    list-style: none;
    margin: 0 0 14px;
    padding: 0;
  }
  li + li {
    border-top: 1px solid var(--border);
  }
  a {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 52px;
    padding: 4px 16px;
    color: var(--ink);
    text-decoration: none;
    font-weight: 600;
  }
  a span {
    flex: 1;
    min-width: 0;
  }
  a :global(svg) {
    flex: none;
    color: var(--accent);
  }
</style>
