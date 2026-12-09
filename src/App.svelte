<script lang="ts">
  import { onMount } from 'svelte';
  import BottomNav from './lib/components/BottomNav.svelte';
  import UpdatePrompt from './lib/components/UpdatePrompt.svelte';
  import { allPetsQuery } from './lib/data';
  import { currentRoute, petOf, startRouter, tabOf } from './lib/router.svelte';
  import { updateBarColor } from './lib/appearance.svelte';
  import Home from './screens/Home.svelte';
  import Import from './screens/Import.svelte';
  import PetEdit from './screens/PetEdit.svelte';
  import PetProfile from './screens/PetProfile.svelte';
  import PetWeight from './screens/PetWeight.svelte';
  import Placeholder from './screens/Placeholder.svelte';
  import Settings from './screens/Settings.svelte';
  import WeightForm from './screens/WeightForm.svelte';
  import WeightsAll from './screens/WeightsAll.svelte';

  onMount(startRouter);

  // Archived pets keep their palette when their profile is opened from Settings.
  const pets = allPetsQuery();
  const route = $derived(currentRoute());
  // Pet screens take the pet's palette; everything else uses the app palette.
  const petId = $derived(petOf(route));
  const theme = $derived(petId ? $pets?.find((p) => p.id === petId)?.theme : undefined);
  $effect(() => updateBarColor(theme));
</script>

<div class="app" data-pet-theme={theme}>
  {#if route.name === 'home'}
    <Home />
  {:else if route.name === 'pet'}
    {#key route.id}
      <PetProfile id={route.id} />
    {/key}
  {:else if route.name === 'petEdit'}
    {#key route.id}
      <PetEdit id={route.id} />
    {/key}
  {:else if route.name === 'petNew'}
    <PetEdit id={null} />
  {:else if route.name === 'petWeight'}
    {#key route.id}
      <PetWeight id={route.id} />
    {/key}
  {:else if route.name === 'weightForm'}
    {#key `${route.id}/${route.weightId}`}
      <WeightForm id={route.id} weightId={route.weightId} />
    {/key}
  {:else if route.name === 'weights'}
    <WeightsAll />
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
