/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractMeasurements, findConclusion, isMostlyGraphic } from '../src/features/documents/measurements.ts';
import { detectKind, documentSummary, parseDocument } from '../src/features/documents/parse.ts';

const SPIRO = `KLINIKA ZA PULMOLOGIJU
SPIROMETRIJA
Datum: 05.12.2026
FVC 2,40 L 78%
FEV1 1,85 L 72%
FEV1/FVC 77 %
PEF 4,1 l/s
Zaključak: Umereni opstruktivni poremećaj ventilacije.
Preporuka: kontrola za 6 meseci
dr Petar Petrović`;

const ECG = `EKG
HR 72 bpm  PR 160 ms  QRS 92 ms
QT/QTc 380/410 ms  Osa 45°
Mišljenje: sinusni ritam.`;

test('detects measurement documents', () => {
  assert.equal(detectKind(SPIRO), 'spirometry');
  assert.equal(detectKind(ECG), 'ecg');
  assert.equal(detectKind('HOLTER EKG 24h'), 'holter');
  assert.equal(detectKind('Ehokardiografski pregled'), 'ultrasound');
  assert.equal(detectKind('RTG pluća i srca'), 'imaging');
  assert.equal(detectKind('Gasne analize arterijske krvi'), 'blood_gas');
  // A specialist report that mentions an EKG stays a specialist report.
  assert.equal(detectKind('IZVEŠTAJ LEKARA SPECIJALISTE\nEKG: SR'), 'specialist_report');
});

test('copies values with labels and units as printed', () => {
  assert.deepEqual(extractMeasurements(SPIRO), [
    { label: 'FVC', value: '2,40', unit: 'L' },
    { label: 'FEV1', value: '1,85', unit: 'L' },
    { label: 'FEV1/FVC', value: '77', unit: '%' },
    { label: 'PEF', value: '4,1', unit: 'l/s' },
  ]);
  assert.deepEqual(extractMeasurements(ECG).slice(0, 4), [
    { label: 'HR', value: '72', unit: 'bpm' },
    { label: 'PR', value: '160', unit: 'ms' },
    { label: 'QRS', value: '92', unit: 'ms' },
    { label: 'QT/QTc', value: '380/410', unit: 'ms' },
  ]);
  assert.deepEqual(extractMeasurements('TA 140/90 mmHg, SpO2 94%'), [
    { label: 'TA', value: '140/90', unit: 'mmHg' },
    { label: 'SpO2', value: '94', unit: '%' },
  ]);
});

test('words and dates are not values', () => {
  assert.deepEqual(extractMeasurements('Datum: 05.12.2026\nPrim. dr Ana Tasić\nPRIMLJENA u 10h'), []);
});

test('conclusion is copied verbatim and stops at the next heading', () => {
  assert.equal(findConclusion(SPIRO), 'Umereni opstruktivni poremećaj ventilacije.');
  assert.equal(findConclusion(ECG), 'sinusni ritam.');
  assert.equal(findConclusion('Nalaz: uredan\nZaključak: bez promena'), 'bez promena');
  assert.equal(findConclusion('nema toga'), undefined);
});

test('a page that is mostly a trace is marked graphic', () => {
  assert.equal(isMostlyGraphic('EKG 25 mm/s 10 mm/mV'), true);
  assert.equal(parseDocument('EKG 25 mm/s 10 mm/mV').graphic, true);
  assert.equal(parseDocument(SPIRO).graphic, false);
  // A short note that is not a record is not called graphic.
  assert.equal(parseDocument('kupiti lekove').graphic, false);
});

test('the summary copies values and never judges them', () => {
  const s = documentSummary(parseDocument(SPIRO), { lang: 'sr', name: 'spiro.jpg', textFound: true });
  assert.match(s, /FEV1 1,85 L/);
  assert.match(s, /Zaključak lekara: „Umereni opstruktivni/);
  assert.match(s, /šta znače objašnjava vaš lekar/);
  assert.doesNotMatch(s, /\b(normaln\w*|povišen\w*|snižen\w*|dobar|loš|opasn\w*)\b/i);
  const g = documentSummary(parseDocument('EKG 25 mm/s'), { lang: 'sr', name: 'ekg.jpg', textFound: true });
  assert.match(g, /ne čita i ne tumači/);
  assert.match(g, /pitanje za lekara/);
});
