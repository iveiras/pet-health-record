<script lang="ts">
  import Icon from './Icon.svelte';
  import { changeLabel, changeTag } from '../dietText';
  import { formatDate } from '../format';
  import { locale, t } from '../i18n/index.svelte';
  import { diagonalBands } from '../themes';
  import { addDays, OFFERED_DIET_CHANGES, resolveMeals, today, type DietSegment, type DietVariant, type Meal } from '../schema';
  import { keep, recall } from '../viewMemory';

  /**
   * Month view of a pet's diet: each day takes the colour (and short label) of what was eaten,
   * split when its meals differ; planned days have a dashed border and changes a short tag.
   * Tapping a day asks the parent to open the change sheet. The months slide like the reminders'.
   */
  let {
    segments,
    perDay,
    variants,
    labels,
    colours,
    onpick,
  }: {
    segments: DietSegment[];
    perDay: number;
    variants: DietVariant[];
    labels: Map<string, string>;
    colours: Map<string, number>;
    onpick: (date: string) => void;
  } = $props();

  const now = today();
  let month = $state(recall<string | null>('month', null) ?? now.slice(0, 7)); // YYYY-MM
  keep('month', () => (month === now.slice(0, 7) ? null : month));

  const addMonths = (ym: string, n: number) => {
    const [y, m] = ym.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
  };
  const lastOf = (ym: string) => {
    const [y, m] = ym.split('-').map(Number);
    return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  };
  type Month = { ym: string; lead: number; days: string[]; byDay: Map<string, Meal[]> };
  function monthOf(ym: string): Month {
    const first = `${ym}-01`;
    const last = lastOf(ym);
    const byDay = new Map<string, Meal[]>();
    for (const m of resolveMeals(segments, perDay, first, last)) byDay.set(m.date, [...(byDay.get(m.date) ?? []), m]);
    return { ym, lead: (new Date(first + 'T12:00:00Z').getUTCDay() + 6) % 7, days: [...byDay.keys()], byDay };
  }
  const months = $derived([monthOf(addMonths(month, -1)), monthOf(month), monthOf(addMonths(month, 1))]);
  const weekdays = Array.from({ length: 7 }, (_, i) => formatDate(addDays('2024-01-01', i), locale(), { weekday: 'narrow' }));
  const title = $derived.by(() => {
    const s = formatDate(`${month}-01`, locale(), { month: 'long', year: 'numeric' });
    return s.charAt(0).toUpperCase() + s.slice(1);
  });
  const byId = $derived(new Map(variants.map((v) => [v.id, v])));

  /** Background of a day: one colour, or a diagonal band per meal when they differ (from the top left, in meal order). */
  function dayStyle(meals: Meal[]) {
    const slot = (m: Meal) => (m.variantId && colours.has(m.variantId) ? `var(--variant-${colours.get(m.variantId)}-bg)` : 'transparent');
    const fed = meals.filter((m) => m.variantId || m.change);
    if (!fed.length) return null;
    const cs = meals.map(slot);
    // border-box: the bands also run under the border instead of starting again there.
    return cs.every((c) => c === cs[0]) ? cs[0] : `${diagonalBands(cs)} border-box`;
  }
  /** Ink that reads on the day: the first variant's (every ink reads on every band; there is a test). */
  const dayInk = (meals: Meal[]) => {
    const m = meals.find((x) => x.variantId && colours.has(x.variantId));
    return m ? `var(--variant-${colours.get(m.variantId!)}-ink)` : null;
  };
  const dayLabel = (meals: Meal[]) => {
    const ls = [...new Set(meals.map((m) => (m.variantId ? labels.get(m.variantId) : m.change === 'other_food' ? '·' : null)).filter(Boolean))];
    return ls;
  };
  const dayTag = (meals: Meal[]) => {
    const c = meals.find((m) => m.change)?.change;
    return c ? changeTag(c, t) : '';
  };
  const ariaFor = (d: string, meals: Meal[]) => {
    const date = formatDate(d, locale(), { weekday: 'long', day: 'numeric', month: 'long' });
    const what = [...new Set(meals.map((m) => [m.variantId ? byId.get(m.variantId)?.name : null, m.change ? changeLabel(m.change, t) : null].filter(Boolean).join(', ')).filter(Boolean))];
    return what.length ? `${date}: ${what.join('; ')}` : `${date}: ${t('diet.nothing')}`;
  };

  /* ─── Sliding (as in the reminders' calendar) ─── */
  let viewport = $state<HTMLDivElement>();
  let dx = $state(0);
  let animating = $state(false);
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let drag: { id: number; x: number; y: number; t: number; axis: 'x' | 'y' | null } | null = null;
  let dragged = false;

  function settle(n: -1 | 0 | 1) {
    const w = viewport?.clientWidth ?? 0;
    if (reduced || !w) {
      dx = 0;
      if (n) month = addMonths(month, n);
      return;
    }
    animating = true;
    dx = -n * w;
    setTimeout(() => {
      animating = false;
      if (n) month = addMonths(month, n);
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
    const speed = Math.abs(dx) / Math.max(1, e.timeStamp - d.t);
    settle(Math.abs(dx) > w * 0.25 || (speed > 0.5 && Math.abs(dx) > 30) ? (dx < 0 ? 1 : -1) : 0);
  }
  function pick(d: string) {
    if (!dragged) onpick(d);
  }

  // Legend: the variants and changes seen in the month shown.
  const shown = $derived.by(() => {
    const ms = [...months[1].byDay.values()].flat();
    const vs = variants.filter((v) => ms.some((m) => m.variantId === v.id));
    const cs = OFFERED_DIET_CHANGES.filter((c) => ms.some((m) => m.change === c));
    const old = ms.some((m) => m.change === 'split_in_3');
    return { vs, cs: old ? [...cs, 'split_in_3' as const] : cs, planned: ms.some((m) => m.date > now && (m.variantId || m.change)) };
  });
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
  <div class="viewport" role="group" aria-label={title} bind:this={viewport} onpointerdown={onDown} onpointermove={onMove} onpointerup={onUp} onpointercancel={onUp}>
    <div class="track" class:animating style:transform="translateX(calc({-100 / 3}% + {dx}px))">
      {#each months as mo, i (mo.ym)}
        <div class="grid" inert={i !== 1} aria-hidden={i !== 1}>
          {#each Array(mo.lead) as _, k (k)}<span></span>{/each}
          {#each mo.days as d (d)}
            {@const meals = mo.byDay.get(d) ?? []}
            {@const bg = dayStyle(meals)}
            {@const tag = dayTag(meals)}
            {@const lbl = dayLabel(meals)}
            <button
              type="button"
              class="day"
              class:today={d === now}
              class:planned={d > now && bg !== null}
              class:fed={bg !== null}
              style:background={bg}
              style:color={dayInk(meals)}
              aria-label={ariaFor(d, meals)}
              onclick={() => pick(d)}
            >
              <span class="n">{Number(d.slice(8))}</span>
              <span class="lbl">{#each lbl as l, k (k)}{l}{#if k < lbl.length - 1}/<wbr />{/if}{/each}</span>
              {#if tag}<span class="tag">{tag}</span>{/if}
            </button>
          {/each}
          {#each Array(42 - mo.lead - mo.days.length) as _, k (k)}<span class="pad"></span>{/each}
        </div>
      {/each}
    </div>
  </div>
  {#if month !== now.slice(0, 7)}
    <button type="button" class="btn small today-btn" onclick={() => (month = now.slice(0, 7))}>{t('cal.today')}</button>
  {/if}

  {#if shown.vs.length || shown.cs.length || shown.planned}
    <ul class="legend">
      {#each shown.vs as v (v.id)}
        {@const c = colours.get(v.id)}
        <li><span class="sw" style:background="var(--variant-{c}-bg)" style:color="var(--variant-{c}-ink)">{labels.get(v.id)}</span>{v.name}</li>
      {/each}
      {#if shown.planned}<li><span class="sw planned-sw" aria-hidden="true"></span>{t('diet.planned')}</li>{/if}
      {#each shown.cs as c (c)}
        <li><span class="sw tag-sw">{changeTag(c, t)}</span>{changeLabel(c, t)}</li>
      {/each}
    </ul>
  {/if}
</div>
<p class="note">{t('diet.calendarHint')}</p>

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
    gap: 3px;
  }
  .viewport {
    overflow: hidden;
    touch-action: pan-y;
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
  .weekdays,
  .track .grid {
    box-sizing: border-box;
    padding: 0 10px;
  }
  .pad {
    min-height: 58px;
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
    justify-content: flex-start;
    gap: 1px;
    min-height: 58px;
    padding: 4px 0 2px;
    border: 2px solid transparent;
    border-radius: 10px;
    background: none;
    color: var(--muted);
    font: inherit;
  }
  .day.fed {
    color: var(--ink);
  }
  .day.planned {
    border-style: dashed;
    border-color: var(--muted);
  }
  .day.today {
    border-style: solid;
    border-color: var(--accent);
  }
  .n {
    font-size: 14px;
    line-height: 18px;
  }
  .day.today .n {
    font-weight: 700;
  }
  .lbl {
    font-size: 12px;
    font-weight: 700;
    line-height: 14px;
    min-height: 16px;
    max-width: 100%;
    text-align: center;
  }
  .tag {
    min-width: 18px;
    padding: 0 4px;
    border-radius: 999px;
    background: var(--ink);
    color: var(--surface);
    font-size: 10px;
    font-weight: 700;
    line-height: 14px;
  }
  .today-btn {
    width: auto;
    margin: 8px auto 0;
  }
  .legend {
    list-style: none;
    margin: 12px 0 0;
    padding: 10px 14px 0;
    border-top: 1px solid var(--border);
    display: flex;
    flex-wrap: wrap;
    gap: 6px 14px;
    font-size: 13px;
    color: var(--muted);
  }
  .legend li {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .sw {
    min-width: 24px;
    height: 20px;
    padding: 0 4px;
    box-sizing: border-box;
    border-radius: 6px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 11px;
    font-weight: 700;
  }
  .planned-sw {
    border: 2px dashed var(--muted);
  }
  .tag-sw {
    background: var(--ink);
    color: var(--surface);
    border-radius: 999px;
  }
</style>
