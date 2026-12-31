<script lang="ts">
  import BackLink from '../lib/components/BackLink.svelte';
  import Icon from '../lib/components/Icon.svelte';
  import PetAvatar from '../lib/components/PetAvatar.svelte';
  import QuickNoteSheet from '../lib/components/QuickNoteSheet.svelte';
  import WeightChart from '../lib/components/WeightChart.svelte';
  import { clock } from '../lib/clock';
  import { completionCountsQuery, completionsQuery, dietQuery, historyQuery, petQuery, photosQuery, photoSrc, remindersQuery, setArchived, trackingQuery, weightsQuery } from '../lib/data';
  import { formatAge, formatDate, formatDelta, formatKg, formatNumber } from '../lib/format';
  import { locale, t } from '../lib/i18n/index.svelte';
  import { doseText, recurrenceText } from '../lib/reminderText';
  import { href } from '../lib/router.svelte';
  import { addDays, ageOn, cardRemaining, dueInfo, dueTime, gramsOn, historyTimeline, openProblems, petVariants, reminderCards, resolveMeals, today, type ReminderCard } from '../lib/schema';

  let { id }: { id: string } = $props();

  const pet = $derived(petQuery(id));
  const weights = $derived(weightsQuery(id));
  const photos = photosQuery();

  // Health tile: what is open now (logs, and lumps and wounds being followed; not the harmless ones).
  const tracking = trackingQuery();
  let noting = $state(false);
  const healthSub = $derived.by(() => {
    if (!$tracking) return '';
    const any = $tracking.healthLogs.some((l) => l.petId === id) || $tracking.bodyMarks.some((m) => m.petId === id);
    const n = openProblems($tracking, id).length;
    return !any ? t('pet.healthNone') : n === 0 ? t('pet.healthNoneOpen') : n === 1 ? t('pet.healthOpen1') : t('pet.healthOpen', { n });
  });
  // Diet tile: what it eats today (and how much), or what is missing.
  const diet = dietQuery();
  const dietSub = $derived.by(() => {
    if (!$diet || !$pet) return '';
    const variants = petVariants($diet.variants, id);
    if (!variants.length) return t('pet.dietNone');
    const meals = resolveMeals($diet.segments.filter((s) => s.petId === id), $pet.mealsPerDay, today(), today());
    const names = [...new Set(meals.map((m) => (m.variantId ? variants.find((v) => v.id === m.variantId)?.name : null)).filter(Boolean))];
    if (!names.length) return t('pet.dietNotRecorded');
    const g = Math.round(gramsOn(meals, variants, $pet.mealsPerDay));
    return [names.join(' / '), g ? t('diet.gramsDay', { g: formatNumber(g, locale()) }) : ''].filter(Boolean).join(' · ');
  });
  // Reminders tile: overdue count, or the next date. Opening it lands on Reminders filtered by this pet.
  const reminders = remindersQuery();
  const pending = $derived(($reminders ?? []).filter((r) => r.petId === id && r.active).sort((a, b) => a.nextDate.localeCompare(b.nextDate)));
  const overdue = $derived(pending.filter((r) => dueInfo(r.nextDate, dueTime(r), $clock).bucket === 'overdue').length);
  // Current treatment: this pet's active reminders of the Treatment type (the same series the Reminders list shows).
  const treatments = $derived(reminderCards(pending.filter((r) => r.type === 'treatment'), [id]));
  const counts = completionCountsQuery();
  const treatmentLine = (c: ReminderCard) => {
    const rec = c.recurrence;
    const when = rec?.unit === 'hours' ? (rec.every === 24 ? c.time : doseText(rec.every, c.time ?? '00:00', t, locale())) : c.time;
    const left = cardRemaining(c, $counts ?? new Map());
    const span =
      c.startDate > today()
        ? t('pet.treatmentStarts', { date: formatDate(c.startDate, locale(), { day: 'numeric', month: 'short' }) })
        : c.endDate
          ? t('pet.treatmentUntil', { date: formatDate(c.endDate, locale(), { day: 'numeric', month: 'short' }) })
          : c.endCount && Number.isFinite(left)
            ? t('pet.treatmentLeft', { n: left, total: c.endCount })
            : null;
    return [recurrenceText(rec, t, locale(), c.onLate !== 'shift'), when, span].filter(Boolean).join(' · ');
  };
  const remindersSub = $derived(
    overdue
      ? overdue === 1
        ? t('pet.remindersOverdue1')
        : t('pet.remindersOverdue', { n: overdue })
      : pending.length
        ? t('pet.remindersNext', { date: formatDate(pending[0].nextDate, locale(), { day: 'numeric', month: 'short' }) })
        : t('pet.remindersNone'),
  );
  const none = $derived(t('common.none'));
  // History tile: how many things it holds, and how many are in course.
  const entries = historyQuery();
  const completions = completionsQuery();
  const hist = $derived($entries && $reminders && $completions ? historyTimeline($entries, $reminders, $completions, id) : null);
  const historySub = $derived.by(() => {
    if (!hist) return '';
    const n = hist.timeline.length;
    const count = n === 0 ? t('pet.historyNone') : n === 1 ? t('pet.historyCount1') : t('pet.historyCount', { n });
    const ongoing = hist.current.filter((i) => i.ongoing).length;
    return ongoing ? `${count} · ${t('pet.historyOngoing', { n: ongoing })}` : count;
  });

  const latest = $derived($weights?.length ? $weights[$weights.length - 1] : null);
  const previous = $derived($weights && $weights.length > 1 ? $weights[$weights.length - 2] : null);
  // Sparkline: last 6 months (at least the last two records).
  const recent = $derived.by(() => {
    const all = $weights ?? [];
    const from = addDays(today(), -183);
    const r = all.filter((w) => w.date >= from);
    return r.length >= 2 ? r : all.slice(-2);
  });
  const age = $derived($pet ? ageOn($pet.birthDate) : null);
