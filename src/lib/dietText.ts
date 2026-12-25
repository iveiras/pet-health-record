/** Wording for the diet: meals, changes and supplement takes. */
import { formatNumber } from './format';
import type { MessageKey } from './i18n/es';
import { weekdayName } from './reminderText';
import type { DietChange, SupplementTake, TakeMeal } from './schema';

type Translate = (key: MessageKey, params?: Record<string, string | number>) => string;

/** "1.ª toma" / "Meal 1". */
export const mealName = (n: number, t: Translate) => t('diet.mealN', { n });
/** "1.ª" / "1st" (buttons). */
export const mealShort = (n: number, t: Translate) => t('diet.mealShort', { n });

export const changeLabel = (c: DietChange, t: Translate) => t(`diet.change.${c}` as MessageKey);
/** Short tag in the calendar: "Otra", "−", "3×", "FD". */
export const changeTag = (c: DietChange, t: Translate) => t(`diet.tag.${c}` as MessageKey);

export const takeMealLabel = (m: TakeMeal, t: Translate) => t(`diet.takeMeal.${m}` as MessageKey);
/** Short form for buttons: "1.ª", "Última", "Todas", "Sin toma fija". */
export const takeMealChip = (m: TakeMeal, t: Translate) => t(`supp.meal.${m}` as MessageKey);

/** A unit for an amount: "cápsula" → "cápsulas" when it is not 1 (abbreviations such as g, ml or cm stay). */
export function unitFor(unit: string, n: number, lang: string) {
  const u = unit.trim();
  if (n === 1 || u.length <= 3 || /[\d.]/.test(u) || /\s/.test(u)) return u;
  if (lang.startsWith('es')) return /[aeiouáéó]$/i.test(u) ? u + 's' : /s$/i.test(u) ? u : u + 'es';
  return /(s|x|ch|sh)$/i.test(u) ? u + 'es' : u + 's';
}

/** "1 cápsula", "60 g". */
export const amountText = (dose: number, unit: string, locale: string) => `${formatNumber(dose, locale)} ${unitFor(unit, dose, locale)}`;

/** Days of a take: "todos los días", "cada 2 días", "lun, mié, vie y dom". */
export function takeDaysText(days: SupplementTake['days'], t: Translate, locale: string) {
  if (days.unit === 'days') return days.every === 1 ? t('diet.everyDay') : t('diet.everyNDays', { n: days.every });
  if (days.days.length === 7) return t('diet.everyDay');
  const names = [...days.days].sort((a, b) => a - b).map((d) => weekdayName(d, locale, 'short'));
  return new Intl.ListFormat(locale, { style: 'long', type: 'conjunction' }).format(names);
}

/** "1 cápsula · con la 1.ª toma · todos los días". */
export const takeText = (take: SupplementTake, unit: string, t: Translate, locale: string) =>
  [amountText(take.dose, unit, locale), takeMealLabel(take.meal, t).toLocaleLowerCase(locale), takeDaysText(take.days, t, locale).toLocaleLowerCase(locale)].join(' · ');

/** Whether every take is given every day (then "next: today" says nothing). */
export const everyDay = (takes: SupplementTake[]) => takes.every((x) => x.days.unit === 'days' && x.days.every === 1);
