/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  findAddress,
  findAppointment,
  mapsUrl,
  parseAppointmentMessage,
  parseReferral,
  referralStatus,
  suggestDoctor,
} from '../src/features/appointments/parse.ts';
import { detectKind } from '../src/features/documents/parse.ts';

const UPUT = `DOM ZDRAVLJA "ZVEZDARA"
UPUT ZA SPECIJALISTIČKO-KONSULTATIVNI PREGLED
Datum izdavanja: 01.12.2026
Pacijent: Probna Pacijentkinja
Upućuje se: kardiologu, KBC "Zvezdara"
Razlog: kontrola, I10
Izabrani lekar: dr Ana Petrović`;

const UPUT_ZAKAZAN = `${UPUT}
Uput važi 30 dana
Zakazano: 15.01.2027. u 10:30
KBC "Zvezdara"
Adresa: Dimitrija Tucovića 161, Beograd`;

test('a referral: issue date, specialty, validity assumed when not printed', () => {
  assert.equal(detectKind(UPUT), 'referral');
  assert.deepEqual(parseReferral(UPUT), {
    issuedOn: '01.12.2026',
    validUntil: '01.06.2027',
    validityAssumed: true,
    specialty: 'cardiology',
    institution: 'KBC "Zvezdara"',
  });
  // OCR read "l" as "i"; the issuing Dom zdravlja is not where the patient goes.
  const ocr = parseReferral('DOM ZDRAVLJA "ZVEZDARA"\nUPUT\nDatum izdavanja: 18.06.2026\nUpućuje se: puimologu');
  assert.equal(ocr.specialty, 'pulmonology');
  assert.equal(ocr.institution, undefined);
});

test('printed validity and a scheduled appointment with address', () => {
  const r = parseReferral(UPUT_ZAKAZAN);
  assert.equal(r.validUntil, '31.12.2026');
  assert.equal(r.validityAssumed, false);
  assert.deepEqual(r.appointment, { date: '15.01.2027', time: '10:30' });
  assert.equal(r.address, 'Dimitrija Tucovića 161, Beograd');
  assert.equal(parseReferral('Datum: 01.12.2026\nVaži do: 20.12.2026').validUntil, '20.12.2026');
});

test('appointments and addresses only when printed', () => {
  assert.deepEqual(findAppointment('Termin: 3.2.2027 u 9h'), { date: '03.02.2027', time: '09:00' });
  assert.deepEqual(findAppointment('Zakazan pregled za 03.02.2027'), { date: '03.02.2027' });
  assert.equal(findAppointment('Datum: 01.12.2026'), undefined);
  assert.equal(findAddress('Pacijent: Ana, ulica Cara Dušana 5'), undefined);
  assert.equal(findAddress('Bulevar oslobođenja 12'), 'Bulevar oslobođenja 12');
});

test('referral status: valid, expiring within 14 days, expired', () => {
  const today = new Date(2026, 11, 9);
  assert.deepEqual(referralStatus('31.12.2026', today), { status: 'valid', days: 22 });
  assert.deepEqual(referralStatus('20.12.2026', today), { status: 'expiring', days: 11 });
  assert.deepEqual(referralStatus('01.12.2026', today), { status: 'expired', days: -8 });
  assert.deepEqual(referralStatus(undefined, today), { status: 'unknown' });
});

test('a doctor is suggested only when the documents show one', () => {
  const report = (id: number, date: string, doctor: string) => ({
    id,
    date,
    doctor,
    text: `IZVEŠTAJ\n${doctor}, kardiolog`,
    isReferral: false,
  });
  // Once, before the referral: no suggestion.
  assert.equal(
    suggestDoctor('cardiology', '01.12.2026', [report(1, '03.09.2026', 'prim. dr Jelena Marković')]),
    undefined,
  );
  // Twice: repeated.
  assert.deepEqual(
    suggestDoctor('cardiology', '01.12.2026', [
      report(1, '03.09.2026', 'prim. dr Jelena Marković'),
      report(2, '03.10.2026', 'dr Jelena Marković'),
    ]),
    { name: 'prim. dr Jelena Marković', basis: 'repeated' },
  );
  // A report after the referral.
  assert.deepEqual(suggestDoctor('cardiology', '01.12.2026', [report(3, '15.12.2026', 'dr Marko Ilić')]), {
    name: 'dr Marko Ilić',
    basis: 'later_report',
  });
  // Another specialty does not count.
  assert.equal(suggestDoctor('pulmonology', '01.12.2026', [report(3, '15.12.2026', 'dr Marko Ilić')]), undefined);
});

test('maps link only from what is known', () => {
  assert.equal(
    mapsUrl('KBC Zvezdara', 'Dimitrija Tucovića 161'),
    'https://www.google.com/maps/search/?api=1&query=KBC%20Zvezdara%2C%20Dimitrija%20Tucovi%C4%87a%20161',
  );
  assert.equal(mapsUrl(null, ' '), undefined);
});

test('appointments written in the chat', () => {
  const today = new Date(2026, 11, 9);
  assert.deepEqual(parseAppointmentMessage('Zakazan mi je kardiolog 15.12. u 10h na KBC Zvezdara', today), {
    date: '15.12.2026',
    time: '10:00',
    specialty: 'cardiology',
    institution: 'KBC Zvezdara',
  });
  assert.deepEqual(parseAppointmentMessage('zakazala sam pregled kod dr Petra Ilića 5. januara u 9:30', today), {
    date: '05.01.2027',
    time: '09:30',
    doctor: 'dr Petra Ilića',
  });
  // Past day and month: next year.
  assert.equal(parseAppointmentMessage('Termin kod pulmologa 2.12.', today)?.date, '02.12.2027');
  assert.equal(parseAppointmentMessage('Imam pregled sutra u 8h u Domu zdravlja Zvezdara', today)?.date, '10.12.2026');
  assert.deepEqual(parseAppointmentMessage('I have an appointment with the cardiologist on 20.12. at 3 pm', today), {
    date: '20.12.2026',
    time: '15:00',
    specialty: 'cardiology',
  });
  // No intent or no date: nothing.
  assert.equal(parseAppointmentMessage('Kada pijem Concor?', today), undefined);
  assert.equal(parseAppointmentMessage('Zakazan mi je kardiolog', today), undefined);
});

test('form input: dates and times', async () => {
  const { normalizeDate, normalizeTime } = await import('../src/features/appointments/parse.ts');
  assert.equal(normalizeDate('5.1.2027'), '05.01.2027');
  assert.equal(normalizeDate('15.12.2026.'), '15.12.2026');
  assert.equal(normalizeDate('31.02.2027'), undefined);
  assert.equal(normalizeTime('9'), '09:00');
  assert.equal(normalizeTime('9.30'), '09:30');
  assert.equal(normalizeTime(''), null);
  assert.equal(normalizeTime('25:00'), undefined);
});
