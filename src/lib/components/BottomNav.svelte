<script lang="ts">
  import Icon from './Icon.svelte';
  import { href } from '../router.svelte';
  import { t } from '../i18n/index.svelte';

  let { active }: { active: string } = $props();

  const tabs = [
    { id: 'home', icon: 'home', label: 'nav.home', to: href.home },
    { id: 'reminders', icon: 'calendar', label: 'nav.reminders', to: href.reminders },
    { id: 'sittings', icon: 'users', label: 'nav.sittings', to: href.sittings },
    { id: 'settings', icon: 'settings', label: 'nav.settings', to: href.settings },
  ] as const;
</script>

<nav aria-label={t('nav.main')}>
  {#each tabs as tab (tab.id)}
    <a href={tab.to} aria-current={active === tab.id ? 'page' : undefined}>
      <Icon name={tab.icon} />
      <span>{t(tab.label)}</span>
    </a>
  {/each}
</nav>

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
  a {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 4px;
    font-size: 11px;
    color: var(--muted);
    text-decoration: none;
    font-weight: 500;
    min-height: 48px;
  }
  a[aria-current='page'] {
    color: var(--accent);
    font-weight: 700;
  }
</style>
