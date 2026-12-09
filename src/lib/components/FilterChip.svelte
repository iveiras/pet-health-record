<script lang="ts">
  import Icon from './Icon.svelte';
  import PetAvatar from './PetAvatar.svelte';
  import { allPetsQuery, photosQuery, photoSrc } from '../data';
  import { t } from '../i18n/index.svelte';
  import { contextPet, setContextPet } from '../petContext.svelte';

  const pets = allPetsQuery();
  const photos = photosQuery();
  const pet = $derived($pets?.find((p) => p.id === contextPet()));
</script>

<!-- "Only <pet> ×" above a filtered list; the × removes the filter. -->
{#if pet}
  <div class="chip">
    <PetAvatar {pet} photo={photoSrc($photos?.get(pet.id))} size={28} />
    <span>{t('filter.only', { name: pet.name })}</span>
    <button type="button" aria-label={t('picker.clear')} onclick={() => setContextPet(null)}><Icon name="x" size={16} /></button>
  </div>
{/if}

<style>
  .chip {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    max-width: 100%;
    margin: 0 0 12px;
    padding: 3px 4px;
    border: 1.5px solid var(--accent);
    border-radius: 999px;
    background: var(--surface);
  }
  span {
    font-size: 14px;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  button {
    width: 36px;
    height: 36px;
    flex: none;
    border: 0;
    border-radius: 50%;
    background: var(--soft);
    color: var(--accent);
    display: flex;
    align-items: center;
    justify-content: center;
  }
</style>
