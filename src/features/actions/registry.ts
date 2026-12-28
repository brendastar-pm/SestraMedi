/**
 * Everything the user can change in the app, as actions Mila can do on request. Each action has
 * what it needs (params), the sentence Mila asks before doing it, and how dangerous it is:
 *  - normal: one confirmation;
 *  - destructive: a second confirmation, and it can still be undone for a while;
 *  - privacy: something leaves the app (calendar) or a consent changes; a second confirmation.
 * The executors (run.ts) call the same store functions as the screens. tests/actions.test.ts fails
 * when a screen uses a store change that no action covers.
 *
 * Pure module: no React/Expo imports.
 */

export type Lang = 'sr' | 'en';

export type Page =
  | 'today'
  | 'therapy'
  | 'appointments'
  | 'questions'
  | 'documents'
  | 'settings'
  | 'privacy';

export type Danger = 'normal' | 'destructive' | 'privacy';

export type ActionId =
  | 'dose.taken'
  | 'dose.skipped'
  | 'dose.undo'
  | 'reminder.snooze'
  | 'reminders.on'
  | 'reminders.off'
  | 'alarm.test'
  | 'visit.mark'
  | 'appointment.add'
  | 'appointment.move'
  | 'appointment.delete'
  | 'calendar.addOne'
  | 'calendar.removeAll'
  | 'calendar.settings'
  | 'med.prescribed'
  | 'med.stop'
  | 'med.remove'
  | 'med.restore'
  | 'med.edit'
  | 'therapy.fromDocument'
  | 'med.time'
  | 'question.add'
  | 'question.answer'
  | 'question.reopen'
  | 'question.delete'
  | 'question.move'
  | 'question.record'
  | 'document.add'
  | 'document.kind'
  | 'document.date'
  | 'document.note'
  | 'document.delete'
  | 'referral.add'
  | 'referral.validity'
  | 'privacy.consent'
  | 'privacy.deleteModel'
  | 'privacy.deleteAll'
  | 'language.set'
  | 'display.textSize'
  | 'display.look'
  | 'display.readAloud'
  | 'open.page';

/** One dose: a medicine and its planned time ('' for "some time that day"). */
export interface DoseRef {
  therapyId: number;
  planned: string;
  name: string;
}

/** What an action is done with. Not every action uses every field. */
export interface Params {
  /** YYYY-MM-DD */
  date?: string;
  /** HH:MM */
  time?: string;
  doses?: DoseRef[];
  medId?: number;
  medName?: string;
  appointmentId?: number;
  appointmentName?: string;
  specialty?: string;
  /** "kardiolog" / "cardiologist", and after "za": "kardiologa". */
  specialtyName?: string;
  specialtyFor?: string;
  doctor?: string;
  questionId?: number;
  questionText?: string;
  text?: string;
  documentId?: number;
  documentName?: string;
  kind?: string;
  kindName?: string;
  status?: 'attended' | 'missed' | 'cancelled';
  reason?: 'wrong' | 'duplicate' | 'other';
  /** For "Lekar opšte prakse je propisao" (true) or "još nije" (false). */
  prescribed?: boolean;
  purpose?: string;
  purposeName?: string;
  on?: boolean;
  lang?: Lang;
  page?: string;
  minutes?: number;
  institution?: string;
  approx?: boolean;
  /** Veličina slova: a step 0–3, or one step up (+1) or down (-1). */
  textStep?: number;
  textDelta?: 1 | -1;
  look?: 'standard' | 'contrast' | 'dark' | 'system';
}

export type ParamName = keyof Params;

export interface ActionSpec {
  id: ActionId;
  page: Page;
  danger: Danger;
  /** Cannot be taken back once done: it waits a while with "Poništi" before it happens. */
  delayed?: boolean;
  /** Only opens a screen (to record, pick a file or fill a long form): no confirmation needed. */
  opensScreen?: boolean;
  /** Fields without which it cannot be done; missing → one question or the prefilled form. */
  needs: ParamName[];
  /** The store functions this action calls (checked by the coverage test). */
  covers: string[];
  title: Record<Lang, string>;
  /** What to say, for the help list. */
  example: Record<Lang, string>;
}

const A = (s: ActionSpec) => s;

