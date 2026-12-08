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