</script>

<main class="page">
  <div class="topbar">
    <BackLink href={href.home}>{t('nav.home')}</BackLink>
    {#if $pet}
      <a class="btn small" href={href.petEdit(id)}><Icon name="edit" size={18} />{t('common.edit')}</a>
    {/if}
  </div>

  {#if $pet === null}
    <p class="muted">{t('pet.notFound')}</p>
  {:else if $pet}
    <header>
      <PetAvatar pet={$pet} photo={photoSrc($photos?.get($pet.id))} size={72} />
      <div>
        <div class="species">
          {t($pet.species === 'cat' ? 'species.cat' : 'species.dog')}{#if age}{` · ${formatAge(age, t)}`}{/if}
        </div>
        <h1>{$pet.name}</h1>
      </div>
    </header>

    {#if $pet.archived}
      <div class="banner" role="status">
        <span>{t('pet.archivedNote')}</span>
        <button type="button" class="link" onclick={() => setArchived(id, false)}>{t('pet.unarchive')}</button>
      </div>
    {/if}

    <button type="button" class="btn primary note-btn" onclick={() => (noting = true)}><Icon name="plus" size={20} />{t('pet.noteSomething')}</button>

    <h2 class="section">{t('weight.title')}</h2>
    <div class="card weight">
      {#if latest}
        <div class="stat">
          <div>
            <div class="stat-label">{t('weight.current')}</div>
            <div class="stat-value">{t('weight.kgValue', { kg: formatKg(latest.kg, locale()) })}</div>
            <div class="stat-sub">
              {#if previous}
                {t('weight.since', { delta: `${formatDelta(latest.kg - previous.kg, locale())} kg`, date: formatDate(previous.date, locale(), { day: 'numeric', month: 'short' }) })}
              {:else}
                {t('weight.firstRecord', { date: formatDate(latest.date, locale()) })}
              {/if}
            </div>
          </div>
          {#if recent.length >= 2}
            <div class="spark">
              <WeightChart compact points={recent} locale={locale()} label={t('weight.title')} />
            </div>
          {/if}
        </div>
      {:else}
        <p class="muted none">{t('weight.none')}</p>
      {/if}
      <div class="weight-actions">
        <a class="btn primary small" href={href.weightNew(id)}><Icon name="plus" size={18} />{t('weight.add')}</a>
        {#if latest}
          <a class="btn small" href={href.petWeight(id)}>{t('weight.evolution')}</a>
        {/if}
      </div>
    </div>

    <h2 class="section">{t('pet.profile')}</h2>
    <div class="list">
      <div class="row"><span class="label">{t('pet.breed')}</span><span class="value">{$pet.breed || none}</span></div>
      <div class="row"><span class="label">{t('pet.sex')}</span><span class="value">{t($pet.sex === 'male' ? 'sex.male' : 'sex.female')}</span></div>
      <div class="row"><span class="label">{t('pet.neutered')}</span><span class="value">{t($pet.neutered ? 'pet.yes' : 'pet.no')}</span></div>
      <div class="row">
        <span class="label">{t('pet.birthDate')}</span>
        <span class="value">{$pet.birthDate ? formatDate($pet.birthDate, locale()) : none}</span>
      </div>
      <div class="row"><span class="label">{t('pet.microchip')}</span><span class="value">{$pet.microchip || none}</span></div>
      <div class="row"><span class="label">{t('pet.allergies')}</span><span class="value">{$pet.allergies || none}</span></div>
      <div class="row" class:stack={treatments.length}>
        <span class="label">{t('pet.treatment')}</span>
        {#if treatments.length}
          <ul class="treatments">
            {#each treatments as c (c.key)}
              <li>
                <a href={href.reminderEdit(c.records[0].id)}>
                  <span class="tname">{c.name}</span>
                  <span class="sub">{treatmentLine(c)}</span>
                </a>
              </li>
            {/each}
          </ul>
        {:else}
          <span class="value">{none}</span>
        {/if}
      </div>
    </div>

    <h2 class="section">{t('pet.modules')}</h2>
    <div class="tiles">
      <a class="tile link" href={href.history(id)}>
        <span class="tile-title">{t('pet.history')}</span>
        <span class="tile-sub">{historySub}</span>
      </a>
      <a class="tile link" href={href.reminders}>
        <span class="tile-title">{t('pet.reminders')}</span>
        <span class="tile-sub" class:late={overdue > 0}>{remindersSub}</span>
      </a>
      <a class="tile link" href={href.diet(id)}>
        <span class="tile-title">{t('pet.diet')}</span>
        <span class="tile-sub">{dietSub}</span>
      </a>
      <a class="tile link" href={href.health(id)}>
        <span class="tile-title">{t('pet.health')}</span>
        <span class="tile-sub">{healthSub}</span>
      </a>
    </div>
  {/if}
</main>

<QuickNoteSheet bind:open={noting} petId={id} petName={$pet?.name ?? ''} />

<style>
  .topbar {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  header {
    display: flex;
    align-items: center;
    gap: 14px;
    margin: 6px 0 4px;
  }
  header h1 {
    margin: 0;
  }
  .note-btn {
    margin-top: 12px;
  }
  .species {
    color: var(--accent);
    font-weight: 600;
    font-size: 13px;
  }
  .stat {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
  }
  .stat-label {
    font-size: 13px;
    color: var(--muted);
  }
  .stat-value {
    font-size: 28px;
    font-weight: 700;
    line-height: 1.15;
  }
  .stat-sub {
    font-size: 13px;
    color: var(--muted);
  }
  .spark {
    width: 45%;
    max-width: 180px;
    flex: none;
  }
  .none {
    margin: 0;
  }
  .weight-actions {
    display: flex;
    gap: 8px;
    margin-top: 12px;
  }
  .weight-actions .btn + .btn {
    margin-top: 0;
  }
  .row.stack {
    flex-direction: column;
    align-items: stretch;
    gap: 6px;
  }
  .treatments {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .treatments a {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-height: 44px;
    padding: 4px 0;
    color: var(--ink);
    text-decoration: none;
  }
  .tname {
    font-weight: 600;
    color: var(--accent);
  }
  .row .value {
    max-width: 60%;
    overflow-wrap: anywhere;
    white-space: pre-line;
  }
  .tiles {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }
  .tile {
    display: flex;
    flex-direction: column;
    gap: 4px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 14px;
    min-height: 76px;
  }
  .tile-title {
    font-weight: 700;
  }
  .tile-sub {
    font-size: 13px;
    color: var(--muted);
  }
  .tile.link {
    color: var(--ink);
    text-decoration: none;
  }
  .tile-sub.late {
    color: var(--danger);
    font-weight: 600;
  }
</style>