export const ACTIONS: ActionSpec[] = [
  // ---------- Danas / lekovi ----------
  A({
    id: 'dose.taken',
    page: 'today',
    danger: 'normal',
    needs: ['doses'],
    covers: ['markDose', 'markTakenFromReminder'],
    title: { sr: 'Upiši popijen lek', en: 'Mark a medicine taken' },
    example: { sr: '„Popila sam Concor u 8:10“, „Popila sam jutarnje lekove“', en: '“I took Concor at 8:10”, “I took my morning medicines”' },
  }),
  A({
    id: 'dose.skipped',
    page: 'today',
    danger: 'normal',
    needs: ['doses'],
    covers: ['markDose'],
    title: { sr: 'Upiši da lek nije popijen', en: 'Mark a medicine not taken' },
    example: { sr: '„Nisam popila Lasix juče“', en: '“I didn’t take Lasix yesterday”' },
  }),
  A({
    id: 'dose.undo',
    page: 'today',
    danger: 'normal',
    needs: ['doses'],
    covers: ['unmarkDose'],
    title: { sr: 'Poništi oznaku za lek', en: 'Clear a medicine mark' },
    example: { sr: '„Poništi oznaku za Concor danas“', en: '“Clear the mark for Concor today”' },
  }),
  A({
    id: 'reminder.snooze',
    page: 'today',
    danger: 'normal',
    needs: ['doses', 'minutes'],
    covers: ['snoozeReminder'],
    title: { sr: 'Podseti me kasnije', en: 'Remind me later' },
    example: { sr: '„Podseti me za 30 minuta za lekove“', en: '“Remind me about my medicines in 30 minutes”' },
  }),
  A({
    id: 'reminders.on',
    page: 'settings',
    danger: 'normal',
    needs: [],
    covers: ['enableReminders'],
    title: { sr: 'Uključi podsetnike za lekove', en: 'Turn medicine reminders on' },
    example: { sr: '„Uključi podsetnike“', en: '“Turn reminders on”' },
  }),
  A({
    id: 'reminders.off',
    page: 'settings',
    danger: 'normal',
    needs: [],
    covers: ['disableReminders'],
    title: { sr: 'Isključi podsetnike za lekove', en: 'Turn medicine reminders off' },
    example: { sr: '„Isključi alarme za lekove“', en: '“Turn medicine alarms off”' },
  }),
  A({
    id: 'alarm.test',
    page: 'settings',
    danger: 'normal',
    needs: [],
    covers: ['testAlarm'],
    title: { sr: 'Probni alarm za 1 minut', en: 'Test alarm in 1 minute' },
    example: { sr: '„Pošalji probni alarm“', en: '“Send a test alarm”' },
  }),
  // ---------- Termini ----------
  A({
    id: 'visit.mark',
    page: 'appointments',
    danger: 'normal',
    needs: ['appointmentId', 'status'],
    covers: ['setVisitStatus'],
    title: { sr: 'Upiši da ste bili na pregledu', en: 'Mark an appointment attended' },
    example: { sr: '„Bila sam kod kardiologa“, „Pregled je otkazan“', en: '“I went to the cardiologist”, “The appointment was cancelled”' },
  }),
  A({
    id: 'appointment.add',
    page: 'appointments',
    danger: 'normal',
    needs: ['date'],
    covers: ['addAppointment'],
    title: { sr: 'Upiši pregled', en: 'Add an appointment' },
    example: { sr: '„Zakazan mi je pregled kod pulmologa 15.1. u 9“', en: '“I have a pulmonologist appointment on 15.1. at 9”' },
  }),
  A({
    id: 'appointment.move',
    page: 'appointments',
    danger: 'normal',
    needs: ['appointmentId', 'date'],
    covers: ['updateAppointment'],
    title: { sr: 'Pomeri pregled', en: 'Move an appointment' },
    example: { sr: '„Pomeri pregled kod kardiologa na 20.1. u 10“', en: '“Move the cardiologist appointment to 20.1. at 10”' },
  }),
  A({
    id: 'appointment.delete',
    page: 'appointments',
    danger: 'destructive',
    needs: ['appointmentId'],
    covers: ['deleteAppointment'],
    title: { sr: 'Obriši pregled', en: 'Delete an appointment' },
    example: { sr: '„Obriši pregled kod oftalmologa“', en: '“Delete the ophthalmologist appointment”' },
  }),
  A({
    id: 'calendar.addOne',
    page: 'appointments',
    danger: 'privacy',
    needs: ['appointmentId'],
    covers: ['setAppointmentInCalendar'],
    title: { sr: 'Dodaj pregled u Google kalendar', en: 'Add an appointment to Google Calendar' },
    example: { sr: '„Dodaj pregled kod kardiologa u kalendar“', en: '“Add the cardiologist appointment to my calendar”' },
  }),
  A({
    id: 'calendar.removeAll',
    page: 'settings',
    danger: 'privacy',
    delayed: true,
    needs: [],
    covers: ['removeAllFromCalendar'],
    title: { sr: 'Ukloni sve iz kalendara', en: 'Remove everything from the calendar' },
    example: { sr: '„Ukloni sve preglede iz kalendara“', en: '“Remove all appointments from the calendar”' },
  }),
  A({
    id: 'calendar.settings',
    page: 'settings',
    danger: 'privacy',
    opensScreen: true,
    needs: [],
    covers: ['chooseCalendar', 'setCalendarOption'],
    title: { sr: 'Podesi Google kalendar', en: 'Set up Google Calendar' },
    example: { sr: '„Podesi kalendar“', en: '“Set up the calendar”' },
  }),
  // ---------- Lekovi ----------
  A({
    id: 'med.prescribed',
    page: 'therapy',
    danger: 'normal',
    needs: ['medId', 'prescribed'],
    covers: ['setPrescribed'],
    title: { sr: 'Upiši da je lekar opšte prakse propisao lek', en: 'Mark a medicine prescribed by the GP' },
    example: { sr: '„Lekar opšte prakse je propisao Spirivu“', en: '“My GP prescribed Spiriva”' },
  }),
  A({
    id: 'med.stop',
    page: 'therapy',
    danger: 'normal',
    needs: ['medId'],
    covers: ['setTherapyStopped'],
    title: { sr: 'Lekar je ukinuo lek', en: 'The doctor stopped a medicine' },
    example: { sr: '„Kardiolog je ukinuo Enalapril“', en: '“The cardiologist stopped Enalapril”' },
  }),
  A({
    id: 'med.remove',
    page: 'therapy',
    danger: 'destructive',
    needs: ['medId', 'reason'],
    covers: ['removeTherapyItem'],
    title: { sr: 'Ukloni lek sa spiska', en: 'Remove a medicine from the list' },
    example: { sr: '„Tritace 2.5 je pogrešno upisan“, „Spironolacton je duplikat“', en: '“Tritace 2.5 was read wrongly”, “Spironolacton is a duplicate”' },
  }),
  A({
    id: 'med.restore',
    page: 'therapy',
    danger: 'normal',
    needs: ['medId'],
    covers: ['setTherapyStopped'],
    title: { sr: 'Vrati lek u trenutnu terapiju', en: 'Put a medicine back in the current therapy' },
    example: { sr: '„Vrati Enalapril u terapiju“', en: '“Put Enalapril back”' },
  }),
  A({
    id: 'therapy.fromDocument',
    page: 'therapy',
    danger: 'normal',
    // The card that opens asks again, item by item, before anything is written.
    opensScreen: true,
    needs: ['documentId'],
    covers: ['addTherapyItems', 'removeTherapyImport', 'offerAgain'],
    title: { sr: 'Dodaj lekove iz dokumenta', en: 'Add the medicines from a document' },
    example: { sr: '„Dodaj lekove iz poslednjeg nalaza“', en: '“Add the medicines from the last report”' },
  }),
  A({
    id: 'med.edit',
    page: 'therapy',
    danger: 'normal',
    opensScreen: true,
    needs: ['medId'],
    covers: ['updateTherapyItem'],
    title: { sr: 'Ispravi naziv ili doziranje leka', en: 'Correct a medicine’s name or dose' },
    example: { sr: '„Ispravi doziranje za Concor“', en: '“Correct the dose of Concor”' },
  }),
  A({
    id: 'med.time',
    page: 'therapy',
    danger: 'normal',
    opensScreen: true,
    needs: ['medId'],
    covers: ['setTherapyChoice'],
    title: { sr: 'Promeni vreme uzimanja leka', en: 'Change when a medicine is taken' },
    example: { sr: '„Promeni vreme za Concor“', en: '“Change the time for Concor”' },
  }),
  // ---------- Pitanja ----------
  A({
    id: 'question.add',
    page: 'questions',
    danger: 'normal',
    needs: ['text'],
    covers: ['addQuestion'],
    title: { sr: 'Zapiši pitanje za lekara', en: 'Write down a question for the doctor' },
    example: { sr: '„Dodaj pitanje za kardiologa: da li da nastavim šetnje?“', en: '“Add a question for the cardiologist: can I keep walking?”' },
  }),
  A({
    id: 'question.answer',
    page: 'questions',
    danger: 'normal',
    needs: ['questionId', 'text'],
    covers: ['answerQuestion', 'saveNotes'],
    title: { sr: 'Upiši odgovor lekara', en: 'Write down the doctor’s answer' },
    example: { sr: '„Odgovor na pitanje o šetnji: može, 30 minuta dnevno“', en: '“Answer to the walking question: yes, 30 minutes a day”' },
  }),
  A({
    id: 'question.reopen',
    page: 'questions',
    danger: 'normal',
    needs: ['questionId'],
    covers: ['answerQuestion'],
    title: { sr: 'Vrati pitanje među otvorena', en: 'Reopen a question' },
    example: { sr: '„Vrati pitanje o šetnji“', en: '“Reopen the walking question”' },
  }),
  A({
    id: 'question.delete',
    page: 'questions',
    danger: 'destructive',
    needs: ['questionId'],
    covers: ['deleteQuestion', 'deleteRecording'],
    title: { sr: 'Obriši pitanje', en: 'Delete a question' },
    example: { sr: '„Obriši pitanje o šetnji“', en: '“Delete the walking question”' },
  }),
  A({
    id: 'question.move',
    page: 'questions',
    danger: 'normal',
    needs: ['questionId'],
    covers: ['setQuestionSpecialty', 'attachQuestion'],
    title: { sr: 'Premesti pitanje drugom lekaru ili pregledu', en: 'Move a question to another doctor or visit' },
    example: { sr: '„Premesti pitanje o kiseoniku kod pulmologa“', en: '“Move the oxygen question to the pulmonologist”' },
  }),
  A({
    id: 'question.record',
    page: 'questions',
    danger: 'normal',
    opensScreen: true,
    needs: [],
    covers: ['saveRecording', 'saveTranscript'],
    title: { sr: 'Snimi odgovor lekara', en: 'Record the doctor’s answer' },
    example: { sr: '„Snimi odgovor lekara“', en: '“Record the doctor’s answer”' },
  }),
  // ---------- Dokumenti ----------
  A({
    id: 'document.add',
    page: 'documents',
    danger: 'normal',
    opensScreen: true,
    needs: [],
    covers: ['addDocument'],
    title: { sr: 'Dodaj dokument (slika ili PDF)', en: 'Add a document (photo or PDF)' },
    example: { sr: '„Slikaj nalaz“, „Dodaj PDF“', en: '“Scan a report”, “Add a PDF”' },
  }),
  A({
    id: 'document.kind',
    page: 'documents',
    danger: 'normal',
    needs: ['documentId', 'kind'],
    covers: ['setDocumentKind'],
    title: { sr: 'Promeni vrstu dokumenta', en: 'Change a document’s type' },
    example: { sr: '„Označi poslednji dokument kao uput“', en: '“Mark the last document as a referral”' },
  }),
  A({
    id: 'document.date',
    page: 'documents',
    danger: 'normal',
    needs: ['documentId', 'date'],
    covers: ['setDocumentDate'],
    title: { sr: 'Promeni datum dokumenta', en: 'Change a document’s date' },
    example: { sr: '„Datum poslednjeg dokumenta je 28.12.2026.“', en: '“The date of the last document is 28.12.2026”' },
  }),
  A({
    id: 'document.note',
    page: 'documents',
    danger: 'normal',
    needs: ['documentId', 'text'],
    covers: ['setDocumentNote'],
    title: { sr: 'Zapiši pitanje uz dokument', en: 'Write a question on a document' },
    example: { sr: '„Uz otpusnu listu zapiši: šta znači ova skraćenica?“', en: '“On the discharge letter write: what does this mean?”' },
  }),
  A({
    id: 'document.delete',
    page: 'documents',
    danger: 'destructive',
    delayed: true,
    needs: ['documentId'],
    covers: ['deleteDocument'],
    title: { sr: 'Obriši dokument', en: 'Delete a document' },
    example: { sr: '„Obriši poslednju sliku“', en: '“Delete the last photo”' },
  }),
  A({
    id: 'referral.add',
    page: 'documents',
    danger: 'normal',
    opensScreen: true,
    needs: [],
    covers: ['addReferral', 'saveReferralFields'],
    title: { sr: 'Upiši uput', en: 'Add a referral' },
    example: { sr: '„Dodaj uput za pulmologa“', en: '“Add a referral to the pulmonologist”' },
  }),
  A({
    id: 'referral.validity',
    page: 'documents',
    danger: 'normal',
    needs: ['documentId', 'date'],
    covers: ['setReferralValidity'],
    title: { sr: 'Upiši do kada važi uput', en: 'Set until when a referral is valid' },
    example: { sr: '„Uput za kardiologa važi do 1.3.2027.“', en: '“The cardiology referral is valid until 1.3.2027”' },
  }),
  // ---------- Privatnost i podešavanja ----------
  A({
    id: 'privacy.consent',
    page: 'privacy',
    danger: 'privacy',
    needs: ['purpose', 'on'],
    covers: ['setConsent'],
    title: { sr: 'Uključi ili povuci saglasnost', en: 'Give or withdraw a consent' },
    example: { sr: '„Povuci saglasnost za statistiku“', en: '“Withdraw consent for statistics”' },
  }),
  A({
    id: 'privacy.deleteModel',
    page: 'privacy',
    danger: 'destructive',
    delayed: true,
    needs: [],
    covers: ['deleteModel'],
    title: { sr: 'Obriši model za prepoznavanje glasa', en: 'Delete the speech model' },
    example: { sr: '„Obriši model za glas“', en: '“Delete the voice model”' },
  }),
  A({
    id: 'privacy.deleteAll',
    page: 'privacy',
    danger: 'privacy',
    delayed: true,
    needs: [],
    covers: ['deleteAllData'],
    title: { sr: 'Obriši sve podatke', en: 'Delete all data' },
    example: { sr: '„Obriši sve moje podatke“', en: '“Delete all my data”' },
  }),
  A({
    id: 'language.set',
    page: 'settings',
    danger: 'normal',
    needs: ['lang'],
    covers: ['setLang'],
    title: { sr: 'Promeni jezik', en: 'Change the language' },
    example: { sr: '„Prebaci na engleski“', en: '“Switch to Serbian”' },
  }),
  A({
    id: 'display.textSize',
    page: 'settings',
    danger: 'normal',
    needs: [],
    covers: ['setTextStep'],
    title: { sr: 'Veličina slova', en: 'Text size' },
    example: { sr: '„Povećaj slova“, „Najveća slova“', en: '“Bigger text”, “Largest text”' },
  }),
  A({
    id: 'display.look',
    page: 'settings',
    danger: 'normal',
    needs: ['look'],
    covers: ['setLook'],
    title: { sr: 'Izgled: jak kontrast ili tamni', en: 'Look: high contrast or dark' },
    example: { sr: '„Uključi jak kontrast“, „Tamni režim“', en: '“High contrast”, “Dark mode”' },
  }),
  A({
    id: 'display.readAloud',
    page: 'settings',
    danger: 'normal',
    needs: ['on'],
    covers: ['setReadAloud', 'setReadRate'],
    title: { sr: 'Čitanje odgovora naglas', en: 'Reading replies aloud' },
    example: { sr: '„Čitaj mi naglas“, „Nemoj da čitaš naglas“', en: '“Read aloud to me”, “Stop reading aloud”' },
  }),
  A({
    id: 'open.page',
    page: 'settings',
    danger: 'normal',
    opensScreen: true,
    needs: ['page'],
    covers: [],
    title: { sr: 'Otvori stranu', en: 'Open a page' },
    example: { sr: '„Otvori lekove“, „Idi na termine“', en: '“Open medicines”, “Go to appointments”' },
  }),
];

