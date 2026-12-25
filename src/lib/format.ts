import { daysBetween, today } from './schema';

/** '2026-12-08' → '8 dic 2026' / '8 Dec 2026'. */
export function formatDate(iso: string, locale: string, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }) {
  const d = iso.length === 10 ? new Date(iso + 'T12:00:00') : new Date(iso);
  return new Intl.DateTimeFormat(locale, opts).format(d);
}

export function formatDateTime(iso: string, locale: string) {
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
}

/** Long date for headers: 'martes, 8 de diciembre'. */
export function formatLongDate(locale: string) {
  const s = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Whole days from a timestamp to today (local calendar). */
export const daysSince = (iso: string) => daysBetween(localDate(iso), today());

const localDate = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const BACKUP_WARNING_DAYS = 15;

/** Days to show in the backup banner, or null when no warning is needed. */
export function backupWarningDays(lastExport: string | null, firstRun: string | null): number | null {
  const ref = lastExport ?? firstRun;
  if (!ref) return null;
  const d = daysSince(ref);
  return d >= BACKUP_WARNING_DAYS ? d : null;
}

/** 24.5 → "24,5" (es) / "24.5" (en). */
export const formatKg = (kg: number, locale: string) => new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(kg);

/** Signed difference: "+0,3" / "−1,2" (true minus sign), "0" when equal. */
export function formatDelta(kg: number, locale: string) {
  const r = Math.round(kg * 100) / 100;
  if (r === 0) return formatKg(0, locale);
  return (r > 0 ? '+' : '−') + formatKg(Math.abs(r), locale);
}

type Translate = (key: 'age.month' | 'age.months' | 'age.year' | 'age.years' | 'age.and' | 'age.lessThanMonth', params?: Record<string, string | number>) => string;

/** "6 años", "1 año y 3 meses" (under 2 years), "8 meses", "menos de un mes". */
export function formatAge(age: { years: number; months: number }, t: Translate) {
  const y = age.years === 1 ? t('age.year') : t('age.years', { n: age.years });
  const m = age.months === 1 ? t('age.month') : t('age.months', { n: age.months });
  if (age.years === 0) return age.months === 0 ? t('age.lessThanMonth') : m;
  if (age.years < 2 && age.months > 0) return t('age.and', { a: y, b: m });
  return y;
}

/** Amounts in cents → "12,34 €" / "€12.34". */
export const formatEuros = (cents: number, locale: string) => new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR' }).format(cents / 100);

/** Doses and grams: up to 2 decimals ("1,5" / "1.5"). */
export const formatNumber = (n: number, locale: string) => new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(n);

/** A positive number typed with a comma or a dot ("1,5"); null when empty or not valid. */
export function parseDecimal(input: string): number | null {
  const s = input.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(s) && !/^\.\d+$/.test(s)) return null;
  const n = Number(s);
  return n > 0 && Number.isFinite(n) ? n : null;
}

/** A price typed in euros ("12,5") → cents; null when empty or not valid (0 is a valid price). */
export function parseEuros(input: string): number | null {
  const s = input.trim().replace('€', '').trim().replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(Number(s) * 100);
}

/** Cents → what a price field shows ("12,50"). */
export const eurosInput = (cents: number | null, locale: string) =>
  cents === null ? '' : new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false }).format(cents / 100);
