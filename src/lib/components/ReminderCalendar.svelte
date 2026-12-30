<script lang="ts">
  import Icon from './Icon.svelte';
  import PetTag from './PetTag.svelte';
  import { completionCountsQuery, reminderTypeNamesQuery } from '../data';
  import { formatDate } from '../format';
  import { locale, t } from '../i18n/index.svelte';
  import { typeLabel } from '../reminderText';
  import { href } from '../router.svelte';
  import { addDays, cardRemaining, doseTimes, occurrences, today, type Pet, type ReminderCard } from '../schema';
  import { keep, recall } from '../viewMemory';

  /**
   * Month view: a coloured dot per pet on each reminder date, including the expected repeats.
   * The months slide: the grid follows the finger and settles on the previous or next month.
   */
  let { cards, pets }: { cards: ReminderCard[]; pets: Map<string, Pet> } = $props();

  const typeNames = reminderTypeNamesQuery();
  const counts = completionCountsQuery();
  const now = today();
  // Kept only when moved away from today, so that reopening the app another day shows the new today.
  let month = $state(recall<string | null>('month', null) ?? now.slice(0, 7)); // YYYY-MM
  let selected = $state(recall<string | null>('selected', null) ?? now);
  keep('month', () => (month === now.slice(0, 7) ? null : month));
  keep('selected', () => (selected === now ? null : selected));

  const addMonths = (ym: string, n: number) => {
    const [y, m] = ym.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
  };
  const lastOf = (ym: string) => {
    const [y, m] = ym.split('-').map(Number);
    return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  };
  type Item = { card: ReminderCard; date: string; projected: boolean };
  type Month = { ym: string; lead: number; days: string[]; byDay: Map<string, Item[]> };
  function monthOf(ym: string): Month {
    const first = `${ym}-01`;
    const last = lastOf(ym);
    const days: string[] = [];
    for (let d = first; d <= last; d = addDays(d, 1)) days.push(d);
    const byDay = new Map<string, Item[]>();
    for (const card of cards)
      for (const date of occurrences(card, first, last, cardRemaining(card, $counts ?? new Map())))
        // Series that shift move when done late: their later dates are expected, not certain.
        byDay.set(date, [...(byDay.get(date) ?? []), { card, date, projected: !!card.recurrence && card.onLate === 'shift' && date !== card.nextDate }]);
    // Monday-first grid: blank cells before the 1st.
    return { ym, lead: (new Date(first + 'T12:00:00Z').getUTCDay() + 6) % 7, days, byDay };
  }
  // The month shown and its neighbours, side by side, so the next one is already there while sliding.
  const months = $derived([monthOf(addMonths(month, -1)), monthOf(month), monthOf(addMonths(month, 1))]);
  const dayItems = $derived(months[1].byDay.get(selected) ?? monthOf(selected.slice(0, 7)).byDay.get(selected) ?? []);
  const weekdays = Array.from({ length: 7 }, (_, i) => formatDate(addDays('2024-01-01', i), locale(), { weekday: 'narrow' }));
  const title = $derived.by(() => {
    const s = formatDate(`${month}-01`, locale(), { month: 'long', year: 'numeric' });
    return s.charAt(0).toUpperCase() + s.slice(1);
  });

  function setMonth(ym: string) {
    month = ym;
    selected = ym === now.slice(0, 7) ? now : `${ym}-01`;
  }
  function goToday() {
    month = now.slice(0, 7);
    selected = now;
  }

  /* ─── Sliding ─── */
  let viewport = $state<HTMLDivElement>();
  let dx = $state(0); // px the track is dragged or animated by
  let animating = $state(false);
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let drag: { id: number; x: number; y: number; t: number; axis: 'x' | 'y' | null } | null = null;
  let dragged = false; // a horizontal drag is not a tap on a day

  /** Slides to the previous (-1) or next (1) month, or back into place (0). */
  function settle(n: -1 | 0 | 1) {
    const w = viewport?.clientWidth ?? 0;
    if (reduced || !w) {
      dx = 0;
      if (n) setMonth(addMonths(month, n));
      return;
    }
    animating = true;
    dx = -n * w;
    setTimeout(() => {
      animating = false;
      if (n) setMonth(addMonths(month, n));
      dx = 0;
    }, 230);
  }
  const shift = (n: -1 | 1) => !animating && settle(n);

  function onDown(e: PointerEvent) {
    if (animating || (e.pointerType === 'mouse' && e.button !== 0)) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, axis: null };
    dragged = false;
  }
  function onMove(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.id) return;
    const mx = e.clientX - drag.x;
    const my = e.clientY - drag.y;
    if (!drag.axis) {
      if (Math.abs(mx) < 8 && Math.abs(my) < 8) return;
      drag.axis = Math.abs(mx) > Math.abs(my) ? 'x' : 'y';
      if (drag.axis === 'x') viewport?.setPointerCapture(e.pointerId);
    }
    if (drag.axis !== 'x') return;
    dragged = true;
    dx = mx;
  }
  function onUp(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    if (d.axis !== 'x') return;
    const w = viewport?.clientWidth ?? 1;
    const speed = Math.abs(dx) / Math.max(1, e.timeStamp - d.t); // px/ms
    settle(Math.abs(dx) > w * 0.25 || (speed > 0.5 && Math.abs(dx) > 30) ? (dx < 0 ? 1 : -1) : 0);
  }
  function pick(d: string) {
    if (dragged) return;
    selected = d;
  }

  const dots = (items: Item[]) => items.flatMap((i) => i.card.petIds).map((id) => pets.get(id)).filter((p): p is Pet => !!p);
  const label = (d: string, n: number) => {
    const date = formatDate(d, locale(), { day: 'numeric', month: 'long' });
    return n === 0 ? date : n === 1 ? t('cal.day1', { date }) : t('cal.dayN', { date, n });
  };
  /** Doses: the times of that day (from the next one on its first day). */
  const timesOf = (it: Item) => {
    const rec = it.card.recurrence;
    if (rec?.unit !== 'hours') return it.card.time;
    const all = doseTimes(rec.every, it.card.time ?? '00:00');
    if (!all.length) return it.date === it.card.nextDate ? it.card.nextTime : '';
    return all.filter((x) => it.date !== it.card.nextDate || !it.card.nextTime || x >= it.card.nextTime).join(', ');
  };