/** yyyy-mm-dd → dd.mm.yyyy. */
function dmyOf(iso?: string): string {
  return iso ? iso.split('-').reverse().join('.') : '';
}

export function actionById(id: ActionId): ActionSpec {
  const a = ACTIONS.find((x) => x.id === id);
  if (!a) throw new Error(`Unknown action ${id}`);
  return a;
}

/** Store changes the screens use that are not user actions, with the reason. */
export const NOT_ACTIONS: Record<string, string> = {
  setSetting: 'internal: remembers small UI choices (e.g. a hint once shown)',
  saveHistory: 'automatic: keeps the conversation between app starts',
  encryptExistingFiles: 'automatic: runs once when the app starts',
  purgePlain: 'automatic: clears decrypted copies when the app goes to the background',
  keepPlainWhileAway: 'automatic: keeps a file open while another app shows it',
  addDays: 'date arithmetic, not a change',
  setLogStatus: 'the history of these actions itself (undone, cancelled)',
};

// ---------- Words ----------

const PAGE_NAMES: Record<Page, Record<Lang, string>> = {
  today: { sr: 'Danas', en: 'Today' },
  therapy: { sr: 'Lekovi', en: 'Medicines' },
  appointments: { sr: 'Termini', en: 'Appointments' },
  questions: { sr: 'Pitanja', en: 'Questions' },
  documents: { sr: 'Dokumenti', en: 'Documents' },
  settings: { sr: 'Podešavanja', en: 'Settings' },
  privacy: { sr: 'Privatnost', en: 'Privacy' },
};

