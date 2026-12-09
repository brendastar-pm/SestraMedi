/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractTherapy, findDiagnosis } from '../src/features/therapy/extract.ts';
import {
  duplicateNames,
  endDate,
  formatDate,
  isActive,
  parseDate,
  planItem,
  readInstructions,
} from '../src/features/therapy/schedule.ts';

const CARDIOLOGY = `DOM ZDRAVLJA "DR SIMO MILOŠEVIĆ"
IZVEŠTAJ LEKARA SPECIJALISTE
Datum: 03.12.2026
Dijagnoza: I10 Hipertenzija
Th: Concor 5 mg 1x1 ujutru
Enalapril 10mg 2x1, Aspirin protect 100 mg 1x1 posle jela
Kontrola za 3 meseca uz nalaz lipidnog statusa.
Prim. dr Jelena Marković, kardiolog`;

const PULMOLOGY = `KLINIČKI CENTAR - KLINIKA ZA PULMOLOGIJU
IZVEŠTAJ LEKARA SPECIJALISTE
Datum: 05.12.2026
Dg: J44.1 Hronična opstruktivna bolest pluća sa akutnom egzacerbacijom
Nalaz: auskultatorno oslabljen disajni šum
Terapija:
Kiseonik 2 l/min, 15h dnevno
Prednizon 20 mg 1x1 ujutru posle jela 7 dana
Spiriva 18 mcg 1x1 inhalacija ujutru, trajno
Preporuka: izbegavati so i masnu hranu
Šetnja 30 min dnevno po ravnom
Meriti saturaciju i pritisak ujutru i uveče, voditi dnevnik
Kontrolni pregled za mesec dana.
dr Petar Petrović, pulmolog`;

test('diagnosis is copied verbatim', () => {
  assert.equal(findDiagnosis(CARDIOLOGY), 'I10 Hipertenzija');
  assert.equal(findDiagnosis(PULMOLOGY), 'J44.1 Hronična opstruktivna bolest pluća sa akutnom egzacerbacijom');
  assert.equal(findDiagnosis('bez dijagnoze ovde'), undefined);
});

test('medicines with their instructions, as written', () => {
  const items = extractTherapy(CARDIOLOGY);
  assert.deepEqual(
    items.map((i) => [i.kind, i.name, i.dose, i.instructions]),
    [
      ['medication', 'Concor', '5 mg', '1x1 ujutru'],
      ['medication', 'Enalapril', '10 mg', '2x1'],
      ['medication', 'Aspirin protect', '100 mg', '1x1 posle jela'],
    ],
  );
  assert.ok(items.every((i) => !i.needsReview));
});

test('diet, activity, monitoring and oxygen are therapy too; findings and checkups are not', () => {
  const items = extractTherapy(PULMOLOGY);
  const byKind = (k: string) => items.filter((i) => i.kind === k).map((i) => i.name);
  assert.deepEqual(byKind('medication'), ['Prednizon', 'Spiriva']);
  assert.equal(items.find((i) => i.name === 'Spiriva')?.instructions, '1x1 inhalacija ujutru, trajno');
  assert.deepEqual(byKind('other'), ['Kiseonik 2 l/min, 15h dnevno']);
  assert.deepEqual(byKind('diet'), ['izbegavati so i masnu hranu']);
  assert.deepEqual(byKind('activity'), ['Šetnja 30 min dnevno po ravnom']);
  assert.deepEqual(byKind('monitoring'), ['Meriti saturaciju i pritisak ujutru i uveče, voditi dnevnik']);
  assert.ok(!items.some((i) => /kontrol|nalaz|šum/i.test(i.name)));
});

test('one-letter words are not medicines', () => {
  assert.deepEqual(extractTherapy('U 1 ml urina izolovano je 1.000 cfu'), []);
});

test('a medicine without how often is marked for checking', () => {
  const [item] = extractTherapy('Th: Furosemid 40 mg');
  assert.equal(item.name, 'Furosemid');
  assert.equal(item.needsReview, true);
});

