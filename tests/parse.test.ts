/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  detectKind,
  documentSummary,
  findDate,
  findDoctor,
  findInstitution,
  findMedicines,
  parseDocument,
} from '../src/features/documents/parse.ts';

const REPORT = `DOM ZDRAVLJA "DR SIMO MILOŠEVIĆ"
Služba za kardiologiju
IZVEŠTAJ LEKARA SPECIJALISTE
Datum: 3.12.2026
Dijagnoza: I10 Hipertenzija
Th: Concor 5 mg 1x1 ujutru
Enalapril 10mg 2x1, Aspirin protect 100 mg 1x1 posle jela
Kontrola za 3 meseca.
Prim. dr Jelena Marković, kardiolog`;

test('reads type, date, doctor and institution', () => {
  const d = parseDocument(REPORT);
  assert.equal(d.kind, 'specialist_report');
  assert.equal(d.date, '03.12.2026');
  assert.equal(d.doctor, 'prim. dr Jelena Marković');
  assert.equal(d.institution, 'DOM ZDRAVLJA "DR SIMO MILOŠEVIĆ"');
});

test('reads medicines with dose and schedule', () => {
  assert.deepEqual(findMedicines(REPORT), [
    { name: 'Concor', dose: '5 mg', schedule: '1x1 ujutru' },
    { name: 'Enalapril', dose: '10 mg', schedule: '2x1' },
    { name: 'Aspirin protect', dose: '100 mg', schedule: '1x1 posle jela' },
  ]);
});

test('lab values are not medicines', () => {
  const lab = 'Glukoza 5.6 mmol/L\nHolesterol 210 mg/dl\nHemoglobin 128 g/L';
  assert.deepEqual(findMedicines(lab), []);
  assert.equal(detectKind('BIOHEMIJSKA LABORATORIJA - nalaz'), 'lab_result');
});

test('dates in other formats', () => {
  assert.equal(findDate('Beograd, 07/01/27'), '07.01.2027');
  assert.equal(findDate('verzija 1.2'), undefined);
  assert.equal(findDate('99.99.2026'), undefined);
});

test('doctor and institution variants', () => {
  assert.equal(findDoctor('Lekar: dr Petar Petrović'), 'dr Petar Petrović');
  assert.equal(findDoctor('nema lekara'), undefined);
  assert.equal(findInstitution('Klinički centar Srbije\nOdeljenje'), 'Klinički centar Srbije');
});

test('kinds', () => {
  assert.equal(detectKind('OTPUSNA LISTA'), 'discharge');
  assert.equal(detectKind('Uput za kardiologa'), 'referral');
  assert.equal(detectKind('nešto drugo'), 'other');
});

test('summary only repeats what was read', () => {
  const s = documentSummary(parseDocument(REPORT), { lang: 'sr', name: 'izvestaj.jpg', textFound: true });
  assert.match(s, /Vrsta: izveštaj lekara specijaliste/);
  assert.match(s, /Concor 5 mg 1x1 ujutru/);
  assert.doesNotMatch(s, /\b(opasn\w*|normaln\w*|dobar|loš)\b/i);
  const empty = documentSummary(parseDocument(''), { lang: 'en', name: 'x.jpg', textFound: false });
  assert.match(empty, /could not read/);
  const other = documentSummary(parseDocument(''), { lang: 'sr', name: 'x.docx', textFound: false, unsupported: true });
  assert.match(other, /ovu vrstu fajla/);
});
