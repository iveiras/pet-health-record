<script lang="ts">
  import Silhouette from './Silhouette.svelte';
  import { t } from '../i18n/index.svelte';
  import { VIEWS, type BodyMark, type MarkTone } from '../schema';
  import { FRAME } from '../silhouettes';
  import { viewLabel } from '../trackingText';

  /** The four views with every mark in its status colour, numbered as in the list below the map. */
  let {
    template,
    marks,
  }: { template: string; marks: { mark: BodyMark; n: number; tone: MarkTone; href: string; label: string }[] } = $props();

  // A mark keeps the silhouette it was drawn on: another set of views if the pet's species was corrected later.
  const templates = $derived([...new Set([template, ...marks.map((m) => m.mark.template)])]);
</script>

{#each templates as tpl (tpl)}
  <div class="views">
    {#each VIEWS as v (v)}
      <figure>
        <Silhouette template={tpl} view={v}>
          {#each marks.filter((m) => m.mark.template === tpl && m.mark.view === v) as m (m.mark.id)}
            <a href={m.href} aria-label={m.label}>
              <circle class="hit" cx={m.mark.x * FRAME.w} cy={m.mark.y * FRAME.h} r="26" />
              <circle class="dot {m.tone}" cx={m.mark.x * FRAME.w} cy={m.mark.y * FRAME.h} r="12" />
              <text x={m.mark.x * FRAME.w} y={m.mark.y * FRAME.h + 5.3}>{m.n}</text>
            </a>
          {/each}
        </Silhouette>
        <figcaption>{viewLabel(v, t)}</figcaption>
      </figure>
    {/each}
  </div>
{/each}

<style>
  .views {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
    margin-bottom: 10px;
  }
  figure {
    margin: 0;
    padding: 8px 8px 6px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }
  figcaption {
    text-align: center;
    font-size: 12px;
    color: var(--muted);
  }
  .hit {
    fill: transparent;
  }
  .dot {
    stroke: var(--surface);
    stroke-width: 2.5;
  }
  .alert {
    fill: var(--mark-alert);
  }
  .watch {
    fill: var(--mark-watch);
  }
  .calm {
    fill: var(--mark-calm);
  }
  .done {
    fill: var(--mark-done);
  }
  text {
    fill: var(--mark-ink);
    font-size: 15px;
    font-weight: 700;
    text-anchor: middle;
  }
</style>
