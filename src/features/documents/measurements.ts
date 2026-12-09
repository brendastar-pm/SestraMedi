/**
 * Copies measured values and the doctor's conclusion out of a document's text, exactly as
 * printed: label, number, unit. It does NOT judge values (no normal/abnormal, no reference
 * ranges) and never reads curves or images: that is medical interpretation (docs/AI-SAFETY.md).
 *
 * Pure module: no React/Expo imports, tested in tests/measurements.test.ts.
 */

export interface Measurement {
  /** The label as printed: "FEV1", "QRS", "SpO2", "TA". */
  label: string;
  /** The value as printed: "1,85", "140/90". */
  value: string;
  /** The unit as printed, when there is one: "L", "ms", "%", "mmHg". */
  unit?: string;
}

/** Lowercase and strip Serbian diacritics, for keyword matching only. */
function fold(text: string): string {
  return text.toLowerCase().replace(/đ/g, 'dj').normalize('NFD').replace(/[̀-ͯ]/g, '');
}

// Labels we know how to find. Longer ones first, so "FEV1/FVC" wins over "FEV1".
const LABELS = [
  'FEV1/FVC',
  'FEV1%VC',
  'FEV1',
  'FVC',
  'PEF',
  'MEF25',
  'MEF50',
  'MEF75',
  'TLC',
  'DLCO',
  'QT/QTc',
  'QTc',
  'QT',
  'QRS',
  'PR',
  'HR',
  'Puls',
  'Srčana frekvencija',
  'Komorska frekvencija',
  'Frekvencija',
  'Osa',
  'SpO2',
  'SaO2',
  'Saturacija',
  'TA',
  'Krvni pritisak',
  'Pritisak',
  'pH',
  'pO2',
  'pCO2',
  'PaO2',
  'PaCO2',
  'HCO3',
  'BE',
  'EF',
  'LVEF',
  'Telesna temperatura',
  'Temperatura',
  'TT',
  'TV',
];

const UNITS = '(?:mmHg|ms|bpm|/min|l/s|L/s|I/s|L|l|ml|%|kPa|mmol/L|mmol/l|°C|°|kg|cm)';

function escape(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
}

const LABEL_RE = new RegExp(
  `(^|[^\\p{L}\\d])(${LABELS.map(escape).join('|')})(?![\\p{L}\\d])\\s*(?:\\([^)]{0,12}\\))?\\s*[:=]?\\s*` +
    `([-+]?\\d+(?:[.,]\\d+)?(?:\\s?/\\s?\\d+(?:[.,]\\d+)?)?)\\s?(${UNITS})?`,
  'giu',
);

/** Every known label followed by a number, in the order printed. Each label once. */
export function extractMeasurements(text: string): Measurement[] {
  const out: Measurement[] = [];
  const seen = new Set<string>();
  for (const line of text.split(/\r?\n/)) {
    for (const m of line.matchAll(LABEL_RE)) {
      const label = m[2];
      const key = fold(label);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ label, value: m[3].replace(/\s/g, ''), ...(m[4] ? { unit: m[4] } : {}) });
    }
  }
  return out;
}

const CONCLUSION_RE = /^\s*(zakljucak|misljenje|nalaz i misljenje|nalaz|opis|interpretacija)\s*[:.-]\s*(.*)$/i;
const NEXT_HEADER_RE =
  /^\s*(dg|dijagnoz|terapija|th\b|preporuk|kontrol|datum|lekar|prim\.?|dr\b|doc\.?|potpis|pacijent)|:\s*$/i;

/**
 * The doctor's written conclusion, verbatim: the line after "Zaključak:", "Mišljenje:",
 * "Nalaz:" and the lines that follow it, up to the next heading. "Zaključak" wins over "Nalaz".
 */
export function findConclusion(text: string): string | undefined {
  const lines = text.split(/\r?\n/);
  let best: { rank: number; text: string } | undefined;
  for (let i = 0; i < lines.length; i++) {
    const m = fold(lines[i]).match(CONCLUSION_RE);
    if (!m) continue;
    const rank = ['zakljucak', 'misljenje', 'nalaz i misljenje'].includes(m[1]) ? 0 : 1;
    const parts = [lines[i].slice(lines[i].length - m[2].length).trim()];
    for (let j = i + 1; j < lines.length && j <= i + 4; j++) {
      const next = lines[j].trim();
      if (!next || NEXT_HEADER_RE.test(fold(next))) break;
      parts.push(next);
    }
    const value = parts.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
    if (value && (!best || rank < best.rank)) best = { rank, text: value };
  }
  return best?.text;
}

/**
 * A page that is mostly a picture (an EKG trace, a graph): little readable text.
 * Such documents are saved and labelled, never read or interpreted.
 */
export function isMostlyGraphic(text: string): boolean {
  const letters = (text.match(/\p{L}/gu) ?? []).length;
  return letters < 60;
}
