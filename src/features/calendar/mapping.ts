/**
 * What an appointment becomes in the phone's calendar (Google Calendar on Android): only what is
 * needed to get there on time. No diagnosis, no report text, no notes: the title says "Pregled"
 * and the specialty, then the doctor, the place and the time.
 *
 * Pure module: no React/Expo imports, tested in tests/calendar.test.ts.
 */
import { specialtyByKey } from '../appointments/parse.ts';

export interface CalendarAppointment {
  id: number;
  /** YYYY-MM-DD */
  date: string;
  /** HH:MM */
  time: string | null;
  specialty: string | null;
  doctor: string | null;
  institution: string | null;
  address: string | null;
  approx: boolean;
  visitStatus: 'attended' | 'missed' | 'cancelled' | null;
}

export interface CalendarEvent {
  title: string;
  startDate: Date;
  endDate: Date;
  allDay: boolean;
  location: string;
  notes: string;
  /** Minutes before the start (negative), as the calendar wants them. */
  alarms: { relativeOffset: number }[];
}

/** A visit takes about this long in the calendar; the real end is not known. */
export const VISIT_MINUTES = 30;
/** 1 day and 2 hours before, when the user wants the calendar to remind too. */
export const CALENDAR_ALARMS = [-24 * 60, -120];

export const NOTES = { sr: 'Dodato iz aplikacije Amiva', en: 'Added from the Amiva app' };

function cap(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

/** "Pregled – kardiolog, dr Petrović". */
export function eventTitle(a: CalendarAppointment, lang: 'sr' | 'en'): string {
  const sp = specialtyByKey(a.specialty);
  const what = sp ? (lang === 'sr' ? sp.sr : sp.en) : (a.specialty ?? '');
  const head = lang === 'sr' ? 'Pregled' : 'Appointment';
  const tail = [what, a.doctor].filter(Boolean).join(', ');
  return tail ? `${head} – ${tail}` : head;
}

/**
 * The event for an appointment, or null when it does not belong in the calendar: an approximate
 * date ("kontrola za 3 meseca"), or one marked cancelled.
 */
export function eventFor(a: CalendarAppointment, lang: 'sr' | 'en', reminders: boolean): CalendarEvent | null {
  if (a.approx || a.visitStatus === 'cancelled') return null;
  const [y, m, d] = a.date.split('-').map(Number);
  if (!y || !m || !d) return null;
  const timed = !!a.time && /^\d{1,2}:\d{2}$/.test(a.time);
  let startDate: Date;
  let endDate: Date;
  if (timed) {
    const [h, min] = a.time!.split(':').map(Number);
    startDate = new Date(y, m - 1, d, h, min);
    endDate = new Date(startDate.getTime() + VISIT_MINUTES * 60000);
  } else {
    startDate = new Date(y, m - 1, d);
    endDate = new Date(y, m - 1, d + 1);
  }
  return {
    title: eventTitle(a, lang),
    startDate,
    endDate,
    allDay: !timed,
    location: [a.institution, a.address].filter(Boolean).join(', '),
    notes: NOTES[lang],
    alarms: reminders ? CALENDAR_ALARMS.map((relativeOffset) => ({ relativeOffset })) : [],
  };
}

/** A short fingerprint, to update the calendar only when something it shows has changed. */
export function eventKey(e: CalendarEvent | null): string {
  if (!e) return '';
  return [e.title, e.startDate.getTime(), e.endDate.getTime(), e.allDay, e.location, e.alarms.length].join('|');
}

/** For the disclosure log: what was sent, in a few words. */
export function logSummary(action: 'add' | 'update' | 'remove', title: string, start: Date | null, lang: 'sr' | 'en'): string {
  const p = (n: number) => String(n).padStart(2, '0');
  const when = start ? `${p(start.getDate())}.${p(start.getMonth() + 1)}.${start.getFullYear()}` : '';
  const verb =
    lang === 'sr'
      ? { add: 'Dodat', update: 'Izmenjen', remove: 'Uklonjen' }[action]
      : { add: 'Added', update: 'Changed', remove: 'Removed' }[action];
  return [verb + ':', cap(title), when].filter(Boolean).join(' ');
}

export interface CalendarChoice {
  id: string;
  title: string;
  /** The Google account, shown so the user knows where the events go. */
  account: string;
  isPrimary: boolean;
  isGoogle: boolean;
  writable: boolean;
}

/** The calendar to offer first: the primary Google one, then any Google one, then any writable. */
export function defaultCalendar(list: CalendarChoice[]): CalendarChoice | null {
  const w = list.filter((c) => c.writable);
  return (
    w.find((c) => c.isGoogle && c.isPrimary) ??
    w.find((c) => c.isGoogle) ??
    w.find((c) => c.isPrimary) ??
    w[0] ??
    null
  );
}
