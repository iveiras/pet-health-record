<script lang="ts">
  import Icon from '../lib/components/Icon.svelte';
  import PetAvatar from '../lib/components/PetAvatar.svelte';
  import { latestWeightsQuery, metaQuery, petsQuery, photosQuery, photoSrc } from '../lib/data';
  import { backupWarningDays, formatAge, formatKg, formatLongDate } from '../lib/format';
  import { locale, t } from '../lib/i18n/index.svelte';
  import { href } from '../lib/router.svelte';
  import { ageOn, type Pet } from '../lib/schema';

  const pets = petsQuery();
  const photos = photosQuery();
  const latest = latestWeightsQuery();
  const meta = metaQuery();
  const warnDays = $derived($meta ? backupWarningDays($meta.lastExport, $meta.firstRun) : null);

  /** "Perro · 6 años · 24,6 kg": what is known of each pet at a glance. */
  function line(p: Pet) {
    const age = ageOn(p.birthDate);
    const last = $latest?.get(p.id);
    return [
      t(p.species === 'cat' ? 'species.cat' : 'species.dog'),
      age ? formatAge(age, t) : null,
      last ? t('weight.kgValue', { kg: formatKg(last.kg, locale()) }) : null,
    ]
      .filter(Boolean)
      .join(' · ');
  }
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

  <div class="section-row">
    <h2 class="section">{t('home.myPets')}</h2>
    <a class="add" href={href.petNew} aria-label={t('pet.addLabel')}><Icon name="plus" size={18} />{t('pet.add')}</a>
  </div>
  {#if $pets?.length}
    <ul class="list pets">
      {#each $pets as pet (pet.id)}
        <li>
          <a href={href.pet(pet.id)}>
            <PetAvatar {pet} photo={photoSrc($photos?.get(pet.id))} size={44} />
            <span class="who">
              <span class="name">{pet.name}</span>
              <span class="sub">{line(pet)}</span>
            </span>
            <span class="chev"><Icon name="chevron" size={18} /></span>
          </a>
        </li>
      {/each}
    </ul>
  {/if}

  <a class="btn quick" href={href.weights}>{t('home.recordWeights')}</a>

  <h2 class="section">{t('home.upcoming')}</h2>
  <div class="card">
    <p class="muted">{t('home.upcomingSoon')}</p>
    <p class="soon">{t('common.comingSoon')}</p>
  </div>
</main>

<style>
  .section-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .add {
    display: flex;
    align-items: center;
    gap: 4px;
    min-height: 44px;
    color: var(--accent);
    font-weight: 600;
    font-size: 14px;
    text-decoration: none;
  }
  .pets {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .pets li + li {
    border-top: 1px solid var(--border);
  }
  .pets a {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 64px;
    padding: 0 14px;
    color: var(--ink);
    text-decoration: none;
  }
  .who {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .name {
    font-weight: 700;
  }
  .sub {
    font-size: 13px;
    color: var(--muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .chev {
    color: var(--muted);
    display: flex;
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
