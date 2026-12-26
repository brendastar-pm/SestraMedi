/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { latestMetrics, metricKey, metricName } from '../src/features/reports/metrics.ts';
import type { ResultEntry } from '../src/features/reports/labs.ts';

test('printed forms of one quantity share a key', () => {
  assert.equal(metricKey('HGB'), 'hemoglobin');
  assert.equal(metricKey('Hemoglobin'), 'hemoglobin');
  assert.equal(metricKey('Hb'), 'hemoglobin');
  assert.equal(metricKey('Hemoglobin (HGB)'), 'hemoglobin');
  assert.equal(metricKey('WBC'), 'leukocytes');
  assert.equal(metricKey('Leukociti'), 'leukocytes');
  assert.equal(metricKey('Glikemija'), 'glucose');
  assert.equal(metricKey('Gvožđe'), 'iron');
  assert.equal(metricKey('S-Kreatinin'), 'creatinine');
  assert.equal(metricKey('HbA1c'), 'hba1c');
  assert.equal(metricKey('Glukoza natašte'), 'glucose');
  assert.equal(metricKey('U-Kreatinin'), 'u kreatinin');
  assert.equal(metricKey('Proteini na 24h'), 'proteini na 24h');
  assert.equal(metricKey('Nešto novo'), 'nesto novo');
  assert.equal(metricName('PLT', 'sr'), 'Trombociti');
  assert.equal(metricName('Nešto novo', 'sr'), 'Nešto novo');
});

const entries: ResultEntry[] = [
  {
    documentId: 1,
    kind: 'lab_result',
    date: { date: '10.03.2026', source: 'taken' },
    values: [
      { label: 'HGB', value: '118', unit: 'g/L', range: '120 – 160', flag: 'L' },
      { label: 'Glukoza', value: '5,1', unit: 'mmol/L', range: '3,9 – 6,1' },
    ],
  },
  {
    documentId: 2,
    kind: 'lab_result',
    date: { date: '02.11.2026', source: 'taken' },
    values: [{ label: 'Hemoglobin', value: '131', unit: 'g/L' }],
  },
  { documentId: 3, kind: 'lab_result', values: [{ label: 'Hemoglobin', value: '99', unit: 'g/L' }] },
];

test('the latest value of each metric, with the range printed on that same report', () => {
  const rows = latestMetrics(entries, 'sr');
  assert.deepEqual(
    rows.map((r) => [r.name, r.date, r.value, r.range, r.flag, r.documentId]),
    [
      ['Glukoza', '10.03.2026', '5,1', '3,9 – 6,1', undefined, 1],
      // The latest report printed no range and no flag: none is carried over from the older one.
      ['Hemoglobin', '02.11.2026', '131', undefined, undefined, 2],
    ],
  );
  assert.deepEqual(
    latestMetrics(entries, 'sr', 'recent').map((r) => r.name),
    ['Hemoglobin', 'Glukoza'],
  );
});
