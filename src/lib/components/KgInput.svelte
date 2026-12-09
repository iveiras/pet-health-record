<script lang="ts">
  import { tick, untrack } from 'svelte';
  import type { HTMLInputAttributes } from 'svelte/elements';
  import { formatKg } from '../format';
  import { locale } from '../i18n/index.svelte';

  /**
   * Weight field that previews the last known weight (`draftKg`) greyed out as its placeholder.
   * Nothing is filled until the user taps the empty field: then the preview is copied in and
   * selected, ready to adjust. So an old weight is never saved by mistake.
   */
  let {
    value = $bindable(),
    draftKg = null,
    ...rest
  }: { value?: string; draftKg?: number | null } & Omit<HTMLInputAttributes, 'value' | 'onclick' | 'oninput'> = $props();

  // True while the value is the copied preview and has not been edited.
  let copied = $state(false);
  const draftText = $derived(draftKg === null ? '' : formatKg(draftKg, locale()));

  // A copied, untouched value follows the preview when it changes (e.g. a new date).
  $effect(() => {
    const d = draftText;
    if (untrack(() => copied)) {
      value = d;
      if (!d) copied = false;
    }
  });
  // Cleared from outside (e.g. after saving): forget the copy.
  $effect(() => {
    if (!value) copied = false;
  });

  async function onclick(e: MouseEvent) {
    const input = e.currentTarget as HTMLInputElement;
    if ((value ?? '').trim() || !draftText) return;
    value = draftText;
    copied = true;
    await tick();
    input.select();
  }
</script>

<input
  {...rest}
  bind:value
  inputmode="decimal"
  autocomplete="off"
  placeholder={draftText || '—'}
  {onclick}
  oninput={() => (copied = false)}
/>
