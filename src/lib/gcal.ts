/**
 * "Add to Google Calendar" link: opens Google Calendar's event editor already filled in (on Android,
 * the Google Calendar app). A web app cannot open the phone's calendar editor directly: Chrome only
 * launches apps that accept links from the browser, and this is the one that does.
 * The event is a copy: later delays or skips in the app do not reach it.
 */
import { addDays, doseTimes, type Recurrence } from './schema';

const BYDAY = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];

/**
 * RFC 5545 repeat rule (null for a single date), e.g. FREQ=MONTHLY;INTERVAL=4 or FREQ=WEEKLY;BYDAY=MO,WE.
 * Day 29-31 of each month: months without that day use their last one, as in the app.
 * Every N hours: Google Calendar has no hourly repeats, so each dose time is its own daily series
 * (see doseCalendarUrls), and hours that do not divide a day have no rule.
 * The end: UNTIL a date, or COUNT times.
 */
export function rrule(rec: Recurrence | null, end: { date?: string | null; count?: number | null } = {}, timed = false): string | null {
  if (!rec) return null;
  const every = rec.every > 1 ? `;INTERVAL=${rec.every}` : '';
  let rule: string;
  switch (rec.unit) {
    case 'hours':
      if (24 % rec.every) return null;
      rule = 'FREQ=DAILY';
      break;
    case 'days':
      rule = `FREQ=DAILY${every}`;
      break;
    case 'weeks':
      rule = `FREQ=WEEKLY${every};BYDAY=${[...rec.days].sort((a, b) => a - b).map((d) => BYDAY[d - 1]).join(',')}`;
      break;
    case 'months':
      if ('day' in rec)
        rule =
          rec.day <= 28
            ? `FREQ=MONTHLY${every};BYMONTHDAY=${rec.day}`
            : `FREQ=MONTHLY${every};BYMONTHDAY=${Array.from({ length: rec.day - 27 }, (_, i) => 28 + i).join(',')};BYSETPOS=-1`;
      else rule = `FREQ=MONTHLY${every};BYDAY=${rec.week}${BYDAY[rec.weekday - 1]}`;
      break;
    case 'years':
      rule = `FREQ=YEARLY${every};BYMONTH=${rec.month};BYMONTHDAY=${rec.day}`;
      break;
  }
  // UNTIL (inclusive): a date for all-day events; for timed ones, the end of that day (UTC, as RFC 5545 asks).
  if (end.date) return `${rule};UNTIL=${end.date.replace(/-/g, '')}${timed ? 'T235959Z' : ''}`;
  if (end.count && Number.isFinite(end.count)) return `${rule};COUNT=${end.count}`;
  return rule;
}

/** The date and time as Google wants them: 20261211 (all day) or 20261211T093000. */
const stamp = (date: string, time?: string) => date.replace(/-/g, '') + (time ? `T${time.replace(':', '')}00` : '');

/** Time + 30 minutes, possibly on the next day. */
function plus30(date: string, time: string): [string, string] {
  const [h, m] = time.split(':').map(Number);
  const total = h * 60 + m + 30;
  const pad = (n: number) => String(n).padStart(2, '0');
  return [total >= 1440 ? addDays(date, 1) : date, `${pad(Math.floor(total / 60) % 24)}:${pad(total % 60)}`];
}

export function googleCalendarUrl(e: {
  title: string;
  date: string;
  time: string | null;
  details: string;
  recurrence: Recurrence | null;
  endDate: string | null;
  count?: number | null;
  timeZone?: string;
}): string {
  const q = new URLSearchParams({ action: 'TEMPLATE', text: e.title });
  if (e.time) {
    // A 30-minute event at that time of the phone's time zone.
    const [endDay, endTime] = plus30(e.date, e.time);
    q.set('dates', `${stamp(e.date, e.time)}/${stamp(endDay, endTime)}`);
    const tz = e.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz) q.set('ctz', tz);
  } else q.set('dates', `${stamp(e.date)}/${stamp(addDays(e.date, 1))}`); // all day: the end is the next day
  q.set('details', e.details);
  const rule = rrule(e.recurrence, { date: e.endDate, count: e.count }, !!e.time);
  if (rule) q.set('recur', `RRULE:${rule}`);
  return `https://calendar.google.com/calendar/render?${q}`;
}

/**
 * Doses several times a day: one daily series per dose time, each from its first dose on or after
 * the next pending one (`date` at `time`). A series that ends after `count` doses shares them out
 * from the next one (19 doses at 00:00, 08:00 and 16:00: 7, 6 and 6). Times with no dose left are
 * left out. Hours that do not divide a day: a single event, the next dose.
 */
export function doseCalendarUrls(e: {
  title: string;
  date: string;
  time: string;
  first: string;
  every: number;
  details: string;
  endDate: string | null;
  count?: number | null;
  timeZone?: string;
}): { time: string; url: string }[] {
  const times = doseTimes(e.every, e.first);
  if (!times.length) return [{ time: e.time, url: googleCalendarUrl({ ...e, recurrence: null }) }];
  const n = times.length;
  const total = e.count && Number.isFinite(e.count) ? e.count : null;
  return times
    .map((time) => ({ time, date: time >= e.time ? e.date : addDays(e.date, 1) }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time)) // from the next dose
    .map((x, i) => ({ ...x, count: total === null ? null : Math.floor(total / n) + (i < total % n ? 1 : 0) }))
    .filter((x) => (!e.endDate || x.date <= e.endDate) && x.count !== 0)
    .sort((a, b) => a.time.localeCompare(b.time))
    .map(({ time, date, count }) => ({
      time,
      url: googleCalendarUrl({ title: e.title, date, time, details: e.details, recurrence: { unit: 'hours', every: e.every }, endDate: e.endDate, count, timeZone: e.timeZone }),
    }));
}
