<script lang="ts">
  import { t } from '../lib/i18n/index.svelte';
  import type { MessageKey } from '../lib/i18n/es';

  let { title, text }: { title: MessageKey; text: MessageKey } = $props();
</script>

<main class="page">
  <h1>{t(title)}</h1>
  <div class="card">
    <p>{t(text)}</p>
    <p class="soon">{t('common.comingSoon')}</p>
  </div>
</main>

<style>
  p {
    margin: 0;
    color: var(--muted);
  }
  .soon {
    margin-top: 8px;
    font-size: 12px;
    font-weight: 700;
    color: var(--accent);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
</style>
