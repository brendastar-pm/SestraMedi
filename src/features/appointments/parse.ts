/**
 * Referrals ("uputi") and appointments ("termini"): what the referral says (issue date, validity,
 * specialty, a scheduled date), which doctor of that specialty appears in other documents, and
 * appointments written in the chat. Only logistics: nothing here is medical advice.
 *
 * Pure module: no React/Expo imports, tested in tests/appointments.test.ts.
 */
import { findDoctor, findInstitution } from '../documents/parse.ts';

function fold(text: string): string {
  return text.toLowerCase().replace(/đ/g, 'dj').normalize('NFD').replace(/[̀-ͯ]/g, '');
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

// ---------- Specialties ----------

export interface Specialty {
  key: string;
  sr: string;
  en: string;
  re: RegExp;
}

export const SPECIALTIES: Specialty[] = [
  { key: 'cardiology', sr: 'kardiolog', en: 'cardiologist', re: /kardiolo|cardiolo/ },
  { key: 'pulmonology', sr: 'pulmolog', en: 'pulmonologist', re: /pulmolo|pulmonolo|pneumoftiziolo|plucn/ },
  { key: 'endocrinology', sr: 'endokrinolog', en: 'endocrinologist', re: /endokrinolo|endocrinolo|dijabetolo/ },
  { key: 'neurology', sr: 'neurolog', en: 'neurologist', re: /neurolo/ },
  { key: 'nephrology', sr: 'nefrolog', en: 'nephrologist', re: /nefrolo/ },
  { key: 'gastroenterology', sr: 'gastroenterolog', en: 'gastroenterologist', re: /gastroenterolo|hepatolo/ },
  { key: 'ophthalmology', sr: 'oftalmolog', en: 'ophthalmologist', re: /oftalmolo|ophthalmolo|ocn[aio]/ },
  { key: 'ent', sr: 'ORL', en: 'ENT specialist', re: /\borl\b|otorinolaringolo/ },
  { key: 'dermatology', sr: 'dermatolog', en: 'dermatologist', re: /dermato/ },
  { key: 'orthopedics', sr: 'ortoped', en: 'orthopedist', re: /ortope|orthope/ },
  { key: 'urology', sr: 'urolog', en: 'urologist', re: /urolo/ },
  { key: 'gynecology', sr: 'ginekolog', en: 'gynecologist', re: /ginekolo|gynecolo/ },
  { key: 'rheumatology', sr: 'reumatolog', en: 'rheumatologist', re: /reumatolo/ },
  { key: 'hematology', sr: 'hematolog', en: 'hematologist', re: /hematolo/ },
  { key: 'oncology', sr: 'onkolog', en: 'oncologist', re: /onkolo/ },
  { key: 'psychiatry', sr: 'psihijatar', en: 'psychiatrist', re: /psihijat|psychiat/ },
  { key: 'physiatry', sr: 'fizijatar', en: 'physiatrist', re: /fizijat|fizikaln/ },
  { key: 'surgery', sr: 'hirurg', en: 'surgeon', re: /hirur|surgeo/ },
  { key: 'internal', sr: 'internista', en: 'internist', re: /internist|interne medicine/ },
  { key: 'radiology', sr: 'radiolog', en: 'radiologist', re: /radiolo/ },
  // Last when reading text, so a specialist named on the same paper wins; first in every list (GP_FIRST).
  { key: 'gp', sr: 'lekar opšte prakse', en: 'general practitioner', re: /opste prakse|opšte prakse|porodicn\w* lekar|general practi/ },
];

/** For choosing in a form: the general practitioner (izabrani lekar) first, then the specialists. */
export const SPECIALTY_CHOICES: Specialty[] = [
  ...SPECIALTIES.filter((s) => s.key === 'gp'),
  ...SPECIALTIES.filter((s) => s.key !== 'gp'),
];

/** "za kardiologa": the Serbian form after "za". */
export function specialtyForSr(key: string | undefined): string {
  const s = specialtyByKey(key);
  if (!s) return '';
  if (s.key === 'ent') return 'ORL';
  if (s.key === 'gp') return 'lekara opšte prakse';
  if (s.sr.endsWith('a')) return s.sr.slice(0, -1) + 'u';
  if (s.sr.endsWith('ar')) return s.sr.slice(0, -2) + 'ra';
  return s.sr + 'a';
}

export function specialtyByKey(key: string | null | undefined): Specialty | undefined {
  return SPECIALTIES.find((s) => s.key === key);
}

/** OCR often reads "l" as "i" or "1" ("puimologu"): compare with those letters made the same. */
function ocrFold(text: string): string {
  return fold(text).replace(/[i1|]/g, 'l');
}

function findSpecialtyIn(text: string): Specialty | undefined {
  const t = fold(text);
  const o = ocrFold(text);
  return (
    SPECIALTIES.find((s) => s.re.test(t)) ?? SPECIALTIES.find((s) => new RegExp(s.re.source.replace(/i/g, 'l')).test(o))
  );
}

// Lines that say where the referral sends the patient.
const REFERRED_TO_RE =
  /(upucuje se|upucen[aio]?|uput za|na pregled kod|pregled kod|specijalist[ai]?\s*:|sluzba\s*:|odeljenje\s*:|ambulant|savetovalist)/;

/** The specialty a referral is for: from the "Upućuje se: …" line first, then the whole text. */
export function findReferralSpecialty(text: string): Specialty | undefined {
  for (const line of text.split(/\r?\n/)) {
    if (REFERRED_TO_RE.test(fold(line))) {
      const s = findSpecialtyIn(line);
      if (s) return s;
    }
  }
  return findSpecialtyIn(text);
}

/** The specialty of the doctor who wrote a report: "Prim. dr Jelena Marković, kardiolog". */
export function findAuthorSpecialty(text: string): Specialty | undefined {
  for (const line of text.split(/\r?\n/)) {
    if (/\bdr\.?\s/i.test(line)) {
      const s = findSpecialtyIn(line);
      if (s) return s;
    }
  }
  for (const line of text.split(/\r?\n/)) {
    if (/(sluzba|klinika|odeljenje|ambulanta|kabinet)/.test(fold(line))) {
      const s = findSpecialtyIn(line);
      if (s) return s;
    }
  }
  return undefined;
}

// ---------- Dates ----------

/** "15.12.2026" → Date. */
function toDate(ddmmyyyy: string): Date {
  const [d, m, y] = ddmmyyyy.split('.').map(Number);
  return new Date(y, m - 1, d);
}

function fmt(d: Date): string {
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
}

const DATE_SRC = '(\\d{1,2})\\s?[./-]\\s?(\\d{1,2})\\s?[./-]\\s?(\\d{4}|\\d{2})';

function dateFrom(m: RegExpMatchArray, i: number): string | undefined {
  const d = Number(m[i]);
  const mo = Number(m[i + 1]);
  if (d < 1 || d > 31 || mo < 1 || mo > 12) return undefined;
  const y = m[i + 2].length === 2 ? `20${m[i + 2]}` : m[i + 2];
  return `${pad(d)}.${pad(mo)}.${y}`;
}

// ---------- Referral ----------

export interface ReferralInfo {
  /** dd.mm.yyyy */
  issuedOn?: string;
  /** dd.mm.yyyy */
  validUntil?: string;
  /** True when the validity was not printed and the 6-month assumption is used. */
  validityAssumed: boolean;
  specialty?: string;
  /** A scheduled appointment printed on the referral. */
  appointment?: { date: string; time?: string };
  institution?: string;
  address?: string;
}

/** Validity used when a referral does not print one (Ana: six months from the issue date). */
export const DEFAULT_VALIDITY_MONTHS = 6;

const ISSUED_RE = new RegExp(`(?:datum(?:\\s+izdavanja)?|izdat[oa]?|izdavanja)\\s*:?\\s*${DATE_SRC}`);
const VALID_UNTIL_RE = new RegExp(
  `(?:vazi do|vazi zakljucno sa|rok vazenja|vazenje do|vazeci do)\\s*:?\\s*${DATE_SRC}`,
);
const VALID_FOR_RE = /(?:vazi|rok vazenja|vazenje)\s*:?\s*(\d{1,3})\s*(dan|meseci|mesec|nedelj)/;
export const APPOINTMENT_RE = new RegExp(
  `(?:zakazan[oaie]?(?:\\s+(?:je|pregled|termin|za))*|termin(?:\\s+pregleda)?|datum termina|datum pregleda|zakazivanje)\\s*:?\\s*(?:za\\s+)?(?:dan\\s+)?${DATE_SRC}`,
);

export function parseReferral(text: string): ReferralInfo {
  const t = fold(text);
  const issuedM = t.match(ISSUED_RE) ?? t.match(new RegExp(DATE_SRC));
  const issuedOn = issuedM ? dateFrom(issuedM, 1) : undefined;

  let validUntil: string | undefined;
  let validityAssumed = false;
  const until = t.match(VALID_UNTIL_RE);
  const forM = t.match(VALID_FOR_RE);
  if (until) validUntil = dateFrom(until, 1);
  else if (forM && issuedOn) {
    const d = toDate(issuedOn);
    const n = Number(forM[1]);
    if (forM[2].startsWith('dan')) d.setDate(d.getDate() + n);
    else if (forM[2].startsWith('nedelj')) d.setDate(d.getDate() + n * 7);
    else d.setMonth(d.getMonth() + n);
    validUntil = fmt(d);
  } else if (issuedOn) {
    const d = toDate(issuedOn);
    d.setMonth(d.getMonth() + DEFAULT_VALIDITY_MONTHS);
    validUntil = fmt(d);
    validityAssumed = true;
  }

  const appointment = findAppointment(text);
  const address = findAddress(text);
  const institution = findTargetInstitution(text);
  const specialty = findReferralSpecialty(text)?.key;
  return {
    ...(issuedOn ? { issuedOn } : {}),
    ...(validUntil ? { validUntil } : {}),
    validityAssumed,
    ...(specialty ? { specialty } : {}),
    ...(appointment ? { appointment } : {}),
    ...(institution ? { institution } : {}),
    ...(address ? { address } : {}),
  };
}

const PLACE_RE =
  /\b(KBC|KC|KCS|VMA|UKC|OB|DZ|klini[cč]k[ia] centar|klinika|bolnica|institut|dom zdravlja|poliklinika|zavod)\b/i;

/**
 * Where the patient is sent (not who issued the referral): the place on the "Upućuje se" line,
 * or a line naming an institution after the first lines.
 */
export function findTargetInstitution(text: string): string | undefined {
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  for (const line of lines) {
    if (!REFERRED_TO_RE.test(fold(line))) continue;
    const m = line.match(PLACE_RE);
    if (m && m.index !== undefined)
      return line
        .slice(m.index)
        .replace(/[.,;]$/, '')
        .trim();
  }
  const issuer = findInstitution(text);
  for (const line of lines.slice(2)) {
    if (line === issuer || /adresa|pacijent|izabrani/i.test(line)) continue;
    const m = line.match(PLACE_RE);
    if (m && m.index === 0) return line.replace(/[.,;]$/, '');
  }
  return undefined;
}

/** "Zakazano: 15.01.2027. u 10:30" → { date: '15.01.2027', time: '10:30' }. */
export function findAppointment(text: string): { date: string; time?: string } | undefined {
  const t = fold(text);
  const m = t.match(APPOINTMENT_RE);
  if (!m || m.index === undefined) return undefined;
  const date = dateFrom(m, 1);
  if (!date) return undefined;
  const after = t.slice(m.index + m[0].length, m.index + m[0].length + 20);
  const tm = after.match(/^\.?\s*(?:u|od|at|,)?\s*(\d{1,2})[:.h](\d{2})?/);
  const time = tm && Number(tm[1]) <= 23 ? `${pad(Number(tm[1]))}:${tm[2] ?? '00'}` : undefined;
  return { date, ...(time ? { time } : {}) };
}

/** An address only when printed: "Adresa: Dimitrija Tucovića 161" or a street line with a number. */
export function findAddress(text: string): string | undefined {
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*adresa(?:\s+ustanove)?\s*:\s*(.+)$/i);
    if (m && !/pacijent/i.test(line)) return m[1].trim();
  }
  for (const line of text.split(/\r?\n/)) {
    const f = fold(line);
    if (/pacijent|lbo|jmbg|ime i prezime/.test(f)) continue;
    if (/\b(ul\.|ulica|bulevar|bul\.|trg|kej)\b/.test(f) && /\d|\bbb\b/.test(f)) return line.trim();
  }
  return undefined;
}

