<script lang="ts">
  import DocumentsSheet from './DocumentsSheet.svelte';
  import Icon from './Icon.svelte';
  import { t } from '../i18n/index.svelte';
  import type { HistoryDocument } from '../schema';

  /** At the right end of a list row: opens its document, or a sheet to choose when there are several. */
  let { documents, title }: { documents: HistoryDocument[]; title: string } = $props();

  let used = $state(false); // the sheet is created the first time it is needed
  let open = $state(false);
</script>

{#if documents.length === 1}
  <a class="docs" href={documents[0].url} target="_blank" rel="noopener noreferrer" aria-label={t('hist.openDocument', { name: documents[0].name || t('hist.document'), title })}
    ><Icon name="file" size={22} /></a
  >
{:else if documents.length}
  <button type="button" class="docs" aria-label={t('hist.openDocuments', { n: documents.length, title })} onclick={() => (used = open = true)}
    ><Icon name="file" size={22} /><span class="count">{documents.length}</span></button
  >
  {#if used}<DocumentsSheet bind:open {title} {documents} />{/if}
{/if}

<style>
  .docs {
    position: relative;
    flex: none;
    width: 52px;
    border: 0;
    border-left: 1px solid var(--border);
    padding: 0;
    background: none;
    color: var(--accent);
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .count {
    position: absolute;
    top: calc(50% - 20px);
    right: 6px;
    min-width: 17px;
    height: 17px;
    padding: 0 4px;
    box-sizing: border-box;
    border-radius: 999px;
    background: var(--accent);
    color: var(--on-accent);
    font-size: 11px;
    font-weight: 700;
    line-height: 17px;
    text-align: center;
  }
</style>
