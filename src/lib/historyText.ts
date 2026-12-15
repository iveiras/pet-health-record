/** Wording for the medical history and the vet summaries (screens, and the text that is shared). */
import { formatAge, formatDate, formatKg } from './format';
import type { MessageKey } from './i18n/es';
import { doseText, recurrenceText, typeLabel } from './reminderText';
import { ageOn, type ActiveProblem, type HistoryType, type Pet, type PetSummary, type ReminderType, type TimelineItem } from './schema';

type Translate = (key: MessageKey, params?: Record<string, string | number>) => string;

export const historyTypeLabel = (type: HistoryType, t: Translate) => t(`hist.type.${type}` as MessageKey);

const short = (d: string, locale: string) => formatDate(d, locale, { day: 'numeric', month: 'short' });
const long = (d: string, locale: string) => formatDate(d, locale);

/**
 * When it was: "14 nov 2026", a period "2 dic → 9 dic 2026" (years shown when they differ),
 * or "desde el 2 dic 2026" while it has no end.
 */
export function whenText(item: Pick<TimelineItem, 'kind' | 'start' | 'end'>, t: Translate, locale: string) {
  if (item.kind === 'entry' && item.end === null) return long(item.start, locale);
  if (item.end === null) return t('hist.since', { date: long(item.start, locale) });
  if (item.end === item.start) return long(item.start, locale);
  const sameYear = item.start.slice(0, 4) === item.end.slice(0, 4);
  return `${sameYear ? short(item.start, locale) : long(item.start, locale)} → ${long(item.end, locale)}`;
}

export const itemTitle = (item: TimelineItem) => (item.kind === 'entry' ? item.entry.title : item.reminder.name);

/** How a treatment series is given: "Cada 8 horas · 00:00, 08:00 y 16:00". */
export function treatmentRule(r: Extract<TimelineItem, { kind: 'treatment' }>['reminder'], t: Translate, locale: string) {
  const rec = r.recurrence;
  const when = rec?.unit === 'hours' ? (rec.every === 24 ? r.time : doseText(rec.every, r.time ?? '00:00', t, locale)) : r.time;
  return [recurrenceText(rec, t, locale, r.onLate !== 'shift'), when].filter(Boolean).join(' · ');
}

/** The name of a reminder type key ("vaccine", "other:<id>"), as lastDatesByType gives them. */
export function typeKeyLabel(key: string, t: Translate, typeNames: Map<string, string>) {
  const [type, id] = key.split(':');
  return typeLabel({ type: type as ReminderType, customTypeId: id ?? null }, t, typeNames);
}

/** "3 hechas, 1 saltada" (nothing when none yet). */
export function dosesText(done: number, skipped: number, t: Translate) {
  const parts = [
    done ? (done === 1 ? t('hist.done1') : t('hist.done', { n: done })) : '',
    skipped ? (skipped === 1 ? t('hist.skipped1') : t('hist.skipped', { n: skipped })) : '',
  ].filter(Boolean);
  return parts.join(', ');
}

/** The line under the title: dosage and clinic of an entry; rule and doses of a treatment series. */
export function itemDetail(item: TimelineItem, t: Translate, locale: string) {
  if (item.kind === 'entry') return [item.entry.dosage, item.entry.clinic].filter(Boolean).join(' · ');
  return [treatmentRule(item.reminder, t, locale), dosesText(item.done, item.skipped, t)].filter(Boolean).join(' · ');
}

/** The description of an entry, or the notes of a treatment series. */
export const itemNotes = (item: TimelineItem) => (item.kind === 'entry' ? item.entry.description : item.reminder.notes);

