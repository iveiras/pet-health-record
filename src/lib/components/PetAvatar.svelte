<script lang="ts">
  import type { Pet } from '../schema';

  let {
    pet,
    photo = null,
    size = 56,
    square = false,
  }: { pet: Pick<Pet, 'theme' | 'species'>; photo?: string | null; size?: number; square?: boolean } = $props();
</script>

<!-- data-pet-theme gives this pet's --soft and --accent in light and dark mode -->
<div class="avatar" class:square data-pet-theme={pet.theme} style:width="{size}px" style:height="{size}px">
  {#if photo}
    <img src={photo} alt="" width={size} height={size} />
  {:else}
    <!-- Species silhouette when there is no photo -->
    <svg viewBox="0 0 24 24" width={size * 0.62} height={size * 0.62} aria-hidden="true">
      {#if pet.species === 'cat'}
        <path d="M5 10 L6.5 3.5 L11 7.5 Z M19 10 L17.5 3.5 L13 7.5 Z" /><circle cx="12" cy="13.5" r="7" />
      {:else}
        <ellipse cx="12" cy="13" rx="5.5" ry="6.5" /><path d="M6.5 8 Q2 9 3 17 Q7.5 16 7.5 10Z M17.5 8 Q22 9 21 17 Q16.5 16 16.5 10Z" />
      {/if}
      <circle class="eye" cx="9.3" cy="13" r="1" /><circle class="eye" cx="14.7" cy="13" r="1" />
    </svg>
  {/if}
</div>

<style>
  .avatar {
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    flex: none;
    background: var(--soft);
  }
  .square {
    border-radius: 28%;
  }
  svg {
    width: 62%;
    height: 62%;
    fill: var(--accent);
  }
  .eye {
    fill: var(--soft);
  }
  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
</style>