/** "Šta sve možeš": generated from the registry, grouped by page. */
export function helpFromRegistry(lang: Lang): string {
  const lines: string[] = [
    lang === 'sr'
      ? 'Odgovaram iz podataka na ovom telefonu, a mogu i da uradim ono što radite u aplikaciji. Pre svake izmene pitam Vas, i svaku možete da poništite. Na primer:'
      : 'I answer from the data on this phone, and I can also do what you do in the app. I ask before every change, and you can undo it. For example:',
  ];
  for (const page of Object.keys(PAGE_NAMES) as Page[]) {
    const list = ACTIONS.filter((a) => a.page === page && a.id !== 'open.page');
    if (!list.length) continue;
    lines.push('', `${PAGE_NAMES[page][lang]}:`);
    for (const a of list) lines.push(`• ${a.title[lang]} – ${a.example[lang]}`);
  }
  lines.push(
    '',
    lang === 'sr'
      ? 'Pitanja: „Koje lekove pijem sutra?“, „Kada mi je sledeći pregled?“, „Koliki mi je bio holesterol?“. Ne mogu da procenim zdravlje ni da menjam terapiju – to radi lekar.'
      : 'Questions: “Which medicines do I take tomorrow?”, “When is my next appointment?”, “What was my cholesterol?”. I can’t judge your health or change your therapy – your doctor does that.',
  );
  return lines.join('\n');
}

