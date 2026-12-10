/**
 * "Add to Google Calendar" link: opens Google Calendar's event editor already filled in (on Android,
 * the Google Calendar app). A web app cannot open the phone's calendar editor directly: Chrome only
 * launches apps that accept links from the browser, and this is the one that does.
 * The event is a copy: later delays or skips in the app do not reach it.
 */
import { addDays, type Repeat } from './schema';

const FREQ = { days: 'DAILY', weeks: 'WEEKLY', months: 'MONTHLY', years: 'YEARLY' } as const;

/** RFC 5545 repeat rule, e.g. FREQ=MONTHLY;INTERVAL=4. */
export const rrule = (r: NonNullable<Repeat>) => `FREQ=${FREQ[r.unit]};INTERVAL=${r.every}`;

export function googleCalendarUrl(e: { title: string; date: string; details: string; repeat: Repeat }): string {
  const day = (d: string) => d.replace(/-/g, '');
  const q = new URLSearchParams({
    action: 'TEMPLATE',
    text: e.title,
    dates: `${day(e.date)}/${day(addDays(e.date, 1))}`, // all-day: the end is the next day
    details: e.details,
  });
  if (e.repeat) q.set('recur', `RRULE:${rrule(e.repeat)}`);
  return `https://calendar.google.com/calendar/render?${q}`;
}
