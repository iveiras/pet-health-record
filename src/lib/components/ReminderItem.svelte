<script lang="ts">
  import PetTag from './PetTag.svelte';
  import { formatDate } from '../format';
  import { locale, t } from '../i18n/index.svelte';
  import { dueText, repeatText, typeLabel } from '../reminderText';
  import { href } from '../router.svelte';
  import { dueInfo, type Pet, type ReminderCard } from '../schema';

  let {
    card,
    pets,
    selectable = false,
    selected = false,
    onselect,
  }: { card: ReminderCard; pets: Map<string, Pet>; selectable?: boolean; selected?: boolean; onselect?: () => void } = $props();

  const due = $derived(dueInfo(card.nextDate));
  const overdue = $derived(due.bucket === 'overdue');
  const first = $derived(card.records[0].id);
</script>

<article class="card reminder" class:overdue>
  <div class="top">
    {#if selectable}
      <input type="checkbox" checked={selected} onchange={onselect} aria-label={t('rem.select', { name: card.name })} />
    {/if}
    <div class="what">
      <h3>{card.name}</h3>
      <div class="sub">{typeLabel(card, t)} · {repeatText(card.repeat, t)}</div>
      <div class="tags">
        {#each card.petIds as id (id)}
          {@const p = pets.get(id)}
          {#if p}<PetTag pet={p} />{/if}
        {/each}
      </div>
    </div>
    <div class="when">
      <div class="date">{formatDate(card.nextDate, locale(), { day: 'numeric', month: 'short' })}</div>
      <div class="due">{dueText(due.days, t)}</div>
    </div>
  </div>
  {#if !selectable}
    <div class="actions">
      <a class="btn primary small" href={href.reminderDone(first)}>{t('rem.markDone')}</a>
      <a class="btn small" href={href.reminderEdit(first)}>{t('common.edit')}</a>
    </div>
  {/if}
</article>

<style>
  .reminder {
    margin-bottom: 8px;
    padding: 12px;
  }
  .reminder.overdue {
    border-color: var(--danger);
  }
  .top {
    display: flex;
    gap: 10px;
    align-items: flex-start;
  }
  input[type='checkbox'] {
    width: 22px;
    height: 22px;
    margin: 2px 0 0;
    flex: none;
    accent-color: var(--accent);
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
</style>
