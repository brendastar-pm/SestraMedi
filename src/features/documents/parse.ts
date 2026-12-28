/**
 * Reads the basic facts out of a medical document's OCR text, on the device.
 * It only copies what is written: document type, date, doctor, institution and
 * medicines with dose and schedule. It never judges or interprets results.
 *
 * Pure module: no React/Expo imports, tested in tests/parse.test.ts.
 */
import { findConclusion, isMostlyGraphic } from './measurements.ts';
import { formatResultValue, resultValues, type ResultValue } from '../reports/labs.ts';

export type DocKind =
  | 'specialist_report'
  | 'discharge'
  | 'referral'
  | 'prescription'
  | 'lab_result'
  | 'ecg'
  | 'holter'
  | 'spirometry'
  | 'blood_gas'
  | 'ultrasound'
  | 'imaging'
  | 'other';

export interface Medicine {
  /** As written, e.g. "Concor". */
  name: string;
  /** e.g. "5 mg". */
  dose?: string;
  /** e.g. "1x1 ujutru". */
  schedule?: string;
}

export interface ParsedDocument {
  kind: DocKind;
  /** Values copied as printed (EKG, spirometry, blood pressure…), never judged. */
  measurements: ResultValue[];
  /** The doctor's conclusion, verbatim. */
  conclusion?: string;
  /** Mostly a picture (EKG trace, graph): saved and labelled, not read. */
  graphic: boolean;
  /** dd.mm.yyyy */
  date?: string;
  doctor?: string;
  institution?: string;
  medicines: Medicine[];
}

/** Lowercase and strip Serbian diacritics, for keyword matching only. */
function fold(text: string): string {
  return text.toLowerCase().replace(/đ/g, 'dj').normalize('NFD').replace(/[̀-ͯ]/g, '');
}

const KIND_RULES: [DocKind, RegExp][] = [
  ['discharge', /otpusn[ae] list/],
  ['specialist_report', /izvestaj (lekara )?specijalist|specijalisticki izvestaj|specijalisticki pregled/],
  // Records of a measurement. Checked before referral/lab, after reports that only mention them.
  ['holter', /\bholter/],
  ['ecg', /\b(ekg|elektrokardiogram|ecg)\b/],
  ['spirometry', /spirometr|\bfev1\b|\bpletizmograf|difuzion/],
  ['blood_gas', /gasn[ae] analiz|acido.?bazn|\bpao2\b|\bpco2\b/],
  ['ultrasound', /ultrazvu|ehokardiograf|\beho\b|doppler|dopler/],
  ['imaging', /\brtg\b|rendgen|radiograf|\bct\b|\bmsct\b|skener|magnetn|\bmr (glave|kicme|abdomena|srca)/],
  ['referral', /\buput\b|\buputni|uput za/],
  ['lab_result', /laborator|biohemij|krvna slika|hematolo|nalaz krvi|referentn/],
  ['prescription', /\brecept\b|lekarski recept/],
];

export function detectKind(text: string): DocKind {
  const t = fold(text);
  for (const [kind, re] of KIND_RULES) if (re.test(t)) return kind;
  return 'other';
}

const CYR: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', ђ: 'dj', е: 'e', ж: 'z', з: 'z', и: 'i', ј: 'j', к: 'k', л: 'l', љ: 'lj',
  м: 'm', н: 'n', њ: 'nj', о: 'o', п: 'p', р: 'r', с: 's', т: 't', ћ: 'c', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'c',
  џ: 'dz', ш: 's',
};

/** Lowercase Latin without diacritics, Cyrillic transliterated: for finding words only. */
function plain(text: string): string {
  return fold(text.toLowerCase().replace(/[а-џ]/g, (ch) => CYR[ch] ?? ch));
}

const MONTHS: [RegExp, number][] = [
  [/^januar/, 1], [/^februar/, 2], [/^mart/, 3], [/^april/, 4], [/^maj/, 5], [/^jun(?!i?l)/, 6],
  [/^jul/, 7], [/^avgust|^august/, 8], [/^septemb/, 9], [/^oktob|^octob/, 10], [/^novemb/, 11], [/^decemb/, 12],
];

interface FoundDate {
  date: string;
  at: number;
}

