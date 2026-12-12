/**
 * "Add to Google Calendar" link: opens Google Calendar's event editor already filled in (on Android,
 * the Google Calendar app). A web app cannot open the phone's calendar editor directly: Chrome only
 * launches apps that accept links from the browser, and this is the one that does.
 * The event is a copy: later delays or skips in the app do not reach it.
 */
import { addDays, doseTimes, type Schedule } from './schema';

const FREQ = { days: 'DAILY', weeks: 'WEEKLY', months: 'MONTHLY', years: 'YEARLY' } as const;
const BYDAY = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];

/**
 * RFC 5545 repeat rule (null for a single date), e.g. FREQ=MONTHLY;INTERVAL=4 or FREQ=WEEKLY;BYDAY=MO,WE.
 * Day 29-31 of each month: months without that day use their last one, as in the app.
 * Doses: Google Calendar has no hourly repeats, so each dose time is its own daily series
 * (see doseCalendarUrls).
 */
export function rrule(s: Schedule, endDate: string | null, timed = false): string | null {
  let rule: string;
  switch (s.kind) {
    case 'once':
      return null;
    case 'interval':
      rule = `FREQ=${FREQ[s.unit]};INTERVAL=${s.every}`;
      break;
    case 'weekly':
      rule = `FREQ=WEEKLY;BYDAY=${[...s.days].sort().map((d) => BYDAY[d - 1]).join(',')}`;
      break;
    case 'monthly':
      rule = s.day <= 28 ? `FREQ=MONTHLY;BYMONTHDAY=${s.day}` : `FREQ=MONTHLY;BYMONTHDAY=${Array.from({ length: s.day - 27 }, (_, i) => 28 + i).join(',')};BYSETPOS=-1`;
      break;
    case 'yearly':
      rule = `FREQ=YEARLY;BYMONTH=${s.month};BYMONTHDAY=${s.day}`;
      break;
    case 'hourly':
      rule = 'FREQ=DAILY';
      break;
  }
  // UNTIL (inclusive): a date for all-day events; for timed ones, the end of that day (UTC, as RFC 5545 asks).
  return endDate ? `${rule};UNTIL=${endDate.replace(/-/g, '')}${timed ? 'T235959Z' : ''}` : rule;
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
  schedule: Schedule;
  endDate: string | null;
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
  const rule = rrule(e.schedule, e.endDate, !!e.time);
  if (rule) q.set('recur', `RRULE:${rule}`);
  return `https://calendar.google.com/calendar/render?${q}`;
}

/**
 * Doses several times a day: one daily series per dose time, each from its first dose on or after
 * the next pending one (`date` at `time`). Times with no dose left before the end are left out.
 */
export function doseCalendarUrls(e: {
  title: string;
  date: string;
  time: string;
  first: string;
  every: number;
  details: string;
  endDate: string | null;
  timeZone?: string;
}): { time: string; url: string }[] {
  return doseTimes(e.every, e.first)
    .map((time) => ({ time, date: time >= e.time ? e.date : addDays(e.date, 1) }))
    .filter((x) => !e.endDate || x.date <= e.endDate)
    .map(({ time, date }) => ({
      time,
      url: googleCalendarUrl({ title: e.title, date, time, details: e.details, schedule: { kind: 'hourly', every: e.every }, endDate: e.endDate, timeZone: e.timeZone }),
    }));
}
