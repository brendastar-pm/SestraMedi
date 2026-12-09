/**
 * Turns the doctor's written instructions into a suggested daily schedule.
 * Only the instructions drive it: the app never changes a dose and never adds or removes
 * therapy. Times the doctor tied to something (a meal, bedtime, a clock time) are fixed;
 * the rest are "flexible" and the user may move them.
 *
 * Pure module: no React/Expo imports, tested in tests/therapy.test.ts.
 */
import { fold, type TherapyKind } from './extract.ts';

export type Timing =
  'empty_stomach' | 'before_meal' | 'with_meal' | 'after_meal' | 'morning' | 'noon' | 'evening' | 'bedtime';

export interface Instructions {
  /** "2x1" → 2 */
  timesPerDay?: number;
  /** "2x1" → "1", "1x1/2" → "1/2" (tablets per dose). */
  amount?: string;
  /** "na 8 h", "svakih 8 sati" */
  everyHours?: number;
  /** "1x nedeljno" */
  weekly?: boolean;
  /** "kiseonik 15 h dnevno": a number of hours over the day, not a time. */
  hoursPerDay?: number;
  /** "po potrebi": only when needed, never scheduled. */
  asNeeded?: boolean;
  timing: Timing[];
  /** Clock times the doctor wrote ("u 8 h", "20:00"), as "HH:MM". */
  clockTimes: string[];
  durationDays?: number;
  /** "trajno", "do daljnjeg" */
  ongoing?: boolean;
  /** "do kontrole" */
  untilCheckup?: boolean;
}

const TIMING_RULES: [Timing, RegExp][] = [
  ['empty_stomach', /(nataste|na prazan stomak)/],
  ['before_meal', /(pre (jela|obroka|dorucka|rucka|vecere)|pola sata pre)/],
  ['after_meal', /(posle|nakon) (jela|obroka|dorucka|rucka|vecere)/],
  ['with_meal', /(uz|tokom) (jelo|obrok|dorucak|rucak|veceru)/],
  ['bedtime', /(pre spavanja|pred spavanje|pred spavanja|pre nego sto legne|pred san)/],
  ['morning', /(ujutr|jutr|dorucak|dorucka)/],
  ['noon', /(u podne|\bpodne|rucak|rucka)/],
  ['evening', /(uvece|\bvece|vecer)/],
];

const DAYS_PER: Record<string, number> = { dan: 1, nedelj: 7, sedmic: 7, mesec: 30 };

/** Reads how often, when and how long, from the instruction text. */
export function readInstructions(text: string): Instructions {
  const t = fold(text);
  const out: Instructions = { timing: [], clockTimes: [] };

  const freq = t.match(/(\d)\s?[x×]\s?(\d+(?:[.,/]\d+)?)/);
  if (freq) {
    out.timesPerDay = Number(freq[1]);
    out.amount = freq[2].replace(',', '.');
  } else if (/dva puta/.test(t)) out.timesPerDay = 2;
  else if (/tri puta/.test(t)) out.timesPerDay = 3;
  else if (/(jednom|jedanput)/.test(t)) out.timesPerDay = 1;

  const every = t.match(/(?:na|svakih|svaka)\s(\d{1,2})\s?(?:h\b|sat)/);
  if (every) out.everyHours = Number(every[1]);
  const hours = t.match(/(\d{1,2})\s?(?:h|sati|casova)\s(?:dnevno|na dan)/);
  if (hours && !every) out.hoursPerDay = Number(hours[1]);
  if (/nedeljno|sedmicno|jednom (nedeljno|u nedelji)/.test(t)) out.weekly = true;
  if (/po potrebi/.test(t)) out.asNeeded = true;

  for (const [timing, re] of TIMING_RULES) if (re.test(t)) out.timing.push(timing);
  // "pre jela" is a meal rule; "posle doručka" also says which meal.
  if (out.timing.includes('empty_stomach')) out.timing = out.timing.filter((x) => x !== 'before_meal');

  for (const m of t.matchAll(/\bu\s(\d{1,2})(?:[:.](\d{2}))?\s?(?:h\b|casova|sati)|\b(\d{1,2})[:.](\d{2})\s?h?\b/g)) {
    const h = Number(m[1] ?? m[3]);
    const min = Number(m[2] ?? m[4] ?? 0);
    if (h <= 23 && min <= 59) out.clockTimes.push(`${pad(h)}:${pad(min)}`);
  }

  const dur = t.match(/(\d{1,3})\s?(dan|nedelj|sedmic|mesec)\w*/);
  // "kontrola za 3 meseca" is not a duration.
  if (dur && !/\bza\s$/.test(t.slice(0, dur.index))) {
    out.durationDays = Number(dur[1]) * DAYS_PER[dur[2]];
  } else if (/mesec dana/.test(t)) out.durationDays = 30;
  if (/(trajno|stalno|do dalj|doživotno|dozivotno)/.test(t)) out.ongoing = true;
  if (/do (sledece |naredne )?kontrol/.test(t)) out.untilCheckup = true;
  return out;
}

