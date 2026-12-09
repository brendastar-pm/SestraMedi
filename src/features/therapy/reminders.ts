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
  /** Stable id: day and time. */
  key: string;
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

export function planReminders(items: ReminderItem[], now: Date, days = DAYS_AHEAD, lead = LEAD_MINUTES): Reminder[] {
  const out: Reminder[] = [];
  for (let d = 0; d < days; d++) {
    const day = addDays(now, d);
    const plan = dayPlan(items, [], day);
    const slots = new Map<string, ReminderItem[]>();
    for (const e of plan.timed) {
      if (!('therapy' in e)) continue;
      slots.set(e.time, [...(slots.get(e.time) ?? []), e.therapy]);
    }
    for (const [time, group] of slots) {
      const [h, m] = time.split(':').map(Number);
      const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m - lead);
      if (at <= now) continue;
      const names = group.map(label).join('; ');
      out.push({
        key: `${isoDate(day)} ${time}`,
        at,
        date: isoDate(day),
        time,
        itemIds: group.map((g) => g.id),
        sr: { title: `Za ${lead} min, u ${time}`, body: names },
        en: { title: `In ${lead} min, at ${time}`, body: names },
      });
    }
  }
  return out.sort((a, b) => a.at.getTime() - b.at.getTime());
}
