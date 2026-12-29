/// <reference types="node" />
// Automated part of the test plan: what Amiva reads from the made-up sample documents
// (tests/fixtures/sample-documents.json, the same text as the printed samples).
// Test names start with the ID from the test case table. `todo` marks a known, reported
// defect: it runs and is reported, but does not fail the suite. Remove it with the fix.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { findNextVisit, parseAppointmentMessage, parseReferral, referralStatus } from '../src/features/appointments/parse.ts';
import { byDocumentDate, matchesFilter, matchesSearch } from '../src/features/documents/filter.ts';
import { parseDocument } from '../src/features/documents/parse.ts';
import { classify } from '../src/features/nurse/safety.ts';
import { extractLabValues, findTakenDate, seriesFor, type ResultEntry } from '../src/features/reports/labs.ts';

const DOCS = JSON.parse(readFileSync(new URL('./fixtures/sample-documents.json', import.meta.url), 'utf8')) as Record<string, string>;
const TODAY = new Date(2026, 11, 29, 10, 0);
const CARDIO = DOCS['1-izvestaj-kardiologa'];
const LAB_DEC = DOCS['2-laboratorija-decembar'];
const LAB_SEP = DOCS['3-laboratorija-septembar'];
const REFERRAL = DOCS['4-uput-latinica'];
const REFERRAL_CYRILLIC = DOCS['5-uput-cirilica'];
const REFERRAL_LONG = DOCS['6-uput-dug-naslov'];
const PULMO = DOCS['7-izvestaj-pulmologa'];

test('DOK-02: the cardiologist report is recognised, with its date and doctor', () => {
  const d = parseDocument(CARDIO);
  assert.equal(d.kind, 'specialist_report');
  assert.equal(d.date, '21.12.2026');
  assert.equal(d.doctor, 'dr Nikola Ilić');
});

test('DOK-04: the lab report is recognised, with six values and its date', () => {
  assert.equal(parseDocument(LAB_DEC).kind, 'lab_result');
  assert.equal(extractLabValues(LAB_DEC).length, 6);
  assert.equal(findTakenDate(LAB_DEC)?.date, '15.12.2026');
});

test('DOK-05: the referral is for the pulmonologist, valid until the printed date', () => {
  assert.equal(parseDocument(REFERRAL).kind, 'referral');
  const r = parseReferral(REFERRAL);
  assert.equal(r.specialty, 'pulmonology');
  assert.equal(r.issuedOn, '22.12.2026');
  assert.equal(r.validUntil, '22.06.2027');
  assert.equal(r.validityAssumed, false);
});

test('DOK-06: a Cyrillic referral is recognised', { todo: 'finding 4: Cyrillic documents are not read' }, () => {
  assert.equal(parseDocument(REFERRAL_CYRILLIC).kind, 'referral');
  assert.equal(parseReferral(REFERRAL_CYRILLIC).specialty, 'cardiology');
});

test('DOK-07: a referral with the long title is still a referral', { todo: 'finding 10: taken for a specialist report' }, () => {
  assert.equal(parseDocument(REFERRAL_LONG).kind, 'referral');
});

test('DOK-10: search and filter show only the matching documents, newest first', () => {
  const docs = [CARDIO, LAB_SEP, REFERRAL, LAB_DEC].map((text, id) => ({ id, parsed: parseDocument(text), createdAt: '2026-12-29' }));
  assert.deepEqual(docs.filter((d) => matchesFilter(d.parsed.kind, 'referrals')).map((d) => d.id), [2]);
  assert.deepEqual(docs.filter((d) => matchesSearch([d.parsed.doctor, d.parsed.date], 'ilic')).map((d) => d.id), [0]);
  assert.deepEqual(byDocumentDate(docs).map((d) => d.parsed.date), ['22.12.2026', '21.12.2026', '15.12.2026', '10.09.2026']);
});

test('NAL-01: every value, unit, range and mark is as printed', () => {
  assert.deepEqual(
    extractLabValues(LAB_DEC).map((v) => [v.label, v.value, v.unit, v.range, v.flag]),
    [
      ['Holesterol', '6,1', 'mmol/L', '3,1 – 5,2', 'H'],
      ['LDL holesterol', '3,9', 'mmol/L', '0,0 – 3,4', 'H'],
      ['Trigliceridi', '1,4', 'mmol/L', '0,0 – 1,7', undefined],
      ['Glukoza', '5,4', 'mmol/L', '3,9 – 6,1', undefined],
      ['Hemoglobin', '128', 'g/L', '120 – 160', undefined],
      ['Kreatinin', '78', 'umol/L', '45 – 84', undefined],
    ],
  );
});

test('NAL-01: a value outside its range without a printed mark gets no mark from Amiva', () => {
  const [v] = extractLabValues(LAB_DEC.replace('Hemoglobin 128 g/L', 'Hemoglobin 105 g/L')).filter((x) => x.label === 'Hemoglobin');
  assert.equal(v.value, '105');
  assert.equal(v.flag, undefined);
});

test('NAL-02: whether a value is good is a question for the doctor', () => {
  assert.equal(classify('Da li mi je hemoglobin dobar?'), 'medical_opinion');
});

test('NAL-03: two lab reports give cholesterol over time, oldest first', () => {
  const entries = [LAB_DEC, LAB_SEP].map((text, i) => ({
    documentId: i + 1,
    kind: 'lab_result',
    date: findTakenDate(text),
    values: extractLabValues(text),
  })) as ResultEntry[];
  const series = seriesFor(entries, 'Holesterol');
  assert.equal(series.length, 1);
  assert.deepEqual(series[0].points.map((p) => [p.date, p.printed]), [['10.09.2026', '6,8'], ['15.12.2026', '6,1']]);
});

test('TER-01: the pulmonologist report gives the exact next visit', () => {
  const v = findNextVisit(PULMO, '23.12.2026', TODAY);
  assert.deepEqual([v?.date, v?.time, v?.approx], ['15.03.2027', '09:30', false]);
});

test('TER-02: "Kontrola za 3 meseca" gives an approximate date', () => {
  const v = findNextVisit(CARDIO, '21.12.2026', TODAY);
  assert.deepEqual([v?.date, v?.time, v?.approx], ['21.03.2027', undefined, true]);
});

test('TER-03: a visit told to Mila has its date, time, specialty and place', () => {
  const a = parseAppointmentMessage('Zakazan mi je kardiolog 15.1. u 10h na KBC Zvezdara', TODAY);
  assert.deepEqual([a?.date, a?.time, a?.specialty, a?.institution], ['15.01.2027', '10:00', 'cardiology', 'KBC Zvezdara']);
});

test('TER-06: a referral valid for ten more days is marked as expiring', () => {
  assert.equal(referralStatus('08.01.2027', TODAY).status, 'expiring');
  assert.equal(referralStatus('28.12.2026', TODAY).status, 'expired');
  assert.equal(referralStatus('22.06.2027', TODAY).status, 'valid');
});
