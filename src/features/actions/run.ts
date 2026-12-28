import type { SQLiteDatabase } from 'expo-sqlite';
import { deleteAllData } from '../../data/db';
import {
  addAppointment,
  deleteAppointment,
  fromIso,
  getAppointment,
  restoreAppointment,
  setReferralValidity,
  setVisitStatus,
  updateAppointment,
} from '../appointments/store';
import { calendarChanged, calendarSettings, removeAllFromCalendar, setAppointmentInCalendar } from '../calendar/sync';
import { deleteDocument, getDocument, setDocumentDate, setDocumentKind } from '../documents/store';
import type { DocKind } from '../documents/parse';
import type { MilaData } from '../nurse/answer';
import { loadConsents, setConsent, type Purpose } from '../privacy/consent';
import {
  addQuestion,
  answerQuestion,
  attachQuestion,
  deleteQuestion,
  getDocumentNote,
  listQuestions,
  restoreQuestion,
  setDocumentNote,
  setQuestionSpecialty,
} from '../questions/store';
import { deleteModel } from '../questions/whisper';
import { defaultTakenAt, findMark } from '../therapy/adherence';
import { listDoseLog, markDose, unmarkDose } from '../therapy/doses';
import {
  cancelSnooze,
  cancelTestAlarm,
  disableReminders,
  enableReminders,
  remindersEnabled,
  rescheduleReminders,
  snoozeReminder,
  testAlarm,
} from '../therapy/notify';
import {
  getTherapyItem,
  removeTherapyItem,
  restoreTherapyItem,
  setPrescribed,
  setTherapyStopped,
} from '../therapy/store';
import { formFor } from './parse';
import { actionById, type ActionId, type Lang, type Params } from './registry';

/** What the chat can do for an action that opens a screen or changes the app around it. */
export interface ActionUi {
  navigate: (to: { pathname: string; params?: Record<string, string> }) => void;
  openAttach: () => void;
  setLang: (l: Lang) => void;
  lang: Lang;
  /** Izgled i čitanje (the DisplayProvider). */
  display: {
    textStep: number;
    look: NonNullable<Params['look']>;
    readAloud: boolean;
    setTextStep: (i: number) => void;
    setLook: (l: NonNullable<Params['look']>) => void;
    setReadAloud: (on: boolean) => void;
  };
}

export interface Done {
  /** One line for the chat and the history. */
  summary: string;
  undo?: () => Promise<void>;
}

/** How long "Poništi" stays after a change, and how long a delayed one waits. */
export const UNDO_SECONDS = 60;
export const DELAY_SECONDS = 30;

