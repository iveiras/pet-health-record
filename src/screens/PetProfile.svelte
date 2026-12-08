<script lang="ts">
  import Icon from '../lib/components/Icon.svelte';
  import PetAvatar from '../lib/components/PetAvatar.svelte';
  import { petQuery, photosQuery, photoSrc } from '../lib/data';
  import { formatDate } from '../lib/format';
  import { locale, t } from '../lib/i18n/index.svelte';
  import { href } from '../lib/router.svelte';
  import type { MessageKey } from '../lib/i18n/es';

  let { id }: { id: string } = $props();

  const pet = $derived(petQuery(id));
  const photos = photosQuery();

  const sections: { key: MessageKey }[] = [
    { key: 'pet.history' },
    { key: 'pet.reminders' },
    { key: 'pet.health' },
    { key: 'pet.diet' },
  ];
  const none = $derived(t('common.none'));
</script>

<main class="page">
  <a class="back" href={href.home}><Icon name="back" size={20} />{t('common.back')}</a>

  {#if $pet === null}
    <p class="muted">{t('pet.notFound')}</p>
  {:else if $pet}
    <header>
      <PetAvatar pet={$pet} photo={photoSrc($photos?.get($pet.id))} size={72} />
      <div>
        <div class="species">{t($pet.species === 'cat' ? 'species.cat' : 'species.dog')}</div>
        <h1>{$pet.name}</h1>
      </div>
    </header>

    <h2 class="section">{t('pet.profile')}</h2>
    <div class="list">
      <div class="row"><span class="label">{t('pet.breed')}</span><span class="value">{$pet.breed || none}</span></div>
      <div class="row"><span class="label">{t('pet.sex')}</span><span class="value">{t($pet.sex === 'male' ? 'sex.male' : 'sex.female')}</span></div>
      <div class="row"><span class="label">{t('pet.neutered')}</span><span class="value">{t($pet.neutered ? 'pet.yes' : 'pet.no')}</span></div>
      <div class="row">
        <span class="label">{t('pet.birthDate')}</span>
        <span class="value">{$pet.birthDate ? formatDate($pet.birthDate, locale()) : none}</span>
      </div>
      <div class="row"><span class="label">{t('pet.microchip')}</span><span class="value">{$pet.microchip || none}</span></div>
      <div class="row"><span class="label">{t('pet.allergies')}</span><span class="value">{$pet.allergies || none}</span></div>
      <div class="row"><span class="label">{t('pet.chronicMedication')}</span><span class="value">{$pet.chronicMedication || none}</span></div>
    </div>

    <h2 class="section">{t('pet.modules')}</h2>
    <div class="tiles">
      {#each sections as s (s.key)}
        <div class="tile" aria-disabled="true">
          <span class="tile-title">{t(s.key)}</span>
          <span class="tile-sub">{t('common.comingSoon')}</span>
        </div>
      {/each}
    </div>
  {/if}
</main>

<style>
  .back {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-height: 44px;
    color: var(--accent);
    font-weight: 600;
    text-decoration: none;
    margin-left: -6px;
  }
  header {
    display: flex;
    align-items: center;
    gap: 14px;
    margin: 6px 0 4px;
  }
  header h1 {
    margin: 0;
  }
  .species {
    color: var(--accent);
    font-weight: 600;
    font-size: 13px;
  }
  .row .value {
    max-width: 60%;
    overflow-wrap: anywhere;
  }
  .tiles {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }
  .tile {
    display: flex;
    flex-direction: column;
    gap: 4px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 14px;
    min-height: 76px;
  }
  .tile-title {
    font-weight: 700;
  }
  .tile-sub {
    font-size: 13px;
    color: var(--muted);
  }
</style>
