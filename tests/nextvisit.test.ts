/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findNextVisit, parseReferralDictation } from '../src/features/appointments/parse.ts';

const today = new Date(2026, 11, 26);

test('a period at the end of a report is counted from the report date and marked approximate', () => {
  const text = 'Nalaz kardiologa\nDatum: 10.12.2026.\nTA 130/80.\nTh: Concor 5 mg 1x1\nKontrola za 3 meseca.\nDr Ilić';
  assert.deepEqual(findNextVisit(text, '10.12.2026', today), {
    date: '10.03.2027',
    approx: true,
    quote: 'Kontrola za 3 meseca.',
  });
});

test('a printed date and time are taken as they are', () => {
  const text = 'Zaključak: stabilno.\nKontrolni pregled 15.03.2027. u 10h, ambulanta 3.';
  assert.deepEqual(findNextVisit(text, '01.12.2026', today), {
    date: '15.03.2027',
    time: '10:00',
    approx: false,
    quote: 'Kontrolni pregled 15.03.2027. u 10h, ambulanta 3.',
  });
});

test('weeks and number words, and a date on the next line', () => {
  assert.equal(findNextVisit('Kontrola za šest nedelja', '01.12.2026', today)?.date, '12.01.2027');
  assert.equal(findNextVisit('Ponovni pregled za mesec dana', undefined, today)?.date, '26.01.2027');
  assert.equal(findNextVisit('Kontrola za pola godine.', '01.12.2026', today)?.date, '01.06.2027');
  const v = findNextVisit('Zakazan pregled:\n20.01.2027 u 9:30', undefined, today);
  assert.equal(v?.date, '20.01.2027');
  assert.equal(v?.time, '09:30');
  assert.equal(v?.approx, false);
});

test('no visit when the report only mentions checking something', () => {
  assert.equal(findNextVisit('Kontrola krvnog pritiska svakodnevno.\nTh: Concor', '01.12.2026', today), undefined);
  assert.equal(findNextVisit('Laboratorijski nalaz\nHemoglobin 120', '01.12.2026', today), undefined);
});

test('a dictated referral is read into a draft', () => {
  const d = parseReferralDictation(
    'Uput za kardiologa, izdala doktorka Petrović 20. decembra, važi šest meseci, KBC Zvezdara',
    today,
  );
  assert.equal(d.specialty, 'cardiology');
  assert.equal(d.doctor, 'dr Petrović');
  assert.equal(d.issuedOn, '20.12.2026');
  assert.equal(d.validUntil, '20.06.2027');
  assert.equal(d.institution, 'KBC Zvezdara');
});

test('a dictated referral with numeric dates and "važi do"', () => {
  const d = parseReferralDictation('uput za pulmologa izdat 3.12.2026 važi do 3.6.2027', today);
  assert.equal(d.issuedOn, '03.12.2026');
  assert.equal(d.validUntil, '03.06.2027');
});