test('reads frequency, timing and duration', () => {
  const p = readInstructions('1x1 ujutru posle jela 7 dana');
  assert.equal(p.timesPerDay, 1);
  assert.deepEqual(p.timing, ['after_meal', 'morning']);
  assert.equal(p.durationDays, 7);
  assert.equal(readInstructions('2x1 tokom 2 nedelje').durationDays, 14);
  assert.equal(readInstructions('1x1, trajno').ongoing, true);
  assert.equal(readInstructions('na 8 h').everyHours, 8);
  assert.equal(readInstructions('Kiseonik 2 l/min, 15h dnevno').hoursPerDay, 15);
  assert.deepEqual(readInstructions('1x1 u 20 h').clockTimes, ['20:00']);
  assert.equal(readInstructions('1x1 natašte').timing[0], 'empty_stomach');
  assert.equal(readInstructions('1x nedeljno').weekly, true);
  assert.equal(readInstructions('po potrebi').asNeeded, true);
});

test('schedule follows the doctor: meals, bedtime and clock times are fixed', () => {
  const plan = (text: string, kind = 'medication' as const) => planItem(kind, readInstructions(text));
  assert.deepEqual(plan('1x1 posle jela'), { times: ['07:45'], fixed: true, reason: 'after_meal' });
  assert.deepEqual(plan('1x1 uveče posle jela').times, ['19:15']);
  assert.deepEqual(plan('2x1 pre jela'), { times: ['07:00', '18:30'], fixed: true, reason: 'before_meal' });
  assert.deepEqual(plan('3x1 uz obrok').times, ['07:30', '13:00', '19:00']);
  assert.deepEqual(plan('1x1 natašte'), { times: ['07:00'], fixed: true, reason: 'empty_stomach' });
  assert.deepEqual(plan('1x1 pre spavanja'), { times: ['22:00'], fixed: true, reason: 'bedtime' });
  assert.deepEqual(plan('1x1 u 9 h'), { times: ['09:00'], fixed: true, reason: 'clock' });
  assert.deepEqual(plan('1x1 ujutru'), { times: ['08:00'], fixed: true, reason: 'part_of_day' });
});

test('without a time rule the item is flexible and can be moved', () => {
  const ins = readInstructions('2x1');
  assert.deepEqual(planItem('medication', ins), { times: ['08:00', '20:00'], fixed: false, reason: 'interval' });
  assert.deepEqual(planItem('medication', ins, undefined, { shiftMinutes: 60 }).times, ['09:00', '21:00']);
  assert.deepEqual(planItem('medication', readInstructions('3x1')).times, ['06:00', '14:00', '22:00']);
  assert.deepEqual(planItem('medication', readInstructions('1x1')), {
    times: ['08:00'],
    fixed: false,
    reason: 'once_daily',
  });
  // A fixed item ignores a move.
  assert.deepEqual(planItem('medication', readInstructions('1x1 natašte'), undefined, { shiftMinutes: 60 }).times, [
    '07:00',
  ]);
  // Weekly: the day can be chosen.
  assert.equal(planItem('medication', readInstructions('1x nedeljno'), undefined, { weekday: 3 }).weekday, 3);
});

test('diet and oxygen hours are for the whole day; activity is flexible', () => {
  assert.equal(planItem('diet', readInstructions('izbegavati so')).reason, 'all_day');
  assert.equal(planItem('other', readInstructions('Kiseonik 2 l/min, 15h dnevno')).reason, 'all_day');
  assert.deepEqual(planItem('activity', readInstructions('Šetnja 30 min dnevno')), {
    times: ['10:00'],
    fixed: false,
    reason: 'activity',
  });
  assert.equal(planItem('medication', readInstructions('po potrebi')).reason, 'as_needed');
  assert.deepEqual(planItem('monitoring', readInstructions('Meriti pritisak ujutru i uveče')).times, [
    '08:00',
    '20:00',
  ]);
});

test('a therapy with a written duration ends; one without stays active', () => {
  const start = parseDate('05.12.2026');
  const seven = readInstructions('1x1 7 dana');
  assert.equal(formatDate(endDate(start, seven)!), '11.12.2026');
  assert.equal(isActive(start, seven, new Date(2026, 11, 11)), true);
  assert.equal(isActive(start, seven, new Date(2026, 11, 12)), false);
  assert.equal(isActive(start, readInstructions('1x1'), new Date(2030, 0, 1)), true);
  assert.equal(isActive(start, readInstructions('1x1'), new Date(2030, 0, 1), true), false);
});

test('the same medicine from two reports is flagged', () => {
  const d = duplicateNames([
    { kind: 'medication', name: 'Concor' },
    { kind: 'medication', name: 'CONCOR' },
    { kind: 'medication', name: 'Enalapril' },
    { kind: 'diet', name: 'izbegavati so' },
  ]);
  assert.deepEqual([...d], ['concor']);
});
