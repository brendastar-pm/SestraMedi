/**
 * One name for one measured quantity, however a lab prints it ("HGB", "Hb", "Hemoglobin"),
 * and the latest value of each. Pure: tested in tests/metrics.test.ts.
 * Nothing here judges a value: ranges and flags are only those printed on the report.
 */
import type { ResultEntry } from './labs.ts';

function fold(text: string): string {
  return text
    .toLowerCase()
    .replace(/đ/g, 'dj')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

// [key, Serbian name, English name, printed forms (folded)]
const METRICS: [string, string, string, string[]][] = [
  ['hemoglobin', 'Hemoglobin', 'Haemoglobin', ['hemoglobin', 'hgb', 'hb', 'haemoglobin']],
  ['erythrocytes', 'Eritrociti', 'Red blood cells', ['eritrociti', 'er', 'rbc', 'erc']],
  ['leukocytes', 'Leukociti', 'White blood cells', ['leukociti', 'le', 'wbc', 'lkc']],
  ['platelets', 'Trombociti', 'Platelets', ['trombociti', 'tr', 'plt', 'tromb']],
  ['hematocrit', 'Hematokrit', 'Haematocrit', ['hematokrit', 'hct', 'hct', 'ht']],
  ['mcv', 'MCV', 'MCV', ['mcv']],
  ['glucose', 'Glukoza', 'Glucose', ['glukoza', 'glu', 'glikemija', 'glucose', 'gluk']],
  ['hba1c', 'HbA1c', 'HbA1c', ['hba1c', 'hb a1c', 'glikozilirani hemoglobin']],
  ['cholesterol', 'Holesterol', 'Cholesterol', ['holesterol', 'ukupni holesterol', 'chol', 'cholesterol']],
  ['ldl', 'LDL holesterol', 'LDL cholesterol', ['ldl', 'ldl holesterol', 'ldl c']],
  ['hdl', 'HDL holesterol', 'HDL cholesterol', ['hdl', 'hdl holesterol', 'hdl c']],
  ['triglycerides', 'Trigliceridi', 'Triglycerides', ['trigliceridi', 'tg', 'trig', 'triglycerides']],
  ['creatinine', 'Kreatinin', 'Creatinine', ['kreatinin', 'crea', 'kreat', 'creatinine']],
  ['urea', 'Urea', 'Urea', ['urea', 'ure', 'bun']],
  ['uric_acid', 'Mokraćna kiselina', 'Uric acid', ['mokracna kiselina', 'urati', 'ua', 'uric acid']],
  ['alt', 'ALT', 'ALT', ['alt', 'sgpt', 'alt sgpt']],
  ['ast', 'AST', 'AST', ['ast', 'sgot', 'ast sgot']],
  ['ggt', 'GGT', 'GGT', ['ggt', 'gama gt', 'gamagt']],
  ['tsh', 'TSH', 'TSH', ['tsh']],
  ['ft4', 'FT4', 'FT4', ['ft4', 'ft 4', 'slobodni t4']],
  ['potassium', 'Kalijum', 'Potassium', ['kalijum', 'k', 'potassium']],
  ['sodium', 'Natrijum', 'Sodium', ['natrijum', 'na', 'sodium']],
  ['crp', 'CRP', 'CRP', ['crp', 'c reaktivni protein']],
  ['esr', 'Sedimentacija', 'ESR', ['sedimentacija', 'se', 'esr']],
  ['iron', 'Gvožđe', 'Iron', ['gvozdje', 'fe', 'serumsko gvozdje', 'iron']],
  ['ferritin', 'Feritin', 'Ferritin', ['feritin', 'ferritin']],
];

const BY_FORM = new Map<string, number>();
METRICS.forEach(([, , , forms], i) => forms.forEach((f) => BY_FORM.set(f, i)));

/** The same key for every printed form of one quantity; unknown labels keep their own. */
export function metricKey(label: string): string {
  // "S-Kreatinin", "B-Glukoza": serum, blood and plasma are the usual sample. "U-" (urine) is not
  // the same quantity, so it keeps its own key.
  const f = fold(label).replace(/^[sbp] (?=\S)/, '');
  const paren = label.match(/\(([^)]+)\)/);
  const tries = paren ? [f, fold(paren[1]), fold(label.replace(/\([^)]*\)/, ''))] : [f];
  // "Glukoza natašte", "Holesterol ukupni": the first word, when it is a full name (3+ letters).
  const first = f.split(' ')[0];
  if (first.length >= 3) tries.push(first);
  for (const t of tries) {
    const i = BY_FORM.get(t);
    if (i !== undefined) return METRICS[i][0];
  }
  return f;
}

/** The name shown for a metric: the usual name when known, else the label as printed. */
export function metricName(label: string, lang: 'sr' | 'en'): string {
  const key = metricKey(label);
  const m = METRICS.find(([k]) => k === key);
  return m ? (lang === 'sr' ? m[1] : m[2]) : label;
}

export interface LatestMetric {
  key: string;
  name: string;
  /** dd.mm.yyyy of the report it was last measured on. */
  date: string;
  value: string;
  unit?: string;
  /** As printed on that same report. */
  range?: string;
  flag?: string;
  documentId: number;
}

function sortable(ddmmyyyy: string): string {
  return `${ddmmyyyy.slice(6)}${ddmmyyyy.slice(3, 5)}${ddmmyyyy.slice(0, 2)}`;
}

/**
 * Each metric once, with its value, range and flag from the latest report that measured it.
 * Reports without a date are left out: "latest" cannot be known for them.
 */
export function latestMetrics(
  entries: ResultEntry[],
  lang: 'sr' | 'en',
  order: 'name' | 'recent' = 'name',
): LatestMetric[] {
  const latest = new Map<string, LatestMetric>();
  for (const e of entries) {
    if (!e.date) continue;
    for (const v of e.values) {
      const key = metricKey(v.label);
      const cur = latest.get(key);
      if (cur && sortable(cur.date) >= sortable(e.date.date)) continue;
      latest.set(key, {
        key,
        name: metricName(v.label, lang),
        date: e.date.date,
        value: v.value,
        ...(v.unit ? { unit: v.unit } : {}),
        ...(v.range ? { range: v.range } : {}),
        ...(v.flag ? { flag: v.flag } : {}),
        documentId: e.documentId,
      });
    }
  }
  const collator = new Intl.Collator(lang === 'sr' ? 'sr-Latn' : 'en');
  return [...latest.values()].sort((a, b) =>
    order === 'recent'
      ? sortable(b.date).localeCompare(sortable(a.date)) || collator.compare(a.name, b.name)
      : collator.compare(a.name, b.name),
  );
}