export interface DayAnchors {
  wake: string;
  breakfast: string;
  lunch: string;
  dinner: string;
  bedtime: string;
}

export const DEFAULT_ANCHORS: DayAnchors = {
  wake: '07:00',
  breakfast: '07:30',
  lunch: '13:00',
  dinner: '19:00',
  bedtime: '22:00',
};

/** Why an item sits where it does; the screen turns it into words. */
export type Reason =
  | 'clock'
  | 'empty_stomach'
  | 'before_meal'
  | 'with_meal'
  | 'after_meal'
  | 'bedtime'
  | 'part_of_day'
  | 'interval'
  | 'once_daily'
  | 'weekly'
  | 'all_day'
  | 'as_needed'
  | 'activity'
  | 'unknown';

export interface Plan {
  /** "HH:MM", sorted. Empty for all-day, as-needed and unknown items. */
  times: string[];
  /** True when the doctor tied the time to something; such items are not moved. */
  fixed: boolean;
  reason: Reason;
  /** 0 = Monday … 6 = Sunday, for weekly items. */
  weekday?: number;
}

export interface UserChoice {
  /** Minutes the user moved a flexible item, applied to all its times. */
  shiftMinutes?: number;
  /** Weekday chosen for a weekly item. */
  weekday?: number;
}

export function toMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