function todayIso(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function dmy(iso: string): string {
  return iso.split('-').reverse().join('.');
}

// ---------- History ----------

export async function logAction(db: SQLiteDatabase, id: ActionId, p: Params, summary: string, status: string): Promise<number> {
  const r = await db.runAsync(
    'INSERT INTO action_log (action, params_json, summary, status) VALUES (?, ?, ?, ?)',
    id,
    JSON.stringify(p),
    summary,
    status,
  );
  return r.lastInsertRowId;
}

export async function setLogStatus(db: SQLiteDatabase, logId: number, status: string): Promise<void> {
  await db.runAsync(
    "UPDATE action_log SET status = ?, undone_at = CASE WHEN ? = 'undone' THEN datetime('now') ELSE undone_at END WHERE id = ?",
    status,
    status,
    logId,
  );
}

export interface LoggedAction {
  id: number;
  action: string;
  summary: string;
  status: string;
  createdAt: string;
}

export async function listActionLog(db: SQLiteDatabase, limit = 50): Promise<LoggedAction[]> {
  const rows = await db.getAllAsync<{ id: number; action: string; summary: string; status: string; created_at: string }>(
    'SELECT id, action, summary, status, created_at FROM action_log ORDER BY id DESC LIMIT ?',
    limit,
  );
  return rows.map((r) => ({ id: r.id, action: r.action, summary: r.summary, status: r.status, createdAt: r.created_at }));
}

// ---------- Executors ----------

const sr = (lang: Lang, a: string, b: string) => (lang === 'sr' ? a : b);

/** Does the action with the same store functions as the screens. Throws when it cannot. */
export async function runAction(
  db: SQLiteDatabase,
  id: ActionId,
  p: Params,
  ui: ActionUi,
  data: MilaData,
): Promise<Done> {
  const lang = ui.lang;
  const spec = actionById(id);
  if (spec.opensScreen) {
    if (id === 'document.add') ui.openAttach();
    else {
      const to = formFor(id, p);
      if (to) ui.navigate(to);
    }
    return { summary: sr(lang, 'Otvoreno.', 'Opened.') };
  }
  switch (id) {
    case 'dose.taken':
    case 'dose.skipped':
    case 'dose.undo': {
      const date = p.date ?? todayIso();
      const log = await listDoseLog(db, date);
      const before = (p.doses ?? []).map((d) => ({ d, mark: findMark(log, d.therapyId, date, d.planned) }));
      const now = new Date();
      for (const { d } of before) {
        if (id === 'dose.undo') await unmarkDose(db, d.therapyId, date, d.planned);
        else
          await markDose(
            db,
            d.therapyId,
            date,
            d.planned,
            id === 'dose.taken' ? 'taken' : 'skipped',
            id === 'dose.taken' ? (p.time ?? defaultTakenAt(date, d.planned, now)) : null,
          );
      }
      await rescheduleReminders(db, lang);
      const names = before.map((b) => b.d.name).join(', ');
      return {
        summary:
          id === 'dose.taken'
            ? sr(lang, `Upisano: popijeno – ${names}, ${dmy(date)}.`, `Written down: taken – ${names}, ${dmy(date)}.`)
            : id === 'dose.skipped'
              ? sr(lang, `Upisano: nije popijeno – ${names}, ${dmy(date)}.`, `Written down: not taken – ${names}, ${dmy(date)}.`)
              : sr(lang, `Poništena oznaka – ${names}, ${dmy(date)}.`, `Mark cleared – ${names}, ${dmy(date)}.`),
        undo: async () => {
          for (const { d, mark } of before) {
            if (mark) await markDose(db, d.therapyId, date, d.planned, mark.status, mark.takenAt);
            else await unmarkDose(db, d.therapyId, date, d.planned);
          }
          await rescheduleReminders(db, lang);
        },
      };
    }
    case 'reminder.snooze': {
      const doses = p.doses ?? [];
      const time = doses[0]?.planned || '00:00';
      const d = { kind: 'therapy' as const, date: todayIso(), time, itemIds: doses.map((x) => x.therapyId) };
      await snoozeReminder(d, p.minutes ?? 10, sr(lang, `Podsetnik za ${time}`, `Reminder for ${time}`), doses.map((x) => x.name).join('; '));
      return {
        summary: sr(lang, `Podsetiću Vas za ${p.minutes} minuta.`, `I will remind you in ${p.minutes} minutes.`),
        undo: () => cancelSnooze(d),
      };
    }
    case 'reminders.on': {
      const was = await remindersEnabled(db);
      const r = await enableReminders(db, lang);
      if (r === 'no_notifications') throw new Error(sr(lang, 'Obaveštenja nisu dozvoljena.', 'Notifications are not allowed.'));
      return {
        summary: sr(lang, 'Podsetnici su uključeni.', 'Reminders are on.'),
        undo: async () => {
          if (!was) await disableReminders(db);
        },
      };
    }
    case 'reminders.off': {
      const was = await remindersEnabled(db);
      await disableReminders(db);
      return {
        summary: sr(lang, 'Podsetnici su isključeni.', 'Reminders are off.'),
        undo: async () => {
          if (was) await enableReminders(db, lang);
        },
      };
    }
    case 'alarm.test': {
      await testAlarm(lang);
      return { summary: sr(lang, 'Probni alarm stiže za jedan minut.', 'The test alarm comes in one minute.'), undo: cancelTestAlarm };
    }
    case 'visit.mark': {
      const a = await getAppointment(db, p.appointmentId!);
      const prior = a?.visitStatus ?? null;
      await setVisitStatus(db, p.appointmentId!, p.status!);
      calendarChanged(db, lang);
      return {
        summary: sr(lang, `Upisano za ${p.appointmentName}.`, `Written down for ${p.appointmentName}.`),
        undo: async () => {
          await setVisitStatus(db, p.appointmentId!, prior);
          calendarChanged(db, lang);
        },
      };
    }
    case 'appointment.add': {
      const newId = await addAppointment(
        db,
        {
          date: dmy(p.date!),
          time: p.time ?? null,
          specialty: p.specialty ?? null,
          doctor: p.doctor ?? null,
          institution: p.institution ?? null,
          approx: !!p.approx,
        },
        'chat',
      );
      calendarChanged(db, lang);
      return {
        summary: sr(lang, `Pregled je upisan, ${dmy(p.date!)}.`, `The appointment is added, ${dmy(p.date!)}.`),
        undo: async () => {
          await deleteAppointment(db, newId);
          calendarChanged(db, lang);
        },
      };
    }
    case 'appointment.move': {
      const a = await getAppointment(db, p.appointmentId!);
      if (!a) throw new Error('not found');
      const base = {
        specialty: a.specialty,
        doctor: a.doctor,
        institution: a.institution,
        address: a.address,
        note: a.note,
        approx: false,
      };
      await updateAppointment(db, a.id, { ...base, date: dmy(p.date!), time: p.time ?? a.time });
      calendarChanged(db, lang);
      return {
        summary: sr(lang, `Pregled je pomeren na ${dmy(p.date!)}${p.time ? ` u ${p.time}` : ''}.`, `Moved to ${dmy(p.date!)}${p.time ? ` at ${p.time}` : ''}.`),
        undo: async () => {
          await updateAppointment(db, a.id, { ...base, approx: a.approx, date: fromIso(a.date), time: a.time });
          calendarChanged(db, lang);
        },
      };
    }
    case 'appointment.delete': {
      await deleteAppointment(db, p.appointmentId!);
      calendarChanged(db, lang);
      return {
        summary: sr(lang, `Obrisan: ${p.appointmentName}.`, `Deleted: ${p.appointmentName}.`),
        undo: async () => {
          await restoreAppointment(db, p.appointmentId!);
          calendarChanged(db, lang);
        },
      };
    }
    case 'calendar.addOne': {
      const s = await calendarSettings(db);
      if (!s.on) {
        ui.navigate({ pathname: '/calendar', params: { add: String(p.appointmentId) } });
        return { summary: sr(lang, 'Prvo izaberite kalendar; otvorila sam podešavanje.', 'First pick a calendar; I opened the settings.') };
      }
      await setAppointmentInCalendar(db, p.appointmentId!, true, lang);
      return {
        summary: sr(lang, `Upisano u kalendar: ${p.appointmentName}.`, `Added to the calendar: ${p.appointmentName}.`),
        undo: () => setAppointmentInCalendar(db, p.appointmentId!, false, lang),
      };
    }
    case 'calendar.removeAll': {
      const n = await removeAllFromCalendar(db, lang);
      return { summary: sr(lang, `Uklonjeno iz kalendara: ${n}. Upisivanje je isključeno.`, `Removed from the calendar: ${n}. Writing is off.`) };
    }
    case 'med.prescribed': {
      const item = await getTherapyItem(db, p.medId!);
      const prior = item?.prescribedOn ?? null;
      await setPrescribed(db, p.medId!, p.prescribed ? dmy(todayIso()) : null);
      return {
        summary: p.prescribed
          ? sr(lang, `Upisano: ${p.medName} je propisan.`, `Written down: ${p.medName} is prescribed.`)
          : sr(lang, `Upisano: ${p.medName} još nije propisan.`, `Written down: ${p.medName} is not prescribed yet.`),
        undo: () => setPrescribed(db, p.medId!, prior),
      };
    }
    case 'med.stop': {
      await setTherapyStopped(db, p.medId!, true, p.date ?? todayIso());
      return {
        summary: sr(lang, `${p.medName} je sada u ranijoj terapiji.`, `${p.medName} is now in earlier therapy.`),
        undo: () => setTherapyStopped(db, p.medId!, false),
      };
    }
    case 'med.remove': {
      await removeTherapyItem(db, p.medId!, p.reason!);
      return {
        summary: sr(lang, `${p.medName} je uklonjen sa spiska.`, `${p.medName} is removed from the list.`),
        undo: () => restoreTherapyItem(db, p.medId!),
      };
    }
    case 'med.restore': {
      const item = await getTherapyItem(db, p.medId!);
      await setTherapyStopped(db, p.medId!, false);
      return {
        summary: sr(lang, `${p.medName} je vraćen u trenutnu terapiju.`, `${p.medName} is back in the current therapy.`),
        undo: async () => {
          if (item?.stopped) await setTherapyStopped(db, p.medId!, true, item.stoppedOn ?? undefined);
        },
      };
    }
    case 'question.add': {
      const qid = await addQuestion(db, p.text!, { topic: 'other', specialty: p.specialty ?? null });
      return { summary: sr(lang, 'Pitanje je zapisano.', 'The question is written down.'), undo: () => deleteQuestion(db, qid) };
    }
    case 'question.answer': {
      await answerQuestion(db, p.questionId!, p.text!);
      return { summary: sr(lang, 'Odgovor je upisan.', 'The answer is written down.'), undo: () => answerQuestion(db, p.questionId!, null) };
    }
    case 'question.reopen': {
      const q = (await listQuestions(db)).find((x) => x.id === p.questionId);
      await answerQuestion(db, p.questionId!, null);
      return {
        summary: sr(lang, 'Pitanje je ponovo otvoreno.', 'The question is open again.'),
        undo: async () => {
          if (q?.answered) await answerQuestion(db, p.questionId!, q.answer ?? '');
        },
      };
    }
    case 'question.delete': {
      await deleteQuestion(db, p.questionId!);
      return { summary: sr(lang, 'Pitanje je obrisano.', 'The question is deleted.'), undo: () => restoreQuestion(db, p.questionId!) };
    }
    case 'question.move': {
      const q = (await listQuestions(db)).find((x) => x.id === p.questionId);
      if (p.specialty) await setQuestionSpecialty(db, p.questionId!, p.specialty);
      if (p.appointmentId) await attachQuestion(db, p.questionId!, p.appointmentId);
      return {
        summary: sr(lang, 'Pitanje je premešteno.', 'The question is moved.'),
        undo: async () => {
          if (p.specialty) await setQuestionSpecialty(db, p.questionId!, q?.specialty ?? null);
          if (p.appointmentId) await attachQuestion(db, p.questionId!, q?.appointmentId ?? null);
        },
      };
    }
    case 'document.kind': {
      const doc = await getDocument(db, p.documentId!);
      const prior = (doc?.parsed.kind ?? null) as DocKind | null;
      await setDocumentKind(db, p.documentId!, p.kind as DocKind);
      return {
        summary: sr(lang, `Vrsta dokumenta je sada: ${p.kindName}.`, `The document type is now: ${p.kindName}.`),
        undo: () => setDocumentKind(db, p.documentId!, prior),
      };
    }
    case 'document.date': {
      const doc = await getDocument(db, p.documentId!);
      const prior = doc?.dateFrom === 'user' ? (doc.parsed.date ?? null) : null;
      const dmy = p.date!.split('-').reverse().join('.');
      await setDocumentDate(db, p.documentId!, dmy);
      return {
        summary: sr(lang, `Datum dokumenta je sada ${dmy}.`, `The document's date is now ${dmy}.`),
        undo: () => setDocumentDate(db, p.documentId!, prior),
      };
    }
    case 'document.note': {
      const prior = await getDocumentNote(db, p.documentId!);
      await setDocumentNote(db, p.documentId!, p.text!);
      return { summary: sr(lang, 'Zapisano uz dokument.', 'Written on the document.'), undo: () => setDocumentNote(db, p.documentId!, prior) };
    }
    case 'document.delete': {
      const doc = await getDocument(db, p.documentId!);
      if (doc) await deleteDocument(db, doc);
      return { summary: sr(lang, `Dokument je obrisan: ${p.documentName}.`, `The document is deleted: ${p.documentName}.`) };
    }
    case 'referral.validity': {
      const prior = data.referrals.find((r) => r.documentId === p.documentId)?.validUntil ?? null;
      await setReferralValidity(db, p.documentId!, dmy(p.date!));
      return {
        summary: sr(lang, `Uput važi do ${dmy(p.date!)}.`, `The referral is valid until ${dmy(p.date!)}.`),
        undo: () => setReferralValidity(db, p.documentId!, prior),
      };
    }
    case 'privacy.consent': {
      const before = (await loadConsents(db))[p.purpose as Purpose];
      await setConsent(db, p.purpose as Purpose, !!p.on);
      if (p.purpose === 'calendar_sync' && !p.on) await removeAllFromCalendar(db, lang);
      return {
        summary: p.on ? sr(lang, `Saglasnost je data: ${p.purposeName}.`, `Consent given: ${p.purposeName}.`) : sr(lang, `Saglasnost je povučena: ${p.purposeName}.`, `Consent withdrawn: ${p.purposeName}.`),
        undo: p.purpose === 'calendar_sync' ? undefined : () => setConsent(db, p.purpose as Purpose, before),
      };
    }
    case 'privacy.deleteModel': {
      await deleteModel();
      return { summary: sr(lang, 'Model za glas je obrisan.', 'The speech model is deleted.') };
    }
    case 'privacy.deleteAll': {
      await deleteAllData(db);
      return { summary: sr(lang, 'Svi podaci su obrisani.', 'All data is deleted.') };
    }
    case 'language.set': {
      const prev = ui.lang;
      ui.setLang(p.lang!);
      return { summary: p.lang === 'en' ? 'The app is now in English.' : 'Aplikacija je sada na srpskom.', undo: async () => ui.setLang(prev) };
    }
    case 'display.textSize': {
      const d = ui.display;
      const prev = d.textStep;
      const next = Math.max(0, Math.min(3, p.textStep ?? prev + (p.textDelta ?? 1)));
      const names = sr(lang, 'normalna|veća|velika|najveća', 'normal|larger|large|largest').split('|');
      if (next === prev)
        return { summary: next === 3 ? sr(lang, 'Slova su već najveća. Još veća mogu u podešavanjima telefona.', 'The text is already the largest. Bigger is in the phone’s settings.') : sr(lang, `Slova su već: ${names[next]}.`, `The text is already ${names[next]}.`) };
      d.setTextStep(next);
      return { summary: sr(lang, `Slova su sada: ${names[next]}.`, `The text is now ${names[next]}.`), undo: async () => d.setTextStep(prev) };
    }
    case 'display.look': {
      const d = ui.display;
      const prev = d.look;
      d.setLook(p.look!);
      const names = sr(lang, 'standardni|jak kontrast|tamni|kao na telefonu', 'standard|high contrast|dark|same as the phone').split('|');
      const name = names[['standard', 'contrast', 'dark', 'system'].indexOf(p.look!)];
      return { summary: sr(lang, `Izgled je sada: ${name}.`, `The look is now: ${name}.`), undo: async () => d.setLook(prev) };
    }
    case 'display.readAloud': {
      const d = ui.display;
      const prev = d.readAloud;
      d.setReadAloud(p.on !== false);
      return {
        summary: p.on === false
          ? sr(lang, 'Više ne čitam odgovore naglas. Dugme Čitaj naglas je i dalje ispod svakog odgovora.', 'I no longer read replies aloud. The Read aloud button is still under each reply.')
          : sr(lang, 'Od sada čitam svoje odgovore naglas. Brzinu birate u Podešavanjima › Izgled i čitanje.', 'From now on I read my replies aloud. Choose the speed in Settings › Display and reading.'),
        undo: async () => d.setReadAloud(prev),
      };
    }
    default:
      throw new Error(`No executor for ${id}`);
  }
}