/** Every date in the (plain) text: 3.12.2026, 03/12/26, 3. decembar 2026., 3. decembra 2026. */
function allDates(t: string): FoundDate[] {
  const out: FoundDate[] = [];
  const add = (d: number, m: number, y: string, at: number) => {
    if (d < 1 || d > 31 || m < 1 || m > 12) return;
    const year = y.length === 2 ? `20${y}` : y;
    out.push({ date: `${String(d).padStart(2, '0')}.${String(m).padStart(2, '0')}.${year}`, at });
  };
  for (const m of t.matchAll(/\b(\d{1,2})\s?[./-]\s?(\d{1,2})\s?[./-]\s?(\d{4}|\d{2})\b/g)) add(Number(m[1]), Number(m[2]), m[3], m.index!);
  for (const m of t.matchAll(/\b(\d{1,2})\.?\s+([a-z]{3,10})\.?\s+(\d{4})\b/g)) {
    const month = MONTHS.find(([re]) => re.test(m[2]))?.[1];
    if (month) add(Number(m[1]), month, m[3], m.index!);
  }
  return out.sort((a, b) => a.at - b.at);
}

/** Words just before a date that make it someone's birthday, not the document's date. */
const BIRTH_RE = /(rodjen\w*|rodj\.|r\.\s?|datum rodjenja|dat\.?\s?rodj\w*|god\w*\.? rodjenja|jmbg|born|date of birth|dob)\W{0,12}$/;
/** Words just before a date that name it as the document's date. */
const LABEL_RE = /(datum( izdavanja| pregleda| izvestaja| prijema| otpusta| uzorkovanja| izdav\w*)?|dana|izdato|izdat|date( of issue)?|propisano)\s*:?\s*$/;
/** "Beograd, 28.12.2026.": a place and a comma right before the date. */
const PLACE_RE = /(^|\n)\s*[a-z][a-z ]{2,30},\s*$/;

/**
 * The date the document was written, as dd.mm.yyyy: one named "Datum:" (or "Beograd, …") first,
 * else the first date that is not a birthday. Latin and Cyrillic.
 */
export function findDate(text: string): string | undefined {
  const t = plain(text);
  const dates = allDates(t);
  const before = (d: FoundDate) => t.slice(Math.max(0, d.at - 40), d.at);
  const named = dates.find((d) => LABEL_RE.test(before(d)) && !BIRTH_RE.test(before(d)));
  if (named) return named.date;
  const placed = dates.find((d) => PLACE_RE.test(before(d)));
  if (placed) return placed.date;
  return dates.find((d) => !BIRTH_RE.test(before(d)))?.date;
}

/** dd.mm.yyyy → yyyy-mm-dd, for sorting. */
export function isoOf(dmy: string | undefined): string | undefined {
  const m = dmy?.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : undefined;
}

const NAME = "[A-ZČĆŽŠĐ][a-zčćžšđ'-]+";
const DOCTOR_RE = new RegExp(
  `\\b((?:(?:prim|doc|prof|ass?)\\.?\\s*)?dr\\.?(?:\\s*(?:med|sci)\\.?)*)\\s+(${NAME}(?:\\s+${NAME})?)`,
  'i',
);

export function findDoctor(text: string): string | undefined {
  // Institutions are often named after doctors ("Dom zdravlja Dr Simo Milošević").
  const lines = text.split(/\r?\n/).filter((l) => !INSTITUTION_RE.test(fold(l)));
  const m = lines.join('\n').match(DOCTOR_RE);
  if (!m) return undefined;
  const title = m[1].replace(/\s+/g, ' ').replace(/\.$/, '');
  return `${title.charAt(0).toLowerCase()}${title.slice(1)} ${m[2]}`;
}

const INSTITUTION_RE =
  /(dom zdravlja|klinicki centar|klinicko-bolnicki centar|kbc|kcs|opsta bolnica|bolnica|institut|klinika|zavod za|poliklinika|ordinacija|apoteka)/;

export function findInstitution(text: string): string | undefined {
  for (const line of text.split(/\r?\n/)) {
    if (INSTITUTION_RE.test(fold(line))) {
      const clean = line.replace(/\s+/g, ' ').trim();
      if (clean.length >= 4) return clean.slice(0, 80);
    }
  }
  return undefined;
}