export function fromMinutes(minutes: number): string {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

const MEAL_OFFSET: Partial<Record<Timing, number>> = { before_meal: -30, with_meal: 0, after_meal: 15 };

/** The suggested times for one item, from the doctor's instructions only. */
export function planItem(
  kind: TherapyKind,
  ins: Instructions,
  anchors: DayAnchors = DEFAULT_ANCHORS,
  choice: UserChoice = {},
): Plan {
  const plan = basePlan(kind, ins, anchors);
  if (plan.fixed) return plan;
  const shift = choice.shiftMinutes ?? 0;
  return {
    ...plan,
    times: plan.times.map((t) => fromMinutes(toMinutes(t) + shift)).sort(),
    ...(plan.reason === 'weekly' ? { weekday: choice.weekday ?? plan.weekday ?? 0 } : {}),
  };
}

function basePlan(kind: TherapyKind, ins: Instructions, a: DayAnchors): Plan {
  const n = ins.timesPerDay ?? (ins.everyHours ? Math.floor(24 / ins.everyHours) : undefined);
  const has = (t: Timing) => ins.timing.includes(t);
  const meal = (['before_meal', 'with_meal', 'after_meal'] as const).find(has);

  if (ins.asNeeded) return { times: [], fixed: true, reason: 'as_needed' };
  if (ins.clockTimes.length) return { times: [...ins.clockTimes].sort(), fixed: true, reason: 'clock' };
  // "Meriti pritisak ujutru i uveče": no count, but the doctor named the parts of the day.
  const named = partsOfDay(ins, a);
  if (!n && !ins.hoursPerDay && kind !== 'diet' && named.length) {
    return { times: named.sort(), fixed: true, reason: 'part_of_day' };
  }
  if (ins.hoursPerDay || kind === 'diet' || ((kind === 'other' || kind === 'monitoring') && !n)) {
    return { times: [], fixed: true, reason: 'all_day' };
  }
  if (kind === 'activity') return { times: ['10:00'], fixed: false, reason: 'activity' };
  if (ins.weekly) return { times: [a.breakfast], fixed: false, reason: 'weekly', weekday: 0 };
  if (!n) return { times: [], fixed: false, reason: 'unknown' };

  if (has('empty_stomach') && n === 1) return { times: [a.wake], fixed: true, reason: 'empty_stomach' };
  if (has('bedtime') && n === 1) return { times: [a.bedtime], fixed: true, reason: 'bedtime' };

  if (meal) {
    const meals = mealsFor(n, ins, a);
    if (meals) {
      const off = MEAL_OFFSET[meal] ?? 0;
      return { times: meals.map((m) => fromMinutes(toMinutes(m) + off)).sort(), fixed: true, reason: meal };
    }
  }

  const parts = partsOfDay(ins, a);
  if (parts.length === n) return { times: parts.sort(), fixed: true, reason: 'part_of_day' };
  if (has('bedtime') && n === 2) return { times: ['08:00', a.bedtime], fixed: true, reason: 'part_of_day' };

  if (n === 1) return { times: ['08:00'], fixed: false, reason: 'once_daily' };
  // Evenly spaced: 2x → every 12 h, 3x → every 8 h, ending at bedtime.
  const step = ins.everyHours ?? 24 / n;
  const first = n === 2 && !ins.everyHours ? toMinutes('08:00') : toMinutes(a.bedtime) - step * 60 * (n - 1);
  const times = Array.from({ length: n }, (_, i) => fromMinutes(first + i * step * 60));
  return { times: times.sort(), fixed: false, reason: 'interval' };
}

function mealsFor(n: number, ins: Instructions, a: DayAnchors): string[] | undefined {
  if (n === 3) return [a.breakfast, a.lunch, a.dinner];
  if (n === 2) return [a.breakfast, a.dinner];
  if (n === 1) {
    if (ins.timing.includes('evening')) return [a.dinner];
    if (ins.timing.includes('noon')) return [a.lunch];
    return [a.breakfast];
  }
  return undefined;
}

function partsOfDay(ins: Instructions, a: DayAnchors): string[] {
  const out: string[] = [];
  if (ins.timing.includes('morning')) out.push('08:00');
  if (ins.timing.includes('noon')) out.push(a.lunch);
  if (ins.timing.includes('evening')) out.push('20:00');
  if (ins.timing.includes('bedtime')) out.push(a.bedtime);
  return out;
}

/** "03.12.2026" → Date at local midnight. */
export function parseDate(ddmmyyyy: string | null | undefined): Date | undefined {
  const m = ddmmyyyy?.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
  if (!m) return undefined;
  return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
}

export function formatDate(d: Date): string {
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
}

/** Last day of the therapy, when the doctor wrote a duration. */
export function endDate(start: Date | undefined, ins: Instructions): Date | undefined {
  if (!start || !ins.durationDays || ins.ongoing) return undefined;
  const end = new Date(start);
  end.setDate(end.getDate() + ins.durationDays - 1);
  return end;
}

/** Active unless the written duration has passed. No duration → still active. */
export function isActive(start: Date | undefined, ins: Instructions, today: Date, stopped = false): boolean {
  if (stopped) return false;
  const end = endDate(start, ins);
  if (!end) return true;
  const day = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return day <= end;
}

/** Monday = 0 … Sunday = 6. */
export function weekdayOf(d: Date): number {
  return (d.getDay() + 6) % 7;
}

/** Names of medicines that appear in more than one active item (e.g. from two reports). */
export function duplicateNames(items: { kind: TherapyKind; name: string }[]): Set<string> {
  const count = new Map<string, number>();
  for (const i of items) {
    if (i.kind !== 'medication') continue;
    const k = fold(i.name);
    count.set(k, (count.get(k) ?? 0) + 1);
  }
  return new Set([...count].filter(([, c]) => c > 1).map(([k]) => k));
}
