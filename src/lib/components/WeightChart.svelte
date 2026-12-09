<script lang="ts">
  /**
   * Weight over time: one series, so no legend. 2px line in the pet's accent,
   * 8px markers with a surface ring, hairline grid, last value labelled at the end.
   * Full mode: tap/drag (or arrow keys) moves a crosshair that snaps to the nearest
   * record and shows its value and date. The list under the chart is its table view.
   */
  import { formatDate, formatKg } from '../format';

  type Point = { date: string; kg: number };
  let {
    points,
    locale,
    label,
    compact = false,
  }: { points: Point[]; locale: string; label: string; compact?: boolean } = $props();

  let width = $state(320);
  let active = $state<number | null>(null);

  const height = $derived(compact ? 56 : 210);
  const pad = $derived(compact ? { l: 6, r: 8, t: 8, b: 8 } : { l: 44, r: 62, t: 18, b: 30 });
  const innerW = $derived(Math.max(10, width - pad.l - pad.r));
  const innerH = $derived(height - pad.t - pad.b);

  const day = (d: string) => Date.parse(d + 'T00:00:00Z') / 86_400_000;
  const xs = $derived(points.map((p) => day(p.date)));
  const x0 = $derived(Math.min(...xs));
  const x1 = $derived(Math.max(...xs));

  /** Clean y ticks (0.1 / 0.2 / 0.5 / 1 / 2 / 5 … steps), 3–5 of them. */
  const scale = $derived.by(() => {
    let lo = Math.min(...points.map((p) => p.kg));
    let hi = Math.max(...points.map((p) => p.kg));
    if (hi - lo < 0.4) {
      const mid = (hi + lo) / 2;
      lo = mid - 0.3;
      hi = mid + 0.3;
    }
    const raw = (hi - lo) / 3;
    const step = [0.1, 0.2, 0.25, 0.5, 1, 2, 2.5, 5, 10, 20, 25, 50].find((s) => s >= raw) ?? 100;
    const min = Math.floor(lo / step) * step;
    const max = Math.ceil(hi / step) * step;
    const ticks: number[] = [];
    for (let v = min; v <= max + step / 2; v += step) ticks.push(Math.round(v * 100) / 100);
    return { min, max, ticks };
  });

  const sx = (x: number) => (x1 === x0 ? pad.l + innerW / 2 : pad.l + ((x - x0) / (x1 - x0)) * innerW);
  const sy = (kg: number) => pad.t + ((scale.max - kg) / (scale.max - scale.min)) * innerH;

  const path = $derived(points.map((p, i) => `${i ? 'L' : 'M'}${sx(xs[i]).toFixed(1)},${sy(p.kg).toFixed(1)}`).join(''));
  const last = $derived(points.length - 1);
  const showAllMarkers = $derived(points.length <= 31);

  const longSpan = $derived(x1 - x0 > 300);
  const dateLabel = (d: string) => formatDate(d, locale, longSpan ? { month: 'short', year: '2-digit' } : { day: 'numeric', month: 'short' });
  const kgLabel = (kg: number) => `${formatKg(kg, locale)} kg`;

  function nearest(clientX: number, el: HTMLElement) {
    const px = clientX - el.getBoundingClientRect().left;
    let best = 0;
    for (let i = 1; i < xs.length; i++) if (Math.abs(sx(xs[i]) - px) < Math.abs(sx(xs[best]) - px)) best = i;
    active = best;
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') active = Math.max(0, (active ?? last + 1) - 1);
    else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') active = Math.min(last, (active ?? -1) + 1);
    else if (e.key === 'Home') active = 0;
    else if (e.key === 'End') active = last;
    else if (e.key === 'Escape') active = null;
    else return;
    e.preventDefault();
  }

  const tip = $derived(active === null ? null : { p: points[active], x: sx(xs[active]), y: sy(points[active].kg) });
</script>

