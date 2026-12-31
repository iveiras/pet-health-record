<script lang="ts">
  import Icon from './Icon.svelte';
  import Silhouette from './Silhouette.svelte';
  import { t } from '../i18n/index.svelte';
  import { VIEWS, type View } from '../schema';
  import { FRAME } from '../silhouettes';
  import { viewLabel } from '../trackingText';

  /**
   * Places a mark on the body: a tap puts it, then it is adjusted by dragging it, with zoom (buttons
   * or two fingers) and, when zoomed in, moving the drawing. Coordinates are relative (0–1) to the view.
   */
  let {
    template,
    view = $bindable(),
    x = $bindable(),
    y = $bindable(),
    invalid = false,
  }: { template: string; view: View; x: number | null; y: number | null; invalid?: boolean } = $props();

  const MAX = 4;
  let zoom = $state(1);
  let cx = $state(0.5); // centre of the part shown, relative to the view
  let cy = $state(0.5);
  let area: HTMLDivElement | undefined = $state();

  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  const half = $derived(0.5 / zoom);
  const box = $derived({ x: (cx - half) * FRAME.w, y: (cy - half) * FRAME.h, w: FRAME.w / zoom, h: FRAME.h / zoom });
  // Where the mark is within the part shown, in %.
  const pin = $derived(x === null || y === null ? null : { left: (x - (cx - half)) * zoom * 100, top: (y - (cy - half)) * zoom * 100 });

  function look(px: number, py: number, z: number) {
    zoom = clamp(z, 1, MAX);
    const h = 0.5 / zoom;
    cx = clamp(px, h, 1 - h);
    cy = clamp(py, h, 1 - h);
  }
  /** Zooms towards the mark, or the middle of what is shown. */
  const zoomBy = (f: number) => look(x ?? cx, y ?? cy, zoom * f);

  // Changing view: each one remembers its point while the form is open.
  const points = new Map<View, [number, number]>();
  function setView(v: View) {
    if (v === view) return;
    if (x !== null && y !== null) points.set(view, [x, y]);
    view = v;
    [x, y] = points.get(v) ?? [null, null];
    look(0.5, 0.5, 1);
  }

  /** Screen position → relative to the view. */
  function at(clientX: number, clientY: number): [number, number] {
    const r = area!.getBoundingClientRect();
    return [cx - half + (clientX - r.left) / r.width / zoom, cy - half + (clientY - r.top) / r.height / zoom];
  }

  const fingers = new Map<number, { x: number; y: number }>();
  let mode: 'tap' | 'pan' | 'pin' | 'pinch' | null = null;
  let start = { x: 0, y: 0, cx: 0, cy: 0, px: 0, py: 0, zoom: 1, dist: 1, at: [0, 0] as [number, number] };
  const middle = () => {
    const [a, b] = [...fingers.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) };
  };

  function down(e: PointerEvent, onPin = false) {
    if (e.button !== 0) return;
    e.stopPropagation();
    area!.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size === 2) {
      const m = middle();
      start = { ...start, zoom, dist: m.dist, at: at(m.x, m.y) };
      mode = 'pinch';
    } else if (fingers.size === 1) {
      mode = onPin ? 'pin' : 'tap';
      start = { ...start, x: e.clientX, y: e.clientY, cx, cy, px: x ?? 0, py: y ?? 0 };
    }
  }
  function move(e: PointerEvent) {
    if (!fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const r = area!.getBoundingClientRect();
    if (mode === 'pinch' && fingers.size === 2) {
      // What was between the fingers stays between them.
      const m = middle();
      const z = clamp((start.zoom * m.dist) / start.dist, 1, MAX);
      look(start.at[0] - (m.x - r.left) / r.width / z + 0.5 / z, start.at[1] - (m.y - r.top) / r.height / z + 0.5 / z, z);
      return;
    }
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (mode === 'pin') {
      x = clamp(start.px + dx / r.width / zoom, 0, 1);
      y = clamp(start.py + dy / r.height / zoom, 0, 1);
    } else if (mode === 'tap' && Math.hypot(dx, dy) > 8) mode = 'pan';
    if (mode === 'pan' && zoom > 1) look(start.cx - dx / r.width / zoom, start.cy - dy / r.height / zoom, zoom);
  }
  function up(e: PointerEvent) {
    if (!fingers.delete(e.pointerId)) return;
    if (mode === 'tap' && e.type === 'pointerup') [x, y] = at(e.clientX, e.clientY).map((v) => clamp(v, 0, 1));
    mode = null; // the finger left after a pinch does nothing
  }
  function key(e: KeyboardEvent) {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!step || x === null || y === null) return;
    e.preventDefault();
    x = clamp(x + (step[0] * 0.01) / zoom, 0, 1);
    y = clamp(y + (step[1] * 0.01) / zoom, 0, 1);
    look(clamp(cx, x - half, x + half), clamp(cy, y - half, y + half), zoom);
  }
</script>

<div class="seg views" role="group" aria-label={t('track.where')}>
  {#each VIEWS as v (v)}
    <button type="button" aria-pressed={view === v} aria-label={viewLabel(v, t)} onclick={() => setView(v)}>{t(`track.viewShort.${v}`)}</button>
  {/each}
</div>

<div class="frame" class:invalid>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="area" class:zoomed={zoom > 1} bind:this={area} onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up}>
    <Silhouette {template} {view} {box} label={viewLabel(view, t)} />
    {#if pin && pin.left >= 0 && pin.left <= 100 && pin.top >= 0 && pin.top <= 100}
      <button type="button" class="pin" style:left="{pin.left}%" style:top="{pin.top}%" aria-label={t('track.pin')} onpointerdown={(e) => down(e, true)} onkeydown={key}><span></span></button>
    {/if}
  </div>
</div>
<div class="below">
  <p class="note">{t(x === null ? 'track.placeTap' : 'track.placeAdjust')}</p>
  <button type="button" aria-label={t('track.zoomOut')} disabled={zoom <= 1} onclick={() => zoomBy(1 / 1.6)}><Icon name="minus" size={20} /></button>
  <button type="button" aria-label={t('track.zoomIn')} disabled={zoom >= MAX} onclick={() => zoomBy(1.6)}><Icon name="plus" size={20} /></button>
</div>

<style>
  .views {
    margin-bottom: 8px;
  }
  .views button {
    padding: 0 2px;
    font-size: 14px;
  }
  .frame {
    position: relative;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    overflow: hidden;
  }
  .frame.invalid {
    border-color: var(--danger);
  }
  .area {
    position: relative;
    overflow: hidden;
    touch-action: pan-y;
    cursor: crosshair;
  }
  /* Zoomed in, a finger moves the drawing instead of the page. */
  .area.zoomed {
    touch-action: none;
  }
  .pin {
    position: absolute;
    width: 48px;
    height: 48px;
    margin: -24px 0 0 -24px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: none;
    display: flex;
    align-items: center;
    justify-content: center;
    touch-action: none;
    cursor: grab;
  }
  .pin span {
    width: 22px;
    height: 22px;
    border-radius: 50%;
    background: var(--danger);
    border: 3px solid var(--surface);
    box-shadow: 0 0 0 1.5px var(--danger);
  }
  .below {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 8px 0 16px;
  }
  .below p {
    flex: 1;
    margin: 0;
  }
  .below button {
    flex: none;
    width: 44px;
    height: 44px;
    border: 1px solid var(--border);
    border-radius: 12px;
    background: var(--surface);
    color: var(--accent);
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .below button:disabled {
    opacity: 0.4;
  }
</style>
