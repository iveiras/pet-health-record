<script lang="ts">
  import Icon from './Icon.svelte';
  import PetAvatar from './PetAvatar.svelte';
  import { photosQuery, photoSrc } from '../data';
  import type { Pet } from '../schema';

  /** Several-pet choice: each pet is a toggle. */
  let { pets, selected = $bindable([]), label }: { pets: Pet[]; selected: string[]; label: string } = $props();
  const photos = photosQuery();

  const toggle = (id: string) => (selected = selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
</script>

<div class="toggles" role="group" aria-label={label}>
  {#each pets as p (p.id)}
    {@const on = selected.includes(p.id)}
    <button type="button" data-pet-theme={p.theme} class:on aria-pressed={on} onclick={() => toggle(p.id)}>
      <PetAvatar pet={p} photo={photoSrc($photos?.get(p.id))} size={32} />
      <span class="name">{p.name}</span>
      {#if on}<Icon name="check" size={16} />{/if}
    </button>
  {/each}
</div>

<style>
  .toggles {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  button {
    display: flex;
    align-items: center;
    gap: 6px;
    max-width: 100%;
    min-height: 44px;
    padding: 3px 12px 3px 4px;
    border: 2px solid var(--border);
    border-radius: 999px;
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-size: 14px;
  }
  button.on {
    border-color: var(--accent);
    background: var(--bg);
    font-weight: 700;
  }
  button.on :global(svg) {
    color: var(--accent);
  }
  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
