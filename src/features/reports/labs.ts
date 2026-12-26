/**
 * Results ("nalazi"): lab values with the units, reference ranges and flags printed on the report,
 * the date the sample or measurement was taken, and values of one quantity over time.
 *
 * The app never judges a value. A value is highlighted only when the report itself flags it
 * (H, L, ↑, ↓, *, "povišeno", "sniženo"); reference ranges are shown only as printed.
 *
 * Pure module: no React/Expo imports, tested in tests/reports.test.ts.
 */
import { metricKey } from './metrics.ts';
import type { DocKind } from '../documents/parse.ts';
import { extractMeasurements, type Measurement } from '../documents/measurements.ts';

export const RESULT_KINDS: DocKind[] = [
  'lab_result',
  'ecg',
  'holter',
  'spirometry',
  'blood_gas',
  'ultrasound',
  'imaging',
];

export function isResult(kind: DocKind): boolean {
  return RESULT_KINDS.includes(kind);
}

export interface ResultValue extends Measurement {
  /** The reference range as printed: "120 - 160", "< 5,2". */
  range?: string;
  /** The flag as printed by the lab: "H", "L", "↑", "↓", "*", "povišeno"… */
  flag?: string;
}

function fold(text: string): string {
  return text.toLowerCase().replace(/đ/g, 'dj').normalize('NFD').replace(/[̀-ͯ]/g, '');
}

const NUM = '\\d+(?:[.,]\\d+)?';
const FLAG = '(?:H|L|HH|LL|↑|↓|\\*|\\+|povišen[oa]?|povisen[oa]?|snižen[oa]?|snizen[oa]?)';
const UNIT =
  '(?:x?\\s?10\\^?\\d+\\/L|10\\^\\d+\\/L|mmol\\/L|µmol\\/L|umol\\/L|mol\\/L|g\\/L|g\\/dL|mg\\/dL|mg\\/L|ng\\/mL|pg\\/mL|µg\\/L|ug\\/L|U\\/L|IU\\/L|IJ\\/L|mU\\/L|mIU\\/L|fL|pg|%|mm\\/h|mm\\/1h|s|sec|kPa|mmHg|L|l|ml)';

// "Hemoglobin  112  L  g/L  120 - 160", "Glukoza 7,2 mmol/L H 3,9-6,1", "HbA1c 6,1 % < 6,0"
const LAB_LINE = new RegExp(
  `^\\s*([\\p{L}][\\p{L}\\d .()/-]{1,40}?)\\s*:?\\s+(${NUM})\\s*(${FLAG})?\\s*(${UNIT})?\\s*(${FLAG})?\\s*` +
    `((?:${NUM}\\s*[-–]\\s*${NUM})|(?:[<>≤≥]\\s*${NUM}))?\\s*(${FLAG})?\\s*$`,
  'u',
);

// Lines that look like "label number" but are not results.
const NOT_A_VALUE =
  /^(datum|vreme|broj|br\.?|jmbg|lbo|tel|telefon|godina|godine|starost|soba|krevet|protokol|uzorak|strana|str|pacijent|ime|adresa|lekar|kontrola|th|terapija|dr|prim)\b/;

/** Lab values, one per line, with printed unit, range and flag. */
export function extractLabValues(text: string): ResultValue[] {
  const out: ResultValue[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\s+/g, ' ').trim();
    const m = line.match(LAB_LINE);
    if (!m) continue;
    const label = m[1].trim().replace(/[\s:.-]+$/, '');
    // A standalone number inside the label means two values were run together ("Hemoglobin 124 g/lL 120").
    if (label.length < 2 || /\s\d/.test(label) || NOT_A_VALUE.test(fold(label))) continue;
    // "1,85 L" with no other unit: L is liters, not the "low" flag.
    if (m[3] === 'L' && !m[4] && !m[5]) {
      m[4] = 'L';
      m[3] = undefined as unknown as string;
    }
    // A value needs a unit or a printed range, otherwise it is probably not a result.
    if (!m[4] && !m[6]) continue;
    const flag = m[3] ?? m[5] ?? m[7];
    out.push({
      label,
      value: m[2],
      ...(m[4] ? { unit: m[4].replace(/\s/g, '') } : {}),
      ...(m[6] ? { range: m[6].replace(/\s*([-–])\s*/, ' – ').replace(/([<>≤≥])\s*/, '$1 ') } : {}),
      ...(flag ? { flag } : {}),
    });
  }
  return out;
}

/** All values on a result: measurements (EKG, spirometry…) and lab lines, each label once. */
export function resultValues(text: string): ResultValue[] {
  const seen = new Set<string>();
  const out: ResultValue[] = [];
  for (const v of [...extractLabValues(text), ...extractMeasurements(text)]) {
    const key = fold(v.label);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(v);
  }
  return out;
}

/** "Hemoglobin 112 g/L L (ref. 120 – 160)" */
export function formatResultValue(v: ResultValue, refLabel: string): string {
  return [
    `${v.label} ${v.value}${v.unit ? ` ${v.unit}` : ''}`,
    v.flag ? ` ${v.flag}` : '',
    v.range ? ` (${refLabel} ${v.range})` : '',
  ].join('');
}

