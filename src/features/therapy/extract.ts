/**
 * Finds the therapy a doctor wrote in a document: medicines, diet, activity, monitoring and
 * other instructions (oxygen, inhalations…). Everything is copied as written; the diagnosis is
 * copied verbatim and never inferred. Nothing here judges whether a therapy is right.
 *
 * Pure module: no React/Expo imports, tested in tests/therapy.test.ts.
 */
import { findMedicines } from '../documents/parse.ts';

export type TherapyKind = 'medication' | 'diet' | 'activity' | 'monitoring' | 'other';

export interface TherapyDraft {
  kind: TherapyKind;
  /** "Concor", or the instruction itself for non-medicines ("Izbegavati so"). */
  name: string;
  /** "5 mg" */
  dose?: string;
  /** The doctor's instructions after the dose, verbatim: "1x1 ujutru posle jela 10 dana". */
  instructions: string;
  /** The whole line the item came from, for checking. */
  sourceLine: string;
  /** True when the app is not sure it read the item correctly. */
  needsReview: boolean;
}

/** Lowercase and strip Serbian diacritics, for keyword matching only. */
export function fold(text: string): string {
  return text.toLowerCase().replace(/đ/g, 'dj').normalize('NFD').replace(/[̀-ͯ]/g, '');
}

const DIAGNOSIS_RE = /^\s*(?:dg|dijagnoz[ae]|uputna dijagnoza|zavrsna dijagnoza)\b\.?\s*:?\s*(.+)$/i;

/** The diagnosis lines, verbatim ("I10 Hipertenzija"). Several are joined with "; ". */
export function findDiagnosis(text: string): string | undefined {
  const found: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const m = fold(line).match(DIAGNOSIS_RE);
    if (!m) continue;
    // Take the same span from the original line, keeping its letters and capitals.
    const value = line
      .slice(line.length - m[1].length)
      .replace(/\s+/g, ' ')
      .trim();
    if (value && !found.includes(value)) found.push(value);
  }
  return found.length ? found.join('; ') : undefined;
}

// Lines that describe the patient's past or findings, not what to do.
const NOT_INSTRUCTION =
  /^\s*(dg|dijagnoz|anamnez|nalaz|status|ekg|rtg|eho|zakljucak|misljenje|pacijent|ime i prezime|datum|jmbg|lbo|adresa|kontrola|kontrolni pregled|uput|potpis|lekar|prim|dr\b)/;

const KIND_RULES: [TherapyKind, RegExp][] = [
  ['other', /(kiseonik|oksigen|inhalac|inhaler|aerosol|cpap|bipap|oblog|zavoj|kompresivn|carap)/],
  ['monitoring', /(meri(ti|te)|merenje|izmeri|pratiti|kontrolisati (pritisak|secer|tezinu|puls)|dnevnik|samokontrol)/],
  [
    'diet',
    /(ishran|dijet|neslan|\bso\b|\bsoli\b|slan[aoeu]|secer|slatk|masn|tecnost|unos (vode|tecnosti|soli|kalorij)|\bvoc|povrc|alkohol|kafa|\bobrok|integraln)/,
  ],
  [
    'activity',
    /(setnj|hodanj|\bhoda|fizick|vezb|aktivnost|mirovanj|odmor|\bspavanj|pusenj|ne pusi|napor|plivanj|disajn|rehabilit|tezak rad|dizanje teret)/,
  ],
];

// Words that make a line an instruction rather than a description.
const INSTRUCTION_RE =
  /(izbegava|smanji|poveca|ogranic|preporu|savet|redovn|svakodnevn|dnevno|nedeljno|\bne\b|treba|nastavi|uzima|\bpiti|jesti|konzumir|meri|izmeri|prati|\d+\s?(min|h|sat|l\/min)|primenjivati|koristiti)/;

const PREFIX_RE = /^\s*(?:[-–•*·]|\d+[.)])?\s*(?:preporuk[ae]|savet|saveti|th|terapija|nastaviti)\s*[:.-]?\s*/i;

function clean(line: string): string {
  return line.replace(/\s+/g, ' ').trim();
}

/** The medicine's own text: everything after its dose ("1x1 ujutru posle jela"). */
function afterDose(part: string, name: string, dose: string): string {
  const number = dose.split(' ')[0].replace('.', '[.,]');
  const re = new RegExp(`${number}\\s?[\\p{L}.]+`, 'iu');
  const fromName = part.slice(Math.max(0, part.indexOf(name)));
  const m = fromName.match(re);
  if (!m || m.index === undefined) return '';
  return clean(fromName.slice(m.index + m[0].length)).replace(/^[,;:.\s-]+/, '');
}

/** Every therapy item written in the document's text. */
export function extractTherapy(text: string): TherapyDraft[] {
  const items: TherapyDraft[] = [];
  const seen = new Set<string>();
  for (const rawLine of text.split(/\r?\n/)) {
    const line = clean(rawLine);
    if (line.length < 3) continue;
    const folded = fold(line);
    if (NOT_INSTRUCTION.test(folded.replace(PREFIX_RE, ''))) continue;

    // Medicines: one or more per line, separated by ";" or ",".
    const found = line.split(/;|,(?!\d)/).flatMap((part) => findMedicines(part).map((m) => ({ m, part })));
    const foundMedicine = found.length > 0;
    for (const { m, part } of found) {
      if (m.name.length < 3) continue;
      const key = `med:${fold(m.name)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      // One medicine on the line: the rest of the line ("…, trajno") belongs to it.
      const instructions = afterDose(found.length === 1 ? line : part, m.name, m.dose ?? '');
      items.push({
        kind: 'medication',
        name: m.name,
        ...(m.dose ? { dose: m.dose } : {}),
        instructions,
        sourceLine: line,
        // Without "1x1", "2x1", "na 8 h" or "nedeljno" we cannot tell how often.
        needsReview: !/(\d\s?[x×]\s?\d|na \d+\s?h|svakih|nedeljno|dnevno|po potrebi|jednom|dva puta|tri puta)/.test(
          fold(instructions),
        ),
      });
    }
    if (foundMedicine) continue;

    // Other instructions: diet, activity, monitoring, oxygen…
    const kind = KIND_RULES.find(([, re]) => re.test(folded))?.[0];
    if (!kind || !INSTRUCTION_RE.test(folded)) continue;
    const name = clean(line.replace(PREFIX_RE, '')).replace(/[.;]$/, '');
    const key = `${kind}:${fold(name)}`;
    if (seen.has(key) || name.length < 4) continue;
    seen.add(key);
    items.push({
      kind,
      name: name.length > 90 ? `${name.slice(0, 87)}…` : name,
      instructions: name,
      sourceLine: line,
      needsReview: name.length > 90,
    });
  }
  return items;
}
