<script lang="ts">
  import type { Snippet } from 'svelte';
  import { t } from '../i18n/index.svelte';
  import { sheet } from '../sheet';

  let {
    open = $bindable(false),
    title,
    confirmLabel,
    danger = false,
    busy = false,
    onconfirm,
    children,
  }: {
    open?: boolean;
    title: string;
    confirmLabel: string;
    danger?: boolean;
    busy?: boolean;
    onconfirm: () => void;
    children?: Snippet;
  } = $props();

  let dialog: HTMLDialogElement | undefined = $state();
  const titleId = `dlg-${Math.random().toString(36).slice(2, 8)}`;

  // A native modal dialog: focus stays inside; Escape, the back gesture and a tap outside close it.
  $effect(() => {
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  });
</script>

<dialog bind:this={dialog} aria-labelledby={titleId} onclose={() => (open = false)} use:sheet>
  <h2 id={titleId}>{title}</h2>
  <div class="body">{@render children?.()}</div>
  <div class="actions">
    <button type="button" class="btn {danger ? 'danger' : 'primary'}" onclick={onconfirm} disabled={busy}>{confirmLabel}</button>
    <button type="button" class="btn" onclick={() => (open = false)} disabled={busy}>{t('common.cancel')}</button>
  </div>
</dialog>

<style>
  dialog {
    width: min(92vw, 440px);
    max-height: 85vh;
    overflow: auto;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--ink);
    padding: 20px;
  }
  dialog::backdrop {
    background: var(--scrim);
  }
  h2 {
    margin: 0 0 10px;
    font-size: 19px;
    line-height: 1.3;
  }
  .body {
    font-size: 15px;
  }
  .actions {
    margin-top: 16px;
  }
</style>
