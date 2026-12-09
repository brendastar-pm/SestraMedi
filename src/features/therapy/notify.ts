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

/**
 * Therapy reminders as local notifications, scheduled with Android's alarm clock API so they are
 * not delayed to save battery. Everything stays on the phone: no push server is used.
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
    description: lang === 'sr' ? 'Podsetnik 10 minuta pre terapije' : 'Reminder 10 minutes before therapy',
    importance: AndroidImportance.MAX,
    vibrationPattern: [0, 400, 200, 400],
    lockscreenVisibility: AndroidNotificationVisibility.PRIVATE,
    bypassDnd: false,
  });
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
  await cancelTherapyReminders();
}

async function cancelTherapyReminders(): Promise<void> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  for (const n of scheduled)
    if (n.content.data?.kind === 'therapy') await Notifications.cancelScheduledNotificationAsync(n.identifier);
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
  const reminders = planReminders(
    items.map((i) => ({ ...i, note: undefined })),
    new Date(),
  );
  for (const r of reminders) {
    const text = lang === 'sr' ? r.sr : r.en;
    await Notifications.scheduleNotificationAsync({
      identifier: `therapy-${r.key}`,
      content: {
        title: `💊 ${text.title}`,
        body: text.body,
        sound: 'default',
        priority: Notifications.AndroidNotificationPriority.MAX,
        data: { kind: 'therapy', date: r.date, time: r.time },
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
