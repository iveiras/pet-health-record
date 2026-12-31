<script lang="ts">
  /**
   * TEMPORARY: checks on both phones that syncing through Google Drive can work (sign-in inside the
   * installed app, choosing the folder and the other phone's file, writing, and reading later changes).
   * It never touches the pets' data. To be replaced by the real sync, or removed.
   */
  import { onMount } from 'svelte';
  import BackLink from '../lib/components/BackLink.svelte';
  import Icon from '../lib/components/Icon.svelte';
  import { metaQuery } from '../lib/data';
  import * as drive from '../lib/drive';
  import { locale, t } from '../lib/i18n/index.svelte';
  import type { MessageKey } from '../lib/i18n/es';
  import { href } from '../lib/router.svelte';

  type Step = 'signIn' | 'folder' | 'save' | 'choose' | 'read';
  type Line = { at: string; step: Step; ok: boolean; text: string; ms: number };

  const meta = metaQuery();
  let settings = $state(drive.loadDriveSettings());
  let pasted = $state('');
  let pasteError = $state(false);
  let ready = $state(false); // Google's sign-in is loaded
  let signedIn = $state(drive.signedIn());
  let busy = $state<Step | null>(null);
  let lines = $state<Line[]>([]);
  let copied = $state(false);

  const configured = $derived(!!settings.clientId);
  const last = (step: Step) => lines.find((l) => l.step === step);
  const keep = (change: Partial<drive.DriveSettings>) => {
    settings = { ...settings, ...change };
    drive.saveDriveSettings($state.snapshot(settings));
  };

  async function prepare() {
    try {
      await drive.prepareSignIn();
      ready = true;
    } catch (e) {
      note('signIn', e, 0);
    }
  }
  const HINTS: [RegExp, MessageKey][] = [
    [/^popup/, 'drive.hintPopup'],
    [/accessNotConfigured|SERVICE_DISABLED/, 'drive.hintApi'],
    [/^404/, 'drive.hintNotFound'],
    [/^403/, 'drive.hintForbidden'],
    [/signed_out|^401/, 'drive.hintSignedOut'],
    [/network|blocked/, 'drive.hintNetwork'],
    [/scope_not_granted|access_denied/, 'drive.hintScope'],
  ];
  function note(step: Step, result: unknown, ms: number) {
    const at = new Date().toISOString();
    if (typeof result === 'string') lines = [{ at, step, ok: true, text: result, ms }, ...lines];
    else {
      const e = result instanceof drive.DriveError ? result : new drive.DriveError('unexpected', String((result as Error)?.message ?? result));
      const hint = HINTS.find(([re]) => re.test(e.code));
      lines = [{ at, step, ok: false, text: [hint ? t(hint[1]) : '', `[${e.code}] ${e.message === e.code ? '' : e.message}`.trim()].filter(Boolean).join(' '), ms }, ...lines];
    }
    signedIn = drive.signedIn();
  }
  async function run(step: Step, action: () => Promise<string>) {
    if (busy) return;
    busy = step;
    const from = performance.now();
    try {
      note(step, await action(), performance.now() - from);
    } catch (e) {
      note(step, e, performance.now() - from);
    } finally {
      busy = null;
    }
  }

  onMount(() => {
    const outcome = drive.takeRedirectOutcome();
    if (outcome === 'ok') run('signIn', () => welcome('drive.signedInRedirect'));
    else if (outcome) note('signIn', new drive.DriveError(outcome), 0);
    if (configured) prepare();
  });

  function useCredentials() {
    const c = drive.parseCredentials(pasted);
    pasteError = !c.clientId || !c.apiKey;
    if (pasteError) return;
    keep({ ...c });
    pasted = '';
    prepare();
  }
  function startOver() {
    drive.forgetToken();
    signedIn = false;
    lines = [];
    keep({ ...drive.NO_SETTINGS });
  }

  /** After signing in: remembers the account, so next time Google does not ask which one. */
  async function welcome(key: MessageKey) {
    const email = await drive.accountEmail();
    keep({ email });
    return t(key);
  }
  const signIn = () =>
    run('signIn', async () => {
      await drive.signInWithPopup($state.snapshot(settings));
      return welcome('drive.signedInPopup');
    });
  const chooseFolder = () =>
    run('folder', async () => {
      const f = await drive.pick($state.snapshot(settings), 'folder', locale());
      if (!f) return t('drive.cancelled');
      keep({ folder: f, mine: null, other: null });
      const [write, seen] = [await drive.canWriteIn(f.id), await drive.listFolder(f.id)];
      return t(write ? 'drive.folderOk' : 'drive.folderReadOnly', { name: f.name, n: seen.length });
    });
  const phone = $derived(($meta?.deviceId ?? '0000').slice(0, 4));
  const save = () =>
    run('save', async () => {
      // As big as a real copy (about 600 KB), without any real data.
      const content = JSON.stringify({ test: true, phone, writtenAt: new Date().toISOString(), filler: 'x'.repeat(600_000) });
      const f = settings.mine ? await drive.updateFile(settings.mine.id, content) : await drive.createFile(`drive-test-${phone}.json`, settings.folder!.id, content);
      const created = !settings.mine;
      keep({ mine: { id: f.id, name: f.name } });
      return t(created ? 'drive.created' : 'drive.updated', { name: f.name });
    });
  const chooseOther = () =>
    run('choose', async () => {
      const f = await drive.pick($state.snapshot(settings), 'file', locale());
      if (!f) return t('drive.cancelled');
      if (f.id === settings.mine?.id) throw new drive.DriveError('own_file', t('drive.ownFile'));
      keep({ other: f });
      return t('drive.chosen', { name: f.name });
    });
  const read = () =>
    run('read', async () => {
      const d = JSON.parse(await drive.readFile(settings.other!.id));
      if (!d.test) throw new drive.DriveError('not_a_test_file', t('drive.notTest'));
      return t('drive.readOk', { phone: d.phone, date: new Date(d.writtenAt).toLocaleString(locale()) });
    });

  /** For the maintainer: no account, keys, tokens nor file ids. */
  async function copyReport() {
    const standalone = matchMedia('(display-mode: standalone)').matches;
    const text = [
      `Drive test · ${__APP_VERSION__} · ${phone} · ${standalone ? 'installed' : 'browser'}`,
      navigator.userAgent,
      ...[...lines].reverse().map((l) => `${l.at} ${l.ok ? 'OK' : 'ERROR'} ${l.step} ${Math.round(l.ms)} ms: ${l.text}`),
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
      await navigator.share?.({ text }).catch(() => {});
    }
  }
