/** Wording for reminders: type, schedule, how far away, delays and lists of pet names. */
import type { MessageKey } from './i18n/es';
import { doseTimes, type Pet, type Reminder, type Schedule } from './schema';

type Translate = (key: MessageKey, params?: Record<string, string | number>) => string;

/** Built-in type, or the name of the user's own type (`typeNames`: id → name, deleted ones included). */
export const typeLabel = (r: Pick<Reminder, 'type' | 'customTypeId'>, t: Translate, typeNames: Map<string, string>) =>
  r.type === 'other' ? (r.customTypeId && typeNames.get(r.customTypeId)) || t('remType.otherPlain') : t(`remType.${r.type}` as MessageKey);

/** Weekday name (ISO: 1 = Monday) in the current language. */
export const weekdayName = (d: number, locale: string, width: 'long' | 'short' | 'narrow' = 'long') =>
  new Intl.DateTimeFormat(locale, { weekday: width, timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 0, d))); // 1 Jan 2024 was a Monday

/** Month name (1-12) in the current language. */
export const monthName = (m: number, locale: string) => new Intl.DateTimeFormat(locale, { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, m - 1, 1)));

/** "una vez", "cada 4 semanas", "lunes y miércoles", "día 15 de cada mes", "cada 1 de enero", "cada 8 horas". */
export function scheduleText(s: Schedule, t: Translate, locale: string) {
  switch (s.kind) {
    case 'once':
      return t('repeat.once');
    case 'interval':
      return t(`repeat.${s.unit}${s.every === 1 ? '1' : ''}` as MessageKey, { n: s.every });
    case 'weekly':
      if (s.days.length === 7) return t('repeat.days1');
      return t('schedule.weekly', { days: new Intl.ListFormat(locale, { type: 'conjunction' }).format([...s.days].sort().map((d) => weekdayName(d, locale))) });
    case 'monthly':
      return t('schedule.monthly', { d: s.day });
    case 'yearly':
      return t('schedule.yearly', {
        date: new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, s.month - 1, s.day))),
      });
    case 'hourly':
      return s.every === 24 ? t('schedule.hourly24') : t('schedule.hourly', { n: s.every });
  }
}

/** The dose times of a day: "08:00, 16:00 y 00:00"; with more than four doses, "desde las 08:00". */
export function doseText(every: number, first: string, t: Translate, locale: string) {
  const times = doseTimes(every, first);
  if (times.length > 4) return t('schedule.from', { time: first });
  return new Intl.ListFormat(locale, { type: 'conjunction' }).format(times);
}

/** The line under a reminder's name: "Vacuna · cada año", "Tratamiento · lunes y miércoles · 09:00", "Tratamiento · cada 8 horas · 08:00, 16:00 y 00:00". */
export function reminderSummary(
  r: Pick<Reminder, 'type' | 'customTypeId' | 'schedule' | 'time'>,
  t: Translate,
  locale: string,
  typeNames: Map<string, string>,
) {
  const when = r.schedule.kind === 'hourly' ? (r.schedule.every === 24 ? r.time : doseText(r.schedule.every, r.time ?? '00:00', t, locale)) : r.time;
  return [typeLabel(r, t, typeNames), scheduleText(r.schedule, t, locale), when].filter(Boolean).join(' · ');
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
  return new Intl.ListFormat(locale, { type: 'conjunction' }).format(names);
}
