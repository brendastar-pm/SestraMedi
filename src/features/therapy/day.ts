/**
 * The schedule of one day or one week: therapy items that apply on that date (after their start,
 * before the end of a written duration, weekly items only on their day) and appointments.
 *
 * Pure module: no React/Expo imports, tested in tests/day.test.ts.
 */
import { endDate, parseDate, weekdayOf, type Instructions, type Plan } from './schedule.ts';

export interface DayItem {
  id: number;
  startDate: string | null;
  stopped: boolean;
  parsed: Instructions;
  plan: Plan;
}

export interface DayAppointment {
  id: number;
  /** YYYY-MM-DD */
  date: string;
  time: string | null;
}

export type DayEntry<I, A> = { time: string; therapy: I } | { time: string; appointment: A };

export interface DayPlan<I, A> {
  /** Therapy times and appointments with a time, in order. */
  timed: DayEntry<I, A>[];
  /** Appointments without a time. */
  appointments: A[];
  allDay: I[];
  asNeeded: I[];
  unknown: I[];
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function isoDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

/** Monday … Sunday of the week that holds the date. */
export function weekOf(d: Date): Date[] {
  const monday = addDays(d, -weekdayOf(d));
  return [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(monday, i));
}

/** True when the item applies on that date. A stopped item is not shown on any day. */
export function appliesOn(item: DayItem, date: Date): boolean {
  if (item.stopped) return false;
  const day = startOfDay(date);
  const start = parseDate(item.startDate);
  if (start && day < start) return false;
  const end = endDate(start, item.parsed);
  if (end && day > startOfDay(end)) return false;
  if (item.plan.weekday !== undefined && item.plan.weekday !== weekdayOf(day)) return false;
  return true;
}

export function dayPlan<I extends DayItem, A extends DayAppointment>(
  items: I[],
  appointments: A[],
  date: Date,
): DayPlan<I, A> {
  const on = items.filter((i) => appliesOn(i, date));
  const iso = isoDate(date);
  const todays = appointments.filter((a) => a.date === iso);
  const timed: DayEntry<I, A>[] = [
    ...on.flatMap((i) => i.plan.times.map((time) => ({ time, therapy: i }))),
    ...todays.filter((a) => a.time).map((a) => ({ time: a.time!, appointment: a })),
  ];
  // At the same time, the appointment first: it is the thing to leave home for.
  timed.sort((a, b) => a.time.localeCompare(b.time) || ('appointment' in a ? -1 : 'appointment' in b ? 1 : 0));
  return {
    timed,
    appointments: todays.filter((a) => !a.time),
    allDay: on.filter((i) => i.plan.reason === 'all_day'),
    asNeeded: on.filter((i) => i.plan.reason === 'as_needed'),
    unknown: on.filter((i) => i.plan.reason === 'unknown'),
  };
}

const MONTHS_SR = [
  'januar',
  'februar',
  'mart',
  'april',
  'maj',
  'jun',
  'jul',
  'avgust',
  'septembar',
  'oktobar',
  'novembar',
  'decembar',
];
const MONTHS_EN = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const DAYS_SR = ['Ponedeljak', 'Utorak', 'Sreda', 'Četvrtak', 'Petak', 'Subota', 'Nedelja'];
const DAYS_EN = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** "Sreda, 9. decembar 2026." / "Wednesday, 9 December 2026". */
export function dayTitle(d: Date, lang: 'sr' | 'en'): string {
  const w = weekdayOf(d);
  return lang === 'sr'
    ? `${DAYS_SR[w]}, ${d.getDate()}. ${MONTHS_SR[d.getMonth()]} ${d.getFullYear()}.`
    : `${DAYS_EN[w]}, ${d.getDate()} ${MONTHS_EN[d.getMonth()]} ${d.getFullYear()}`;
}

/** "7–13. decembar 2026." or "28. decembar – 3. januar". */
export function weekTitle(d: Date, lang: 'sr' | 'en'): string {
  const [mon, , , , , , sun] = weekOf(d);
  const M = lang === 'sr' ? MONTHS_SR : MONTHS_EN;
  if (lang === 'sr') {
    return mon.getMonth() === sun.getMonth()
      ? `${mon.getDate()}–${sun.getDate()}. ${M[sun.getMonth()]} ${sun.getFullYear()}.`
      : `${mon.getDate()}. ${M[mon.getMonth()]} – ${sun.getDate()}. ${M[sun.getMonth()]} ${sun.getFullYear()}.`;
  }
  return mon.getMonth() === sun.getMonth()
    ? `${mon.getDate()}–${sun.getDate()} ${M[sun.getMonth()]} ${sun.getFullYear()}`
    : `${mon.getDate()} ${M[mon.getMonth()]} – ${sun.getDate()} ${M[sun.getMonth()]} ${sun.getFullYear()}`;
}

export type DayPart = 'morning' | 'noon' | 'evening';

/** Groups a time of day the way the "Danas" screen shows it: morning, noon, evening. */
export function partOfDay(time: string): DayPart {
  const h = Number(time.slice(0, 2));
  return h < 12 ? 'morning' : h < 17 ? 'noon' : 'evening';
}
