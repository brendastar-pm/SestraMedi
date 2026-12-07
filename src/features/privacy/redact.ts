/**
 * Removes personal identifiers from text before it may leave the device
 * (for example, before a cloud AI model explains a medical report).
 *
 * Runs fully on the device. Pure function, no dependencies.
 */

export type RedactionKind = 'JMBG' | 'LBO' | 'TELEFON' | 'EMAIL' | 'IME';

export interface RedactionResult {
  text: string;
  /** How many identifiers of each kind were replaced. */
  counts: Record<RedactionKind, number>;
}

export interface RedactOptions {
  /** Names, surnames and addresses known from the patient profile. */
  knownNames?: string[];
}

const PATTERNS: Array<[RedactionKind, RegExp]> = [
  ['EMAIL', /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu],
  // JMBG: 13 digits. LBO: 11 digits. Checked longest first.
  ['JMBG', /(?<!\d)\d{13}(?!\d)/g],
  ['LBO', /(?<!\d)\d{11}(?!\d)/g],
  // Serbian phone numbers: +381 / 00381 / 0, with optional spaces, slashes or dashes.
  ['TELEFON', /(?<![\d+])(?:\+381|00381|0)[\s/-]?\d{2,3}(?:[\s/-]?\d{2,4}){2,3}(?!\d)/g],
];

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function redact(input: string, options: RedactOptions = {}): RedactionResult {
  const counts: Record<RedactionKind, number> = { JMBG: 0, LBO: 0, TELEFON: 0, EMAIL: 0, IME: 0 };
  let text = input;

  for (const [kind, pattern] of PATTERNS) {
    text = text.replace(pattern, () => {
      counts[kind] += 1;
      return `[${kind}]`;
    });
  }

  const names = (options.knownNames ?? [])
    .map((n) => n.trim())
    .filter((n) => n.length >= 2)
    .sort((a, b) => b.length - a.length);
  for (const name of names) {
    const pattern = new RegExp(`(?<![\\p{L}])${escapeRegExp(name)}(?![\\p{L}])`, 'giu');
    text = text.replace(pattern, () => {
      counts.IME += 1;
      return '[IME]';
    });
  }

  return { text, counts };
}