function dmy(iso?: string): string {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}.`;
}

function list(names: string[], lang: Lang): string {
  if (names.length <= 1) return names[0] ?? '';
  const and = lang === 'sr' ? ' i ' : ' and ';
  return names.slice(0, -1).join(', ') + and + names[names.length - 1];
}

const REASON: Record<NonNullable<Params['reason']>, Record<Lang, string>> = {
  wrong: { sr: 'pogrešno upisan', en: 'written wrongly' },
  duplicate: { sr: 'duplikat', en: 'a duplicate' },
  other: { sr: 'drugi razlog', en: 'another reason' },
};

const STATUS: Record<NonNullable<Params['status']>, Record<Lang, string>> = {
  attended: { sr: 'bili ste na pregledu', en: 'you went to the appointment' },
  missed: { sr: 'niste bili na pregledu', en: 'you did not go' },
  cancelled: { sr: 'pregled je otkazan', en: 'the appointment was cancelled' },
};

/** The question Mila asks before doing it: names what will change, with dates as numbers. */
export function confirmText(id: ActionId, p: Params, lang: Lang): string {
  const sr = lang === 'sr';
  const doses = list((p.doses ?? []).map((d) => d.name), lang);
  const day = p.date ? dmy(p.date) : '';
  switch (id) {
    case 'dose.taken':
      return sr
        ? `Da upišem da ste popili: ${doses}, ${day}${p.time ? ` u ${p.time}` : ''}?`
        : `Shall I write down that you took: ${doses}, ${day}${p.time ? ` at ${p.time}` : ''}?`;
    case 'dose.skipped':
      return sr ? `Da upišem da niste popili: ${doses}, ${day}?` : `Shall I write down that you did not take: ${doses}, ${day}?`;
    case 'dose.undo':
      return sr ? `Da poništim oznaku za: ${doses}, ${day}?` : `Shall I clear the mark for: ${doses}, ${day}?`;
    case 'reminder.snooze':
      return sr ? `Da Vas podsetim za ${p.minutes} minuta na: ${doses}?` : `Shall I remind you in ${p.minutes} minutes about: ${doses}?`;
    case 'reminders.on':
      return sr ? 'Da uključim podsetnike za lekove (10 minuta pre i u vreme doze)?' : 'Shall I turn medicine reminders on (10 minutes before and at the time)?';
    case 'reminders.off':
      return sr ? 'Da isključim sve podsetnike za lekove?' : 'Shall I turn all medicine reminders off?';
    case 'alarm.test':
      return sr ? 'Da pošaljem probni alarm za 1 minut?' : 'Shall I send a test alarm in 1 minute?';
    case 'visit.mark':
      return sr
        ? `Da upišem za ${p.appointmentName}: ${STATUS[p.status!].sr}?`
        : `Shall I write down for ${p.appointmentName}: ${STATUS[p.status!].en}?`;
    case 'appointment.add':
      return sr
        ? `Da upišem pregled${p.specialty ? ` – ${p.specialtyName ?? p.specialty}` : ''}${p.doctor ? `, ${p.doctor}` : ''}, ${day}${p.time ? ` u ${p.time}` : ''}${p.approx ? ' (okvirno)' : ''}?`
        : `Shall I add the appointment${p.specialty ? ` – ${p.specialtyName ?? p.specialty}` : ''}${p.doctor ? `, ${p.doctor}` : ''}, ${day}${p.time ? ` at ${p.time}` : ''}${p.approx ? ' (approximate)' : ''}?`;
    case 'appointment.move':
      return sr
        ? `Da pomerim ${p.appointmentName} na ${day}${p.time ? ` u ${p.time}` : ''}?`
        : `Shall I move ${p.appointmentName} to ${day}${p.time ? ` at ${p.time}` : ''}?`;
    case 'appointment.delete':
      return sr ? `Da obrišem ${p.appointmentName}?` : `Shall I delete ${p.appointmentName}?`;
    case 'calendar.addOne':
      return sr
        ? `Da upišem ${p.appointmentName} u Google kalendar na telefonu? U kalendar idu samo naslov, lekar, mesto i vreme.`
        : `Shall I add ${p.appointmentName} to the Google calendar on the phone? Only the title, doctor, place and time go there.`;
    case 'calendar.removeAll':
      return sr
        ? 'Da uklonim iz kalendara sve preglede koje je Amiva upisala i isključim upisivanje?'
        : 'Shall I remove from the calendar every appointment Amiva wrote, and turn writing off?';
    case 'calendar.settings':
      return sr ? 'Otvaram podešavanje Google kalendara.' : 'Opening the Google Calendar settings.';
    case 'display.textSize': {
      const names = sr ? ['normalna', 'veća', 'velika', 'najveća'] : ['normal', 'larger', 'large', 'largest'];
      if (p.textStep !== undefined) return sr ? `Da slova budu ${names[p.textStep]}?` : `Make the text ${names[p.textStep]}?`;
      return p.textDelta === -1 ? (sr ? 'Da smanjim slova za jedan korak?' : 'Make the text one step smaller?') : sr ? 'Da povećam slova za jedan korak?' : 'Make the text one step bigger?';
    }
    case 'display.look': {
      const names = sr
        ? { standard: 'standardni', contrast: 'jak kontrast', dark: 'tamni', system: 'kao na telefonu' }
        : { standard: 'standard', contrast: 'high contrast', dark: 'dark', system: 'same as the phone' };
      return sr ? `Da prebacim izgled na: ${names[p.look ?? 'standard']}?` : `Switch the look to: ${names[p.look ?? 'standard']}?`;
    }
    case 'display.readAloud':
      return p.on === false
        ? sr ? 'Da Mila više ne čita odgovore naglas?' : 'Stop Mila reading replies aloud?'
        : sr ? 'Da Mila čita svoje odgovore naglas, glasom sa telefona?' : 'Shall Mila read her replies aloud, with the phone’s voice?';
    case 'med.prescribed':
      return p.prescribed
        ? sr
          ? `Da upišem da je lekar opšte prakse propisao ${p.medName}?`
          : `Shall I write down that your GP prescribed ${p.medName}?`
        : sr
          ? `Da upišem da ${p.medName} još nije propisan?`
          : `Shall I write down that ${p.medName} is not prescribed yet?`;
    case 'med.stop':
      return sr
        ? `Da premestim ${p.medName} u ranije lekove, jer ga je lekar ukinuo ${day || 'danas'}?`
        : `Shall I move ${p.medName} to earlier medicines, stopped by the doctor ${day || 'today'}?`;
    case 'med.remove':
      return sr
        ? `Da uklonim ${p.medName} sa spiska${p.reason ? ` (${REASON[p.reason].sr})` : ''}? Ostaje sačuvan i može da se vrati.`
        : `Shall I remove ${p.medName} from the list${p.reason ? ` (${REASON[p.reason].en})` : ''}? It is kept and can be put back.`;
    case 'med.restore':
      return sr ? `Da vratim ${p.medName} u trenutnu terapiju?` : `Shall I put ${p.medName} back in the current therapy?`;
    case 'therapy.fromDocument':
      return sr
        ? `Otvaram lekove iz dokumenta „${p.documentName}“, da ih proverite pre upisa.`
        : `Opening the medicines from “${p.documentName}”, to check them before adding.`;
    case 'med.edit':
    case 'med.time':
      return sr ? `Otvaram ${p.medName}, da tamo ispravite.` : `Opening ${p.medName}, to correct it there.`;
    case 'question.add':
      return sr
        ? `Da zapišem pitanje${p.specialty ? ` za ${p.specialtyFor ?? p.specialty}` : ''}: „${p.text}“?`
        : `Shall I write down the question${p.specialty ? ` for the ${p.specialtyFor ?? p.specialty}` : ''}: “${p.text}”?`;
    case 'question.answer':
      return sr
        ? `Da upišem odgovor na „${p.questionText}“: „${p.text}“?`
        : `Shall I write down the answer to “${p.questionText}”: “${p.text}”?`;
    case 'question.reopen':
      return sr ? `Da vratim među otvorena pitanje „${p.questionText}“?` : `Shall I reopen “${p.questionText}”?`;
    case 'question.delete':
      return sr ? `Da obrišem pitanje „${p.questionText}“?` : `Shall I delete the question “${p.questionText}”?`;
    case 'question.move':
      return sr
        ? `Da premestim pitanje „${p.questionText}“${p.specialty ? ` za ${p.specialtyFor ?? p.specialty}` : ''}${p.appointmentName ? ` (${p.appointmentName})` : ''}?`
        : `Shall I move the question “${p.questionText}”${p.specialty ? ` to the ${p.specialtyFor ?? p.specialty}` : ''}${p.appointmentName ? ` (${p.appointmentName})` : ''}?`;
    case 'question.record':
      return sr ? 'Otvaram pitanja; snimanje je dugme uz svako pitanje.' : 'Opening questions; recording is the button on each question.';
    case 'document.add':
      return sr ? 'Otvaram dodavanje dokumenta.' : 'Opening add a document.';
    case 'document.kind':
      return sr ? `Da označim „${p.documentName}“ kao ${p.kindName}?` : `Shall I mark “${p.documentName}” as ${p.kindName}?`;
    case 'document.date':
      return sr ? `Da datum dokumenta „${p.documentName}“ bude ${dmyOf(p.date)}?` : `Shall the date of “${p.documentName}” be ${dmyOf(p.date)}?`;
    case 'document.note':
      return sr ? `Da uz „${p.documentName}“ zapišem: „${p.text}“?` : `Shall I write on “${p.documentName}”: “${p.text}”?`;
    case 'document.delete':
      return sr
        ? `Da obrišem dokument „${p.documentName}“ sa svim stranama? Ovo ne može da se vrati kad prođe 30 sekundi.`
        : `Shall I delete the document “${p.documentName}” with all its pages? This cannot be undone after 30 seconds.`;
    case 'referral.add':
      return sr ? 'Otvaram upis uputa.' : 'Opening add a referral.';
    case 'referral.validity':
      return sr ? `Da upišem da „${p.documentName}“ važi do ${day}?` : `Shall I write down that “${p.documentName}” is valid until ${day}?`;
    case 'privacy.consent':
      return p.on
        ? sr
          ? `Da uključim saglasnost: ${p.purposeName}?`
          : `Shall I give the consent: ${p.purposeName}?`
        : sr
          ? `Da povučem saglasnost: ${p.purposeName}?`
          : `Shall I withdraw the consent: ${p.purposeName}?`;
    case 'privacy.deleteModel':
      return sr ? 'Da obrišem model za prepoznavanje glasa? Možete ga ponovo preuzeti.' : 'Shall I delete the speech model? You can download it again.';
    case 'privacy.deleteAll':
      return sr
        ? 'Da obrišem SVE podatke: dokumente, lekove, preglede, pitanja i snimke? Ovo ne može da se vrati kad prođe 30 sekundi.'
        : 'Shall I delete ALL data: documents, medicines, appointments, questions and recordings? This cannot be undone after 30 seconds.';
    case 'language.set':
      return p.lang === 'en' ? (sr ? 'Da prebacim aplikaciju na engleski?' : 'Switch the app to English?') : sr ? 'Da prebacim aplikaciju na srpski?' : 'Switch the app to Serbian?';
    case 'open.page':
      return sr ? 'Otvaram.' : 'Opening.';
  }
}

/** The second question, for destructive and privacy actions. */
export function secondConfirm(id: ActionId, lang: Lang): string | null {
  const a = actionById(id);
  if (a.danger === 'normal' || a.opensScreen) return null;
  if (id === 'privacy.deleteAll')
    return lang === 'sr'
      ? 'Sigurno? Brišu se svi podaci sa ovog telefona. Imaćete 30 sekundi da se predomislite.'
      : 'Are you sure? All data on this phone will be deleted. You will have 30 seconds to change your mind.';
  if (a.danger === 'privacy')
    return lang === 'sr' ? 'Ovo menja šta sme da izađe iz aplikacije. Sigurno?' : 'This changes what may leave the app. Are you sure?';
  return lang === 'sr' ? 'Sigurno? Možete da poništite ubrzo posle.' : 'Are you sure? You can undo it shortly after.';
}
