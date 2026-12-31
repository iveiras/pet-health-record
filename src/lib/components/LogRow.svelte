<script lang="ts">
  import type { Snippet } from 'svelte';
  import { locale, t } from '../i18n/index.svelte';
  import { href } from '../router.svelte';
  import type { HealthLog, HealthLogEvent } from '../schema';
  import { logActivity, logSpan, logTitle, logTypeLabel } from '../trackingText';

  /** A log in a list: its name, period and latest event. */
  let { log, events, tag }: { log: HealthLog; events: HealthLogEvent[]; tag?: Snippet } = $props();
</script>

<a class="row-link" href={href.log(log.petId, log.id)}>
  <span class="text">
    <span class="title">{logTitle(log, t)}</span>
    <span class="sub">{[log.title ? logTypeLabel(log.type, t) : '', logSpan(log, t, locale())].filter(Boolean).join(' · ')}</span>
    <span class="sub">{logActivity(events, t, locale())}</span>
    {@render tag?.()}
  </span>
</a>