// A dose unit that is not part of a lab unit like "mg/dl" or "g/L".
const DOSE_RE = /(\d+(?:[.,]\d+)?)\s?(mg|mcg|µg|ug|g|ml|ij|i\.j\.|iu)(?![\p{L}/])/iu;
const SCHEDULE_RE =
  /(\d\s?[x×]\s?\d+(?:[.,/]\d+)?(?:\s?(?:tbl|tableta|kaps|kapsula)\.?)?|(?:po\s)?\d\/\d\s?(?:tbl|tablete)?|ujutru|ujutro|u podne|uveče|uvece|pre spavanja|pre jela|posle jela|natašte|nataste|dnevno|nedeljno|trajno)/giu;
const PREFIX_RE = /^(?:th|terapija|tbl|tab|caps|kaps|sol|amp|gtt|rp)\.?:?\s*/i;
const NOT_A_MEDICINE = /^(?:th|terapija|datum|dijagnoza|anamneza|nalaz|preporuka|kontrola|uput|dr)$/i;

/** Medicines written as "Concor 5 mg 1x1 ujutru", one or more per line. */
export function findMedicines(text: string): Medicine[] {
  const found: Medicine[] = [];
  const seen = new Set<string>();
  const parts = text.split(/\r?\n|;|,(?!\d)/);
  for (const raw of parts) {
    let part = raw.replace(/\s+/g, ' ').trim();
    const dose = part.match(DOSE_RE);
    if (!dose || dose.index === undefined) continue;
    // The name is the last one or two words before the dose.
    let before = part.slice(0, dose.index).trim();
    for (let i = 0; i < 3; i++) before = before.replace(PREFIX_RE, '');
    before = before.replace(/^.*:\s*/, '');
    const words = before.split(' ').filter((w) => /^[\p{L}][\p{L}\d-]*$/u.test(w));
    if (words.length === 0) continue;
    const nameWords = words.slice(-2).filter((w) => !NOT_A_MEDICINE.test(w));
    if (nameWords.length === 0) continue;
    // Two words when the first is capitalized: "Aspirin protect", "Concor Cor".
    const name =
      nameWords.length === 2 && /^[\p{Lu}]/u.test(nameWords[0]) ? nameWords.join(' ') : nameWords[nameWords.length - 1];
    if (!/^[\p{Lu}]/u.test(name) && name.length < 4) continue;
    part = part.slice(dose.index + dose[0].length);
    const schedule = (part.match(SCHEDULE_RE) ?? []).map((s) => s.replace(/\s?×\s?/, 'x').trim());
    const key = fold(name);
    if (seen.has(key)) continue;
    seen.add(key);
    found.push({
      name,
      dose: `${dose[1].replace(',', '.')} ${dose[2].toLowerCase()}`,
      ...(schedule.length ? { schedule: schedule.join(' ') } : {}),
    });
  }
  return found;
}

// Records that are often only a trace or an image with a few printed numbers.
const GRAPHIC_KINDS: DocKind[] = ['ecg', 'holter', 'spirometry', 'ultrasound', 'imaging'];

export function parseDocument(text: string): ParsedDocument {
  const date = findDate(text);
  const doctor = findDoctor(text);
  const institution = findInstitution(text);
  const conclusion = findConclusion(text);
  const kind = detectKind(text);
  return {
    kind,
    measurements: resultValues(text),
    ...(conclusion ? { conclusion } : {}),
    graphic: GRAPHIC_KINDS.includes(kind) && isMostlyGraphic(text),
    ...(date ? { date } : {}),
    ...(doctor ? { doctor } : {}),
    ...(institution ? { institution } : {}),
    medicines: findMedicines(text),
  };
}

export type Lang = 'sr' | 'en';

