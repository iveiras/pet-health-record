<script lang="ts">
  import { t } from '../i18n/index.svelte';
  import { markTone, type MarkStatus } from '../schema';
  import { statusLabel } from '../trackingText';

  let { status, n }: { status: MarkStatus; n?: number } = $props();
  const tone = $derived(markTone(status));
</script>

<span class="status {tone}"><span class="dot" aria-hidden="true">{n ?? ''}</span>{statusLabel(status, t)}</span>

<style>
  .status {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 13px;
    font-weight: 700;
    white-space: nowrap;
  }
  .dot {
    min-width: 12px;
    height: 12px;
    border-radius: 999px;
    color: var(--mark-ink);
    font-size: 12px;
    line-height: 20px;
    text-align: center;
  }
  .dot:not(:empty) {
    min-width: 20px;
    height: 20px;
  }
  .alert {
    color: var(--mark-alert);
  }
  .alert .dot {
    background: var(--mark-alert);
  }
  .watch {
    color: var(--mark-watch);
  }
  .watch .dot {
    background: var(--mark-watch);
  }
  .calm {
    color: var(--mark-calm);
  }
  .calm .dot {
    background: var(--mark-calm);
  }
  .done {
    color: var(--mark-done);
  }
  .done .dot {
    background: var(--mark-done);
  }
</style>
