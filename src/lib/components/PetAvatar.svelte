<script lang="ts">
  import type { Pet } from '../schema';
  import { palette } from '../themes';

  let { pet, photo = null, size = 56 }: { pet: Pet; photo?: string | null; size?: number } = $props();
  const p = $derived(palette(pet.theme));
</script>

<div class="avatar" style:width="{size}px" style:height="{size}px" style:background={p.soft}>
  {#if photo}
    <img src={photo} alt="" width={size} height={size} />
  {:else}
    <!-- Species silhouette when there is no photo -->
    <svg viewBox="0 0 24 24" width={size * 0.62} height={size * 0.62} fill={p.accent} aria-hidden="true">
      {#if pet.species === 'cat'}
        <path d="M5 10 L6.5 3.5 L11 7.5 Z M19 10 L17.5 3.5 L13 7.5 Z" /><circle cx="12" cy="13.5" r="7" />
      {:else}
        <ellipse cx="12" cy="13" rx="5.5" ry="6.5" /><path d="M6.5 8 Q2 9 3 17 Q7.5 16 7.5 10Z M17.5 8 Q22 9 21 17 Q16.5 16 16.5 10Z" />
      {/if}
      <circle cx="9.3" cy="13" r="1" fill={p.soft} /><circle cx="14.7" cy="13" r="1" fill={p.soft} />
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
  }
  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
</style>
