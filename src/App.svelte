<script lang="ts">
  import { onMount } from 'svelte';
  import BottomNav from './lib/components/BottomNav.svelte';
  import UpdatePrompt from './lib/components/UpdatePrompt.svelte';
  import { allPetsQuery } from './lib/data';
  import { currentRoute, petOf, pickerModeOf, startRouter } from './lib/router.svelte';
  import { contextPet, followRoute } from './lib/petContext.svelte';
  import { updateBarColor } from './lib/appearance.svelte';
  import BodyMarkDetail from './screens/BodyMarkDetail.svelte';
  import BodyMarkForm from './screens/BodyMarkForm.svelte';
  import BodyMarkNoteForm from './screens/BodyMarkNoteForm.svelte';
  import Diet from './screens/Diet.svelte';
  import DriveTest from './screens/DriveTest.svelte';
  import EventForm from './screens/EventForm.svelte';
  import Health from './screens/Health.svelte';
  import HealthLogDetail from './screens/HealthLogDetail.svelte';
  import HealthLogForm from './screens/HealthLogForm.svelte';
  import History from './screens/History.svelte';
  import HistoryForm from './screens/HistoryForm.svelte';
  import Home from './screens/Home.svelte';
  import Import from './screens/Import.svelte';
  import PetEdit from './screens/PetEdit.svelte';
  import PetProfile from './screens/PetProfile.svelte';
  import PetWeight from './screens/PetWeight.svelte';
  import Placeholder from './screens/Placeholder.svelte';
  import ReminderDone from './screens/ReminderDone.svelte';
  import ReminderForm from './screens/ReminderForm.svelte';
  import Reminders from './screens/Reminders.svelte';
  import Settings from './screens/Settings.svelte';
  import Summary from './screens/Summary.svelte';
  import SupplementForm from './screens/SupplementForm.svelte';
  import VariantForm from './screens/VariantForm.svelte';
  import WeightForm from './screens/WeightForm.svelte';
  import WeightsAll from './screens/WeightsAll.svelte';

  onMount(startRouter);

  // Archived pets keep their palette when their profile is opened from Settings.
  const pets = allPetsQuery();
  const route = $derived(currentRoute());
  $effect(() => followRoute(route));
  // Pet screens take the pet's palette, and so do reminders and sittings filtered by a pet;
  // everything else uses the app palette.
  const petId = $derived(petOf(route) ?? (pickerModeOf(route) === 'filter' ? (contextPet() ?? undefined) : undefined));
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
  {:else if route.name === 'history'}
    {#key route.id}
      <History id={route.id} />
    {/key}
  {:else if route.name === 'historyForm'}
    {#key `${route.id}/${route.entryId}`}
      <HistoryForm id={route.id} entryId={route.entryId} />
    {/key}
  {:else if route.name === 'summary'}
    {#key route.id}
      <Summary id={route.id} />
    {/key}
  {:else if route.name === 'health'}
    {#key route.id}
      <Health id={route.id} />
    {/key}
  {:else if route.name === 'log'}
    {#key route.logId}
      <HealthLogDetail id={route.id} logId={route.logId} />
    {/key}
  {:else if route.name === 'logForm'}
    {#key `${route.id}/${route.logId}`}
      <HealthLogForm id={route.id} logId={route.logId} />
    {/key}
  {:else if route.name === 'eventForm'}
    {#key `${route.id}/${route.logId}/${route.eventId}`}
      <EventForm id={route.id} logId={route.logId} eventId={route.eventId} presetType={route.type} />
    {/key}
  {:else if route.name === 'mark'}
    {#key route.markId}
      <BodyMarkDetail id={route.id} markId={route.markId} />
    {/key}
  {:else if route.name === 'markForm'}
    {#key `${route.id}/${route.markId}`}
      <BodyMarkForm id={route.id} markId={route.markId} presetKind={route.kind} />
    {/key}
  {:else if route.name === 'noteForm'}
    {#key `${route.markId}/${route.noteId}`}
      <BodyMarkNoteForm id={route.id} markId={route.markId} noteId={route.noteId} />
    {/key}
  {:else if route.name === 'diet'}
    {#key route.id}
      <Diet id={route.id} view={route.view} />
    {/key}
  {:else if route.name === 'variantForm'}
    {#key `${route.id}/${route.variantId}/${route.from}`}
      <VariantForm id={route.id} variantId={route.variantId} from={route.from} />
    {/key}
  {:else if route.name === 'supplementForm'}
    {#key `${route.id}/${route.supplementId}`}
      <SupplementForm id={route.id} supplementId={route.supplementId} />
    {/key}
  {:else if route.name === 'weights'}
    <WeightsAll from={route.from} />
  {:else if route.name === 'reminders'}
    <Reminders view={route.view} />
  {:else if route.name === 'reminderNew'}
    <ReminderForm reminderId={null} presetType={route.type} />
  {:else if route.name === 'reminderEdit'}
    {#key route.reminderId}
      <ReminderForm reminderId={route.reminderId} />
    {/key}
  {:else if route.name === 'reminderDone'}
    {#key `${route.reminderId}/${route.skip}`}
      <ReminderDone reminderId={route.reminderId} startSkip={route.skip} />
    {/key}
  {:else if route.name === 'sittings'}
    <Placeholder title="nav.sittings" text="placeholder.sittings" filterable />
  {:else if route.name === 'settings'}
    <Settings />
  {:else if route.name === 'import'}
    <Import />
  {:else if route.name === 'driveTest'}
    <DriveTest />
  {/if}
  <UpdatePrompt />
  <BottomNav {route} />
</div>