export type ReferralStatus = 'valid' | 'expiring' | 'expired' | 'unknown';

/** Valid, expiring within 14 days, or expired. */
export function referralStatus(validUntil: string | undefined, today: Date): { status: ReferralStatus; days?: number } {
  if (!validUntil) return { status: 'unknown' };
  const end = toDate(validUntil);
  const day = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const days = Math.round((end.getTime() - day.getTime()) / 86400000);
  if (days < 0) return { status: 'expired', days };
  if (days <= 14) return { status: 'expiring', days };
  return { status: 'valid', days };
}

// ---------- Which doctor of that specialty ----------

export interface DocFacts {
  id: number;
  /** dd.mm.yyyy */
  date?: string;
  doctor?: string;
  text: string;
  isReferral: boolean;
}

export interface SuggestedDoctor {
  name: string;
  /** "repeated": seen in two or more documents; "later_report": wrote a report after the referral. */
  basis: 'repeated' | 'later_report';
}

/**
 * A doctor of the referral's specialty, only when the documents show one: the same doctor in
 * two or more reports of that specialty, or a report of that specialty written after the referral.
 */
export function suggestDoctor(
  specialty: string | undefined,
  issuedOn: string | undefined,
  docs: DocFacts[],
): SuggestedDoctor | undefined {
  if (!specialty) return undefined;
  const reports = docs.filter((d) => !d.isReferral && d.doctor && findAuthorSpecialty(d.text)?.key === specialty);
  const count = new Map<string, { name: string; n: number }>();
  for (const r of reports) {
    const k = fold(r.doctor!).replace(/^(prim|doc|prof|ass?)\.?\s*/, '');
    const c = count.get(k) ?? { name: r.doctor!, n: 0 };
    c.n += 1;
    count.set(k, c);
  }
  const repeated = [...count.values()].sort((a, b) => b.n - a.n)[0];
  if (repeated && repeated.n >= 2) return { name: repeated.name, basis: 'repeated' };
  if (issuedOn) {
    const after = reports
      .filter((r) => r.date && toDate(r.date) >= toDate(issuedOn))
      .sort((a, b) => toDate(a.date!).getTime() - toDate(b.date!).getTime())[0];
    if (after) return { name: after.doctor!, basis: 'later_report' };
  }
  return undefined;
}

