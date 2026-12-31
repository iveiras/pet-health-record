/** Wording for health tracking: logs, their events, and lumps and wounds. */
import { formatDate, formatNumber } from './format';
import type { MessageKey } from './i18n/es';
import {
  daysBetween,
  EVENT_SUBTYPES,
  subtypeCounts,
  today,
  type ActiveProblem,
  type BodyMark,
  type HealthLog,
  type HealthLogEvent,
  type LogType,
  type MarkKind,
  type MarkStatus,
  type View,
} from './schema';

type Translate = (key: MessageKey, params?: Record<string, string | number>) => string;

const KNOWN = new Set(Object.values(EVENT_SUBTYPES).flat());
export const isKnownSubtype = (s: string) => KNOWN.has(s);

export const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

export const logTypeLabel = (type: LogType, t: Translate) => t(`track.type.${type}` as MessageKey);
/** Its own title, or its type. */
export const logTitle = (l: Pick<HealthLog, 'title' | 'type'>, t: Translate) => l.title || logTypeLabel(l.type, t);
/** "Vómito", or the user's own words. */
export const subtypeLabel = (s: string, t: Translate) => (isKnownSubtype(s) ? t(`track.event.${s}` as MessageKey) : s);

export const markKindLabel = (kind: MarkKind, t: Translate) => t(`sum.mark.${kind}` as MessageKey);
export const woundLabel = (s: NonNullable<BodyMark['subtype']>, t: Translate) => t(`track.wound.${s}` as MessageKey);
export const viewLabel = (v: View, t: Translate) => t(`track.view.${v}` as MessageKey);
export const statusLabel = (s: MarkStatus, t: Translate) => capital(t(`sum.status.${s}` as MessageKey));
/** Its description, or what it is ("Bulto", "Herida: corte"). */
export const markTitle = (m: Pick<BodyMark, 'description' | 'kind' | 'subtype'>, t: Translate) =>
  m.description || [markKindLabel(m.kind, t), m.subtype ? lower(woundLabel(m.subtype, t)) : ''].filter(Boolean).join(': ');

/** 90 → "1 min 30 s". */
export function durationText(seconds: number, t: Translate) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return [m ? t('track.min', { n: m }) : '', s ? t('track.sec', { n: s }) : ''].filter(Boolean).join(' ');
}

/** 13 → "1,3 cm": sizes are stored in millimetres and shown as the vets' reports give them. */
export const sizeText = (mm: number, t: Translate, locale: string) => t('track.cm', { n: formatNumber(mm / 10, locale) });

/** "3 × vómito, 1 × diarrea". */
export const countsText = (events: Pick<HealthLogEvent, 'subtype'>[], t: Translate) =>
  subtypeCounts(events)
    .map(([s, n]) => `${n} × ${lower(subtypeLabel(s, t))}`)
    .join(', ');

/** "hoy", "ayer", "hace 5 días", and the date beyond a month. */
export function agoText(day: string, t: Translate, locale: string, now = today()) {
  const n = daysBetween(day, now);
  return n <= 0 ? t('track.today') : n === 1 ? t('track.yesterday') : n <= 31 ? t('track.daysAgo', { n }) : formatDate(day, locale);
}

/** "Último: tos, hace 3 días · 12 eventos". */
export const logActivity = (events: HealthLogEvent[], t: Translate, locale: string, now = today()) =>
  events.length
    ? `${t('track.last', { what: lower(subtypeLabel(events[0].subtype, t)), when: agoText(events[0].date, t, locale, now) })} · ${events.length === 1 ? t('track.events1') : t('track.events', { n: events.length })}`
    : t('track.noEvents');

/** "desde el 1 dic 2026", or "1 dic 2026 → 5 dic 2026". */
export const logSpan = (l: Pick<HealthLog, 'startDate' | 'endDate'>, t: Translate, locale: string) =>
  l.endDate === null
    ? t('hist.since', { date: formatDate(l.startDate, locale) })
    : l.endDate === l.startDate
      ? formatDate(l.startDate, locale)
      : `${formatDate(l.startDate, locale)} → ${formatDate(l.endDate, locale)}`;

/**
 * For the vet summaries: "Bulto · en observación · Costado · 1,3 cm · desde el 3 nov 2026",
 * "Epilepsia (seguimiento neurológico) · desde el 29 jul 2021 · 5 × convulsión, última vez el 31 mar 2026".
 */
export function problemText(p: ActiveProblem, t: Translate, locale: string) {
  const since = t('hist.since', { date: formatDate(p.since, locale) });
  if (p.kind === 'log') {
    const type = t(`sum.log.${p.log.type}` as MessageKey);
    const events = p.events.length ? `${countsText(p.events, t)}, ${t('sum.lastTime', { date: formatDate(p.events[0].date, locale) })}` : '';
    return [p.log.title ? `${p.log.title} (${lower(type)})` : type, p.log.note, since, events].filter(Boolean).join(' · ');
  }
  return [
    markKindLabel(p.mark.kind, t),
    t(`sum.status.${p.status}` as MessageKey),
    p.mark.description,
    p.sizeMm ? sizeText(p.sizeMm, t, locale) : '',
    since,
  ]
    .filter(Boolean)
    .join(' · ');
}