{#if compact}
  <div class="chart compact" bind:clientWidth={width}>
    <svg {width} {height} role="img" aria-label={label}>
      <path d={path} class="line" />
      <circle cx={sx(xs[last])} cy={sy(points[last].kg)} r="4" class="dot" />
    </svg>
  </div>
{:else}
  <div
    class="chart"
    bind:clientWidth={width}
    role="slider"
    tabindex="0"
    aria-label={label}
    aria-valuemin={0}
    aria-valuemax={last}
    aria-valuenow={active ?? last}
    aria-valuetext={`${kgLabel(points[active ?? last].kg)}, ${formatDate(points[active ?? last].date, locale)}`}
    onpointerdown={(e) => nearest(e.clientX, e.currentTarget)}
    onpointermove={(e) => (e.pointerType === 'mouse' || e.buttons) && nearest(e.clientX, e.currentTarget)}
    onpointerleave={(e) => e.pointerType === 'mouse' && (active = null)}
    onkeydown={onKey}
    onblur={() => (active = null)}
  >
    <svg {width} {height} aria-hidden="true">
      {#each scale.ticks as v (v)}
        <line x1={pad.l} x2={pad.l + innerW} y1={sy(v)} y2={sy(v)} class="grid" />
        <text x={pad.l - 8} y={sy(v) + 4} text-anchor="end" class="axis">{formatKg(v, locale)}</text>
      {/each}
      <text x={sx(x0)} y={height - 8} text-anchor={x1 === x0 ? 'middle' : 'start'} class="axis">{dateLabel(points[0].date)}</text>
      {#if x1 !== x0}
        <text x={sx(x1)} y={height - 8} text-anchor="end" class="axis">{dateLabel(points[last].date)}</text>
      {/if}

      {#if tip}
        <line x1={tip.x} x2={tip.x} y1={pad.t} y2={pad.t + innerH} class="crosshair" />
      {/if}
      <path d={path} class="line" />
      {#each points as p, i (i)}
        {#if showAllMarkers || i === last || i === active}
          <circle cx={sx(xs[i])} cy={sy(p.kg)} r={i === active ? 6 : 4} class="dot" />
        {/if}
      {/each}
      <text x={sx(xs[last]) + 10} y={sy(points[last].kg) + 4} class="end">{kgLabel(points[last].kg)}</text>
    </svg>
    {#if tip}
      <div class="tip" style:left="{Math.min(Math.max(tip.x - 64, 0), width - 128)}px" style:top="{Math.max(tip.y - 62, 0)}px">
        <strong>{kgLabel(tip.p.kg)}</strong>
        <span>{formatDate(tip.p.date, locale)}</span>
      </div>
    {/if}
  </div>
{/if}

<style>
  .chart {
    position: relative;
    width: 100%;
    touch-action: pan-y;
    user-select: none;
    -webkit-user-select: none;
  }
  .chart:focus-visible {
    outline: 3px solid var(--accent);
    outline-offset: 4px;
    border-radius: 8px;
  }
  svg {
    display: block;
    overflow: visible;
  }
  .grid {
    stroke: var(--border);
    stroke-width: 1;
  }
  .axis {
    fill: var(--muted);
    font-size: 11px;
  }
  .line {
    fill: none;
    stroke: var(--accent);
    stroke-width: 2;
    stroke-linejoin: round;
    stroke-linecap: round;
  }
  .dot {
    fill: var(--accent);
    stroke: var(--surface);
    stroke-width: 2;
  }
  .crosshair {
    stroke: var(--muted);
    stroke-width: 1;
  }
  .end {
    fill: var(--ink);
    font-size: 12px;
    font-weight: 600;
  }
  .tip {
    position: absolute;
    width: 128px;
    pointer-events: none;
    background: var(--toast-bg);
    color: var(--toast-ink);
    border-radius: 10px;
    padding: 6px 10px;
    display: flex;
    flex-direction: column;
    font-size: 12px;
    box-shadow: 0 4px 12px rgb(0 0 0 / 0.2);
  }
  .tip strong {
    font-size: 15px;
  }
</style>