// ---------- Maps ----------

/** A Google Maps search link; opened only when the user taps it. */
export function mapsUrl(institution?: string | null, address?: string | null): string | undefined {
  const q = [institution, address].filter((s) => s && s.trim()).join(', ');
  if (!q) return undefined;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}

// ---------- Appointments written in the chat ----------

export interface AppointmentDraft {
  /** dd.mm.yyyy */
  date: string;
  /** HH:MM */
  time?: string;
  specialty?: string;
  doctor?: string;
  institution?: string;
}

const MONTHS: Record<string, number> = {
  januar: 1,
  februar: 2,
  mart: 3,
  april: 4,
  maj: 5,
  jun: 6,
  jul: 7,
  avgust: 8,
  septembar: 9,
  septemb: 9,
  oktobar: 10,
  oktob: 10,
  novembar: 11,
  novemb: 11,
  decembar: 12,
  decemb: 12,
  january: 1,
  february: 2,
  march: 3,
  may: 5,
  june: 6,
  july: 7,
  august: 8,
  september: 9,
  october: 10,
  november: 11,
  december: 12,
};

const INTENT_RE =
  /(zakazan|zakazal|zakazao|zakazi|termin|imam pregled|idem (kod|na|u)|pregled kod|kontrola kod|kontrolu kod|appointment|scheduled|booked|see (the|my|a) )/;

