/**
 * Mila answers from what is on the phone: medicines, appointments, referrals, questions for the
 * doctor, values as printed on the reports, and documents. Nothing leaves the device, and nothing
 * here judges a value or a therapy: classify() runs before this and sends such questions to a doctor.
 *
 * Pure: tested in tests/answer.test.ts.
 */
import { normalize } from './safety.ts';
import { addDays, appliesOn, dayTitle, isoDate, weekOf, type DayItem } from '../therapy/day.ts';

export type Lang = 'sr' | 'en';

export interface MilaMed extends DayItem {
  name: string;
  dose: string | null;
  kind: string;
  active: boolean;
  /** A specialist recommended it; the GP has not prescribed it yet. */
  pending: boolean;
  doctor: string | null;
  instructions: string;
  asNeeded: boolean;
}

export interface MilaAppointment {
  id: number;
  /** YYYY-MM-DD */
  date: string;
  time: string | null;
  specialty: string | null;
  doctor: string | null;
  institution: string | null;
  address: string | null;
  note: string | null;
  approx: boolean;
}

export interface MilaReferral {
  documentId: number;
  name: string;
  specialty: string | null;
  /** dd.mm.yyyy */
  validUntil: string | null;
  status: 'valid' | 'expiring' | 'expired' | 'unknown';
  days?: number;
}

export interface MilaQuestion {
  id: number;
  text: string;
  specialty: string | null;
  doctor: string | null;
  answered: boolean;
}

export interface MilaMetric {
  name: string;
  /** dd.mm.yyyy */
  date: string;
  value: string;
  unit?: string;
  /** As printed on the report. */
  range?: string;
  documentId: number;
  documentName: string;
}

export interface MilaDocument {
  id: number;
  name: string;
  text: string;
  /** dd.mm.yyyy, when known. */
  date: string | null;
}

export interface MilaData {
  meds: MilaMed[];
  appointments: MilaAppointment[];
  referrals: MilaReferral[];
  questions: MilaQuestion[];
  metrics: MilaMetric[];
  documents: MilaDocument[];
  /** Specialty key → its name: "kardiolog" / "cardiologist". */
  specialtyName: (key: string) => string;
  /** Specialty key → the pattern that finds it in folded text. */
  specialties: { key: string; re: RegExp }[];
}

export interface MilaAnswer {
  body: string;
  links: { label: string; href: string }[];
}

export type Topic = 'meds_day' | 'therapy' | 'appointment' | 'referrals' | 'questions' | 'value' | 'document' | 'help';

// ---------- Text ----------

/** Serbian in any script, with or without diacritics, to plain lowercase Latin: "Шта" → "sta". */
export const fold = normalize;

// ---------- Dates ----------

export type When = { kind: 'day'; date: Date } | { kind: 'week'; from: Date; to: Date };

const WEEKDAYS: RegExp[] = [
  /\bponedelj|\bmonday/,
  /\butor|\btuesday/,
  /\bsred[aeu]\b|\bwednesday/,
  /\bcetvrt|\bthursday/,
  /\bpet(ak|ka|kom)\b|\bfriday/,
  /\bsubot|\bsaturday/,
  /\b(u|za|na|ove|ovu) nedelj[aeu]\b|^nedelj[aeu]\b|\bsunday/,
];

