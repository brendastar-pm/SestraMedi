import * as Calendar from 'expo-calendar/legacy';
import type { SQLiteDatabase } from 'expo-sqlite';
import { Platform } from 'react-native';
import { getSetting, setSetting } from '../../data/db';
import { loadConsents, setConsent } from '../privacy/consent';
import { defaultCalendar, eventFor, eventKey, logSummary, type CalendarAppointment, type CalendarChoice, type CalendarEvent } from './mapping';

/**
 * Appointments in the phone's calendar (Google Calendar syncs it everywhere by itself). Off until
 * the user turns it on (consent "calendar_sync"). Only the appointments: title, doctor, place and
 * time. Every event made, changed or removed is written to the disclosure log.
 */
const CAL_ID = 'calendar.id';
const CAL_ACCOUNT = 'calendar.account';
const CAL_AUTO = 'calendar.auto';
const CAL_REMIND = 'calendar.reminders';

export interface CalendarSettings {
  on: boolean;
  calendarId: string | null;
  account: string | null;
  /** All appointments, or only those the user adds one by one. */
  auto: boolean;
  reminders: boolean;
}

export async function calendarSettings(db: SQLiteDatabase): Promise<CalendarSettings> {
  const [consents, id, account, auto, remind] = await Promise.all([
    loadConsents(db),
    getSetting(db, CAL_ID),
    getSetting(db, CAL_ACCOUNT),
    getSetting(db, CAL_AUTO),
    getSetting(db, CAL_REMIND),
  ]);
  return {
    on: consents.calendar_sync && !!id,
    calendarId: id,
    account,
    auto: auto !== '0',
    reminders: remind === '1',
  };
}

export async function setCalendarOption(db: SQLiteDatabase, key: 'auto' | 'reminders', value: boolean): Promise<void> {
  await setSetting(db, key === 'auto' ? CAL_AUTO : CAL_REMIND, value ? '1' : '0');
}

/** Asks for the calendar permission (only here, when the user turns it on). */
export async function calendarPermission(ask: boolean): Promise<boolean> {
  const p = ask ? await Calendar.requestCalendarPermissionsAsync() : await Calendar.getCalendarPermissionsAsync();
  return p.granted;
}

/** The calendars on the phone the app may write to, with their accounts. */
export async function listCalendars(): Promise<CalendarChoice[]> {
  const all = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
  return all.map((c) => ({
    id: c.id,
    title: c.title,
    account: c.source?.name ?? c.ownerAccount ?? '',
    isPrimary: !!c.isPrimary,
    isGoogle: c.source?.type === 'com.google',
    writable: c.allowsModifications,
  }));
}

export { defaultCalendar };

/** Turns it on with the chosen calendar: the consent, then the first sync. */
export async function chooseCalendar(db: SQLiteDatabase, c: CalendarChoice, lang: 'sr' | 'en'): Promise<number> {
  await setSetting(db, CAL_ID, c.id);
  await setSetting(db, CAL_ACCOUNT, c.account || c.title);
  await setConsent(db, 'calendar_sync', true);
  return syncCalendar(db, lang);
}

/** "Dodaj u Google kalendar" on one appointment (when not all go there). */
export async function setAppointmentInCalendar(db: SQLiteDatabase, id: number, wanted: boolean, lang: 'sr' | 'en') {
  await db.runAsync('UPDATE appointments SET calendar_wanted = ? WHERE id = ?', wanted ? 1 : 0, id);
  await syncCalendar(db, lang);
}

export async function appointmentCalendarState(
  db: SQLiteDatabase,
  id: number,
): Promise<{ wanted: boolean; inCalendar: boolean }> {
  const r = await db.getFirstAsync<{ calendar_wanted: number; calendar_event_id: string | null }>(
    'SELECT calendar_wanted, calendar_event_id FROM appointments WHERE id = ?',
    id,
  );
  return { wanted: r?.calendar_wanted === 1, inCalendar: !!r?.calendar_event_id };
}

async function log(db: SQLiteDatabase, account: string | null, summary: string, lang: 'sr' | 'en') {
  const recipient = `${lang === 'sr' ? 'Kalendar na telefonu' : 'Phone calendar'}${account ? `: ${account}` : ''}`;
  await db.runAsync(
    "INSERT INTO disclosure_log (recipient, purpose, summary) VALUES (?, 'calendar_sync', ?)",
    recipient,
    summary,
  );
}

/** Android keeps an all-day event in UTC, from midnight to midnight. */
function details(e: CalendarEvent) {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (e.allDay && Platform.OS === 'android') {
    const s = e.startDate;
    return {
      ...e,
      startDate: new Date(Date.UTC(s.getFullYear(), s.getMonth(), s.getDate())),
      endDate: new Date(Date.UTC(s.getFullYear(), s.getMonth(), s.getDate() + 1)),
      timeZone: 'UTC',
    };
  }
  return { ...e, timeZone: tz };
}