/** Next date with that day and month, on or after today. */
function nextDate(day: number, month: number, today: Date): Date {
  const d = new Date(today.getFullYear(), month - 1, day);
  const t0 = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (d < t0) d.setFullYear(d.getFullYear() + 1);
  return d;
}

/**
 * "Zakazan mi je kardiolog 15.12. u 10h na KBC Zvezdara" → a draft to confirm.
 * Returns nothing unless the message speaks of an appointment and has a date.
 */
export function parseAppointmentMessage(text: string, today: Date): AppointmentDraft | undefined {
  const t = fold(text);
  if (!INTENT_RE.test(t)) return undefined;

  let date: Date | undefined;
  let rest = t;
  const full = t.match(/\b(\d{1,2})\.\s?(\d{1,2})\.(?:\s?(\d{4}|\d{2})\.?)?/);
  const named = t.match(/\b(\d{1,2})\.?\s+([a-z]+)/);
  if (full) {
    const day = Number(full[1]);
    const month = Number(full[2]);
    if (day >= 1 && day <= 31 && month >= 1 && month <= 12) {
      date = full[3]
        ? new Date(Number(full[3].length === 2 ? `20${full[3]}` : full[3]), month - 1, day)
        : nextDate(day, month, today);
      rest = t.replace(full[0], ' ');
    }
  }
  if (!date && named) {
    const key = Object.keys(MONTHS).find((k) => named[2].startsWith(k));
    if (key) {
      date = nextDate(Number(named[1]), MONTHS[key], today);
      rest = t.replace(named[0], ' ');
    }
  }
  if (!date && /\bsutra\b|\btomorrow\b/.test(t)) {
    date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
  }
  if (!date && /\bprekosutra\b/.test(t)) {
    date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 2);
  }
  if (!date) return undefined;

  const tm = rest.match(/(?:\bu\s|\bat\s|\bod\s)(\d{1,2})(?:[:.](\d{2}))?\s?(h|cas|sati|casova|am|pm)?\b/);
  let time: string | undefined;
  if (tm && Number(tm[1]) <= 23) {
    let h = Number(tm[1]);
    if (tm[3] === 'pm' && h < 12) h += 12;
    time = `${pad(h)}:${tm[2] ?? '00'}`;
  }

  const specialty = findSpecialtyIn(text)?.key;
  const doctorM = text.match(
    /\b(?:kod|with)\s+((?:prim\.?\s*|doc\.?\s*|prof\.?\s*)?dr\.?\s+[A-ZČĆŽŠĐ][\p{L}'-]+(?:\s+[A-ZČĆŽŠĐ][\p{L}'-]+)?)/iu,
  );
  const doctor = doctorM ? doctorM[1].replace(/\s+/g, ' ') : findDoctor(text);
  // "na KBC Zvezdara", "u Domu zdravlja Zvezdara", "at KBC Zvezdara": capitalized words after the preposition.
  const instM = text.match(
    /\b(?:na|u|at|in)\s+((?:KBC|KC|KCS|VMA|DZ|Dom[ua]? zdravlja|Klini[čc]k[iom]+ centr?[ua]?|Bolnic[ia]|Institut[ua]?|Klinik[ieu]|Poliklinik[ieu])(?:\s+[„"]?[A-ZČĆŽŠĐ\d][\p{L}\d."“”-]*)*)/u,
  );
  const institution = instM ? instM[1].replace(/[„"“”]/g, '').trim() : undefined;

  return {
    date: fmt(date),
    ...(time ? { time } : {}),
    ...(specialty ? { specialty } : {}),
    ...(doctor ? { doctor } : {}),
    ...(institution ? { institution } : {}),
  };
}

// ---------- Form input ----------

/** "5.1.2027" or "05.01.2027." → "05.01.2027"; undefined when it is not a real date. */
export function normalizeDate(input: string): string | undefined {
  const m = input.trim().match(/^(\d{1,2})\s?[./-]\s?(\d{1,2})\s?[./-]\s?(\d{4})\.?$/);
  if (!m) return undefined;
  const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  if (d.getDate() !== Number(m[1]) || d.getMonth() !== Number(m[2]) - 1) return undefined;
  return fmt(d);
}

/** "9", "9h", "9.30", "09:30" → "09:30"; "" → null; undefined when not a time. */
export function normalizeTime(input: string): string | null | undefined {
  const s = input.trim();
  if (!s) return null;
  const m = s.match(/^(\d{1,2})(?:\s?[:.h]\s?(\d{2}))?\s?h?$/i);
  if (!m || Number(m[1]) > 23 || Number(m[2] ?? 0) > 59) return undefined;
  return `${pad(Number(m[1]))}:${m[2] ?? '00'}`;
}

// ---------- Next visit written in a doctor's report ----------

export interface NextVisit {
  /** dd.mm.yyyy; for "za 3 meseca" counted from the report date, so only approximate. */
  date: string;
  /** HH:MM */
  time?: string;
  /** True when the report gives a period ("za 3 meseca") and not a date. */
  approx: boolean;
  /** The report's own words, as read. */
  quote: string;
}

const NUMBER_WORDS: Record<string, number> = {
  jedan: 1,
  jednu: 1,
  jedno: 1,
  dva: 2,
  dve: 2,
  tri: 3,
  cetiri: 4,
  pet: 5,
  sest: 6,
  sedam: 7,
  osam: 8,
  devet: 9,
  deset: 10,
  dvanaest: 12,
};

const VISIT_RE =
  /\b(kontrol[aeuo]|kontrolni pregled|kontrolnom pregledu|ponovni pregled|ponovan pregled|sledeci pregled|naredni pregled|sledeca kontrola|naredna kontrola|zakazan[aoi]?\b|zakazuje se|javiti se|ponovo se javiti|ponovo za)/;
const PERIOD_RE =
  /\bza\s+(\d{1,2}|jedan|jednu|jedno|dva|dve|tri|cetiri|pet|sest|sedam|osam|devet|deset|dvanaest|pola)?\s*-?\s*(dan[a]?|nedelj[aeu]?|sedmic[aeu]?|mesec[ai]?|meseci|godin[aeu]|godinu)\b/;
const TIME_AFTER_RE = /^\.?\s*(?:godine\s*)?(?:,\s*)?(?:u|od|at)?\s*(\d{1,2})(?:[:.](\d{2}))?\s*(?:h|cas|casova|sati)?\b/;

function addPeriod(base: Date, n: number, unit: string): Date {
  const d = new Date(base);
  if (unit.startsWith('dan')) d.setDate(d.getDate() + n);
  else if (unit.startsWith('nedelj') || unit.startsWith('sedmic')) d.setDate(d.getDate() + n * 7);
  else if (unit.startsWith('mesec')) d.setMonth(d.getMonth() + n);
  else d.setFullYear(d.getFullYear() + n);
  return d;
}

/**
 * The next visit a report asks for, usually at its end: "Kontrola za 3 meseca",
 * "Kontrolni pregled 15.03.2027. u 10h", "Zakazan pregled 20.01.2027.".
 * Returns the last such line, with a date or a period; a period is counted from the report date.
 */
export function findNextVisit(text: string, reportDate: string | undefined, today: Date): NextVisit | undefined {
  const lines = text.split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i].trim();
    const f = fold(line);
    const kw = f.match(VISIT_RE);
    if (!kw || kw.index === undefined) continue;
    // Look from the keyword on, and into the next line when the date is printed below it.
    const next = lines[i + 1]?.trim() ?? '';
    const rest = f.slice(kw.index);
    const both = `${rest} ${fold(next)}`;
    const dateM = rest.match(new RegExp(DATE_SRC)) ?? both.match(new RegExp(DATE_SRC));
    const usedNext = !rest.match(new RegExp(DATE_SRC)) && !!dateM;
    if (dateM && dateM.index !== undefined) {
      const date = dateFrom(dateM, 1);
      if (!date) continue;
      const src = usedNext ? both : rest;
      const after = src.slice(dateM.index + dateM[0].length, dateM.index + dateM[0].length + 24);
      const tm = after.match(TIME_AFTER_RE);
      const time =
        tm && Number(tm[1]) <= 23 && Number(tm[2] ?? 0) <= 59 ? `${pad(Number(tm[1]))}:${tm[2] ?? '00'}` : undefined;
      return { date, ...(time ? { time } : {}), approx: false, quote: usedNext ? `${line} ${next}` : line };
    }
    const p = rest.match(PERIOD_RE);
    if (p) {
      const unit = p[2];
      const word = p[1] ?? '1';
      let n = /^\d+$/.test(word) ? Number(word) : (NUMBER_WORDS[word] ?? 1);
      let u = unit;
      // "za pola godine" is six months, "za pola meseca" two weeks.
      if (word === 'pola') [n, u] = unit.startsWith('godin') ? [6, 'mesec'] : [2, 'nedelj'];
      const base = reportDate ? toDate(reportDate) : new Date(today.getFullYear(), today.getMonth(), today.getDate());
      return { date: fmt(addPeriod(base, n, u)), approx: true, quote: line };
    }
  }
  return undefined;
}

