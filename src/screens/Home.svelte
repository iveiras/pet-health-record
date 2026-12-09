<script lang="ts">
  import Icon from '../lib/components/Icon.svelte';
  import PetAvatar from '../lib/components/PetAvatar.svelte';
  import { metaQuery, petsQuery, photosQuery, photoSrc } from '../lib/data';
  import { backupWarningDays, formatLongDate } from '../lib/format';
  import { locale, t } from '../lib/i18n/index.svelte';
  import { href } from '../lib/router.svelte';

  const pets = petsQuery();
  const photos = photosQuery();
  const meta = metaQuery();
  const warnDays = $derived($meta ? backupWarningDays($meta.lastExport, $meta.firstRun) : null);
</script>

<main class="page">
  <div class="eyebrow">{formatLongDate(locale())}</div>
  <h1>{t('home.title')}</h1>

  {#if warnDays !== null}
    <div class="banner" role="status">
      <span>{$meta?.lastExport ? t('banner.backupDays', { days: warnDays }) : t('banner.backupNever')}</span>
      <a href={href.settings}>{t('banner.backupAction')}</a>
    </div>
  {/if}

  <h2 class="section">{t('home.myPets')}</h2>
  <ul class="pets">
    {#each $pets ?? [] as pet (pet.id)}
      <li>
        <a href={href.pet(pet.id)}>
          <PetAvatar {pet} photo={photoSrc($photos?.get(pet.id))} size={60} />
          <span>{pet.name}</span>
        </a>
      </li>
    {/each}
    <li>
      <a href={href.petNew} aria-label={t('pet.addLabel')}>
        <span class="add" aria-hidden="true"><Icon name="plus" size={26} /></span>
        <span class="add-label">{t('pet.add')}</span>
      </a>
    </li>
  </ul>

  <a class="btn quick" href={href.weights}>{t('home.recordWeights')}</a>

  <h2 class="section">{t('home.upcoming')}</h2>
  <div class="card">
    <p class="muted">{t('home.upcomingSoon')}</p>
    <p class="soon">{t('common.comingSoon')}</p>
  </div>
</main>

<style>
  .pets {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    gap: 4px;
  }
  .pets a {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    text-decoration: none;
    font-size: 12px;
    font-weight: 600;
    text-align: center;
    padding: 6px 0;
    border-radius: 12px;
    min-height: 44px;
  }
  .pets span {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .add {
    width: 60px;
    height: 60px;
    border-radius: 50%;
    border: 2px dashed var(--muted);
    color: var(--muted);
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .add-label {
    color: var(--muted);
  }
  .quick {
    margin-top: 12px;
  }
  .card p {
    margin: 0;
  }
  .soon {
    margin-top: 8px !important;
    font-size: 12px;
    font-weight: 700;
    color: var(--accent);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
</style>
