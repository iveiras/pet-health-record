<script lang="ts">
  import ConfirmDialog from '../lib/components/ConfirmDialog.svelte';
  import Icon from '../lib/components/Icon.svelte';
  import PalettePicker from '../lib/components/PalettePicker.svelte';
  import PetAvatar from '../lib/components/PetAvatar.svelte';
  import {
    bodyMarkCount,
    createPet,
    deletePet,
    deletionImpact,
    petQuery,
    photosQuery,
    photoSrc,
    removePhoto,
    setArchived,
    setPhoto,
    suggestedPalette,
    updatePetDetails,
    type PetDetails,
  } from '../lib/data';
  import { processPhoto } from '../lib/image';
  import { t, tMaybe } from '../lib/i18n/index.svelte';
  import type { MessageKey } from '../lib/i18n/es';
  import { back, href, replaceTo } from '../lib/router.svelte';
  import { today, type Pet, type TableName } from '../lib/schema';

  /** `null` creates a new pet. */
  let { id }: { id: string | null } = $props();

  type Species = Pet['species'];
  type Sex = Pet['sex'];
  /** Species and sex start empty when creating, so they are a conscious choice. */
  type Form = Omit<PetDetails, 'species' | 'sex'> & { species: Species | null; sex: Sex | null };

  const SPECIES: Species[] = ['cat', 'dog'];
  const speciesName = (s: Species) => t(s === 'cat' ? 'species.cat' : 'species.dog');
  const speciesLower = (s: Species) => t(s === 'cat' ? 'species.catLower' : 'species.dogLower');

  const pet = $derived(id ? petQuery(id) : null);
  const photos = photosQuery();
  const photo = $derived(id ? photoSrc($photos?.get(id)) : null);
  const cancelTo = $derived(id ? href.pet(id) : href.home);

  let form = $state<Form | null>(null);
  let submitted = $state(false);
  let saving = $state(false);
  let saveError = $state(false);
  let photoBusy = $state(false);
  let photoMsg = $state<{ text: string; kind: 'ok' | 'error' } | null>(null);
  let fileInput: HTMLInputElement | undefined = $state();

  let marks = $state(0);
  let speciesOpen = $state(false);
  let clearBreed = $state(false);
  let archiveOpen = $state(false);
  let deleteOpen = $state(false);
  let impact = $state<[TableName, number][] | null>(null);
  let busy = $state(false);

  // Fill the form once: from the pet when editing, with an unused palette when creating.
  $effect(() => {
    if (form) return;
    if (id === null) {
      suggestedPalette().then((theme) => {
        form ??= { name: '', species: null, theme, breed: '', sex: null, neutered: false, birthDate: null, microchip: '', allergies: '', chronicMedication: '' };
      });
    } else if ($pet) {
      form = {
        name: $pet.name,
        species: $pet.species,
        theme: $pet.theme,
        breed: $pet.breed,
        sex: $pet.sex,
        neutered: $pet.neutered,
        birthDate: $pet.birthDate,
        microchip: $pet.microchip ?? '',
        allergies: $pet.allergies,
        chronicMedication: $pet.chronicMedication,
      };
      bodyMarkCount($pet.id).then((n) => (marks = n));
    }
  });

  const nameError = $derived(form && !form.name.trim() ? 'pet.nameRequired' : null);
  const speciesError = $derived(form && !form.species ? 'pet.speciesRequired' : null);
  const sexError = $derived(form && !form.sex ? 'pet.sexRequired' : null);
  const birthError = $derived(form?.birthDate && form.birthDate > today() ? 'pet.birthInFuture' : null);
  const speciesChanged = $derived(!!$pet && !!form?.species && form.species !== $pet.species);
  const preview = $derived(form ? { theme: form.theme, species: form.species ?? $pet?.species ?? 'cat' } : null);

  async function onSave(e: SubmitEvent) {
    e.preventDefault();
    submitted = true;
    if (!form || nameError || speciesError || sexError || birthError) return;
    if (speciesChanged) {
      // Changing the species of an existing pet is confirmed first, listing what it affects.
      clearBreed = false;
      speciesOpen = true;
      return;
    }
    await persist();
  }

  async function persist() {
    if (!form) return;
    const details = $state.snapshot(form) as PetDetails;
    if (speciesChanged && clearBreed) details.breed = '';
    saving = true;
    saveError = false;
    try {
      if (id) {
        await updatePetDetails(id, details);
        speciesOpen = false;
        back(href.pet(id));
      } else {
        // The new pet's profile replaces this form in the history: going back lands on Home.
        replaceTo(href.pet(await createPet(details)));
      }
    } catch {
      saveError = true;
      speciesOpen = false;
    } finally {
      saving = false;
    }
  }

  async function onPhoto(e: Event) {
    const file = (e.currentTarget as HTMLInputElement).files?.[0];
    if (!file || !id) return;
    photoBusy = true;
    photoMsg = null;
    try {
      await setPhoto(id, await processPhoto(file));
      photoMsg = { text: t('photo.saved'), kind: 'ok' };
    } catch (err) {
      photoMsg = { text: tMaybe((err as Error).message), kind: 'error' };
    } finally {
      photoBusy = false;
      if (fileInput) fileInput.value = '';
    }
  }

  async function onRemovePhoto() {
    if (!id) return;
    await removePhoto(id);
    photoMsg = { text: t('photo.removed'), kind: 'ok' };
  }

  async function onArchive() {
    if (!id) return;
    busy = true;
    await setArchived(id, true);
    replaceTo(href.home);
  }

  async function openDelete() {
    if (!id) return;
    impact = null;
    deleteOpen = true;
    const changed = await deletionImpact(id);
    impact = (Object.entries(changed) as [TableName, number][]).filter(([, n]) => n > 0);
  }

  async function onDelete() {
    if (!id) return;
    busy = true;
    await deletePet(id);
    replaceTo(href.home);
  }