// ---------- A referral told by voice ----------

export interface ReferralDraft {
  specialty?: string;
  doctor?: string;
  /** dd.mm.yyyy */
  issuedOn?: string;
  /** dd.mm.yyyy */
  validUntil?: string;
  institution?: string;
}

/** "20.12.2026", "20. 12.", "20. decembra 2026", "20 decembar" → dd.mm.yyyy (year: this one). */
function datesIn(t: string, today: Date): { date: string; index: number; end: number }[] {
  const out: { date: string; index: number; end: number }[] = [];
  const re = /\b(\d{1,2})\s?\.\s?(?:(\d{1,2})\s?\.?|([a-z]+))(?:\s?(\d{4}))?/g;
  for (const m of t.matchAll(re)) {
    const day = Number(m[1]);
    let month: number | undefined;
    if (m[2]) month = Number(m[2]);
    else if (m[3]) {
      const key = Object.keys(MONTHS).find((k) => m[3].startsWith(k.slice(0, 3)));
      month = key ? MONTHS[key] : undefined;
    }
    if (!month || month > 12 || day < 1 || day > 31 || m.index === undefined) continue;
    const year = m[4] ? Number(m[4]) : today.getFullYear();
    out.push({ date: fmt(new Date(year, month - 1, day)), index: m.index, end: m.index + m[0].length });
  }
  return out;
}

