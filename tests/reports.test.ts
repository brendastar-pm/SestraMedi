/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  extractLabValues,
  findTakenDate,
  isFlagged,
  measuredLabels,
  rangeBounds,
  resultValues,
  seriesFor,
  type ResultEntry,
} from '../src/features/reports/labs.ts';
import { detectKind } from '../src/features/documents/parse.ts';

const LAB = `LABORATORIJA DOM ZDRAVLJA "ZVEZDARA"
Datum uzorkovanja: 02.12.2026
Datum izdavanja: 03.12.2026
Analiza Rezultat Jedinica Referentne vrednosti
Hemoglobin 112 L g/L 120 - 160
Leukociti 7,4 x10^9/L 4,0 - 10,0
Glukoza 7,2 mmol/L 3,9 - 6,1 H
HbA1c 6,4 % < 6,0 *
Holesterol 5,1 mmol/L
Kontrola za 3 meseca`;

test('lab values keep the printed unit, range and flag', () => {
  assert.equal(detectKind(LAB), 'lab_result');
  assert.deepEqual(extractLabValues(LAB), [
    { label: 'Hemoglobin', value: '112', unit: 'g/L', range: '120 – 160', flag: 'L' },
    { label: 'Leukociti', value: '7,4', unit: 'x10^9/L', range: '4,0 – 10,0' },
    { label: 'Glukoza', value: '7,2', unit: 'mmol/L', range: '3,9 – 6,1', flag: 'H' },
    { label: 'HbA1c', value: '6,4', unit: '%', range: '< 6,0', flag: '*' },
    { label: 'Holesterol', value: '5,1', unit: 'mmol/L' },
  ]);
});

test('only values the report flagged are highlighted', () => {
  const flagged = extractLabValues(LAB)
    .filter(isFlagged)
    .map((v) => v.label);
  assert.deepEqual(flagged, ['Hemoglobin', 'Glukoza', 'HbA1c']);
});

test('dates, headings and checkups are not values', () => {
  assert.deepEqual(extractLabValues('Datum: 02.12.2026\nKontrola za 3 meseca\nLBO 12345678901\nSoba 12'), []);
});

test('the taken date wins over the issue date', () => {
  assert.deepEqual(findTakenDate(LAB), { date: '02.12.2026', source: 'taken' });
  assert.deepEqual(findTakenDate('Izdato 3.12.2026'), { date: '03.12.2026', source: 'issued' });
  assert.deepEqual(findTakenDate('Datum i vreme vađenja: 1.12.26 08:10'), { date: '01.12.2026', source: 'taken' });
  assert.equal(findTakenDate('bez datuma'), undefined);
});

test('measurements and lab values together, each once', () => {
  const v = resultValues('SpO2 94 %\nFEV1 1,85 L\nHemoglobin 120 g/L 120 - 160');
  assert.deepEqual(
    v.map((x) => x.label),
    ['SpO2', 'FEV1', 'Hemoglobin'],
  );
});

test('printed reference ranges', () => {
  assert.deepEqual(rangeBounds('120 – 160'), [120, 160]);
  assert.deepEqual(rangeBounds('< 6,0'), [undefined, 6]);
  assert.deepEqual(rangeBounds('> 1,0'), [1, undefined]);
  assert.equal(rangeBounds(undefined), undefined);
});

test('one quantity over time, oldest first, never mixing units', () => {
  const entries: ResultEntry[] = [
    {
      documentId: 2,
      kind: 'lab_result',
      date: { date: '02.12.2026', source: 'taken' },
      values: [{ label: 'Hemoglobin', value: '112', unit: 'g/L', range: '120 – 160', flag: 'L' }],
    },
    {
      documentId: 1,
      kind: 'lab_result',
      date: { date: '15.09.2026', source: 'taken' },
      values: [{ label: 'HEMOGLOBIN', value: '124', unit: 'g/L' }],
    },
    {
      documentId: 3,
      kind: 'lab_result',
      date: { date: '01.06.2026', source: 'issued' },
      values: [{ label: 'Hemoglobin', value: '13,1', unit: 'g/dL' }],
    },
    { documentId: 4, kind: 'lab_result', values: [{ label: 'Hemoglobin', value: '100', unit: 'g/L' }] },
  ];
  const s = seriesFor(entries, 'hemoglobin');
  assert.equal(s.length, 2);
  assert.equal(s[0].unit, 'g/L');
  assert.deepEqual(
    s[0].points.map((p) => [p.date, p.value, p.flag]),
    [
      ['15.09.2026', 124, undefined],
      ['02.12.2026', 112, 'L'],
    ],
  );
  assert.deepEqual(s[0].points[1].range, [120, 160]);
  assert.equal(s[1].unit, 'g/dL');
  assert.deepEqual(measuredLabels(entries), ['Hemoglobin']);
});
