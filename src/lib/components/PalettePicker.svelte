<script lang="ts">
  import { t } from '../i18n/index.svelte';
  import type { MessageKey } from '../i18n/es';
  import { PALETTE_ORDER } from '../themes';

  let { value = $bindable(), name = 'palette' }: { value: string; name?: string } = $props();
</script>

<fieldset class="palettes">
  <legend class="sr-only">{t('pet.color')}</legend>
  {#each PALETTE_ORDER as p (p)}
    <label class="swatch" data-pet-theme={p}>
      <input type="radio" {name} value={p} bind:group={value} />
      <span class="dot" aria-hidden="true"><span></span></span>
      <span class="name">{t(`palette.${p}` as MessageKey)}</span>
    </label>
  {/each}
</fieldset>

<style>
  .palettes {
    border: 0;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 8px;
  }
  .swatch {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    padding: 6px 0;
    border-radius: 12px;
    cursor: pointer;
    min-height: 44px;
  }
  /* Visually hidden radio (also overrides the generic form-field input styles). */
  .swatch input {
    position: absolute;
    inset: 0;
    width: 1px;
    height: 1px;
    min-height: 0;
    margin: 0;
    padding: 0;
    border: 0;
    opacity: 0;
    pointer-events: none;
  }
  .dot {
    width: 40px;
    height: 40px;
    border-radius: 50%;
    background: var(--soft);
    display: flex;
    align-items: center;
    justify-content: center;
    border: 3px solid transparent;
  }
  .dot span {
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: var(--accent);
  }
  .name {
    font-size: 12px;
    color: var(--muted);
  }
  .swatch:has(input:checked) .dot {
    border-color: var(--ink);
  }
  .swatch:has(input:checked) .name {
    color: var(--ink);
    font-weight: 700;
  }
  .swatch:has(input:focus-visible) .dot {
    outline: 3px solid var(--ink);
    outline-offset: 2px;
  }
</style>