</script>

<main class="page">
  <button type="button" class="back" onclick={() => back(cancelTo)}><Icon name="back" size={20} />{t('common.cancel')}</button>

  {#if id && $pet === null}
    <p class="muted">{t('pet.notFound')}</p>
  {:else if form && preview}
    <h1>{t(id ? 'pet.edit' : 'pet.new')}</h1>

    <h2 class="section">{t('photo.title')}</h2>
    <div class="photo">
      <PetAvatar pet={preview} {photo} size={96} />
      {#if id}
        <div class="photo-actions">
          <input bind:this={fileInput} id="photo-file" class="sr-only" type="file" accept="image/*" onchange={onPhoto} disabled={photoBusy} />
          <label for="photo-file" class="btn primary small"><Icon name="camera" size={18} />{t(photo ? 'photo.change' : 'photo.add')}</label>
          {#if photo}
            <button type="button" class="btn small" onclick={onRemovePhoto} disabled={photoBusy}>{t('photo.remove')}</button>
          {/if}
        </div>
      {:else}
        <p class="note">{t('pet.photoAfter')}</p>
      {/if}
    </div>
    {#if photoBusy}
      <p class="note" role="status">{t('photo.processing')}</p>
    {:else if photoMsg}
      <p class={photoMsg.kind === 'ok' ? 'note status-ok' : 'msg-error'} role="status">{photoMsg.text}</p>
    {/if}
    {#if id}<p class="note">{t('photo.note')}</p>{/if}

    <h2 class="section">{t('pet.profile')}</h2>
    <form onsubmit={onSave} novalidate>
      <label class="field">
        <span>{t('pet.name')}</span>
        <input bind:value={form.name} autocomplete="off" maxlength="40" aria-invalid={submitted && !!nameError} />
        {#if submitted && nameError}<p class="msg-error">{t(nameError as MessageKey)}</p>{/if}
      </label>

      <div class="field">
        <span id="species-label">{t('pet.species')}</span>
        <div class="seg" role="group" aria-labelledby="species-label">
          {#each SPECIES as s (s)}
            <button type="button" aria-pressed={form.species === s} onclick={() => form && (form.species = s)}>{speciesName(s)}</button>
          {/each}
        </div>
        {#if submitted && speciesError}<p class="msg-error">{t(speciesError as MessageKey)}</p>{/if}
      </div>

      <label class="field">
        <span>{t('pet.breed')}</span>
        <input bind:value={form.breed} autocomplete="off" maxlength="60" />
      </label>

      <div class="field">
        <span id="sex-label">{t('pet.sex')}</span>
        <div class="seg" role="group" aria-labelledby="sex-label">
          <button type="button" aria-pressed={form.sex === 'male'} onclick={() => form && (form.sex = 'male')}>{t('sex.male')}</button>
          <button type="button" aria-pressed={form.sex === 'female'} onclick={() => form && (form.sex = 'female')}>{t('sex.female')}</button>
        </div>
        {#if submitted && sexError}<p class="msg-error">{t(sexError as MessageKey)}</p>{/if}
      </div>

      <label class="check-row">
        <input type="checkbox" bind:checked={form.neutered} />
        <span>{t('pet.neutered')}</span>
      </label>

      <div class="grid2">
        <label class="field">
          <span>{t('pet.birthDate')}</span>
          <input type="date" max={today()} bind:value={form.birthDate} aria-invalid={submitted && !!birthError} />
        </label>
        <label class="field">
          <span>{t('pet.microchip')}</span>
          <input bind:value={form.microchip} inputmode="numeric" autocomplete="off" maxlength="23" />
        </label>
      </div>
      {#if submitted && birthError}<p class="msg-error birth">{t(birthError as MessageKey)}</p>{/if}

      <label class="field">
        <span>{t('pet.allergies')}</span>
        <textarea bind:value={form.allergies} rows="2"></textarea>
      </label>
      <label class="field">
        <span>{t('pet.chronicMedication')}</span>
        <textarea bind:value={form.chronicMedication} rows="2"></textarea>
      </label>

      <div class="field">
        <span>{t('pet.color')}</span>
        <PalettePicker bind:value={form.theme} />
        <p class="note">{t('pet.colorNote')}</p>
      </div>

      <div class="form-actions">
        <button type="submit" class="btn primary" disabled={saving}>{t(id ? 'common.save' : 'pet.add')}</button>
        <button type="button" class="btn" onclick={() => back(cancelTo)}>{t('common.cancel')}</button>
      </div>
      {#if saveError}<p class="msg-error" role="alert">{t('common.saveFailed')}</p>{/if}
    </form>

    {#if id && $pet}
      <h2 class="section">{t('pet.manage')}</h2>
      <div class="card manage">
        <p class="note">{t('pet.archiveExplain')}</p>
        <button type="button" class="btn" onclick={() => (archiveOpen = true)}><Icon name="archive" size={20} />{t('pet.archive', { name: $pet.name })}</button>
        <p class="note">{t('pet.deleteExplain', { name: $pet.name })}</p>
        <button type="button" class="btn danger" onclick={openDelete}><Icon name="trash" size={20} />{t('pet.delete', { name: $pet.name })}</button>
      </div>

      {@const from = speciesLower($pet.species)}
      {@const to = form.species ? speciesLower(form.species) : from}
      <ConfirmDialog
        bind:open={speciesOpen}
        title={t('pet.speciesChangeTitle', { name: form.name.trim() || $pet.name, from, to })}
        confirmLabel={t('pet.speciesChangeConfirm', { to })}
        busy={saving}
        onconfirm={persist}
      >
        <ul class="consequences">
          {#if !photo}<li>{t('pet.speciesChangeSilhouette', { to })}</li>{/if}
          {#if marks > 0}<li>{t('pet.speciesChangeMarks', { n: marks })}</li>{/if}
          <li>{t('pet.speciesChangeKept')}</li>
          <li>{t('pet.speciesChangeSync')}</li>
        </ul>
        {#if form.breed.trim()}
          <p class="breed">{t('pet.speciesChangeBreed', { breed: form.breed.trim() })}</p>
          <label class="check-row">
            <input type="checkbox" bind:checked={clearBreed} />
            <span>{t('pet.speciesChangeClearBreed')}</span>
          </label>
        {/if}
      </ConfirmDialog>

      <ConfirmDialog bind:open={archiveOpen} title={t('pet.archiveTitle', { name: $pet.name })} confirmLabel={t('pet.archiveConfirm')} {busy} onconfirm={onArchive}>
        <p>{t('pet.archiveExplain')}</p>
      </ConfirmDialog>

      <ConfirmDialog
        bind:open={deleteOpen}
        title={t('pet.deleteTitle', { name: $pet.name })}
        confirmLabel={t('pet.deleteConfirm', { name: $pet.name })}
        danger
        busy={busy || !impact}
        onconfirm={onDelete}
      >
        <p>{t('pet.deleteExplain', { name: $pet.name })}</p>
        {#if impact?.length}
          <p class="impact-title">{t('pet.deleteImpact')}</p>
          <ul class="impact">
            {#each impact as [table, n] (table)}
              <li>{t('pet.impactRow', { table: t(`table.${table}` as MessageKey), n })}</li>
            {/each}
          </ul>
        {:else if impact}
          <p class="muted">{t('pet.deleteNothing')}</p>
        {/if}
      </ConfirmDialog>
    {/if}
  {/if}
</main>

<style>
  .photo {
    display: flex;
    align-items: center;
    gap: 16px;
  }
  .photo .note {
    margin: 0;
  }
  .photo-actions {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .photo-actions .btn + .btn {
    margin-top: 0;
  }
  label.btn {
    cursor: pointer;
  }
  .birth {
    margin: -8px 0 12px;
  }
  .manage .note {
    margin: 0 0 8px;
  }
  .manage .btn {
    margin: 0 0 16px;
  }
  .manage .btn:last-child {
    margin-bottom: 0;
  }
  .consequences,
  .impact {
    margin: 0;
    padding-left: 20px;
  }
  .consequences li,
  .impact li {
    margin-bottom: 6px;
  }
  .breed {
    margin: 12px 0 0;
    font-weight: 600;
  }
  .impact-title {
    margin: 12px 0 6px;
    font-weight: 600;
  }
</style>
