/**
 * Reads the basic facts out of a medical document's OCR text, on the device.
 * It only copies what is written: document type, date, doctor, institution and
 * medicines with dose and schedule. It never judges or interprets results.
 *
 * Pure module: no React/Expo imports, tested in tests/parse.test.ts.
 */

export type DocKind =
  | 'specialist_report'
  | 'discharge'
  | 'referral'
  | 'prescription'
  | 'lab_result'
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
  ['referral', /\buput\b|\buputni|uput za/],
  ['lab_result', /laborator|biohemij|krvna slika|hematolo|nalaz krvi|referentn/],
  ['prescription', /\brecept\b|lekarski recept/],
];

export function detectKind(text: string): DocKind {
  const t = fold(text);
  for (const [kind, re] of KIND_RULES) if (re.test(t)) return kind;
  return 'other';
}

/** First date in the text, as dd.mm.yyyy. Accepts 3.12.2026, 03/12/2026, 03.12.26. */
export function findDate(text: string): string | undefined {
  const m = text.match(/\b(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})\b/);
  if (!m) return undefined;
  const day = Number(m[1]);
  const month = Number(m[2]);
  if (day < 1 || day > 31 || month < 1 || month > 12) return undefined;
  const year = m[3].length === 2 ? `20${m[3]}` : m[3];
  return `${String(day).padStart(2, '0')}.${String(month).padStart(2, '0')}.${year}`;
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
      nameWords.length === 2 && /^[\p{Lu}]/u.test(nameWords[0])
        ? nameWords.join(' ')
        : nameWords[nameWords.length - 1];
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

export function parseDocument(text: string): ParsedDocument {
  const date = findDate(text);
  const doctor = findDoctor(text);
  const institution = findInstitution(text);
  return {
    kind: detectKind(text),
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
    other: 'medicinski dokument',
  },
  en: {
    specialist_report: 'specialist report',
    discharge: 'discharge summary',
    referral: 'referral',
    prescription: 'prescription',
    lab_result: 'lab result',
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
  if (!textFound) {
    lines.push(
      sr
        ? 'Nisam uspela da pročitam tekst. Pokušajte da ga slikate oštrije, ravno i pri dobrom svetlu.'
        : 'I could not read the text. Try a sharper photo, taken straight on and in good light.',
    );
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
  if (therapyCount > 0) {
    lines.push(
      sr
        ? `Stavke terapije iz dokumenta (${therapyCount}) upisala sam na stranicu „Terapija“, a predlog rasporeda je u „Dnevni raspored“. Raspored sledi samo uputstva lekara iz dokumenta.`
        : `I added the therapy items from the document (${therapyCount}) to "Therapy", and a suggested schedule is in "Daily schedule". It follows only the doctor's written instructions.`,
    );
  }
  lines.push(
    sr
      ? 'Proverite da li sam dobro pročitala. Ceo tekst je u meniju, pod „Dokumenti“.'
      : 'Please check that I read it correctly. The full text is in the menu, under "Documents".',
  );
  return lines.join('\n');
}