/** "danas", "sutra", "prekosutra", "juče", a weekday, "ove nedelje", "25.12." → the day(s) meant. */
export function parseWhen(folded: string, today: Date): When | null {
  const t = folded;
  const base = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (/\b(ove|ovu|ova|ovoj|ceste|this) (nedelj|sedmic|week)/.test(t) && !/\bu nedelju\b/.test(t)) {
    const w = weekOf(base);
    return { kind: 'week', from: w[0], to: w[6] };
  }
  if (/\b(sledec\w*|naredn\w*|iduc\w*|next) (nedelj|sedmic|week)/.test(t)) {
    const w = weekOf(addDays(base, 7));
    return { kind: 'week', from: w[0], to: w[6] };
  }
  if (/\bprekosutra\b|\bday after tomorrow\b/.test(t)) return { kind: 'day', date: addDays(base, 2) };
  if (/\bsutra\b|\btomorrow\b/.test(t)) return { kind: 'day', date: addDays(base, 1) };
  if (/\bjuce\b|\byesterday\b/.test(t)) return { kind: 'day', date: addDays(base, -1) };
  if (/\bdanas\b|\bdanasnj|\btoday\b|\bsad\b|\bsada\b|\bnow\b|\bjutros\b|\bvecera?s\b|\btonight\b/.test(t)) {
    return { kind: 'day', date: base };
  }
  const m = t.match(/\b(\d{1,2})\.\s?(\d{1,2})\.(?:\s?(\d{4})\.?)?/);
  if (m) {
    const d = new Date(m[3] ? +m[3] : base.getFullYear(), +m[2] - 1, +m[1]);
    if (!isNaN(d.getTime()) && d.getDate() === +m[1]) return { kind: 'day', date: d };
  }
  const wd = WEEKDAYS.findIndex((re) => re.test(t));
  if (wd >= 0) {
    const todayWd = (base.getDay() + 6) % 7;
    return { kind: 'day', date: addDays(base, (wd - todayWd + 7) % 7) };
  }
  return null;
}

// ---------- Topic ----------

const HAS = {
  referral: /\buput|referral/,
  question: /\bpitanj|\bquestion/,
  appointment:
    /\bpregled|\btermin|\bkontrol|\bzakazan|\bkod (dr|doktor|lekar)|\bdoktor|\bordinacij|appointment|\bvisit|check-?up/,
  meds: /\blek(a|u|om|ovi|ova|ove|ovima)?\b|\bterapij|\bpij(em|e|u)\b|\bpopi|\buzim|\buzm|\btablet|\bpilul|\bkapsul|medic|\bpills?\b|\btake\b/,
  current: /\btrenutn|\bredovn|\bstaln|\bsve lekove|\bkoje lekove (pijem|uzimam)|\bkoju terapiju|\bcurrent|\ball (my )?medic/,
  value: /\bposlednj\w* (vrednost|nalaz|merenj)|\bvrednost|\bkoliki|\bkoliko (je|mi je|je bio|je bila|je bilo)|\bizmeren|\blast (value|result)|\bwhat was my\b|\blevel\b/,
  document: /\bnad?dji|\bpronad?dji|\bpokazi|\botvori|\bgde (je|mi je|su)|\bdokument|\bpapir|\bizvestaj|\botpusn|\brecept|\bfind\b|\bshow\b|\bopen\b|\bdocument/,
  help: /\bsta (sve )?(znas|mozes)|\bkako mi (mozes )?pomo|\bpomoc\b|\bhelp\b|\bwhat can you/,
};

export function metricIn(folded: string, metrics: MilaMetric[]): MilaMetric | undefined {
  // The longest name that appears in the question: "LDL holesterol" before "holesterol".
  const byLength = [...metrics].sort((a, b) => b.name.length - a.name.length);
  return byLength.find((m) => {
    const n = fold(m.name).replace(/[^a-z0-9 ]/g, ' ').trim();
    if (n.length < 2) return false;
    if (n.length <= 4) return new RegExp(`\\b${n}\\b`).test(folded);
    // Serbian cases: "holesterol", "holesterola", "holesterolu".
    return folded.includes(n) || folded.includes(n.slice(0, -1));
  });
}

export function topicOf(folded: string, data: Pick<MilaData, 'metrics' | 'specialties'>): Topic {
  if (HAS.help.test(folded)) return 'help';
  if (HAS.referral.test(folded)) return 'referrals';
  if (HAS.question.test(folded)) return 'questions';
  if (metricIn(folded, data.metrics) || (HAS.value.test(folded) && !HAS.meds.test(folded))) return 'value';
  if (HAS.appointment.test(folded)) return 'appointment';
  if (HAS.meds.test(folded)) {
    // "Koje lekove pijem sutra?" is about a day; without a day, about the therapy.
    return HAS.current.test(folded) && !parseWhen(folded, new Date()) ? 'therapy' : 'meds_day';
  }
  if (HAS.document.test(folded)) return 'document';
  // "Šta da ponesem kod kardiologa?": a doctor named, nothing else asked.
  if (/\bponese|\bponeti|\bbring\b/.test(folded) || data.specialties.some((s) => s.re.test(folded))) return 'appointment';
  return 'help';
}

