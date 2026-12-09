/**
 * Grouping and filtering of therapy items for the Therapy page.
 * Pure module: no React/Expo imports, tested in tests/filters.test.ts.
 */
import type { TherapyKind } from './extract.ts';
import { parseDate, toMinutes, type Plan } from './schedule.ts';

export type PartOfDay = 'morning' | 'noon' | 'evening' | 'night';

/** Jutro 05–11, podne 11–15, veče 15–21, noć 21–05. */
export function partOfDay(time: string): PartOfDay {
  const h = toMinutes(time) / 60;
  if (h >= 5 && h < 11) return 'morning';
  if (h >= 11 && h < 15) return 'noon';
  if (h >= 15 && h < 21) return 'evening';
  return 'night';
}

export type Period = 'all' | 'active' | '30d' | '90d' | '365d';

export interface FilterableItem {
  kind: TherapyKind;
  name: string;
  plan: Plan;
  active: boolean;
  /** dd.mm.yyyy */
  startDate: string | null;
  /** dd.mm.yyyy */
  endDate: string | null;
}

export interface TherapyFilter {
  kinds: TherapyKind[];
  /** Part of the name, any case. */
  name: string;
  period: Period;
  parts: PartOfDay[];
}

export const EMPTY_FILTER: TherapyFilter = { kinds: [], name: '', period: 'all', parts: [] };

function fold(text: string): string {
  return text.toLowerCase().replace(/đ/g, 'dj').normalize('NFD').replace(/[̀-ͯ]/g, '');
}

const PERIOD_DAYS: Record<Exclude<Period, 'all' | 'active'>, number> = { '30d': 30, '90d': 90, '365d': 365 };

/** Was the item in use at some point between `from` and `today`? */
function inPeriod(item: FilterableItem, period: Period, today: Date): boolean {
  if (period === 'all') return true;
  if (period === 'active') return item.active;
  const from = new Date(today);
  from.setDate(from.getDate() - PERIOD_DAYS[period]);
  const start = parseDate(item.startDate);
  const end = parseDate(item.endDate);
  if (start && start > today) return false;
  return !end || end >= from;
}

export function matches(item: FilterableItem, f: TherapyFilter, today = new Date()): boolean {
  if (f.kinds.length && !f.kinds.includes(item.kind)) return false;
  if (f.name.trim() && !fold(item.name).includes(fold(f.name.trim()))) return false;
  if (!inPeriod(item, f.period, today)) return false;
  if (f.parts.length) {
    // Items without a time (diet, oxygen hours) belong to the whole day.
    if (item.plan.times.length && !item.plan.times.some((t) => f.parts.includes(partOfDay(t)))) return false;
  }
  return true;
}

/**
 * Items for each day of the week, Monday first. Daily items are on every day,
 * weekly items only on their day.
 */
export function groupByWeekday<T extends FilterableItem>(items: T[]): T[][] {
  const days: T[][] = [[], [], [], [], [], [], []];
  for (const item of items) {
    if (item.plan.weekday !== undefined) days[item.plan.weekday].push(item);
    else for (const d of days) d.push(item);
  }
  return days;
}
