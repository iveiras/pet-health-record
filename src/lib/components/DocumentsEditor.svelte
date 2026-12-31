<script lang="ts">
  import Icon from './Icon.svelte';
  import { t } from '../i18n/index.svelte';
  import { documentError, linkIn, MAX_DOCUMENTS, validLink, type HistoryDocument } from '../schema';

  /** The links to the reports and results of whatever is being edited (part of a form). */
  let { documents = $bindable(), submitted }: { documents: HistoryDocument[]; submitted: boolean } = $props();
</script>

<h2 class="section" id="docs-title">{t('hist.documents')}</h2>
<p class="note docs-note">{t('hist.documentsHint')}</p>
{#if documents.length}
  <ul class="docs" aria-labelledby="docs-title">
    {#each documents as d, i (d)}
      {@const bad = submitted && documentError(d)}
      <li class="card">
        <div class="doc-top">
          <label class="field">
            <span>{t('hist.documentName')}</span>
            <input bind:value={d.name} placeholder={t('hist.documentNamePh')} maxlength="60" autocomplete="off" />
          </label>
          <button type="button" class="icon" aria-label={t('hist.documentRemove', { name: d.name.trim() || String(i + 1) })} onclick={() => documents.splice(i, 1)}><Icon name="x" size={20} /></button>
        </div>
        <label class="field">
          <span>{t('hist.documentUrl')}</span>
          <input type="url" inputmode="url" bind:value={d.url} placeholder="https://drive.google.com/…" autocomplete="off" aria-invalid={bad} />
          {#if bad}<p class="msg-error">{t('hist.documentInvalid')}</p>{/if}
        </label>
        {#if validLink(d.url)}
          <a class="link-row open" href={linkIn(d.url)} target="_blank" rel="noopener noreferrer"><Icon name="open" size={18} />{t('hist.documentOpen')}</a>
        {/if}
      </li>
    {/each}
  </ul>
{/if}
{#if documents.length < MAX_DOCUMENTS}
  <button type="button" class="btn add" onclick={() => documents.push({ name: '', url: '' })}><Icon name="plus" size={18} />{t('hist.documentAdd')}</button>
{/if}

<style>
  .docs-note {
    margin: 0 0 8px;
  }
  .docs {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .docs .card {
    padding: 12px 14px 4px;
  }
  .doc-top {
    display: flex;
    gap: 6px;
    align-items: flex-start;
  }
  .doc-top .field {
    flex: 1;
    min-width: 0;
  }
  .icon {
    width: 44px;
    height: 44px;
    margin-top: 22px;
    border: 0;
    background: none;
    color: var(--muted);
    display: flex;
    align-items: center;
    justify-content: center;
    flex: none;
  }
  .open {
    justify-content: flex-start;
    margin-top: -8px;
  }
  .add {
    margin: 10px 0 14px;
  }
</style>