const KIND_LABEL: Record<Lang, Record<DocKind, string>> = {
  sr: {
    specialist_report: 'izveštaj lekara specijaliste',
    discharge: 'otpusna lista',
    referral: 'uput',
    prescription: 'recept',
    lab_result: 'laboratorijski nalaz',
    ecg: 'EKG',
    holter: 'Holter',
    spirometry: 'spirometrija',
    blood_gas: 'gasne analize krvi',
    ultrasound: 'ultrazvuk',
    imaging: 'snimak (RTG, CT, MR)',
    other: 'medicinski dokument',
  },
  en: {
    specialist_report: 'specialist report',
    discharge: 'discharge summary',
    referral: 'referral',
    prescription: 'prescription',
    lab_result: 'lab result',
    ecg: 'ECG',
    holter: 'Holter',
    spirometry: 'spirometry',
    blood_gas: 'blood gas analysis',
    ultrasound: 'ultrasound',
    imaging: 'imaging (X-ray, CT, MRI)',
    other: 'medical document',
  },
};

export function kindLabel(kind: DocKind, lang: Lang): string {
  return KIND_LABEL[lang][kind];
}

export function formatMedicine(m: Medicine): string {
  return [m.name, m.dose, m.schedule].filter(Boolean).join(' ');
}

/**
 * The nurse's reply after a document is saved: only what was read, no interpretation.
 * `textFound` is false when OCR found no text (blurred photo, unsupported file).
 */
export function documentSummary(
  doc: ParsedDocument,
  opts: { lang: Lang; name: string; textFound: boolean; unsupported?: boolean; therapyCount?: number },
): string {
  const { lang, name, textFound, unsupported, therapyCount = 0 } = opts;
  const sr = lang === 'sr';
  const lines: string[] = [
    sr
      ? `Primila sam dokument „${name}“ i sačuvala ga samo na ovom telefonu.`
      : `I received the document "${name}" and saved it only on this phone.`,
  ];
  if (unsupported) {
    lines.push(
      sr
        ? 'Za ovu vrstu fajla još ne umem da pročitam tekst. Čitam slike i PDF; možete i da slikate dokument.'
        : 'I cannot read text from this kind of file yet. I read pictures and PDFs; you can also photograph the document.',
    );
    return lines.join('\n');
  }
  const graphicNote = sr
    ? 'Ako je ovo grafički zapis (EKG kriva, grafikon, snimak), aplikacija ga ne čita i ne tumači – to radi lekar. Ako želite, u dokumentu (meni → Dokumenti) možete da zapišete pitanje za lekara.'
    : 'If this is a graphic record (an ECG trace, a graph, a scan), the app does not read or interpret it – the doctor does. If you like, you can write down a question for the doctor in the document (menu → Documents).';
  if (!textFound) {
    lines.push(
      sr
        ? 'Nisam uspela da pročitam tekst. Ako je dokument sa tekstom, pokušajte da ga slikate oštrije, ravno i pri dobrom svetlu.'
        : 'I could not read the text. If the document has text, try a sharper photo, taken straight on and in good light.',
    );
    lines.push(graphicNote);
    return lines.join('\n');
  }
  lines.push(sr ? 'Ovo sam pročitala:' : 'This is what I read:');
  lines.push(`• ${sr ? 'Vrsta' : 'Type'}: ${kindLabel(doc.kind, lang)}`);
  if (doc.date) lines.push(`• ${sr ? 'Datum' : 'Date'}: ${doc.date}.`);
  if (doc.doctor) lines.push(`• ${sr ? 'Lekar' : 'Doctor'}: ${doc.doctor}`);
  if (doc.institution) lines.push(`• ${sr ? 'Ustanova' : 'Institution'}: ${doc.institution}`);
  if (doc.medicines.length) {
    lines.push(`• ${sr ? 'Lekovi' : 'Medicines'}:`);
    for (const m of doc.medicines) lines.push(`   – ${formatMedicine(m)}`);
  }
  if (doc.measurements.length) {
    lines.push(`• ${sr ? 'Pročitane vrednosti' : 'Values read'}:`);
    for (const m of doc.measurements.slice(0, 10)) {
      const marked = m.flag ? (sr ? ' – označeno na nalazu' : ' – marked on the report') : '';
      lines.push(`   – ${formatResultValue(m, 'ref.')}${marked}`);
    }
    if (doc.measurements.length > 10) lines.push(`   … (${doc.measurements.length - 10})`);
  }
  if (doc.conclusion) lines.push(`• ${sr ? 'Zaključak lekara' : "Doctor's conclusion"}: „${doc.conclusion}“`);
  if (doc.measurements.length || doc.conclusion) {
    lines.push(
      sr
        ? 'Vrednosti i zaključak samo prepisujem kako su odštampani; šta znače objašnjava vaš lekar.'
        : 'I only copy the values and conclusion as printed; your doctor explains what they mean.',
    );
  }
  if (doc.graphic) lines.push(graphicNote);
  if (therapyCount > 0) {
    lines.push(
      sr
        ? `Stavke terapije iz dokumenta (${therapyCount}) upisala sam u „Lekovi“, a predlog rasporeda je u „Danas“. Raspored sledi samo uputstva lekara iz dokumenta.`
        : `I added the therapy items from the document (${therapyCount}) to "Medicines", and a suggested schedule is in "Today". It follows only the doctor's written instructions.`,
    );
  }
  lines.push(
    sr
      ? 'Proverite da li sam dobro pročitala. Ceo tekst je u meniju, pod „Dokumenti“.'
      : 'Please check that I read it correctly. The full text is in the menu, under "Documents".',
  );
  return lines.join('\n');
}

