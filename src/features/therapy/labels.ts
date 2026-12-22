import type { IconName } from '../../components/ui/Icon';
import type { StringKey } from '../../i18n/strings';
import type { TherapyKind } from './extract';
import type { TherapyItem } from './store';

type T = (key: StringKey) => string;

/** Line icon per kind (design system). */
export const KIND_ICON_NAME: Record<TherapyKind, IconName> = {
  medication: 'pill',
  diet: 'leaf',
  activity: 'walk',
  monitoring: 'chart',
  other: 'stethoscope',
};

export const KIND_ICON: Record<TherapyKind, string> = {
  medication: '💊',
  diet: '🥗',
  activity: '🚶',
  monitoring: '📈',
  other: '🩺',
};

function fill(text: string, values: Record<string, string | number>): string {
  return Object.entries(values).reduce((s, [k, v]) => s.replace(`{${k}}`, String(v)), text);
}

export function frequencyText(item: TherapyItem, t: T): string {
  const p = item.parsed;
  const parts: string[] = [];
  if (p.asNeeded) parts.push(t('therapy.asNeeded'));
  if (p.weekly) parts.push(t('therapy.weekly'));
  else if (p.everyHours) parts.push(fill(t('therapy.everyHours'), { n: p.everyHours }));
  else if (p.timesPerDay) parts.push(fill(t('therapy.timesPerDay'), { n: p.timesPerDay }));
  if (p.hoursPerDay) parts.push(fill(t('therapy.hoursPerDay'), { n: p.hoursPerDay }));
  if (p.amount && item.kind === 'medication') parts.push(fill(t('therapy.amount'), { amount: p.amount }));
  return parts.length ? parts.join(', ') : t('therapy.frequencyUnknown');
}

export function rulesText(item: TherapyItem, t: T): string {
  const timing = item.parsed.timing.map((x) => t(`timing.${x}` as StringKey));
  const clock = item.parsed.clockTimes;
  const all = [...timing, ...clock];
  return all.length ? all.join(', ') : t('therapy.rulesNone');
}

export function durationText(item: TherapyItem, t: T): string {
  const p = item.parsed;
  if (p.ongoing) return t('therapy.durationOngoing');
  if (item.endDate) return `${p.durationDays} d, ${fill(t('therapy.until'), { date: item.endDate })}`;
  if (p.untilCheckup) return t('therapy.durationUntilCheckup');
  return t('therapy.durationUnknown');
}

export function reasonText(item: TherapyItem, t: T): string {
  return fill(t(`reason.${item.plan.reason}` as StringKey), { when: rulesText(item, t) });
}

export function todayLabel(t: T, d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return fill(t('schedule.today'), { date: `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}.` });
}
