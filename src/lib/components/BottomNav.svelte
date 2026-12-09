<script lang="ts">
  import Icon from './Icon.svelte';
  import PetAvatar from './PetAvatar.svelte';
  import { allPetsQuery, petsQuery, photosQuery, photoSrc } from '../data';
  import { t } from '../i18n/index.svelte';
  import { contextPet, setContextPet } from '../petContext.svelte';
  import { go, href, petOf, pickerModeOf, sameSection, switchTo, tabOf, type Route } from '../router.svelte';

  let { route }: { route: Route } = $props();

  const pets = petsQuery();
  const allPets = allPetsQuery();
  const photos = photosQuery();

  const active = $derived(tabOf(route));
  const mode = $derived(pickerModeOf(route));
  // The pet shown on the centre button: the route's own pet, or the filter in reminders/sittings.
  const shownId = $derived(mode === 'filter' ? contextPet() : mode === 'open' ? null : (petOf(route) ?? null));
  const shown = $derived(shownId ? ($allPets ?? []).find((p) => p.id === shownId) : undefined);
  const filtering = $derived(mode === 'filter');

  const sideTabs = [
    [
      { id: 'home', icon: 'grid', label: 'nav.home', to: href.home },
      { id: 'reminders', icon: 'calendar', label: 'nav.reminders', to: href.reminders },
    ],
    [
      { id: 'sittings', icon: 'users', label: 'nav.sittings', to: href.sittings },
      { id: 'settings', icon: 'settings', label: 'nav.settings', to: href.settings },
    ],
  ] as const;

  let dialog: HTMLDialogElement | undefined = $state();
  const open = () => dialog?.showModal();
  const close = () => dialog?.close();

  function choose(id: string) {
    close();
    if (mode === 'switch') {
      if (id !== shownId) switchTo(sameSection(route, id));
    } else if (mode === 'filter') {
      // Tapping the pet already chosen removes the filter.
      setContextPet(id === shownId ? null : id);
    } else {
      go(href.pet(id));
    }
  }

  function clearFilter() {
    close();
    setContextPet(null);
  }

  // Tapping outside the panel (on the backdrop) closes it.
  const onDialogClick = (e: MouseEvent) => e.target === dialog && close();

  const buttonLabel = $derived(
    `${t(filtering ? 'picker.filter' : 'picker.choose')}${shown ? `: ${shown.name}` : ''}`,
  );
</script>

