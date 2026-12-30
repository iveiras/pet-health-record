<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from './Icon.svelte';
  import { goingBack } from '../router.svelte';

  /** Link to the parent screen, which opens where it was left (like the phone's back button). */
  let { href, noPrint = false, children }: { href: string; noPrint?: boolean; children: Snippet } = $props();
</script>

<a class="back" class:no-print={noPrint} {href} onclick={() => goingBack(href)}><Icon name="back" size={20} />{@render children()}</a>