// ---------- Formatting ----------

const dmy = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}.`;
const medLabel = (m: { name: string; dose: string | null }) => [m.name, m.dose].filter(Boolean).join(' ');

function apptLabel(a: MilaAppointment, data: MilaData, lang: Lang): string {
  const who = [a.specialty ? data.specialtyName(a.specialty) : null, a.doctor].filter(Boolean).join(', ');
  return who || (lang === 'sr' ? 'pregled' : 'appointment');
}

function whenLabel(a: MilaAppointment, lang: Lang): string {
  const at = a.time ? (lang === 'sr' ? ` u ${a.time}` : ` at ${a.time}`) : '';
  const approx = a.approx ? (lang === 'sr' ? ' (okvirno)' : ' (approximate)') : '';
  return `${dmy(a.date)}${at}${approx}`;
}

class Out {
  lines: string[] = [];
  links: { label: string; href: string }[] = [];
  line(s: string) {
    this.lines.push(s);
    return this;
  }
  link(label: string, href: string) {
    if (label && !this.links.some((l) => l.label === label)) this.links.push({ label, href });
    return label;
  }
  done(): MilaAnswer {
    return { body: this.lines.join('\n'), links: this.links };
  }
}

// ---------- Answers ----------

function medsOn(date: Date, data: MilaData, lang: Lang, out: Out): void {
  const meds = data.meds.filter((m) => m.kind === 'medication' && !m.pending && appliesOn(m, date));
  const title = dayTitle(date, lang).replace(/,? \d{4}\.?$/, '');
  if (!meds.length) {
    out.line(lang === 'sr' ? `${title}: nema upisanih lekova.` : `No medicines are written down for ${title}.`);
    return;
  }
  out.line(lang === 'sr' ? `Lekovi – ${title}:` : `Medicines for ${title}:`);
  const timed = meds
    .flatMap((m) => (m.asNeeded ? [] : m.plan.times.map((time) => ({ time, m }))))
    .sort((a, b) => a.time.localeCompare(b.time));
  for (const { time, m } of timed) out.line(`• ${time} ${out.link(medLabel(m), `/therapy/${m.id}`)}`);
  const untimed = meds.filter((m) => !m.asNeeded && !m.plan.times.length);
  for (const m of untimed) {
    out.line(`• ${out.link(medLabel(m), `/therapy/${m.id}`)}${m.instructions ? ` – ${m.instructions}` : ''}`);
  }
  const asNeeded = meds.filter((m) => m.asNeeded);
  if (asNeeded.length) {
    out.line(
      `${lang === 'sr' ? 'Po potrebi' : 'As needed'}: ${asNeeded.map((m) => out.link(medLabel(m), `/therapy/${m.id}`)).join(', ')}`,
    );
  }
}

function pendingNote(data: MilaData, lang: Lang, out: Out): void {
  const pending = data.meds.filter((m) => m.active && m.kind === 'medication' && m.pending);
  if (!pending.length) return;
  out.line(
    lang === 'sr'
      ? `Još nisu propisani kod lekara opšte prakse: ${pending.map(medLabel).join(', ')}. Vidi Lekove.`
      : `Not yet prescribed by your GP: ${pending.map(medLabel).join(', ')}. See Medicines.`,
  );
}

function answerMeds(when: When | null, data: MilaData, lang: Lang, today: Date, out: Out): void {
  const w = when ?? { kind: 'day' as const, date: today };
  if (w.kind === 'day') medsOn(w.date, data, lang, out);
  else {
    // A week: the medicines are the same most days, so list them once and name the weekly ones.
    for (let d = w.from; d <= w.to; d = addDays(d, 1)) {
      if (d < new Date(today.getFullYear(), today.getMonth(), today.getDate())) continue;
      medsOn(d, data, lang, out);
      break;
    }
    const weekly = data.meds.filter((m) => m.kind === 'medication' && m.plan.weekday !== undefined && m.active);
    if (weekly.length) {
      out.line(
        lang === 'sr'
          ? `Jednom nedeljno: ${weekly.map((m) => out.link(medLabel(m), `/therapy/${m.id}`)).join(', ')}.`
          : `Once a week: ${weekly.map((m) => out.link(medLabel(m), `/therapy/${m.id}`)).join(', ')}.`,
      );
    }
  }
  out.line(lang === 'sr' ? 'Ceo raspored je na ekranu „Danas“.' : 'The whole plan is on the “Today” screen.');
}

function answerTherapy(data: MilaData, lang: Lang, out: Out): void {
  const meds = data.meds.filter((m) => m.active && m.kind === 'medication' && !m.pending);
  if (!meds.length) {
    out.line(lang === 'sr' ? 'Nema upisanih lekova koje trenutno pijete.' : 'No current medicines are written down.');
  } else {
    out.line(lang === 'sr' ? 'Trenutna terapija, kako piše u dokumentima:' : 'Current therapy, as written in the documents:');
    for (const m of meds) {
      const how = m.instructions || (m.plan.times.length ? m.plan.times.join(', ') : '');
      out.line(`• ${out.link(medLabel(m), `/therapy/${m.id}`)}${how ? ` – ${how}` : ''}`);
    }
  }
  pendingNote(data, lang, out);
}

function specialtyIn(folded: string, data: MilaData): string | undefined {
  return data.specialties.find((s) => s.re.test(folded))?.key;
}

function answerAppointment(folded: string, when: When | null, data: MilaData, lang: Lang, today: Date, out: Out): void {
  const spec = specialtyIn(folded, data);
  const from = isoDate(today);
  let list = data.appointments.filter((a) => a.date >= from).sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
  if (spec) list = list.filter((a) => a.specialty === spec);
  if (when?.kind === 'day') list = list.filter((a) => a.date === isoDate(when.date));
  if (when?.kind === 'week') list = list.filter((a) => a.date >= isoDate(when.from) && a.date <= isoDate(when.to));
  const who = spec ? data.specialtyName(spec) : null;
  if (!list.length) {
    out.line(
      lang === 'sr'
        ? `Nema zakazanog pregleda${who ? ` kod: ${who}` : ''}${when ? ' za taj dan' : ''}. Pregled možete da upišete u Terminima.`
        : `No appointment${who ? ` with the ${who}` : ''}${when ? ' on that day' : ''}. You can add one in Appointments.`,
    );
    return;
  }
  const a = list[0];
  const label = out.link(apptLabel(a, data, lang), `/appointments/${a.id}`);
  const wantsWhere = /\bgde\b|\badres|\bkako da stignem|\bwhere\b|\baddress/.test(folded);
  const wantsBring = /\bponese|\bponeti|\bpripremi|\bbring\b|\bprepare/.test(folded);
  out.line(
    lang === 'sr'
      ? `${when ? 'Pregled' : 'Sledeći pregled'}: ${label}, ${whenLabel(a, lang)}.`
      : `${when ? 'Appointment' : 'Next appointment'}: ${label}, ${whenLabel(a, lang)}.`,
  );
  const place = [a.institution, a.address].filter(Boolean).join(', ');
  if (place) out.line(lang === 'sr' ? `Gde: ${place}.` : `Where: ${place}.`);
  else if (wantsWhere) out.line(lang === 'sr' ? 'Mesto nije upisano. Možete da ga dodate u terminu.' : 'No place is written down. You can add it to the appointment.');
  if (wantsBring || !when) {
    const bring: string[] = [];
    const ref = data.referrals.find((r) => r.specialty && r.specialty === a.specialty && r.status !== 'expired');
    if (ref) bring.push(out.link(lang === 'sr' ? 'uput' : 'the referral', `/document/${ref.documentId}`));
    bring.push(lang === 'sr' ? 'zdravstvenu knjižicu i ličnu kartu' : 'your health card and ID');
    bring.push(lang === 'sr' ? 'listu lekova' : 'your list of medicines');
    const qs = data.questions.filter((q) => !q.answered && (q.specialty === a.specialty || (!!q.doctor && q.doctor === a.doctor)));
    if (qs.length) bring.push(lang === 'sr' ? `pitanja za lekara (${qs.length})` : `your questions for the doctor (${qs.length})`);
    if (wantsBring || bring.length > 3) out.line(`${lang === 'sr' ? 'Ponesite' : 'Bring'}: ${bring.join(', ')}.`);
    if (a.note) out.line(`${lang === 'sr' ? 'Napomena' : 'Note'}: ${a.note}`);
  }
  if (list.length > 1 && !when) {
    out.line(
      lang === 'sr'
        ? `Posle toga: ${list.slice(1, 3).map((x) => `${out.link(apptLabel(x, data, lang), `/appointments/${x.id}`)} ${dmy(x.date)}`).join('; ')}.`
        : `After that: ${list.slice(1, 3).map((x) => `${out.link(apptLabel(x, data, lang), `/appointments/${x.id}`)} ${dmy(x.date)}`).join('; ')}.`,
    );
  }
}

function answerReferrals(folded: string, data: MilaData, lang: Lang, out: Out): void {
  const spec = specialtyIn(folded, data);
  const list = data.referrals.filter((r) => !spec || r.specialty === spec);
  if (!list.length) {
    out.line(lang === 'sr' ? 'Nema upisanih uputa. Uput možete da dodate u Terminima.' : 'No referrals are written down. You can add one in Appointments.');
    return;
  }
  const order = { expiring: 0, valid: 1, unknown: 2, expired: 3 } as const;
  out.line(lang === 'sr' ? 'Uputi:' : 'Referrals:');
  for (const r of [...list].sort((a, b) => order[a.status] - order[b.status])) {
    const what = r.specialty ? data.specialtyName(r.specialty) : r.name;
    const label = out.link(lang === 'sr' ? `uput – ${what}` : `referral – ${what}`, `/document/${r.documentId}`);
    const until = r.validUntil ?? '';
    const state =
      r.status === 'expired'
        ? lang === 'sr' ? `istekao ${until}` : `expired ${until}`
        : r.status === 'expiring'
          ? lang === 'sr' ? `ističe ${until}${r.days !== undefined ? ` (za ${r.days} d.)` : ''}` : `expires ${until}${r.days !== undefined ? ` (in ${r.days} d)` : ''}`
          : r.status === 'valid'
            ? lang === 'sr' ? `važi do ${until}` : `valid until ${until}`
            : lang === 'sr' ? 'rok nije upisan' : 'no expiry written';
    out.line(`• ${label}: ${state.trim()}`);
  }
}

function answerQuestions(folded: string, data: MilaData, lang: Lang, out: Out): void {
  const spec = specialtyIn(folded, data) ?? (/\bopste prakse|\bizabran\w* lekar|\bgp\b/.test(folded) ? 'gp' : undefined);
  const open = data.questions.filter((q) => !q.answered && (!spec || q.specialty === spec));
  const who = spec ? data.specialtyName(spec) : null;
  if (!open.length) {
    out.line(
      lang === 'sr'
        ? `Nema otvorenih pitanja${who ? ` za: ${who}` : ''}. Pitanje možete da dodate u Pitanjima za lekara.`
        : `No open questions${who ? ` for the ${who}` : ''}. You can add one in Questions for the doctor.`,
    );
    return;
  }
  out.line(
    lang === 'sr'
      ? `Otvorena pitanja${who ? ` za: ${who}` : ''} (${open.length}):`
      : `Open questions${who ? ` for the ${who}` : ''} (${open.length}):`,
  );
  for (const q of open.slice(0, 5)) out.line(`• ${q.text}`);
  if (open.length > 5) out.line(lang === 'sr' ? `… i još ${open.length - 5}.` : `… and ${open.length - 5} more.`);
  out.line(lang === 'sr' ? 'Sva su u Pitanjima za lekara.' : 'They are all in Questions for the doctor.');
}

function answerValue(folded: string, data: MilaData, lang: Lang, out: Out): void {
  const m = metricIn(folded, data.metrics);
  if (!m) {
    if (!data.metrics.length) {
      out.line(lang === 'sr' ? 'Još nema izmerenih vrednosti. Dodajte nalaz u Dokumenta.' : 'No measured values yet. Add a result in Documents.');
      return;
    }
    out.line(
      lang === 'sr'
        ? `Za koju vrednost? Na primer: ${data.metrics.slice(0, 4).map((x) => x.name).join(', ')}. Sve su u tabeli u Nalazima.`
        : `Which value? For example: ${data.metrics.slice(0, 4).map((x) => x.name).join(', ')}. They are all in the table in Results.`,
    );
    return;
  }
  const value = [m.value, m.unit].filter(Boolean).join(' ');
  const doc = out.link(m.documentName, `/document/${m.documentId}`);
  out.line(
    lang === 'sr'
      ? `${m.name}: ${value}, izmereno ${m.date}. (nalaz: ${doc}).`
      : `${m.name}: ${value}, measured ${m.date} (report: ${doc}).`,
  );
  if (m.range) out.line(lang === 'sr' ? `Na nalazu piše raspon: ${m.range}.` : `The report prints the range: ${m.range}.`);
  out.line(lang === 'sr' ? 'Šta vrednost znači za Vas, kaže lekar.' : 'What the value means for you, your doctor will tell you.');
}

const STOP = new Set(
  'nadji nadjes pronadji pokazi otvori gde je mi su moj moja moje dokument dokumenta papir papire izvestaj sa od za na u i da li the my find show open document where is a of'.split(' '),
);

function answerDocument(folded: string, data: MilaData, lang: Lang, out: Out): void {
  const words = folded
    .replace(/[^a-z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP.has(w))
    // "otpusnu" finds "otpusna": compare the stem.
    .map((w) => (w.length > 5 ? w.slice(0, -2) : w));
  const scored = data.documents
    .map((d) => {
      const name = fold(d.name);
      const text = fold(d.text);
      const score = words.reduce((s, w) => s + (name.includes(w) ? 3 : text.includes(w) ? 1 : 0), 0);
      return { d, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);
  if (!scored.length) {
    out.line(
      lang === 'sr'
        ? 'Nisam našla takav dokument. Svi su u Dokumentima, gde možete i da pretražujete.'
        : "I didn't find such a document. They are all in Documents, where you can also search.",
    );
    return;
  }
  out.line(lang === 'sr' ? 'Našla sam:' : 'I found:');
  for (const { d } of scored) out.line(`• ${out.link(d.date ? `${d.name}, ${d.date}` : d.name, `/document/${d.id}`)}`);
}

export function helpText(lang: Lang): string {
  return lang === 'sr'
    ? [
        'Za sada odgovaram iz podataka na ovom telefonu. Možete da me pitate, na primer:',
        '• „Koje lekove pijem sutra?“',
        '• „Koja mi je trenutna terapija?“',
        '• „Kada mi je sledeći pregled i šta da ponesem?“',
        '• „Kada mi ističe uput?“',
        '• „Koja pitanja imam za kardiologa?“',
        '• „Koliki mi je bio holesterol?“',
        '• „Nađi otpusnu listu.“',
        'Ne mogu da procenim zdravlje ni da menjam terapiju – to radi lekar.',
      ].join('\n')
    : [
        'For now I answer from the data on this phone. You can ask me, for example:',
        '• “Which medicines do I take tomorrow?”',
        '• “What is my current therapy?”',
        '• “When is my next appointment and what should I bring?”',
        '• “When does my referral expire?”',
        '• “What questions do I have for the cardiologist?”',
        '• “What was my cholesterol?”',
        '• “Find the discharge letter.”',
        "I can't judge your health or change your therapy – your doctor does that.",
      ].join('\n');
}

/** Mila's answer to an allowed question (classify() has already run). */
export function answer(text: string, data: MilaData, lang: Lang, today: Date): MilaAnswer {
  const folded = fold(text);
  const when = parseWhen(folded, today);
  const out = new Out();
  switch (topicOf(folded, data)) {
    case 'meds_day':
      answerMeds(when, data, lang, today, out);
      break;
    case 'therapy':
      answerTherapy(data, lang, out);
      break;
    case 'appointment':
      answerAppointment(folded, when, data, lang, today, out);
      break;
    case 'referrals':
      answerReferrals(folded, data, lang, out);
      break;
    case 'questions':
      answerQuestions(folded, data, lang, out);
      break;
    case 'value':
      answerValue(folded, data, lang, out);
      break;
    case 'document':
      answerDocument(folded, data, lang, out);
      break;
    default:
      out.line(helpText(lang));
  }
  return out.done();
}

