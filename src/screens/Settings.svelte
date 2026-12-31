<script lang="ts">
  import Icon from '../lib/components/Icon.svelte';
  import PetAvatar from '../lib/components/PetAvatar.svelte';
  import { exportBackup, undoLastImport } from '../lib/backup';
  import { allPetsQuery, metaQuery, photosQuery, photoSrc, setArchived } from '../lib/data';
  import { formatDateTime } from '../lib/format';
  import { appearance, setAppearance } from '../lib/appearance.svelte';
  import { language, locale, setLanguage, t } from '../lib/i18n/index.svelte';
  import { href } from '../lib/router.svelte';
  import { APPEARANCES, SCHEMA_VERSION, LANGUAGES, type Appearance, type Language } from '../lib/schema';
  import type { MessageKey } from '../lib/i18n/es';

  const meta = metaQuery();
  const allPets = allPetsQuery();
  const photos = photosQuery();
  const archived = $derived(($allPets ?? []).filter((p) => p.archived));
  const LANGUAGE_NAMES: Record<Language, string> = { es: 'Español', en: 'English' };
  const APPEARANCE_LABELS: Record<Appearance, MessageKey> = {
    system: 'settings.appearanceSystem',
    light: 'settings.appearanceLight',
    dark: 'settings.appearanceDark',
  };

  let message = $state<{ key: MessageKey; kind: 'ok' | 'error' } | null>(null);
  let busy = $state(false);

  async function onExport() {
    busy = true;
    message = null;
    try {
      const outcome = await exportBackup();
      message = outcome === 'cancelled' ? { key: 'export.cancelled', kind: 'error' } : { key: 'export.done', kind: 'ok' };
    } catch {
      message = { key: 'export.failed', kind: 'error' };
    } finally {
      busy = false;
    }
  }

  async function onUndo() {
    busy = true;
    if (await undoLastImport()) message = { key: 'settings.undone', kind: 'ok' };
    busy = false;
  }
</script>

<main class="page">
  <h1>{t('settings.title')}</h1>

  <h2 class="section">{t('settings.language')}</h2>
  <div class="seg" role="group" aria-label={t('settings.language')}>
    {#each LANGUAGES as l (l)}
      <button type="button" lang={l} aria-pressed={language() === l} onclick={() => setLanguage(l)}>{LANGUAGE_NAMES[l]}</button>
    {/each}
  </div>
  <p class="note">{t('settings.languageNote')}</p>

  <h2 class="section">{t('settings.appearance')}</h2>
  <div class="seg" role="group" aria-label={t('settings.appearance')}>
    {#each APPEARANCES as a (a)}
      <button type="button" aria-pressed={appearance() === a} onclick={() => setAppearance(a)}>{t(APPEARANCE_LABELS[a])}</button>
    {/each}
  </div>
  <p class="note">{t('settings.appearanceNote')}</p>

  <h2 class="section">{t('settings.backup')}</h2>
  <div class="list">
    <div class="row">
      <span class="label">{t('settings.lastExport')}</span>
      <span class="value">{$meta?.lastExport ? formatDateTime($meta.lastExport, locale()) : t('common.never')}</span>
    </div>
  </div>
  <div class="actions">
    <button type="button" class="btn primary" onclick={onExport} disabled={busy}><Icon name="share" size={20} />{t('settings.export')}</button>
    <a class="btn" href={href.import}><Icon name="upload" size={20} />{t('settings.import')}</a>
    <a class="link-row" href={href.driveTest}>{t('settings.driveTest')}</a>
    {#if $meta?.undoAt}
      <button type="button" class="btn" onclick={onUndo} disabled={busy}>
        <Icon name="undo" size={20} />{t('settings.undo')}
      </button>
      <p class="note">{t('settings.undoFrom', { date: formatDateTime($meta.undoAt, locale()) })}</p>
    {/if}
  </div>
  {#if message}
    <p class="msg {message.kind === 'ok' ? 'status-ok' : 'status-error'}" role="status">{t(message.key)}</p>
  {/if}
  <p class="note">{t('settings.backupNote')}</p>

  {#if archived.length}
    <h2 class="section">{t('settings.archived')}</h2>
    <ul class="list archived">
      {#each archived as p (p.id)}
        <li class="row">
          <a href={href.pet(p.id)}><PetAvatar pet={p} photo={photoSrc($photos?.get(p.id))} size={36} /><span>{p.name}</span></a>
          <button type="button" class="btn small" onclick={() => setArchived(p.id, false)}>{t('pet.unarchive')}</button>
        </li>
      {/each}
    </ul>
    <p class="note">{t('settings.archivedNote')}</p>
  {/if}

  <h2 class="section">{t('settings.about')}</h2>
  <div class="list">
    <div class="row"><span class="label">{t('settings.version')}</span><span class="value">{__APP_VERSION__}</span></div>
    <div class="row"><span class="label">{t('settings.schemaVersion')}</span><span class="value">{SCHEMA_VERSION}</span></div>
    <div class="row"><span class="label">{t('settings.device')}</span><span class="value mono">{$meta?.deviceId?.slice(0, 8) ?? ''}</span></div>
  </div>
</main>

<style>
  .actions {
    margin-top: 10px;
  }
  .msg {
    margin: 10px 0 0;
  }
  .archived {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .archived a {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 44px;
    font-weight: 600;
    color: var(--ink);
    text-decoration: none;
  }
  .archived .btn {
    margin: 0;
  }
  .mono {
    font-family: ui-monospace, monospace;
  }
</style>
