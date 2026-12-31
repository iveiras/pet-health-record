<script lang="ts">
  import Icon from '../lib/components/Icon.svelte';
  import PetAvatar from '../lib/components/PetAvatar.svelte';
  import LogRow from '../lib/components/LogRow.svelte';
  import MarkStatusBadge from '../lib/components/MarkStatusBadge.svelte';
  import PetTag from '../lib/components/PetTag.svelte';
  import { metaQuery, petsQuery, photosQuery, photoSrc, remindersQuery, trackingQuery } from '../lib/data';
  import { backupWarningDays, formatLongDate } from '../lib/format';
  import { locale, t } from '../lib/i18n/index.svelte';
  import { href } from '../lib/router.svelte';
  import ReminderCalendar from '../lib/components/ReminderCalendar.svelte';
  import { clock } from '../lib/clock';
  import { dueText } from '../lib/reminderText';
  import { dueInfo, dueTime, openProblems, pendingSlots, reminderCards } from '../lib/schema';
  import { markTitle } from '../lib/trackingText';

  const pets = petsQuery();
  const photos = photosQuery();
  const meta = metaQuery();
  const reminders = remindersQuery();
  const petMap = $derived(new Map(($pets ?? []).map((p) => [p.id, p])));
  // Every pet's reminders (the overview is never filtered): overdue and due within 7 days, then the calendar.
  const cards = $derived(reminderCards($reminders ?? [], ($pets ?? []).map((p) => p.id)));
  const soon = $derived(cards.filter((c) => dueInfo(c.nextDate, dueTime(c), $clock).bucket !== 'later'));
  // Open health tracking of every pet, in their order (not the lumps known to be harmless).
  const tracking = trackingQuery();
  const problems = $derived(
    $tracking ? ($pets ?? []).flatMap((p) => openProblems($tracking, p.id).map((x) => ({ ...x, pet: p }))) : [],
  );
  const warnDays = $derived($meta ? backupWarningDays($meta.lastExport, $meta.firstRun) : null);
  // Fixed dates (or doses) gone by unmarked: "2 sin marcar" instead of how late the first one is.
  const dueLabel = (c: (typeof soon)[number], late: boolean, days: number) => {
    const n = late ? pendingSlots(c, $clock).length : 0;
    if (n > 1) return t('due.unmarked', { n });
    const time = dueTime(c);
    return dueText(days, t) + (time && days <= 1 ? ` · ${time}` : '');
  };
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

  <!-- Each pet's photo and name, large: the way into its profile. -->
  <ul class="pets" aria-label={t('home.myPets')}>
    {#each $pets ?? [] as pet (pet.id)}
      <li>
        <a href={href.pet(pet.id)}>
          <PetAvatar {pet} photo={photoSrc($photos?.get(pet.id))} size={100} square />
          <span class="name">{pet.name}</span>
        </a>
      </li>
    {/each}
    {#if $pets}
      <li>
        <a class="add" href={href.petNew} aria-label={t('pet.addLabel')}>
          <span class="add-box"><Icon name="plus" size={30} /></span>
          <span class="name">{t('pet.add')}</span>
        </a>
      </li>
    {/if}
  </ul>

  <h2 class="section">{t('home.upcoming')}</h2>
  {#if soon.length}
    <ul class="list upcoming">
      {#each soon as c (c.key)}
        {@const due = dueInfo(c.nextDate, dueTime(c), $clock)}
        <li class:overdue={due.bucket === 'overdue'} class:today={due.bucket === 'today'}>
          <a class="what" href={href.reminderEdit(c.records[0].id)}>
            <span class="name">{c.name}</span>
            <span class="tags">
              {#each c.petIds as id (id)}
                {@const p = petMap.get(id)}
                {#if p}<PetTag pet={p} />{/if}
              {/each}
            </span>
          </a>
          <span class="due" class:late={due.bucket === 'overdue'}>{dueLabel(c, due.bucket === 'overdue', due.days)}</span>
          <a class="skip" href={href.reminderSkip(c.records[0].id)} aria-label={t('rem.skipLabel', { name: c.name })}><Icon name="skip" size={16} /></a>
          <a class="done" href={href.reminderDone(c.records[0].id)} aria-label={`${t('rem.markDone')}: ${c.name}`}><Icon name="check" size={20} /></a>
        </li>
      {/each}
    </ul>
  {:else if $reminders}
    <p class="muted">{t('home.upcomingEmpty')}</p>
  {/if}

  <h2 class="section">{t('home.calendar')}</h2>
  <ReminderCalendar {cards} pets={petMap} />

  {#if problems.length}
    <h2 class="section">{t('home.tracking')}</h2>
    <ul class="list entries">
      {#each problems as p (p.kind === 'log' ? p.log.id : p.mark.id)}
        <li>
          {#if p.kind === 'log'}
            <LogRow log={p.log} events={p.events}>
              {#snippet tag()}<span class="tag"><PetTag pet={p.pet} /></span>{/snippet}
            </LogRow>
          {:else}
            <a class="row-link" href={href.mark(p.pet.id, p.mark.id)}>
              <span class="text">
                <span class="title">{markTitle(p.mark, t)}</span>
                <MarkStatusBadge status={p.status} />
                <span class="tag"><PetTag pet={p.pet} /></span>
              </span>
            </a>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</main>

<style>
  .pets {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 16px 8px;
    margin: 4px 0 8px;
    padding: 0;
    list-style: none;
  }
  .pets a {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    color: var(--ink);
    text-decoration: none;
  }
  .pets .name {
    max-width: 100%;
    font-weight: 700;
    font-size: 16px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .add {
    color: var(--muted);
  }
  .pets .add .name {
    font-weight: 600;
    font-size: 15px;
  }
  .add-box {
    width: 100px;
    height: 100px;
    border-radius: 28%;
    border: 2px dashed var(--muted);
    display: flex;
    align-items: center;
    justify-content: center;
  }
  /* Narrow phones: the tiles shrink with their column. */
  @media (max-width: 359px) {
    .pets :global(.avatar),
    .add-box {
      width: 84px !important;
      height: 84px !important;
    }
  }
  .tag {
    display: flex;
    margin-top: 3px;
  }
  .upcoming .name {
    font-weight: 700;
  }
  .upcoming {
    margin: 0;
    padding: 0;
    list-style: none;
    overflow: hidden; /* the tinted rows keep the list's round corners */
  }
  .upcoming li {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 60px;
    padding: 6px 6px 6px 14px;
  }
  .upcoming li + li {
    border-top: 1px solid var(--border);
  }
  .upcoming .what {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 3px;
    color: var(--ink);
    text-decoration: none;
  }
  .upcoming .tags {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .due {
    flex: none;
    font-size: 13px;
    font-weight: 700;
    text-align: right;
  }
  .due.late {
    color: var(--danger);
  }
  /* Gone by and unresolved: red tint and edge; due today: the accent's. */
  .upcoming li.overdue {
    background: var(--error-bg);
    box-shadow: inset 4px 0 0 var(--danger);
  }
  .upcoming li.today {
    background: var(--today-bg);
    box-shadow: inset 4px 0 0 var(--accent);
  }
  .upcoming li.today .due {
    color: var(--accent);
  }
  /* Skipping: quieter than marking as done (a small bare icon, still a 44 px target). */
  .skip {
    flex: none;
    width: 44px;
    height: 44px;
    margin-right: -6px;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--muted);
  }
  .done {
    flex: none;
    width: 44px;
    height: 44px;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--accent);
    border: 1px solid var(--border);
  }
</style>