/** "Perro 1 · Perro · Labrador · 6 años · Macho esterilizado · Chip 941…". */
export function patientLine(pet: Pet, t: Translate, day?: string) {
  const age = ageOn(pet.birthDate, day);
  const sex = t(pet.sex === 'male' ? 'sex.male' : 'sex.female');
  return [
    pet.name,
    t(pet.species === 'cat' ? 'species.cat' : 'species.dog'),
    pet.breed,
    age ? formatAge(age, t) : '',
    pet.neutered ? t(pet.sex === 'male' ? 'sum.neuteredM' : 'sum.neuteredF') : sex,
    pet.microchip ? t('sum.chip', { n: pet.microchip }) : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** "Bulto · en observación · desde el 3 nov 2026", "Seguimiento digestivo · desde el 1 dic 2026". */
export function problemText(p: ActiveProblem, t: Translate, locale: string) {
  const since = t('hist.since', { date: long(p.since, locale) });
  if (p.kind === 'log') return [t(`sum.log.${p.log.type}` as MessageKey), p.log.note, since].filter(Boolean).join(' · ');
  return [t(`sum.mark.${p.mark.kind}` as MessageKey), t(`sum.status.${p.status}` as MessageKey), p.mark.description, since].filter(Boolean).join(' · ');
}

/** A treatment in course: "Antibiótico · Cada 8 horas · 00:00, 08:00 y 16:00 · hasta el 18 dic". */
export function currentText(item: TimelineItem, t: Translate, locale: string) {
  const span =
    item.kind === 'treatment' && item.upcoming
      ? t('hist.startsOn', { date: long(item.start, locale) })
      : item.end
        ? t('hist.until', { date: long(item.end, locale) })
        : '';
  const rule = item.kind === 'treatment' ? treatmentRule(item.reminder, t, locale) : item.entry.dosage;
  return [itemTitle(item), rule, span].filter(Boolean).join(' · ');
}

/**
 * The summary as plain text, to paste in a message or an email. The extended one adds the whole
 * timeline with descriptions and the latest date of each kind of reminder.
 */
export function summaryText(s: PetSummary, extended: boolean, t: Translate, locale: string, typeNames: Map<string, string>, day: string) {
  const none = t('common.none');
  const L: string[] = [];
  const section = (title: string, lines: string[]) => {
    L.push('', `${title}:`);
    if (lines.length) for (const l of lines) L.push(`- ${l}`);
    else L.push(none);
  };
  L.push(t('sum.heading', { name: s.pet.name }), t('sum.asOf', { date: long(day, locale) }));
  L.push('', `${t('sum.patient')}: ${patientLine(s.pet, t, day)}`);
  L.push(`${t('sum.allergies')}: ${s.pet.allergies || none}`);
  L.push(`${t('sum.weight')}: ${s.latestWeight ? t('sum.weightValue', { kg: formatKg(s.latestWeight.kg, locale), date: long(s.latestWeight.date, locale) }) : none}`);
  section(t('sum.current'), s.current.map((i) => currentText(i, t, locale)));
  section(t('sum.problems'), s.problems.map((p) => problemText(p, t, locale)));
  if (!extended) {
    section(
      t('sum.milestones'),
      s.milestones.map((i) => `${whenText(i, t, locale)} · ${historyTypeLabel(i.type, t)} · ${itemTitle(i)}`),
    );
  } else {
    L.push('', `${t('sum.timeline')}:`);
    if (!s.timeline.length) L.push(none);
    for (const i of s.timeline) {
      const head = [whenText(i, t, locale), historyTypeLabel(i.type, t), itemTitle(i)].join(' · ');
      L.push(`- ${head}${i.ongoing ? ` (${t('hist.ongoing')})` : ''}`);
      const detail = itemDetail(i, t, locale);
      if (detail) L.push(`  ${detail}`);
      const notes = itemNotes(i);
      if (notes) for (const line of notes.split('\n')) L.push(`  ${line}`);
    }
    section(
      t('sum.lastDates'),
      s.lastDates.map(([key, date]) => `${typeKeyLabel(key, t, typeNames)}: ${long(date, locale)}`),
    );
  }
  return L.join('\n');
}
