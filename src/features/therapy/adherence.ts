/**
 * What the user wrote down about a day: which doses were taken (and when), which were not, and
 * whether a visit happened. Only facts, never a judgement: no "too many missed" warnings.
 * Pure: tested in tests/adherence.test.ts.
 */

export type DoseMark = 'taken' | 'skipped';

export interface DoseLogEntry {
  therapyId: number;
  /** YYYY-MM-DD */
  date: string;
  /** "HH:MM" as planned, or "" for a medicine without a set time. */
  planned: string;
  status: DoseMark;
  /** "HH:MM", when taken. */
  takenAt: string | null;
}

/**
 * taken / skipped: written down. now: around its time today. later: still to come today or on a
 * later day. unmarked: its time has passed and nothing was written down.
 */
export type DoseState = 'taken' | 'skipped' | 'now' | 'later' | 'unmarked';

/** "Sada" from 30 minutes before to 60 minutes after the planned time. */
export const NOW_BEFORE = 30;
export const NOW_AFTER = 60;

const minutes = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

export function isoOf(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function hhmmOf(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function findMark(log: DoseLogEntry[], therapyId: number, date: string, planned: string): DoseLogEntry | undefined {
  return log.find((l) => l.therapyId === therapyId && l.date === date && l.planned === planned);
}

export function doseState(date: string, planned: string, mark: DoseLogEntry | undefined, now: Date): DoseState {
  if (mark) return mark.status;
  const today = isoOf(now);
  if (date > today) return 'later';
  if (date < today) return 'unmarked';
  if (!planned) return 'later';
  const diff = minutes(hhmmOf(now)) - minutes(planned);
  if (diff < -NOW_BEFORE) return 'later';
  if (diff <= NOW_AFTER) return 'now';
  return 'unmarked';
}

/** The time written for a dose marked taken: now for today, the planned time for an earlier day. */
export function defaultTakenAt(date: string, planned: string, now: Date): string {
  return date === isoOf(now) ? hhmmOf(now) : planned || '12:00';
}

export interface Progress {
  taken: number;
  total: number;
}

/** "1 od 3 popijeno": the doses of the day (as-needed medicines are not counted). */
export function dayProgress(doses: { therapyId: number; planned: string }[], date: string, log: DoseLogEntry[]): Progress {
  const taken = doses.filter((d) => findMark(log, d.therapyId, date, d.planned)?.status === 'taken').length;
  return { taken, total: doses.length };
}

export type VisitMark = 'attended' | 'missed' | 'cancelled';

/** A visit can be marked from its day on; earlier it can only be cancelled. */
export function visitMarks(date: string, now: Date): VisitMark[] {
  return date <= isoOf(now) ? ['attended', 'missed', 'cancelled'] : ['cancelled'];
}
