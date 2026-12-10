/** Wording for reminders: type, repeat, how far away, delays and lists of pet names. */
import type { MessageKey } from './i18n/es';
import type { Pet, Repeat, Reminder } from './schema';

type Translate = (key: MessageKey, params?: Record<string, string | number>) => string;

export const typeLabel = (r: Pick<Reminder, 'type' | 'customType'>, t: Translate) =>
  r.type === 'other' ? r.customType || t('remType.other') : t(`remType.${r.type}` as MessageKey);

/** "cada 4 semanas", "cada año", "una vez". */
export function repeatText(repeat: Repeat, t: Translate) {
  if (!repeat) return t('repeat.once');
  const k = `repeat.${repeat.unit}${repeat.every === 1 ? '1' : ''}` as MessageKey;
  return t(k, { n: repeat.every });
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
