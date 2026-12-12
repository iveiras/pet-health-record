/** Wording for reminders: type, repetition, how far away, delays and lists of pet names. */
import type { MessageKey } from './i18n/es';
import { doseTimes, weekOfMonth, type Pet, type Recurrence, type Reminder } from './schema';

type Translate = (key: MessageKey, params?: Record<string, string | number>) => string;

/** Built-in type, or the name of the user's own type (`typeNames`: id → name, deleted ones included). */
export const typeLabel = (r: Pick<Reminder, 'type' | 'customTypeId'>, t: Translate, typeNames: Map<string, string>) =>
  r.type === 'other' ? (r.customTypeId && typeNames.get(r.customTypeId)) || t('remType.otherPlain') : t(`remType.${r.type}` as MessageKey);

/** Weekday name (ISO: 1 = Monday) in the current language. */
export const weekdayName = (d: number, locale: string, width: 'long' | 'short' | 'narrow' = 'long') =>
  new Intl.DateTimeFormat(locale, { weekday: width, timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 0, d))); // 1 Jan 2024 was a Monday

/** Month name (1-12) in the current language. */
export const monthName = (m: number, locale: string) => new Intl.DateTimeFormat(locale, { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, m - 1, 1)));

const list = (items: string[], locale: string) => new Intl.ListFormat(locale, { type: 'conjunction' }).format(items);
const nthWord = (week: number, t: Translate) => (week === -1 ? t('rec.nthLast') : t(`rec.nth${week}` as MessageKey));
const dayMonth = (month: number, day: number, locale: string) =>
  new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, month - 1, day)));

/**
 * How a reminder repeats, as Google Calendar says it: "Cada semana, el sábado", "Cada 2 semanas,
 * lunes y miércoles", "Cada mes, el segundo sábado", "Cada año, el 12 de diciembre", "Cada 8 horas".
 * Without `full`, the day is left out when it does not decide anything (series that shift take
 * the day they are done): "Cada año".
 */
export function recurrenceText(rec: Recurrence | null, t: Translate, locale: string, full = true) {
  if (!rec) return t('rec.none');
  const base = t(`rec.${rec.unit}${rec.every === 1 ? '1' : ''}` as MessageKey, { n: rec.every });
  switch (rec.unit) {
    case 'hours':
    case 'days':
      return base;
    case 'weeks': {
      if (!full && rec.days.length === 1) return base;
      const days = [...rec.days].sort((a, b) => a - b).map((d) => weekdayName(d, locale));
      return days.length === 1 ? t('rec.weekdaysOne', { base, day: days[0] }) : t('rec.weekdaysMany', { base, days: list(days, locale) });
    }
    case 'months':
      if (!full) return base;
      return 'day' in rec ? t('rec.monthDay', { base, d: rec.day }) : t('rec.monthWeekday', { base, nth: nthWord(rec.week, t), day: weekdayName(rec.weekday, locale) });
    case 'years':
      return full ? t('rec.yearDay', { base, date: dayMonth(rec.month, rec.day, locale) }) : base;
  }
}

/** The repetition with its end: "Cada 8 horas, 21 veces", "Cada semana, el lunes, hasta el 28 feb 2027". */
export function recurrenceWithEnd(r: Pick<Reminder, 'recurrence' | 'endDate' | 'endCount'>, t: Translate, locale: string, fmtDate: (d: string) => string, full = true) {
  const text = recurrenceText(r.recurrence, t, locale, full);
  if (!r.recurrence) return text;
  if (r.endDate) return t('rec.until', { text, date: fmtDate(r.endDate) });
  if (r.endCount) return t('rec.times', { text, n: r.endCount });
  return text;
}

/**
 * The repetitions offered for a date, as in Google Calendar: every day, every week on its
 * weekday, every month on its day or on its weekday (e.g. the second Saturday), every year on it.
 */
export function recurrencePresets(date: string): Recurrence[] {
  const [, m, d] = date.split('-').map(Number);
  const wd = ((new Date(date + 'T12:00:00Z').getUTCDay() + 6) % 7) + 1;
  return [
    { unit: 'days', every: 1 },
    { unit: 'weeks', every: 1, days: [wd] },
    { unit: 'months', every: 1, day: d },
    { unit: 'months', every: 1, week: weekOfMonth(date), weekday: wd },
    { unit: 'years', every: 1, month: m, day: d },
  ];
}
/** Same repetition (weekdays in any order). */
export const sameRecurrence = (a: Recurrence | null, b: Recurrence | null) => {
  const norm = (r: Recurrence | null) => (r?.unit === 'weeks' ? { ...r, days: [...r.days].sort((x, y) => x - y) } : r);
  return JSON.stringify(norm(a)) === JSON.stringify(norm(b));
};

/** The dose times of a day: "08:00, 16:00 y 00:00"; with more than four doses (or uneven hours), "desde las 08:00". */
export function doseText(every: number, first: string, t: Translate, locale: string) {
  const times = doseTimes(every, first);
  if (!times.length || times.length > 4) return t('rec.from', { time: first });
  return list(times, locale);
}

/**
 * The line under a reminder's name: "Vacuna · Cada año", "Tratamiento · Cada semana, lunes y
 * miércoles · 09:00", "Tratamiento · Cada 8 horas · 00:00, 08:00 y 16:00".
 */
export function reminderSummary(
  r: Pick<Reminder, 'type' | 'customTypeId' | 'recurrence' | 'onLate' | 'time'>,
  t: Translate,
  locale: string,
  typeNames: Map<string, string>,
) {
  const rec = r.recurrence;
  const when = rec?.unit === 'hours' ? (rec.every === 24 ? r.time : doseText(rec.every, r.time ?? '00:00', t, locale)) : r.time;
  return [typeLabel(r, t, typeNames), recurrenceText(rec, t, locale, r.onLate !== 'shift'), when].filter(Boolean).join(' · ');
}

/** "hoy", "mañana", "en 5 días", "8 días de retraso". */
export function dueText(days: number, t: Translate) {
  if (days < 0) return days === -1 ? t('due.late1') : t('due.late', { n: -days });
  if (days === 0) return t('due.today');
  if (days === 1) return t('due.tomorrow');
  return t('due.inDays', { n: days });
}

/** How a completion went against its scheduled date: "A tiempo", "3 días tarde", "1 día antes". */
export function delayText(days: number, t: Translate) {
  if (days === 0) return t('remForm.onTime');
  if (days > 0) return days === 1 ? t('remForm.late1') : t('remForm.late', { n: days });
  return days === -1 ? t('remForm.early1') : t('remForm.early', { n: -days });
}

/** "Perro 1 y Perro 2", "Gato 1, Gato 2 y Gato 3" in the current language, in the pets' order (that of the map). */
export function petNames(petIds: string[], pets: Map<string, Pet>, locale: string) {
  const names = [...pets.values()].filter((p) => petIds.includes(p.id)).map((p) => p.name);
  return list(names, locale);
}