</script>

<div class="cal card">
  <div class="head">
    <button type="button" class="nav" aria-label={t('cal.prev')} onclick={() => shift(-1)}><Icon name="back" size={20} /></button>
    <h2 aria-live="polite">{title}</h2>
    <button type="button" class="nav" aria-label={t('cal.next')} onclick={() => shift(1)}><Icon name="chevron" size={20} /></button>
  </div>
  <div class="weekdays" aria-hidden="true">
    {#each weekdays as w, i (i)}<span class="wd">{w}</span>{/each}
  </div>
  <div
    class="viewport"
    role="group"
    aria-label={title}
    bind:this={viewport}
    onpointerdown={onDown}
    onpointermove={onMove}
    onpointerup={onUp}
    onpointercancel={onUp}
  >
    <div class="track" class:animating style:transform="translateX(calc({-100 / 3}% + {dx}px))">
      {#each months as mo, i (mo.ym)}
        <div class="grid" inert={i !== 1} aria-hidden={i !== 1}>
          {#each Array(mo.lead) as _, k (k)}<span></span>{/each}
          {#each mo.days as d (d)}
            {@const items = mo.byDay.get(d) ?? []}
            {@const ds = dots(items)}
            <button
              type="button"
              class="day"
              class:today={d === now}
              class:sel={d === selected}
              aria-pressed={d === selected}
              aria-label={label(d, items.length)}
              onclick={() => pick(d)}
            >
              <span class="n">{Number(d.slice(8))}</span>
              <span class="dots" aria-hidden="true">
                {#each ds.slice(0, 4) as p, j (j)}<span class="dot" data-pet-theme={p.theme}></span>{/each}
                {#if ds.length > 4}<span class="plus">+</span>{/if}
              </span>
            </button>
          {/each}
          <!-- Always six weeks, so the months slide without the height jumping. -->
          {#each Array(42 - mo.lead - mo.days.length) as _, k (k)}<span class="pad"></span>{/each}
        </div>
      {/each}
    </div>
  </div>
  {#if month !== now.slice(0, 7)}
    <button type="button" class="btn small today-btn" onclick={goToday}>{t('cal.today')}</button>
  {/if}
</div>

<h2 class="section">{formatDate(selected, locale(), { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
{#if dayItems.length}
  <ul class="list items">
    {#each dayItems as it (it.card.key)}
      {@const times = timesOf(it)}
      <li>
        <a href={href.reminderEdit(it.card.records[0].id)}>
          <span class="what">
            <span class="name">{it.card.name}</span>
            <span class="sub">{it.projected ? t('cal.projected') : typeLabel(it.card, t, $typeNames ?? new Map())}{times ? ` · ${times}` : ''}</span>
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
    padding: 10px 0 12px;
  }
  .head {
    padding: 0 8px;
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
  .weekdays,
  .grid {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 2px;
  }
  .viewport {
    overflow: hidden;
    touch-action: pan-y; /* vertical scrolling stays with the page; sideways drags slide the months */
  }
  .track {
    display: flex;
    width: 300%;
    will-change: transform;
  }
  .track.animating {
    transition: transform 0.22s ease-out;
  }
  .track .grid {
    flex: 0 0 calc(100% / 3);
    min-width: 0;
  }
  /* A gap between months, so two of them never read as one while sliding. */
  .weekdays,
  .track .grid {
    box-sizing: border-box;
    padding: 0 10px;
  }
  .pad {
    min-height: 48px;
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
