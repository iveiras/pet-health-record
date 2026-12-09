<script lang="ts">
  import { onMount } from 'svelte';
  import BottomNav from './lib/components/BottomNav.svelte';
  import UpdatePrompt from './lib/components/UpdatePrompt.svelte';
  import { petsQuery } from './lib/data';
  import { currentRoute, startRouter, tabOf } from './lib/router.svelte';
  import { updateBarColor } from './lib/appearance.svelte';
  import Home from './screens/Home.svelte';
  import Import from './screens/Import.svelte';
  import PetProfile from './screens/PetProfile.svelte';
  import Placeholder from './screens/Placeholder.svelte';
  import Settings from './screens/Settings.svelte';

  onMount(startRouter);

  const pets = petsQuery();
  const route = $derived(currentRoute());
  // Pet screens take the pet's palette; everything else uses the app palette.
  const theme = $derived(route.name === 'pet' ? $pets?.find((p) => p.id === route.id)?.theme : undefined);
  $effect(() => updateBarColor(theme));
</script>

<div class="app" data-pet-theme={theme}>
  {#if route.name === 'home'}
    <Home />
  {:else if route.name === 'pet'}
    {#key route.id}
      <PetProfile id={route.id} />
    {/key}
  {:else if route.name === 'reminders'}
    <Placeholder title="nav.reminders" text="placeholder.reminders" />
  {:else if route.name === 'sittings'}
    <Placeholder title="nav.sittings" text="placeholder.sittings" />
  {:else if route.name === 'settings'}
    <Settings />
  {:else if route.name === 'import'}
    <Import />
  {/if}
  <UpdatePrompt />
  <BottomNav active={tabOf(route)} />
</div>