/**
 * What a person said about a referral: "Uput za kardiologa, izdala dr Petrović 20. decembra,
 * važi šest meseci, KBC Zvezdara". Everything is a suggestion shown in the form to check.
 */
export function parseReferralDictation(text: string, today: Date): ReferralDraft {
  const t = fold(text).replace(/(\d)\s*\.\s*(?=\d)/g, '$1.');
  const specialty = findSpecialtyIn(text)?.key;
  const doctorM = text.match(
    /\b((?:prim\.?\s*|doc\.?\s*|prof\.?\s*)?(?:dr|doktor(?:ka)?)\.?\s+[A-ZČĆŽŠĐa-zčćžšđ][\p{L}'-]+(?:\s+[A-ZČĆŽŠĐ][\p{L}'-]+)?)/u,
  );
  const doctor = doctorM ? doctorM[1].replace(/^doktor(ka)?/i, 'dr').replace(/\s+/g, ' ').trim() : undefined;

  let issuedOn: string | undefined;
  let validUntil: string | undefined;
  for (const d of datesIn(t, today)) {
    const before = t.slice(Math.max(0, d.index - 16), d.index);
    if (/(vazi do|do|vazenja)\s*$/.test(before.trim()) || /\bdo\s*:?\s*$/.test(before)) validUntil ??= d.date;
    else issuedOn ??= d.date;
  }
  if (!validUntil) {
    const forM = t.match(
      /vazi\s+(?:jos\s+)?(\d{1,2}|jedan|dva|tri|cetiri|pet|sest|sedam|osam|devet|deset|dvanaest)\s+(dan|nedelj|mesec|meseci|godin)/,
    );
    if (forM) {
      const n = /^\d+$/.test(forM[1]) ? Number(forM[1]) : (NUMBER_WORDS[forM[1]] ?? 0);
      const base = issuedOn ? toDate(issuedOn) : new Date(today.getFullYear(), today.getMonth(), today.getDate());
      if (n) validUntil = fmt(addPeriod(base, n, forM[2]));
    }
  }
  if (!issuedOn && /\bdanas\b/.test(t)) issuedOn = fmt(today);

  const instM = text.match(
    /\b((?:KBC|KC|KCS|VMA|UKC|DZ|Dom[ua]? zdravlja|Klini[čc]k[iom]+ centr?[ua]?|Bolnic[ia]|Institut[ua]?|Klinik[ieu]|Poliklinik[ieu])(?:\s+(?:za\s+)?[„"]?[A-ZČĆŽŠĐa-zčćžšđ\d][\p{L}\d."“”-]*){0,3})/u,
  );
  const institution = instM ? instM[1].replace(/[„"“”]/g, '').replace(/[.,]$/, '').trim() : undefined;
  return {
    ...(specialty ? { specialty } : {}),
    ...(doctor ? { doctor } : {}),
    ...(issuedOn ? { issuedOn } : {}),
    ...(validUntil ? { validUntil } : {}),
    ...(institution ? { institution } : {}),
  };
}
