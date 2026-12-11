<script lang="ts">
  import Icon from './Icon.svelte';
  import PetTag from './PetTag.svelte';
  import { reminderTypeNamesQuery } from '../data';
  import { formatDate } from '../format';
  import { locale, t } from '../i18n/index.svelte';
  import { typeLabel } from '../reminderText';
  import { href } from '../router.svelte';
  import { addDays, occurrences, today, type Pet, type ReminderCard } from '../schema';

  /** Month view: a coloured dot per pet on each reminder date, including the expected repeats. */
  let { cards, pets }: { cards: ReminderCard[]; pets: Map<string, Pet> } = $props();

  const typeNames = reminderTypeNamesQuery();
  const now = today();
  let month = $state(now.slice(0, 7)); // YYYY-MM
  let selected = $state(now);

  const first = $derived(`${month}-01`);
  const last = $derived.by(() => {
    const [y, m] = month.split('-').map(Number);
    return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  });
  // Monday-first grid: blank cells before the 1st.
  const lead = $derived((new Date(first + 'T12:00:00Z').getUTCDay() + 6) % 7);
  const days = $derived.by(() => {
    const out: string[] = [];
    for (let d = first; d <= last; d = addDays(d, 1)) out.push(d);
    return out;
  });
  type Item = { card: ReminderCard; date: string; projected: boolean };
  const byDay = $derived.by(() => {
    const m = new Map<string, Item[]>();
    for (const card of cards)
      for (const date of occurrences(card, first, last)) m.set(date, [...(m.get(date) ?? []), { card, date, projected: card.schedule.kind === 'interval' && date !== card.nextDate }]);
    return m;
  });
  const dayItems = $derived(byDay.get(selected) ?? []);
  const weekdays = Array.from({ length: 7 }, (_, i) => formatDate(addDays('2024-01-01', i), locale(), { weekday: 'narrow' }));
  const title = $derived.by(() => {
    const s = formatDate(first, locale(), { month: 'long', year: 'numeric' });
    return s.charAt(0).toUpperCase() + s.slice(1);
  });

  function shift(n: number) {
    const [y, m] = month.split('-').map(Number);
    const d = new Date(Date.UTC(y, m - 1 + n, 1));
    month = d.toISOString().slice(0, 7);
    selected = month === now.slice(0, 7) ? now : `${month}-01`;
  }
  function goToday() {
    month = now.slice(0, 7);
    selected = now;
  }
  const dots = (items: Item[]) => items.flatMap((i) => i.card.petIds).map((id) => pets.get(id)).filter((p): p is Pet => !!p);
  const label = (d: string, n: number) => {
    const date = formatDate(d, locale(), { day: 'numeric', month: 'long' });
    return n === 0 ? date : n === 1 ? t('cal.day1', { date }) : t('cal.dayN', { date, n });
  };
</script>

<div class="cal card">
  <div class="head">
    <button type="button" class="nav" aria-label={t('cal.prev')} onclick={() => shift(-1)}><Icon name="back" size={20} /></button>
    <h2 aria-live="polite">{title}</h2>
    <button type="button" class="nav" aria-label={t('cal.next')} onclick={() => shift(1)}><Icon name="chevron" size={20} /></button>
  </div>
  <div class="grid">
    {#each weekdays as w, i (i)}<span class="wd" aria-hidden="true">{w}</span>{/each}
    {#each Array(lead) as _, i (i)}<span></span>{/each}
    {#each days as d (d)}
      {@const items = byDay.get(d) ?? []}
      {@const ds = dots(items)}
      <button
        type="button"
        class="day"
        class:today={d === now}
        class:sel={d === selected}
        aria-pressed={d === selected}
        aria-label={label(d, items.length)}
        onclick={() => (selected = d)}
      >
        <span class="n">{Number(d.slice(8))}</span>
        <span class="dots" aria-hidden="true">
          {#each ds.slice(0, 4) as p, i (i)}<span class="dot" data-pet-theme={p.theme}></span>{/each}
          {#if ds.length > 4}<span class="plus">+</span>{/if}
        </span>
      </button>
    {/each}
  </div>
  {#if month !== now.slice(0, 7)}
    <button type="button" class="btn small today-btn" onclick={goToday}>{t('cal.today')}</button>
  {/if}
</div>

<h2 class="section">{formatDate(selected, locale(), { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
{#if dayItems.length}
  <ul class="list items">
    {#each dayItems as it (it.card.key)}
      <li>
        <a href={href.reminderEdit(it.card.records[0].id)}>
          <span class="what">
            <span class="name">{it.card.name}</span>
            <span class="sub">{it.projected ? t('cal.projected') : typeLabel(it.card, t, $typeNames ?? new Map())}{it.card.time ? ` · ${it.card.time}` : ''}</span>
            <span class="tags">
              {#each it.card.petIds as id (id)}
                {@const p = pets.get(id)}
                {#if p}<PetTag pet={p} />{/if}
              {/each}
            </span>
          </span>
          <Icon name="chevron" size={18} />
        </a>
      </li>
    {/each}
  </ul>
{:else}
  <p class="muted">{t('cal.nothing')}</p>
{/if}

<style>
  .cal {
    padding: 10px 8px 12px;
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 6px;
  }
  .head h2 {
    margin: 0;
    font-size: 17px;
  }
  .nav {
    width: 44px;
    height: 44px;
    border: 0;
    border-radius: 50%;
    background: none;
    color: var(--accent);
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 2px;
  }
  .wd {
    text-align: center;
    font-size: 12px;
    font-weight: 700;
    color: var(--muted);
    padding: 4px 0;
    text-transform: uppercase;
  }
  .day {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 3px;
    min-height: 48px;
    padding: 6px 0 4px;
    border: 0;
    border-radius: 10px;
    background: none;
    color: var(--ink);
    font: inherit;
  }
  .n {
    font-size: 15px;
    width: 28px;
    height: 28px;
    line-height: 28px;
    border-radius: 50%;
  }
  .day.today .n {
    box-shadow: inset 0 0 0 2px var(--accent);
    font-weight: 700;
  }
  .day.sel {
    background: var(--seg-bg);
  }
  .day.sel .n {
    font-weight: 700;
  }
  .dots {
    display: flex;
    gap: 2px;
    min-height: 7px;
    align-items: center;
  }
  .dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--accent);
  }
  .plus {
    font-size: 10px;
    line-height: 7px;
    color: var(--muted);
    font-weight: 700;
  }
  .today-btn {
    width: auto;
    margin: 8px auto 0;
  }
  .items {
    padding: 0;
    margin: 0;
    list-style: none;
  }
  .items li + li {
    border-top: 1px solid var(--border);
  }
  .items a {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 56px;
    padding: 8px 14px;
    color: var(--ink);
    text-decoration: none;
  }
  .items .what {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .name {
    font-weight: 700;
  }
  .sub {
    font-size: 13px;
    color: var(--muted);
  }
  .tags {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
</style>
