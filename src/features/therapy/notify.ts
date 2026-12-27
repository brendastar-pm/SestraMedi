import * as Notifications from 'expo-notifications';
import {
  AndroidImportance,
  AndroidNotificationVisibility,
} from 'expo-notifications/build/NotificationChannelManager.types';
import { Platform } from 'react-native';
import type { SQLiteDatabase } from 'expo-sqlite';
import { getSetting, setSetting } from '../../data/db';
import { planReminders } from './reminders';
import { listTherapy } from './store';
import { hhmmOf, isoOf } from './adherence';
import { listDoseLog, markDose } from './doses';

/**
 * Therapy reminders as local notifications, scheduled with Android's alarm clock API so they are
 * not delayed to save battery: 10 minutes before the dose and at its time (the second one only if
 * the dose was not marked yet). Each has "Popila sam" and "Odloži 10 min". Everything stays on the
 * phone: no push server is used. After a reboot expo-notifications schedules them again
 * (RECEIVE_BOOT_COMPLETED), and the app rebuilds them on every start.
 */
// Android keeps a channel's sound once created: a new id when its settings change.
export const CHANNEL_ID = 'therapy-v2';
const ENABLED_KEY = 'reminders.enabled';

export async function remindersEnabled(db: SQLiteDatabase): Promise<boolean> {
  return (await getSetting(db, ENABLED_KEY)) === '1';
}

async function ensureChannel(lang: 'sr' | 'en'): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.deleteNotificationChannelAsync('therapy').catch(() => {});
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: lang === 'sr' ? 'Terapija' : 'Therapy',
    description:
      lang === 'sr' ? 'Podsetnik 10 minuta pre i u vreme terapije' : 'Reminder 10 minutes before and at the time of therapy',
    importance: AndroidImportance.MAX,
    vibrationPattern: [0, 400, 200, 400],
    lockscreenVisibility: AndroidNotificationVisibility.PRIVATE,
    bypassDnd: false,
    enableVibrate: true,
  });
  await Notifications.setNotificationCategoryAsync(CATEGORY, [
    { identifier: 'taken', buttonTitle: lang === 'sr' ? 'Popila sam' : 'Taken', options: { opensAppToForeground: true } },
    {
      identifier: 'snooze',
      buttonTitle: lang === 'sr' ? `Odloži ${SNOOZE_MINUTES} min` : `Snooze ${SNOOZE_MINUTES} min`,
      options: { opensAppToForeground: true },
    },
  ]);
}

export const CATEGORY = 'dose';
export const SNOOZE_MINUTES = 10;

/** What a therapy notification carries: the dose time and its medicines. */
export interface DoseData {
  kind: 'therapy' | 'therapy-snooze' | 'test';
  date: string;
  time: string;
  itemIds: number[];
  phase?: 'before' | 'due';
}

export type EnableResult = 'on' | 'no_notifications' | 'not_exact';

/** Asks for the permissions only when the user turns reminders on. */
export async function enableReminders(db: SQLiteDatabase, lang: 'sr' | 'en'): Promise<EnableResult> {
  const perm = await Notifications.requestPermissionsAsync();
  if (!perm.granted) return 'no_notifications';
  await setSetting(db, ENABLED_KEY, '1');
  await ensureChannel(lang);
  let exact = (await Notifications.getExactAlarmPermissionsAsync()).granted;
  if (!exact) exact = (await Notifications.requestExactAlarmPermissionsAsync()).granted;
  await rescheduleReminders(db, lang);
  return exact ? 'on' : 'not_exact';
}

export async function disableReminders(db: SQLiteDatabase): Promise<void> {
  await setSetting(db, ENABLED_KEY, '0');
  await cancelTherapyReminders(true);
}

async function cancelTherapyReminders(includeSnoozed = false): Promise<void> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  for (const n of scheduled) {
    const kind = n.content.data?.kind;
    if (kind === 'therapy' || (includeSnoozed && kind === 'therapy-snooze'))
      await Notifications.cancelScheduledNotificationAsync(n.identifier);
  }
}

let running: Promise<number> | null = null;

/**
 * Replaces all therapy reminders with the ones for the next 7 days, from the current therapy.
 * Called on app start, when the app comes back, and when the schedule or therapy is opened.
 * Returns how many were scheduled.
 */
export function rescheduleReminders(db: SQLiteDatabase, lang: 'sr' | 'en'): Promise<number> {
  // One at a time: two screens may ask together.
  running = (running ?? Promise.resolve(0))
    .then(() => doReschedule(db, lang))
    .catch((e) => {
      console.warn('Scheduling reminders failed', e);
      return 0;
    });
  return running;
}