</script>

{#snippet outcome(step: Step)}
  {@const l = last(step)}
  {#if busy === step}
    <p class="note" role="status">{t('drive.working')}</p>
  {:else if l}
    <p class="result {l.ok ? 'status-ok' : 'status-error'}" role="status"><Icon name={l.ok ? 'check' : 'x'} size={18} /><span>{l.text}</span></p>
  {/if}
{/snippet}

<main class="page">
  <BackLink href={href.settings}>{t('settings.title')}</BackLink>
  <h1>{t('drive.title')}</h1>
  <p class="muted">{t('drive.intro')}</p>

  {#if !configured}
    <div class="card">
      <label class="field">
        <span>{t('drive.paste')}</span>
        <textarea bind:value={pasted} rows="4" autocomplete="off" spellcheck="false" placeholder={t('drive.pastePh')} aria-invalid={pasteError}></textarea>
        {#if pasteError}<p class="msg-error">{t('drive.pasteError')}</p>{/if}
      </label>
      <button type="button" class="btn primary" onclick={useCredentials}>{t('drive.start')}</button>
    </div>
  {:else}
    <ol>
      <li class="card">
        <h2>{t('drive.step1')}</h2>
        <button type="button" class="btn primary" disabled={!ready || !!busy} onclick={signIn}>{t('drive.signIn')}</button>
        <button type="button" class="link-row" onclick={() => drive.signInWithRedirect($state.snapshot(settings))}>{t('drive.signInOther')}</button>
        {@render outcome('signIn')}
      </li>
      <li class="card">
        <h2>{t('drive.step2')}</h2>
        {#if settings.folder}<p class="now">{settings.folder.name}</p>{/if}
        <button type="button" class="btn" disabled={!signedIn || !!busy} onclick={chooseFolder}>{t('drive.chooseFolder')}</button>
        {@render outcome('folder')}
      </li>
      <li class="card">
        <h2>{t('drive.step3')}</h2>
        {#if settings.mine}<p class="now">{settings.mine.name}</p>{/if}
        <button type="button" class="btn" disabled={!signedIn || !settings.folder || !!busy} onclick={save}>{t('drive.save')}</button>
        {@render outcome('save')}
      </li>
      <li class="card">
        <h2>{t('drive.step4')}</h2>
        <p class="note">{t('drive.step4Note')}</p>
        {#if settings.other}<p class="now">{settings.other.name}</p>{/if}
        <button type="button" class="btn" disabled={!signedIn || !settings.folder || !!busy} onclick={chooseOther}>{t('drive.chooseOther')}</button>
        {@render outcome('choose')}
      </li>
      <li class="card">
        <h2>{t('drive.step5')}</h2>
        <p class="note">{t('drive.step5Note')}</p>
        <button type="button" class="btn" disabled={!signedIn || !settings.other || !!busy} onclick={read}>{t('drive.read')}</button>
        {@render outcome('read')}
      </li>
    </ol>

    <button type="button" class="btn primary" disabled={!lines.length} onclick={copyReport}><Icon name="share" size={18} />{t('drive.copy')}</button>
    {#if copied}<p class="status-ok" role="status">{t('drive.copied')}</p>{/if}
    <button type="button" class="link-row" onclick={startOver}>{t('drive.startOver')}</button>
  {/if}
</main>

<style>
  ol {
    list-style: none;
    margin: 0 0 14px;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  h2 {
    margin: 0 0 8px;
    font-size: 17px;
  }
  li .note {
    margin: 0 0 10px;
  }
  .now {
    margin: 0 0 8px;
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  .link-row {
    width: 100%;
    border: 0;
    background: none;
  }
  .result {
    display: flex;
    gap: 8px;
    margin: 10px 0 0;
    overflow-wrap: anywhere;
  }
  .result :global(svg) {
    flex: none;
    margin-top: 2px;
  }
  .result span {
    min-width: 0;
  }
  /* Google's picker is made for big screens: here it takes the whole one. */
  :global(.picker-dialog) {
    left: 0 !important;
    top: 0 !important;
    width: 100% !important;
    height: 100% !important;
    max-width: none !important;
    border: 0 !important;
    z-index: 1001 !important;
  }
  :global(.picker-dialog-bg) {
    z-index: 1000 !important;
  }
  :global(.picker-dialog-content) {
    width: 100% !important;
    height: 100% !important;
  }
</style>