/** Highlighted only when the report itself flagged the value. */
export function isFlagged(v: ResultValue): boolean {
  return !!v.flag;
}

export interface TakenDate {
  /** dd.mm.yyyy */
  date: string;
  /** "taken": the sample/measurement date was printed; "issued": only the report date. */
  source: 'taken' | 'issued';
}

const DATE = '(\\d{1,2})[./-](\\d{1,2})[./-](\\d{4}|\\d{2})';
const TAKEN_RE = new RegExp(
  `(?:datum|vreme)\\s+(?:i\\s+vreme\\s+)?(?:uzorkovanja|uzimanja(?:\\s+uzorka)?|prijema(?:\\s+uzorka)?|vadjenja|pregleda|snimanja|merenja|izvodjenja)\\s*:?\\s*${DATE}`,
);
const ANY_DATE = new RegExp(`\\b${DATE}\\b`);

function toDate(m: RegExpMatchArray, offset: number): string | undefined {
  const d = Number(m[offset]);
  const mo = Number(m[offset + 1]);
  if (d < 1 || d > 31 || mo < 1 || mo > 12) return undefined;
  const y = m[offset + 2].length === 2 ? `20${m[offset + 2]}` : m[offset + 2];
  return `${String(d).padStart(2, '0')}.${String(mo).padStart(2, '0')}.${y}`;
}

/** The date the sample or measurement was taken, else the report date, else nothing. */
export function findTakenDate(text: string): TakenDate | undefined {
  const t = fold(text);
  const taken = t.match(TAKEN_RE);
  if (taken) {
    const date = toDate(taken, 1);
    if (date) return { date, source: 'taken' };
  }
  const any = t.match(ANY_DATE);
  if (any) {
    const date = toDate(any, 1);
    if (date) return { date, source: 'issued' };
  }
  return undefined;
}

/** "1,85" → 1.85; "140/90" → 140 (the first number). */
export function numeric(value: string): number | undefined {
  const m = value.match(/\d+(?:[.,]\d+)?/);
  return m ? Number(m[0].replace(',', '.')) : undefined;
}

/** "120 – 160" → [120, 160]; "< 5,2" → [undefined, 5.2]. */
export function rangeBounds(range: string | undefined): [number | undefined, number | undefined] | undefined {
  if (!range) return undefined;
  const two = range.match(/(\d+(?:[.,]\d+)?)\s*[–-]\s*(\d+(?:[.,]\d+)?)/);
  if (two) return [Number(two[1].replace(',', '.')), Number(two[2].replace(',', '.'))];
  const one = range.match(/([<>≤≥])\s*(\d+(?:[.,]\d+)?)/);
  if (!one) return undefined;
  const n = Number(one[2].replace(',', '.'));
  return one[1] === '<' || one[1] === '≤' ? [undefined, n] : [n, undefined];
}

export interface ResultEntry {
  documentId: number;
  kind: DocKind;
  date?: TakenDate;
  values: ResultValue[];
}

export interface SeriesPoint {
  documentId: number;
  date: string;
  /** Days since 1970, for placing the point on the time axis. */
  day: number;
  value: number;
  printed: string;
  flag?: string;
  range?: [number | undefined, number | undefined];
}

export interface Series {
  label: string;
  unit?: string;
  points: SeriesPoint[];
}

function dayNumber(ddmmyyyy: string): number {
  const [d, m, y] = ddmmyyyy.split('.').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86400000);
}

/** Labels measured in at least one result, sorted by how often they appear. */
export function measuredLabels(entries: ResultEntry[]): string[] {
  const count = new Map<string, { label: string; n: number }>();
  for (const e of entries) {
    for (const v of e.values) {
      const k = metricKey(v.label);
      const c = count.get(k) ?? { label: v.label, n: 0 };
      c.n += 1;
      count.set(k, c);
    }
  }
  return [...count.values()].sort((a, b) => b.n - a.n || a.label.localeCompare(b.label)).map((c) => c.label);
}

/**
 * The same quantity over time, oldest first. Values in different units are never mixed:
 * there is one series per unit.
 */
export function seriesFor(entries: ResultEntry[], label: string): Series[] {
  const byUnit = new Map<string, Series>();
  for (const e of entries) {
    if (!e.date) continue;
    for (const v of e.values) {
      if (metricKey(v.label) !== metricKey(label)) continue;
      const value = numeric(v.value);
      if (value === undefined) continue;
      const unitKey = fold(v.unit ?? '');
      const s = byUnit.get(unitKey) ?? { label: v.label, ...(v.unit ? { unit: v.unit } : {}), points: [] };
      const range = rangeBounds(v.range);
      s.points.push({
        documentId: e.documentId,
        date: e.date.date,
        day: dayNumber(e.date.date),
        value,
        printed: v.value,
        ...(v.flag ? { flag: v.flag } : {}),
        ...(range ? { range } : {}),
      });
      byUnit.set(unitKey, s);
    }
  }
  const out = [...byUnit.values()];
  for (const s of out) s.points.sort((a, b) => a.day - b.day);
  return out.sort((a, b) => b.points.length - a.points.length);
}
