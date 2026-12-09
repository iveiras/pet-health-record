<script lang="ts">
  import Icon from '../lib/components/Icon.svelte';
  import PetAvatar from '../lib/components/PetAvatar.svelte';
  import { petQuery, photosQuery, photoSrc, removePhoto, setPhoto, updatePetDetails, type PetDetails } from '../lib/data';
  import { processPhoto } from '../lib/image';
  import { t, tMaybe } from '../lib/i18n/index.svelte';
  import type { MessageKey } from '../lib/i18n/es';
  import { back, href } from '../lib/router.svelte';
  import { today } from '../lib/schema';

  let { id }: { id: string } = $props();

  const pet = $derived(petQuery(id));
  const photos = photosQuery();
  const photo = $derived(photoSrc($photos?.get(id)));

  let form = $state<PetDetails | null>(null);
  let submitted = $state(false);
  let saving = $state(false);
  let saveError = $state(false);
  let photoBusy = $state(false);
  let photoMsg = $state<{ text: string; kind: 'ok' | 'error' } | null>(null);
  let fileInput: HTMLInputElement | undefined = $state();

  // Fill the form once, when the pet has loaded.
  $effect(() => {
    if ($pet && !form) {
      form = {
        name: $pet.name,
        breed: $pet.breed,
        sex: $pet.sex,
        neutered: $pet.neutered,
        birthDate: $pet.birthDate,
        microchip: $pet.microchip ?? '',
        allergies: $pet.allergies,
        chronicMedication: $pet.chronicMedication,
      };
    }
  });

  const nameError = $derived(form && !form.name.trim() ? 'pet.nameRequired' : null);
  const birthError = $derived(form?.birthDate && form.birthDate > today() ? 'pet.birthInFuture' : null);

  async function onSave(e: SubmitEvent) {
    e.preventDefault();
    submitted = true;
    if (!form || nameError || birthError) return;
    saving = true;
    saveError = false;
    try {
      await updatePetDetails(id, $state.snapshot(form));
      back(href.pet(id));
    } catch {
      saveError = true;
    } finally {
      saving = false;
    }
  }

  async function onPhoto(e: Event) {
    const file = (e.currentTarget as HTMLInputElement).files?.[0];
    if (!file) return;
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
    await removePhoto(id);
    photoMsg = { text: t('photo.removed'), kind: 'ok' };
  }
</script>

<main class="page">
  <button type="button" class="back" onclick={() => back(href.pet(id))}><Icon name="back" size={20} />{t('common.cancel')}</button>

  {#if $pet === null}
    <p class="muted">{t('pet.notFound')}</p>
  {:else if $pet && form}
    <h1>{t('pet.edit')}</h1>

    <h2 class="section">{t('photo.title')}</h2>
    <div class="photo">
      <PetAvatar pet={$pet} {photo} size={96} />
      <div class="photo-actions">
        <input bind:this={fileInput} id="photo-file" class="sr-only" type="file" accept="image/*" onchange={onPhoto} disabled={photoBusy} />
        <label for="photo-file" class="btn primary small"><Icon name="camera" size={18} />{t(photo ? 'photo.change' : 'photo.add')}</label>
        {#if photo}
          <button type="button" class="btn small" onclick={onRemovePhoto} disabled={photoBusy}>{t('photo.remove')}</button>
        {/if}
      </div>
    </div>
    {#if photoBusy}
      <p class="note" role="status">{t('photo.processing')}</p>
    {:else if photoMsg}
      <p class={photoMsg.kind === 'ok' ? 'note status-ok' : 'msg-error'} role="status">{photoMsg.text}</p>
    {/if}
    <p class="note">{t('photo.note')}</p>

    <h2 class="section">{t('pet.profile')}</h2>
    <form onsubmit={onSave} novalidate>
      <label class="field">
        <span>{t('pet.name')}</span>
        <input bind:value={form.name} autocomplete="off" maxlength="40" aria-invalid={submitted && !!nameError} />
        {#if submitted && nameError}<p class="msg-error">{t(nameError as MessageKey)}</p>{/if}
      </label>

      <div class="grid2">
        <div class="field">
          <span>{t('pet.speciesFixed')}</span>
          <div class="readonly">{t($pet.species === 'cat' ? 'species.cat' : 'species.dog')}</div>
        </div>
        <label class="field">
          <span>{t('pet.breed')}</span>
          <input bind:value={form.breed} autocomplete="off" maxlength="60" />
        </label>
      </div>

      <div class="field">
        <span id="sex-label">{t('pet.sex')}</span>
        <div class="seg" role="group" aria-labelledby="sex-label">
          <button type="button" aria-pressed={form.sex === 'male'} onclick={() => form && (form.sex = 'male')}>{t('sex.male')}</button>
          <button type="button" aria-pressed={form.sex === 'female'} onclick={() => form && (form.sex = 'female')}>{t('sex.female')}</button>
        </div>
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

      <div class="form-actions">
        <button type="submit" class="btn primary" disabled={saving}>{t('common.save')}</button>
        <button type="button" class="btn" onclick={() => back(href.pet(id))}>{t('common.cancel')}</button>
      </div>
      {#if saveError}<p class="msg-error" role="alert">{t('common.saveFailed')}</p>{/if}
    </form>
  {/if}
</main>

<style>
  .photo {
    display: flex;
    align-items: center;
    gap: 16px;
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
</style>
