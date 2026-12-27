/**
 * Therapy reminders: one notification per time slot, a few minutes before it, for the next days.
 * The list is rebuilt from the schedule each time, so a changed therapy changes the reminders.
 *
 * Pure module: no React/Expo imports, tested in tests/reminders.test.ts.
 */
import { addDays, dayPlan, isoDate, type DayItem } from './day.ts';

export interface ReminderItem extends DayItem {
  name: string;
  dose: string | null;
  /** "posle doručka", shown after the names. */
  note?: string;
}

export interface Reminder {
  /** Stable id: day, time and phase. */
  key: string;
  /** before: "Za 10 minuta…"; due: at the time of the dose. */
  phase: 'before' | 'due';
  at: Date;
  /** YYYY-MM-DD and HH:MM of the therapy time (not of the reminder). */
  date: string;
  time: string;
  itemIds: number[];
  sr: { title: string; body: string };
  en: { title: string; body: string };
}

export const LEAD_MINUTES = 10;
/** Android keeps at most 500 scheduled alarms per app; a week stays far below that. */
export const DAYS_AHEAD = 7;

function label(i: ReminderItem): string {
  return [i.name, i.dose].filter(Boolean).join(' ') + (i.note ? `, ${i.note}` : '');
}

export interface PlanOptions {
  /** Also ring at the time of the dose (Ana's choice: both). */
  atTime?: boolean;
  /** True when the dose was already marked ("Popila sam" / "Nisam"): no reminder for it. */
  marked?: (therapyId: number, date: string, time: string) => boolean;
}

export function planReminders(
  items: ReminderItem[],
  now: Date,
  days = DAYS_AHEAD,
  lead = LEAD_MINUTES,
  opts: PlanOptions = {},
): Reminder[] {
  const out: Reminder[] = [];
  for (let d = 0; d < days; d++) {
    const day = addDays(now, d);
    const plan = dayPlan(items, [], day);
    const slots = new Map<string, ReminderItem[]>();
    for (const e of plan.timed) {
      if (!('therapy' in e)) continue;
      slots.set(e.time, [...(slots.get(e.time) ?? []), e.therapy]);
    }
    for (const [time, all] of slots) {
      const date = isoDate(day);
      // A dose already written down is not reminded again.
      const group = opts.marked ? all.filter((g) => !opts.marked!(g.id, date, time)) : all;
      if (!group.length) continue;
      const [h, m] = time.split(':').map(Number);
      const names = group.map(label).join('; ');
      const before = new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m - lead);
      if (before > now) {
        out.push({
          key: `${date} ${time}`,
          phase: 'before',
          at: before,
          date,
          time,
          itemIds: group.map((g) => g.id),
          sr: { title: `Za ${lead} min, u ${time}`, body: names },
          en: { title: `In ${lead} min, at ${time}`, body: names },
        });
      }
      const due = new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m);
      if (opts.atTime && due > now) {
        out.push({
          key: `${date} ${time} due`,
          phase: 'due',
          at: due,
          date,
          time,
          itemIds: group.map((g) => g.id),
          sr: { title: `Sada, u ${time}`, body: names },
          en: { title: `Now, at ${time}`, body: names },
        });
      }
    }
  }
  return out.sort((a, b) => a.at.getTime() - b.at.getTime());
}