interface Row {
  id: number;
  date: string;
  time: string | null;
  specialty: string | null;
  doctor: string | null;
  institution: string | null;
  address: string | null;
  approx: number;
  visit_status: CalendarAppointment['visitStatus'];
  deleted: number;
  calendar_wanted: number;
  calendar_event_id: string | null;
  calendar_key: string | null;
}

function todayIso(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

let running: Promise<number> = Promise.resolve(0);

/**
 * Makes the calendar match the appointments: adds the new ones, changes the changed ones and
 * removes the deleted, cancelled or no longer wanted. Returns how many events changed.
 * One at a time: several screens may ask together.
 */
export function syncCalendar(db: SQLiteDatabase, lang: 'sr' | 'en'): Promise<number> {
  running = running
    .catch(() => 0)
    .then(() => doSync(db, lang))
    .catch((e) => {
      console.warn('Calendar sync failed', e);
      return 0;
    });
  return running;
}

async function doSync(db: SQLiteDatabase, lang: 'sr' | 'en'): Promise<number> {
  const s = await calendarSettings(db);
  if (!s.on || !s.calendarId) return 0;
  if (!(await calendarPermission(false))) return 0;
  const rows = await db.getAllAsync<Row>(
    `SELECT id, date, time, specialty, doctor, institution, address, approx, visit_status, deleted,
            calendar_wanted, calendar_event_id, calendar_key FROM appointments`,
  );
  const today = todayIso();
  let changed = 0;
  for (const r of rows) {
    const a: CalendarAppointment = {
      id: r.id,
      date: r.date,
      time: r.time,
      specialty: r.specialty,
      doctor: r.doctor,
      institution: r.institution,
      address: r.address,
      approx: r.approx === 1,
      visitStatus: r.visit_status,
    };
    const wanted = r.deleted === 0 && (s.auto || r.calendar_wanted === 1);
    const event = wanted ? eventFor(a, lang, s.reminders) : null;
    const key = eventKey(event);
    if (event && !r.calendar_event_id) {
      // A past appointment is not added afterwards.
      if (r.date < today) continue;
      const id = await Calendar.createEventAsync(s.calendarId, details(event));
      await db.runAsync('UPDATE appointments SET calendar_event_id = ?, calendar_key = ? WHERE id = ?', id, key, r.id);
      await log(db, s.account, logSummary('add', event.title, event.startDate, lang), lang);
      changed++;
    } else if (event && r.calendar_event_id && key !== r.calendar_key) {
      let id = r.calendar_event_id;
      try {
        await Calendar.updateEventAsync(id, details(event));
      } catch {
        // Removed in the calendar by hand: made again.
        id = await Calendar.createEventAsync(s.calendarId, details(event));
      }
      await db.runAsync('UPDATE appointments SET calendar_event_id = ?, calendar_key = ? WHERE id = ?', id, key, r.id);
      await log(db, s.account, logSummary('update', event.title, event.startDate, lang), lang);
      changed++;
    } else if (!event && r.calendar_event_id) {
      await Calendar.deleteEventAsync(r.calendar_event_id).catch(() => {});
      await db.runAsync('UPDATE appointments SET calendar_event_id = NULL, calendar_key = NULL WHERE id = ?', r.id);
      const title = eventFor({ ...a, approx: false, visitStatus: null }, lang, false)?.title ?? '';
      await log(db, s.account, logSummary('remove', title, null, lang), lang);
      changed++;
    }
  }
  return changed;
}

/** "Ukloni sve iz kalendara": every event the app made goes, and the consent is withdrawn. */
export async function removeAllFromCalendar(db: SQLiteDatabase, lang: 'sr' | 'en'): Promise<number> {
  await running.catch(() => 0);
  const s = await calendarSettings(db);
  const rows = await db.getAllAsync<{ id: number; calendar_event_id: string }>(
    'SELECT id, calendar_event_id FROM appointments WHERE calendar_event_id IS NOT NULL',
  );
  const allowed = await calendarPermission(false).catch(() => false);
  for (const r of rows) {
    if (allowed) await Calendar.deleteEventAsync(r.calendar_event_id).catch(() => {});
  }
  await db.runAsync('UPDATE appointments SET calendar_event_id = NULL, calendar_key = NULL, calendar_wanted = 0');
  if (rows.length)
    await log(
      db,
      s.account,
      lang === 'sr' ? `Uklonjeno iz kalendara: ${rows.length}` : `Removed from the calendar: ${rows.length}`,
      lang,
    );
  await setConsent(db, 'calendar_sync', false);
  await setSetting(db, CAL_ID, '');
  return rows.length;
}

/** After any change to appointments: never blocks or fails the screen. */
export function calendarChanged(db: SQLiteDatabase, lang: 'sr' | 'en'): void {
  syncCalendar(db, lang).catch(() => {});
}