async function doReschedule(db: SQLiteDatabase, lang: 'sr' | 'en'): Promise<number> {
  await cancelTherapyReminders();
  if (!(await remindersEnabled(db))) return 0;
  await ensureChannel(lang);
  const items = await listTherapy(db);
  const now = new Date();
  const log = await listDoseLog(db, isoOf(now), isoOf(new Date(now.getTime() + 8 * 86400000)));
  const reminders = planReminders(
    items.map((i) => ({ ...i, note: undefined })),
    now,
    undefined,
    undefined,
    {
      atTime: true,
      marked: (id, date, time) => log.some((l) => l.therapyId === id && l.date === date && l.planned === time),
    },
  );
  for (const r of reminders) {
    const text = lang === 'sr' ? r.sr : r.en;
    const data: DoseData = { kind: 'therapy', date: r.date, time: r.time, itemIds: r.itemIds, phase: r.phase };
    await Notifications.scheduleNotificationAsync({
      identifier: `therapy-${r.key}`,
      content: {
        title: `💊 ${text.title}`,
        body: text.body,
        sound: 'default',
        priority: Notifications.AndroidNotificationPriority.MAX,
        categoryIdentifier: CATEGORY,
        data: { ...data },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: r.at,
        channelId: CHANNEL_ID,
        delivery: 'alarmClock',
      },
    });
  }
  return reminders.length;
}

/** Next reminders, to show on the schedule page. */
export async function nextReminder(): Promise<Date | null> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const times = scheduled
    .filter((n) => n.content.data?.kind === 'therapy')
    .map((n) => {
      const tr = n.trigger as { value?: number; date?: number } | null;
      return tr?.value ?? tr?.date ?? null;
    })
    .filter((v): v is number => typeof v === 'number')
    .sort((a, b) => a - b);
  return times.length ? new Date(times[0]) : null;
}

/** "Popila sam" from a notification or the chat: every medicine of that time, taken now. */
export async function markTakenFromReminder(db: SQLiteDatabase, d: DoseData, lang: 'sr' | 'en'): Promise<void> {
  const at = hhmmOf(new Date());
  for (const id of d.itemIds) await markDose(db, id, d.date, d.time, 'taken', at);
  await rescheduleReminders(db, lang);
}

/** "Odloži" / "Kasnije": the same reminder again in `minutes`. */
export async function snoozeReminder(d: DoseData, minutes: number, title: string, body: string): Promise<void> {
  await Notifications.scheduleNotificationAsync({
    identifier: `therapy-snooze-${d.date}-${d.time}`,
    content: {
      title: `💊 ${title}`,
      body,
      sound: 'default',
      priority: Notifications.AndroidNotificationPriority.MAX,
      categoryIdentifier: CATEGORY,
      data: { ...d, kind: 'therapy-snooze' },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: new Date(Date.now() + minutes * 60000),
      channelId: CHANNEL_ID,
      delivery: 'alarmClock',
    },
  });
}

/** "Proveri alarme": a test alarm in one minute, the same way as the real ones. */
export async function testAlarm(lang: 'sr' | 'en'): Promise<'ok' | 'no_notifications'> {
  const perm = await Notifications.requestPermissionsAsync();
  if (!perm.granted) return 'no_notifications';
  await ensureChannel(lang);
  await Notifications.scheduleNotificationAsync({
    identifier: 'therapy-test',
    content: {
      title: lang === 'sr' ? '💊 Probni alarm' : '💊 Test alarm',
      body: lang === 'sr' ? 'Ovako će izgledati podsetnik za lek.' : 'This is how a medicine reminder will look.',
      sound: 'default',
      priority: Notifications.AndroidNotificationPriority.MAX,
      // The same buttons as a real reminder, so it looks the same; they write nothing for a test.
      categoryIdentifier: CATEGORY,
      data: { kind: 'test' },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: new Date(Date.now() + 60000),
      channelId: CHANNEL_ID,
      delivery: 'alarmClock',
    },
  });
  return 'ok';
}

/** Whether notifications and exact alarms are allowed, for the "Proveri alarme" screen. */
export async function alarmStatus(): Promise<{ notifications: boolean; exact: boolean }> {
  const n = await Notifications.getPermissionsAsync();
  const e = await Notifications.getExactAlarmPermissionsAsync().catch(() => ({ granted: true }));
  return { notifications: n.granted, exact: e.granted };
}

/** Undo of snoozeReminder. */
export async function cancelSnooze(d: Pick<DoseData, 'date' | 'time'>): Promise<void> {
  await Notifications.cancelScheduledNotificationAsync(`therapy-snooze-${d.date}-${d.time}`).catch(() => {});
}

export async function cancelTestAlarm(): Promise<void> {
  await Notifications.cancelScheduledNotificationAsync('therapy-test').catch(() => {});
}
