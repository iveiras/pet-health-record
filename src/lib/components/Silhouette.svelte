<script lang="ts">
  import type { Snippet } from 'svelte';
  import { t } from '../i18n/index.svelte';
  import type { View } from '../schema';
  import { drawingOf, FRAME } from '../silhouettes';

  /** One of the four views of the body. `box` is the part shown (to zoom in); `children` are drawn on top. */
  let {
    template,
    view,
    box = { x: 0, y: 0, w: FRAME.w, h: FRAME.h },
    label,
    children,
  }: { template: string; view: View; box?: { x: number; y: number; w: number; h: number }; label?: string; children?: Snippet } = $props();

  const drawing = $derived(drawingOf(template, view));
  const of = (tone: string) => drawing.shapes.filter((s) => s.tone === tone);
  // Head to the left: from above, the pet's left side is the lower one; from below, the upper one.
  const sides = $derived(view === 'top' ? ['track.right', 'track.left'] : view === 'bottom' ? ['track.left', 'track.right'] : null) as ['track.left', 'track.right'] | null;
</script>

<svg viewBox="{box.x} {box.y} {box.w} {box.h}" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : 'true'}>
  <g transform={drawing.mirrored ? `translate(${FRAME.w} 0) scale(-1 1)` : undefined}>
    {#each of('far') as s}{#if 'd' in s}<path class="far" d={s.d} />{/if}{/each}
    <!-- All the outlines first and the fills over them: overlapping parts read as one body. -->
    {#each of('body') as s}{#if 'd' in s}<path class="outline" d={s.d} />{/if}{/each}
    {#each of('body') as s}{#if 'd' in s}<path class="body" d={s.d} />{/if}{/each}
    {#each [...of('detail'), ...of('mark')] as s}
      {#if 'dot' in s}<circle class={s.tone} cx={s.dot[0]} cy={s.dot[1]} r={s.dot[2]} />{:else}<path class={s.tone} d={s.d} />{/if}
    {/each}
    {#each of('line') as s}{#if 'd' in s}<path class="line" d={s.d} />{/if}{/each}
  </g>
  {#if sides}
    <text x="6" y="20">{t(sides[0])}</text>
    <text x="6" y="152">{t(sides[1])}</text>
  {/if}
  {@render children?.()}
</svg>

<style>
  svg {
    --shade: color-mix(in srgb, var(--soft) 72%, var(--accent));
    display: block;
    width: 100%;
    height: auto;
    user-select: none;
    -webkit-user-select: none;
  }
  .body {
    fill: var(--soft);
  }
  .outline {
    fill: none;
    stroke: var(--accent);
    stroke-width: 1.8;
    stroke-linejoin: round;
  }
  .far,
  .detail {
    fill: var(--shade);
    stroke: var(--accent);
    stroke-width: 0.9;
    stroke-linejoin: round;
  }
  circle.detail {
    stroke: none;
  }
  .mark {
    fill: var(--accent);
  }
  .line {
    fill: none;
    stroke: var(--shade);
    stroke-width: 1.4;
    stroke-linecap: round;
  }
  text {
    fill: var(--muted);
    font-size: 12px;
    font-weight: 600;
  }
</style>
