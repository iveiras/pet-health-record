<script lang="ts">
  import { sheet } from '../sheet';
  import Icon from './Icon.svelte';
  import { formatDate } from '../format';
  import { locale, t } from '../i18n/index.svelte';
  import type { MessageKey } from '../i18n/es';
  import { recurrencePresets, recurrenceWithEnd, sameRecurrence, weekdayName } from '../reminderText';
  import { doseTimes, RECURRENCE_UNITS, weekOfMonth, type Recurrence } from '../schema';

  /**
   * How a reminder repeats, chosen as in Google Calendar: a list of repetitions made from the
   * date (`refDate`), or "Custom…" with every N hours/days/weeks/months/years, which days, and
   * when it ends (never, on a date, after N times).
   */
  let {
    recurrence = $bindable(null),
    endDate = $bindable(null),
    endCount = $bindable(null),
    refDate,
    time,
    sub = '',
    onhours,
  }: {
    recurrence?: Recurrence | null;
    endDate?: string | null;
    endCount?: number | null;
    refDate: string; // the date the offered repetitions are made from
    time: string | null; // the start time (first dose), or null for all day
    sub?: string; // a second line under the repetition (e.g. the dose times)
    onhours?: () => void; // chosen every N hours: it needs a start time
  } = $props();

  const fmt = (d: string) => formatDate(d, locale());
  const presets = $derived(/^\d{4}-\d{2}-\d{2}$/.test(refDate) ? recurrencePresets(refDate) : []);
  const isPreset = $derived(!recurrence || (!endDate && !endCount && presets.some((p) => sameRecurrence(p, recurrence))));
  const label = $derived(recurrenceWithEnd({ recurrence, endDate, endCount }, t, locale(), fmt));

  /* ─── The list ─── */
  let menu = $state<HTMLDialogElement>();
  const openMenu = () => menu?.showModal();
  function pick(r: Recurrence | null) {
    recurrence = r;
    endDate = null;
    endCount = null;
    menu?.close();
  }

  /* ─── Custom ─── */
  let custom = $state<HTMLDialogElement>();
  type Unit = (typeof RECURRENCE_UNITS)[number];
  let every = $state('1');
  let unit = $state<Unit>('weeks');
  let days = $state<number[]>([]);
  let byWeekday = $state(false);
  let endKind = $state<'never' | 'on' | 'after'>('never');
  let endOn = $state('');
  let endAfter = $state('10');
  let submitted = $state(false);
  // What the month and year options are made from: the current rule, or the date.
  const ref = $derived.by(() => {
    const d = /^\d{4}-\d{2}-\d{2}$/.test(refDate) ? refDate : '2026-01-01';
    const wd = ((new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7) + 1;
    return { day: Number(d.slice(8)), month: Number(d.slice(5, 7)), wd, week: weekOfMonth(d) };
  });
  const monthDay = $derived(recurrence?.unit === 'months' && 'day' in recurrence ? recurrence.day : ref.day);
  const monthWeek = $derived(recurrence?.unit === 'months' && 'week' in recurrence ? { week: recurrence.week, weekday: recurrence.weekday } : { week: ref.week, weekday: ref.wd });
  const yearDate = $derived(recurrence?.unit === 'years' ? { month: recurrence.month, day: recurrence.day } : { month: ref.month, day: ref.day });

  function openCustom() {
    const r = recurrence;
    every = String(r?.every ?? 1);
    unit = r?.unit ?? 'weeks';
    days = r?.unit === 'weeks' ? [...r.days] : [ref.wd];
    byWeekday = r?.unit === 'months' && 'week' in r;
    endKind = endDate ? 'on' : endCount ? 'after' : 'never';
    endOn = endDate ?? '';
    endAfter = String(endCount ?? 10);
    submitted = false;
    menu?.close();
    custom?.showModal();
  }
  const everyN = $derived(Number(every));
  const nth = (week: number) => (week === -1 ? t('rec.nthLast') : t(`rec.nth${week}` as MessageKey));
  const errors = $derived({
    every: !Number.isInteger(everyN) || everyN < 1 || everyN > 999,
    days: unit === 'weeks' && !days.length,
    endOn: endKind === 'on' && !/^\d{4}-\d{2}-\d{2}$/.test(endOn),
    endAfter: endKind === 'after' && !(Number.isInteger(Number(endAfter)) && Number(endAfter) >= 1 && Number(endAfter) <= 999),
  });
  function apply() {
    submitted = true;
    if (Object.values(errors).some(Boolean)) return;
    const n = everyN;
    recurrence =
      unit === 'weeks'
        ? { unit, every: n, days: [...days].sort((a, b) => a - b) }
        : unit === 'months'
          ? byWeekday
            ? { unit, every: n, week: monthWeek.week as -1 | 1 | 2 | 3 | 4, weekday: monthWeek.weekday }
            : { unit, every: n, day: monthDay }
          : unit === 'years'
            ? { unit, every: n, month: yearDate.month, day: yearDate.day }
            : { unit, every: n };
    endDate = endKind === 'on' ? endOn : null;
    endCount = endKind === 'after' ? Number(endAfter) : null;
    if (unit === 'hours') onhours?.();
    custom?.close();
  }
  const toggleDay = (d: number) => (days = days.includes(d) ? days.filter((x) => x !== d) : [...days, d]);
  const doses = $derived(unit === 'hours' && time && Number.isInteger(everyN) && everyN >= 1 ? doseTimes(everyN, time) : []);
</script>

<button type="button" class="rec-row" onclick={openMenu} aria-haspopup="dialog">
  <Icon name="repeat" size={22} />
  <span class="what">
    <span class="main">{label}</span>
    {#if sub}<span class="sub">{sub}</span>{/if}
  </span>
  <Icon name="chevron" size={18} />
</button>

<dialog bind:this={menu} class="sheet" aria-labelledby="rec-menu-title" use:sheet={{ grab: true }}>
  <h2 id="rec-menu-title">{t('rec.title')}</h2>
  <div class="options" role="radiogroup" aria-labelledby="rec-menu-title">
    <button type="button" role="radio" aria-checked={!recurrence} onclick={() => pick(null)}><span class="dot"></span>{t('rec.none')}</button>
    {#each presets as p (JSON.stringify(p))}
      <button type="button" role="radio" aria-checked={isPreset && sameRecurrence(p, recurrence)} onclick={() => pick(p)}>
        <span class="dot"></span>{recurrenceWithEnd({ recurrence: p, endDate: null, endCount: null }, t, locale(), fmt)}
      </button>
    {/each}
    {#if !isPreset}
      <button type="button" role="radio" aria-checked="true" onclick={() => menu?.close()}><span class="dot"></span>{label}</button>
    {/if}
  </div>
  <button type="button" class="custom-link" onclick={openCustom}>{t('rec.custom')}<Icon name="chevron" size={18} /></button>
</dialog>

<dialog bind:this={custom} class="full" aria-labelledby="rec-custom-title">
  <div class="bar">
    <button type="button" class="icon-btn" aria-label={t('rec.close')} onclick={() => custom?.close()}><Icon name="x" size={22} /></button>
    <h2 id="rec-custom-title">{t('rec.customTitle')}</h2>
    <button type="button" class="btn primary small" onclick={apply}>{t('rec.apply')}</button>
  </div>

  <div class="field">
    <span id="rec-every">{t('rec.repeatsEvery')}</span>
    <div class="every" role="group" aria-labelledby="rec-every">
      <input class="input" bind:value={every} inputmode="numeric" maxlength="3" aria-label={t('rec.repeatsEvery')} aria-invalid={submitted && errors.every} />
      <select class="input" bind:value={unit} aria-label={t('remForm.unit')}>
        {#each RECURRENCE_UNITS as u (u)}<option value={u}>{t(`rec.unit.${u}${everyN === 1 ? '1' : ''}` as MessageKey)}</option>{/each}
      </select>
    </div>
    {#if submitted && errors.every}<p class="msg-error">{t('remForm.everyInvalid')}</p>{/if}
  </div>

  {#if unit === 'weeks'}
    <div class="field">
      <span id="rec-days">{t('rec.repeatsOn')}</span>
      <div class="weekdays" role="group" aria-labelledby="rec-days">
        {#each [1, 2, 3, 4, 5, 6, 7] as d (d)}
          <button type="button" aria-pressed={days.includes(d)} aria-label={weekdayName(d, locale())} onclick={() => toggleDay(d)}>{weekdayName(d, locale(), 'narrow')}</button>
        {/each}
      </div>
      {#if submitted && errors.days}<p class="msg-error">{t('remForm.daysRequired')}</p>{/if}
    </div>
  {:else if unit === 'months'}
    <div class="field">
      <span id="rec-month">{t('rec.whichDay')}</span>
      <div class="radios" role="radiogroup" aria-labelledby="rec-month">
        <button type="button" role="radio" aria-checked={!byWeekday} onclick={() => (byWeekday = false)}><span class="dot"></span>{t('rec.byDay', { d: monthDay })}</button>
        <button type="button" role="radio" aria-checked={byWeekday} onclick={() => (byWeekday = true)}>
          <span class="dot"></span>{t('rec.byWeekday', { nth: nth(monthWeek.week), day: weekdayName(monthWeek.weekday, locale()) })}
        </button>
      </div>
      {#if !byWeekday && monthDay > 28}<p class="note">{t('rec.lastDayHint', { d: monthDay })}</p>{/if}
    </div>
  {:else if unit === 'hours'}
    <p class="note box">
      {#if !time}{t('rec.needsTime')}{:else if doses.length > 1}{t('rec.doseTimes', { time, times: new Intl.ListFormat(locale(), { type: 'conjunction' }).format(doses) })}{:else}{t(
          'rec.dosesFrom',
          { time },
        )}{/if}
    </p>
  {/if}

  <div class="field">
    <span id="rec-ends">{t('rec.ends')}</span>
    <div class="radios" role="radiogroup" aria-labelledby="rec-ends">
      <button type="button" role="radio" aria-checked={endKind === 'never'} onclick={() => (endKind = 'never')}><span class="dot"></span>{t('rec.endsNever')}</button>
      <div class="end-row">
        <button type="button" role="radio" aria-checked={endKind === 'on'} onclick={() => (endKind = 'on')}><span class="dot"></span>{t('rec.endsOn')}</button>
        <input class="input" type="date" bind:value={endOn} min={refDate} aria-label={t('remForm.endDate')} onfocus={() => (endKind = 'on')} aria-invalid={submitted && errors.endOn} />
      </div>
      <div class="end-row">
        <button type="button" role="radio" aria-checked={endKind === 'after'} onclick={() => (endKind = 'after')}><span class="dot"></span>{t('rec.endsAfter')}</button>
        <input
          class="input count"
          bind:value={endAfter}
          inputmode="numeric"
          maxlength="3"
          aria-label={t('rec.endsTimes')}
          onfocus={() => (endKind = 'after')}
          aria-invalid={submitted && errors.endAfter}
        />
        <span>{t('rec.endsTimes')}</span>
      </div>
    </div>
    {#if submitted && errors.endOn}<p class="msg-error">{t('remForm.dateRequired')}</p>{/if}
    {#if submitted && errors.endAfter}<p class="msg-error">{t('remForm.everyInvalid')}</p>{/if}
  </div>
</dialog>

<style>
  .rec-row {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    min-height: 56px;
    padding: 8px 14px;
    border: 0;
    border-top: 1px solid var(--border);
    background: none;
    color: var(--ink);
    font: inherit;
    text-align: left;
  }
  .rec-row > :global(svg:first-child) {
    color: var(--muted);
    flex: none;
  }
  .rec-row > :global(svg:last-child) {
    color: var(--muted);
    flex: none;
  }
  .what {
    flex: 1;
    min-width: 0;
  }
  .main,
  .sub {
    display: block;
  }
  .main {
    font-weight: 600;
  }
  .sub {
    font-size: 13px;
    color: var(--muted);
  }
  dialog {
    border: 0;
    background: var(--surface);
    color: var(--ink);
    padding: 0;
  }
  dialog::backdrop {
    background: var(--scrim);
  }
  .sheet {
    width: 100%;
    max-width: 520px;
    margin: auto auto 0;
    border-radius: 20px 20px 0 0;
    padding: 0 0 8px;
    max-height: 85vh;
    overflow: auto;
  }
  h2 {
    margin: 0;
    font-size: 17px;
  }
  .sheet h2 {
    padding: 0 20px 8px;
  }
  .options,
  .radios {
    display: flex;
    flex-direction: column;
  }
  [role='radio'] {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 48px;
    padding: 0 20px;
    border: 0;
    border-top: 1px solid var(--border);
    background: none;
    color: var(--ink);
    font: inherit;
    text-align: left;
  }
  .radios [role='radio'] {
    padding: 0 4px;
  }
  .dot {
    width: 22px;
    height: 22px;
    flex: none;
    box-sizing: border-box;
    border: 2px solid var(--muted);
    border-radius: 50%;
  }
  [aria-checked='true'] {
    font-weight: 700;
  }
  [aria-checked='true'] .dot {
    border-color: var(--accent);
    background: radial-gradient(var(--accent) 0 5px, transparent 6px);
  }
  .custom-link {
    display: flex;
    justify-content: space-between;
    align-items: center;
    width: 100%;
    min-height: 52px;
    padding: 0 20px;
    border: 0;
    border-top: 1px solid var(--border);
    background: none;
    color: var(--ink);
    font: inherit;
    font-weight: 600;
  }
  .full {
    width: 100%;
    max-width: 520px;
    height: 100%;
    max-height: 100%;
    margin: 0 auto;
    padding: 0 16px 24px;
    box-sizing: border-box;
    overflow: auto;
  }
  .bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-height: 60px;
    margin-bottom: 8px;
  }
  .icon-btn {
    display: flex;
    align-items: center;
    justify-content: center;
    min-width: 44px;
    min-height: 44px;
    border: 0;
    background: none;
    color: var(--ink);
  }
  .bar .btn {
    width: auto;
    min-height: 40px;
    margin: 0;
    padding: 0 18px;
  }
  .every {
    display: grid;
    grid-template-columns: 96px 1fr;
    gap: 10px;
  }
  select.input {
    appearance: auto;
  }
  .weekdays {
    display: flex;
    gap: 6px;
  }
  .weekdays button {
    flex: 1;
    min-width: 0;
    height: 44px;
    padding: 0;
    border: 1px solid var(--border);
    border-radius: 50%;
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-weight: 700;
    text-transform: uppercase;
  }
  .weekdays button[aria-pressed='true'] {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--on-accent);
  }
  .end-row {
    display: flex;
    align-items: center;
    gap: 10px;
    border-top: 1px solid var(--border);
  }
  .end-row [role='radio'] {
    border-top: 0;
    min-width: 88px;
  }
  .end-row .input {
    flex: 1;
    min-width: 0;
    margin: 4px 0;
  }
  .end-row .count {
    flex: 0 0 80px;
  }
  .box {
    background: var(--seg-bg);
    border-radius: 12px;
    padding: 10px 12px;
    color: var(--ink);
  }
</style>