{#snippet tab(item: (typeof sideTabs)[number][number])}
  <a href={item.to} aria-current={active === item.id ? 'page' : undefined}>
    <Icon name={item.icon} />
    <span>{t(item.label)}</span>
  </a>
{/snippet}

<nav aria-label={t('nav.main')}>
  {#each sideTabs[0] as item (item.id)}{@render tab(item)}{/each}

  <button
    type="button"
    class="pet-btn"
    class:on={active === 'pet'}
    data-pet-theme={shown?.theme}
    disabled={mode === 'disabled'}
    aria-label={buttonLabel}
    aria-haspopup="dialog"
    onclick={open}
  >
    <span class="face">
      {#if shown}
        <span class="ring"><PetAvatar pet={shown} photo={photoSrc($photos?.get(shown.id))} size={48} /></span>
      {:else}
        <span class="none"><Icon name="paw" size={26} /></span>
      {/if}
      {#if filtering}<span class="badge" class:neutral={!shown}><Icon name="funnel" size={12} /></span>{/if}
    </span>
    <span class="label">{shown ? shown.name : t(filtering ? 'nav.filter' : 'nav.pets')}</span>
  </button>

  {#each sideTabs[1] as item (item.id)}{@render tab(item)}{/each}
</nav>

<dialog bind:this={dialog} class="picker" aria-label={t(filtering ? 'picker.filter' : 'picker.choose')} onclick={onDialogClick}>
  <div class="pets" style:--cols={Math.min(5, Math.max(1, $pets?.length ?? 1))}>
    {#each $pets ?? [] as p (p.id)}
      <button type="button" aria-pressed={p.id === shownId} onclick={() => choose(p.id)}>
        <span class="pick" class:selected={p.id === shownId}><PetAvatar pet={p} photo={photoSrc($photos?.get(p.id))} size={48} /></span>
        <span class="name">{p.name}</span>
      </button>
    {/each}
  </div>
  {#if filtering && shownId}
    <button type="button" class="clear" onclick={clearFilter}><Icon name="x" size={16} />{t('picker.clear')}</button>
  {/if}
</dialog>

<style>
  nav {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 20;
    display: flex;
    height: calc(var(--nav-h) + env(safe-area-inset-bottom));
    padding-bottom: env(safe-area-inset-bottom);
    background: var(--nav-bg);
    border-top: 1px solid var(--border);
  }
  a,
  .pet-btn {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 4px;
    font-size: 11px;
    letter-spacing: -0.01em;
    white-space: nowrap;
    color: var(--muted);
    text-decoration: none;
    font-weight: 500;
    min-height: 48px;
  }
  a[aria-current='page'] {
    color: var(--accent);
    font-weight: 700;
  }

  /* Centre pet button, raised above the bar */
  .pet-btn {
    background: none;
    border: 0;
    padding: 0;
    font-family: inherit;
    justify-content: flex-end;
    padding-bottom: 8px;
    gap: 2px;
  }
  .pet-btn:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .face {
    position: relative;
    display: flex;
    margin-top: -24px;
    border-radius: 50%;
    border: 4px solid var(--nav-bg);
    background: var(--nav-bg);
  }
  .ring {
    display: flex;
    border-radius: 50%;
  }
  .pet-btn.on .ring {
    box-shadow: 0 0 0 2px var(--accent);
  }
  .none {
    width: 48px;
    height: 48px;
    border-radius: 50%;
    background: var(--seg-bg);
    color: var(--muted);
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .badge {
    position: absolute;
    right: -6px;
    bottom: -4px;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    border: 2px solid var(--nav-bg);
    background: var(--accent);
    color: var(--on-accent);
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .badge.neutral {
    background: var(--muted);
    color: var(--nav-bg);
  }
  .label {
    max-width: 76px;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .pet-btn:not(:disabled) .label {
    color: var(--ink);
    font-weight: 700;
  }
  .pet-btn[data-pet-theme]:not(:disabled) .label {
    color: var(--accent);
  }

  /* The picker: just the pets, plus "clear filter" when one is set */
  .picker {
    width: min(94vw, 440px);
    margin: auto auto calc(var(--nav-h) + env(safe-area-inset-bottom) + 12px);
    padding: 10px 8px;
    border: 1px solid var(--border);
    border-radius: 20px;
    background: var(--surface);
    color: var(--ink);
  }
  .picker::backdrop {
    background: var(--scrim);
  }
  .pets {
    display: grid;
    grid-template-columns: repeat(var(--cols), minmax(0, 1fr));
    gap: 6px 2px;
  }
  .pets button {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    min-width: 0;
    padding: 6px 0 2px;
    border: 0;
    background: none;
    color: var(--ink);
    font: inherit;
    font-size: 12px;
    font-weight: 500;
  }
  .pets button[aria-pressed='true'] {
    font-weight: 700;
  }
  .pick {
    display: flex;
    border-radius: 50%;
  }
  .pick.selected {
    box-shadow:
      0 0 0 3px var(--surface),
      0 0 0 5px var(--ink);
  }
  .name {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .clear {
    display: flex;
    align-items: center;
    gap: 6px;
    min-height: 44px;
    margin: 8px auto 0;
    padding: 0 16px;
    border-radius: 999px;
    border: 1px solid var(--border);
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-size: 14px;
    font-weight: 600;
  }
</style>
