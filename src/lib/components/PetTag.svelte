<script lang="ts">
  import type { Pet } from '../schema';

  let { pet }: { pet: Pick<Pet, 'name' | 'theme'> } = $props();
</script>

<span class="tag" data-pet-theme={pet.theme}>{pet.name}</span>

<style>
  .tag {
    display: inline-block;
    max-width: 100%;
    padding: 1px 9px;
    border-radius: 999px;
    background: var(--bg);
    color: var(--accent);
    font-size: 12px;
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
</style>
