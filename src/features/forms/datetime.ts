/**
 * Pure helpers for typing a time and picking a date. Tested in tests/datetime.test.ts.
 *
 * Times are 24-hour, typed as digits only; the ":" is put in by itself ("0930" → "09:30").
 * 24:00 is accepted, as the end of that day (midnight at the end of the day, not its start):
 * it is stored as "24:00" so it sorts after every other time of the same day.
 */

/** What the field shows while typing: digits only, at most four, with ":" after the hours. */
export function formatTimeDigits(raw: string): string {
  const d = raw.replace(/\D/g, '').slice(0, 4);
  return d.length <= 2 ? d : `${d.slice(0, 2)}:${d.slice(2)}`;
}

export type TimeCheck = { ok: true; value: string | null } | { ok: false; error: 'incomplete' | 'hours' | 'minutes' };

/** "" → no time; "9" or "09" → 09:00; "0930" → 09:30; hours over 24, minutes over 59, or 24:xx are refused. */
export function checkTime(shown: string): TimeCheck {
  const d = shown.replace(/\D/g, '');
  if (!d) return { ok: true, value: null };
  if (d.length === 3) return { ok: false, error: 'incomplete' };
  const h = Number(d.slice(0, 2).padStart(2, '0'));
  const m = d.length >= 4 ? Number(d.slice(2, 4)) : 0;
  if (h > 24) return { ok: false, error: 'hours' };
  if (m > 59) return { ok: false, error: 'minutes' };
  if (h === 24 && m > 0) return { ok: false, error: 'hours' };
  return { ok: true, value: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}` };
}

/** The digits of a stored time, to show it again in the field ("09:30" → "09:30"). */
export function timeToField(value: string | null | undefined): string {
  return value ? formatTimeDigits(value) : '';
}

/** A month as weeks of seven days, Monday first; days outside the month are null. */
export function monthGrid(year: number, month: number): (number | null)[][] {
  const first = (new Date(year, month, 1).getDay() + 6) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  const cells: (number | null)[] = [...Array(first).fill(null)];
  for (let d = 1; d <= days; d++) cells.push(d);
  while (cells.length % 7) cells.push(null);
  const weeks: (number | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** dd.mm.yyyy ↔ Date (local). */
export function parseDmy(s: string | null | undefined): Date | undefined {
  const m = s?.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})\.?$/);
  if (!m) return undefined;
  const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  return d.getDate() === Number(m[1]) ? d : undefined;
}

export function formatDmy(d: Date): string {
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
}