/** One line, never longer than `max` characters. */
function short(s: string, max: number): string {
  const one = s.replace(/\s+/g, ' ').trim();
  return one.length <= max ? one : `${one.slice(0, max - 1).replace(/\s+\S*$/, '')}…`;
}

/**
 * What Mila says in the chat about a new document: a few short lines, never the text itself.
 * What was read (values, conclusion, medicines) is on the document's page, behind "Otvori".
 */
export function chatSummary(
  doc: ParsedDocument,
  opts: { lang: Lang; textFound: boolean; unsupported?: boolean },
): string {
  const sr = opts.lang === 'sr';
  const lines = [sr ? 'Primila sam dokument i sačuvala ga samo na ovom telefonu.' : 'I received the document and saved it only on this phone.'];
  if (opts.unsupported) {
    lines.push(sr ? 'Tekst iz ove vrste fajla još ne umem da pročitam; možete i da slikate dokument.' : 'I cannot read text from this kind of file yet; you can also photograph the document.');
    return lines.join('\n');
  }
  if (!opts.textFound) {
    lines.push(sr ? 'Tekst nisam uspela da pročitam. Ako je dokument sa tekstom, slikajte ga oštrije, ravno i pri dobrom svetlu.' : 'I could not read the text. If it has text, take a sharper photo, straight on and in good light.');
    return lines.join('\n');
  }
  const head = [kindLabel(doc.kind, opts.lang), doc.date ? `${doc.date}.` : sr ? 'datum nije pročitan' : 'date not read'];
  if (doc.doctor) head.push(doc.doctor);
  lines.push(short(head.map((h, i) => (i === 0 ? h.charAt(0).toUpperCase() + h.slice(1) : h)).join(' · '), 120));
  if (doc.institution) lines.push(short(doc.institution, 70));
  const found: string[] = [];
  const n = doc.measurements.length;
  if (n) found.push(sr ? `${n} ${n === 1 ? 'vrednost' : n < 5 ? 'vrednosti' : 'vrednosti'}` : `${n} value${n === 1 ? '' : 's'}`);
  if (doc.conclusion) found.push(sr ? 'zaključak lekara' : "the doctor's conclusion");
  const m = doc.medicines.length;
  if (m) found.push(sr ? `${m} ${m === 1 ? 'lek' : m < 5 ? 'leka' : 'lekova'}` : `${m} medicine${m === 1 ? '' : 's'}`);
  if (found.length) lines.push(sr ? `Pročitala sam: ${found.join(', ')}.` : `I read: ${found.join(', ')}.`);
  if (doc.graphic) lines.push(sr ? 'Grafički zapis (kriva, snimak) ne čitam i ne tumačim – to radi lekar.' : 'I do not read or interpret a graphic record (a trace, a scan) – the doctor does.');
  lines.push(sr ? 'Sve što sam pročitala je u dokumentu – otvorite ga i proverite da li je tačno.' : 'Everything I read is in the document – open it and check it is right.');
  return lines.join('\n');
}
