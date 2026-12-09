<script lang="ts">
  import { pwa } from '../pwa.svelte';
  import { t } from '../i18n/index.svelte';
</script>

{#if pwa.needRefresh}
  <div class="toast" role="status">
    <span>{t('update.available')}</span>
    <div class="actions">
      <button type="button" class="later" onclick={() => pwa.dismiss()}>{t('update.later')}</button>
      <button type="button" class="go" onclick={() => pwa.update()}>{t('update.reload')}</button>
    </div>
  </div>
{/if}

<style>
  .toast {
    position: fixed;
    left: 12px;
    right: 12px;
    bottom: calc(var(--nav-h) + 12px + env(safe-area-inset-bottom));
    z-index: 30;
    max-width: 536px;
    margin: 0 auto;
    background: var(--toast-bg);
    color: var(--toast-ink);
    border-radius: 14px;
    padding: 12px 14px;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
    box-shadow: 0 6px 18px rgb(0 0 0 / 0.25);
  }
  .actions {
    display: flex;
    gap: 8px;
  }
  button {
    min-height: 40px;
    padding: 0 14px;
    border-radius: 10px;
    border: 0;
    font-weight: 600;
  }
  .later {
    background: transparent;
    color: var(--toast-ink);
  }
  .go {
    background: var(--toast-ink);
    color: var(--toast-bg);
  }
</style>
