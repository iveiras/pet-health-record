<script lang="ts">
  import PetTag from './PetTag.svelte';
  import { clock } from '../clock';
  import { completionCountsQuery, reminderTypeNamesQuery } from '../data';
  import { formatDate } from '../format';
  import { locale, t } from '../i18n/index.svelte';
  import { dueText, reminderSummary } from '../reminderText';
  import { href } from '../router.svelte';
  import { cardRemaining, dueInfo, dueTime, pendingSlots, type Pet, type ReminderCard } from '../schema';

  let { card, pets }: { card: ReminderCard; pets: Map<string, Pet> } = $props();

  const typeNames = reminderTypeNamesQuery();
  const counts = completionCountsQuery();
  // Series that end after N times: how many are left.
  const left = $derived(card.endCount ? cardRemaining(card, $counts ?? new Map()) : null);
  const due = $derived(dueInfo(card.nextDate, dueTime(card), $clock));
  const overdue = $derived(due.bucket === 'overdue');
  const isToday = $derived(due.bucket === 'today');
  const first = $derived(card.records[0].id);
  // Fixed dates (or doses) that went by without being marked are still pending.
  const unmarked = $derived(overdue ? pendingSlots(card, $clock, left ?? Infinity).length : 0);
</script>

<article class="card reminder" class:overdue class:today={isToday}>
  <div class="top">
    <div class="what">
      <h3>{card.name}</h3>
      <div class="sub">{reminderSummary(card, t, locale(), $typeNames ?? new Map())}</div>
      <div class="tags">
        {#each card.petIds as id (id)}
          {@const p = pets.get(id)}
          {#if p}<PetTag pet={p} />{/if}
        {/each}
      </div>
    </div>
    <div class="when">
      <div class="date">{formatDate(card.nextDate, locale(), { day: 'numeric', month: 'short' })}{card.nextTime ? ` · ${card.nextTime}` : ''}</div>
      <div class="due">{unmarked > 1 ? t('due.unmarked', { n: unmarked }) : dueText(due.days, t)}</div>
    </div>
  </div>
  {#if card.endDate}
    <div class="until">{t('rem.until', { date: formatDate(card.endDate, locale()) })}</div>
  {:else if card.endCount && left !== null}
    <div class="until">{left === 1 ? t('rem.left1', { total: card.endCount }) : t('rem.left', { n: left, total: card.endCount })}</div>
  {/if}
  <div class="actions">
    <a class="btn primary small" href={href.reminderDone(first)}>{t('rem.markDone')}</a>
    <a class="btn small" href={href.reminderEdit(first)}>{t('common.edit')}</a>
    <a class="skip" href={href.reminderSkip(first)}>{t('rem.skip')}</a>
  </div>
</article>

<style>
  .reminder {
    margin-bottom: 8px;
    padding: 12px;
  }
  /* Gone by and still unresolved: a red tint and edge. Due today: the accent's. */
  .reminder.overdue {
    background: var(--error-bg);
    border-color: var(--error-border);
    box-shadow: inset 4px 0 0 var(--danger);
  }
  .reminder.today {
    background: var(--today-bg);
    border-color: var(--accent);
    box-shadow: inset 4px 0 0 var(--accent);
  }
  .today .due {
    color: var(--accent);
    font-weight: 700;
  }
  .top {
    display: flex;
    gap: 10px;
    align-items: flex-start;
  }
  .what {
    flex: 1;
    min-width: 0;
  }
  h3 {
    margin: 0;
    font-size: 16px;
  }
  .sub {
    font-size: 13px;
    color: var(--muted);
    margin: 2px 0 6px;
  }
  .tags {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .when {
    text-align: right;
    flex: none;
  }
  .date {
    font-weight: 700;
    font-size: 14px;
  }
  .due {
    font-size: 12px;
    color: var(--muted);
  }
  .overdue .date,
  .overdue .due {
    color: var(--danger);
  }
  .until {
    font-size: 12px;
    color: var(--muted);
    margin-top: 6px;
  }
  .actions {
    display: flex;
    gap: 8px;
    margin-top: 10px;
  }
  .actions .btn {
    margin: 0;
  }
  .actions .primary {
    flex: 1;
  }
  .actions .btn:not(.primary) {
    width: auto;
  }
  /* Skipping is the quiet option: a small text link. */
  .skip {
    display: flex;
    align-items: center;
    min-height: 40px;
    padding: 0 6px;
    font-size: 13px;
    font-weight: 600;
    color: var(--muted);
    text-decoration: underline;
    text-underline-offset: 3px;
  }
</style>
