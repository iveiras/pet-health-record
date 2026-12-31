<script lang="ts">
  /**
   * Events per month (or per year when they span more than two): one series, so no legend. The bars
   * carry their own value, so there is no vertical axis; the list of events is its table view.
   */
  import { formatDate } from '../format';

  let { data, locale, label }: { data: { key: string; n: number }[]; locale: string; label: string } = $props();

  let width = $state(320);
  const H = 132;
  const TOP = 18;
  const BASE = H - 24;
  const slot = $derived(width / data.length);
  const bar = $derived(Math.min(24, Math.max(4, slot - Math.max(2, slot * 0.35))));
  const max = $derived(Math.max(1, ...data.map((d) => d.n)));
  const yearly = $derived(data[0]?.key.length === 4);
  const short = (key: string) => (yearly ? key : formatDate(`${key}-01`, locale, { month: 'short' }).replace('.', '').slice(0, 3));
  const long = (key: string) => (yearly ? key : formatDate(`${key}-01`, locale, { month: 'long', year: 'numeric' }));
  // As many period names as fit; the year goes under January (and under the first bar).
  const every = $derived(Math.ceil((yearly ? 34 : 26) / slot));
  const named = (i: number) => (data.length - 1 - i) % every === 0;
  const path = (i: number, n: number) => {
    const h = Math.max(3, ((BASE - TOP) * n) / max);
    const x = slot * i + (slot - bar) / 2;
    const r = Math.min(4, bar / 2, h);
    return `M${x} ${BASE}v${-(h - r)}q0 ${-r} ${r} ${-r}h${bar - 2 * r}q${r} 0 ${r} ${r}v${h - r}Z`;
  };
</script>

<div bind:clientWidth={width}>
  <svg {width} height={yearly ? H : H + 12} role="img" aria-label="{label}: {data.filter((d) => d.n).map((d) => `${long(d.key)}, ${d.n}`).join('; ') || '0'}">
    <line x1="0" x2={width} y1={BASE + 0.5} y2={BASE + 0.5} />
    {#each data as d, i (d.key)}
      {#if d.n}
        <path d={path(i, d.n)}><title>{long(d.key)}: {d.n}</title></path>
        <text class="value" x={slot * (i + 0.5)} y={BASE - Math.max(3, ((BASE - TOP) * d.n) / max) - 5}>{d.n}</text>
      {/if}
      {#if named(i)}<text x={slot * (i + 0.5)} y={BASE + 15}>{short(d.key)}</text>{/if}
      {#if !yearly && (i === 0 || d.key.endsWith('-01'))}<text class="year" x={Math.max(14, slot * (i + 0.5))} y={BASE + 29}>{d.key.slice(0, 4)}</text>{/if}
    {/each}
  </svg>
</div>

<style>
  svg {
    display: block;
  }
  line {
    stroke: var(--border);
  }
  path {
    fill: var(--accent);
  }
  text {
    fill: var(--muted);
    font-size: 11px;
    text-anchor: middle;
  }
  .value {
    fill: var(--ink);
    font-size: 12px;
    font-weight: 700;
  }
</style>
