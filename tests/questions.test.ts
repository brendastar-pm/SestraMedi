/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterQuestions, proposeQuestions, type TherapyFacts } from '../src/features/questions/auto.ts';
import { EMPTY_FILTER, groupByWeekday, matches, partOfDay } from '../src/features/therapy/filters.ts';

const base: TherapyFacts = {
  id: 1,
  kind: 'medication',
  name: 'Concor',
  dose: '5 mg',
  active: true,
  timesPerDay: 1,
  hasTiming: true,
  hasDuration: true,
};

test('asks how often when the document does not say', () => {
  const q = proposeQuestions([{ ...base, id: 7, name: 'Furosemid', dose: '40 mg', timesPerDay: undefined }], []);
  assert.equal(q[0].autoKey, 'therapy:7:frequency');
  assert.equal(q[0].sr, 'Koliko često i kada da uzimam Furosemid 40 mg?');
  assert.deepEqual(q[0].source, { type: 'therapy', id: 7 });
});

test('asks when to take it, and for how long', () => {
  const q = proposeQuestions([{ ...base, hasTiming: false, hasDuration: false }], []);
  assert.deepEqual(
    q.map((x) => [x.autoKey, x.topic]),
    [
      ['therapy:1:timing', 'schedule'],
      ['therapy:1:duration', 'therapy'],
    ],
  );
});

test('a complete therapy item and an as-needed one raise no questions', () => {
  assert.deepEqual(proposeQuestions([base], []), []);
  assert.deepEqual(
    proposeQuestions([{ ...base, timesPerDay: undefined, asNeeded: true, hasTiming: false, hasDuration: false }], []),
    [],
  );
});

test('the same medicine with different doses', () => {
  const q = proposeQuestions(
    [
      { ...base, id: 1, name: 'Tritace', dose: '5 mg' },
      { ...base, id: 2, name: 'TRITACE', dose: '2.5 mg' },
    ],
    [],
  );
  assert.equal(q.length, 1);
  assert.equal(q[0].sr, 'Koja doza leka Tritace važi: 5 mg ili 2.5 mg?');
});

test('results without a date or units', () => {
  const q = proposeQuestions([], [{ documentId: 9, name: 'spiro.png', hasDate: false, valuesWithoutUnit: ['PEF'] }]);
  assert.deepEqual(
    q.map((x) => x.autoKey),
    ['doc:9:date', 'doc:9:units'],
  );
});

test('questions sort by date and filter by topic, medicine and status', () => {
  const qs = [
    { id: 1, createdAt: '2026-12-01 10:00:00', topic: 'therapy' as const, subject: 'Concor', answered: false },
    { id: 2, createdAt: '2026-12-05 10:00:00', topic: 'results' as const, subject: null, answered: false },
    { id: 3, createdAt: '2026-12-03 10:00:00', topic: 'therapy' as const, subject: 'Tritace', answered: true },
  ];
  const ids = (f: Parameters<typeof filterQuestions>[1]) => filterQuestions(qs, f).map((q) => q.id);
  assert.deepEqual(ids({ topic: null, subject: null, status: 'all', order: 'newest' }), [2, 3, 1]);
  assert.deepEqual(ids({ topic: null, subject: null, status: 'open', order: 'oldest' }), [1, 2]);
  assert.deepEqual(ids({ topic: 'therapy', subject: null, status: 'all', order: 'oldest' }), [1, 3]);
  assert.deepEqual(ids({ topic: null, subject: 'concor', status: 'all', order: 'oldest' }), [1]);
});

const item = (over: Partial<Parameters<typeof matches>[0]>) => ({
  kind: 'medication' as const,
  name: 'Concor',
  plan: { times: ['08:00'], fixed: true, reason: 'part_of_day' as const },
  active: true,
  startDate: '01.12.2026',
  endDate: null,
  ...over,
});

test('parts of the day', () => {
  assert.equal(partOfDay('07:00'), 'morning');
  assert.equal(partOfDay('13:00'), 'noon');
  assert.equal(partOfDay('19:15'), 'evening');
  assert.equal(partOfDay('22:00'), 'night');
});

test('therapy filters: kind, name, period, part of day', () => {
  const today = new Date(2026, 11, 9);
  assert.equal(matches(item({}), EMPTY_FILTER, today), true);
  assert.equal(matches(item({}), { ...EMPTY_FILTER, kinds: ['diet'] }, today), false);
  assert.equal(matches(item({}), { ...EMPTY_FILTER, name: 'conc' }, today), true);
  assert.equal(matches(item({}), { ...EMPTY_FILTER, parts: ['evening'] }, today), false);
  assert.equal(matches(item({}), { ...EMPTY_FILTER, parts: ['morning'] }, today), true);
  // Diet has no time: it belongs to every part of the day.
  assert.equal(
    matches(
      item({ kind: 'diet', plan: { times: [], fixed: true, reason: 'all_day' } }),
      { ...EMPTY_FILTER, parts: ['night'] },
      today,
    ),
    true,
  );
  // Ended in January: not within the last 30 days, but within the last year.
  const old = item({ active: false, startDate: '01.01.2026', endDate: '10.01.2026' });
  assert.equal(matches(old, { ...EMPTY_FILTER, period: '30d' }, today), false);
  assert.equal(matches(old, { ...EMPTY_FILTER, period: '365d' }, today), true);
  assert.equal(matches(old, { ...EMPTY_FILTER, period: 'active' }, today), false);
});

test('grouping by day: daily items every day, weekly items on their day', () => {
  const daily = item({ name: 'Concor' });
  const weekly = item({ name: 'Metotreksat', plan: { times: ['08:00'], fixed: false, reason: 'weekly', weekday: 2 } });
  const days = groupByWeekday([daily, weekly]);
  assert.deepEqual(
    days.map((d) => d.map((i) => i.name)),
    [['Concor'], ['Concor'], ['Concor', 'Metotreksat'], ['Concor'], ['Concor'], ['Concor'], ['Concor']],
  );
});

test('a referral close to its end without an appointment: a logistics question', () => {
  const r = {
    documentId: 7,
    forSr: 'kardiologa',
    forEn: 'cardiologist',
    validUntil: '20.12.2026',
    hasAppointment: false,
  };
  const q = proposeQuestions(
    [],
    [],
    [
      { ...r, daysLeft: 11 },
      { ...r, documentId: 8, daysLeft: 40 },
      { ...r, documentId: 9, daysLeft: 3, hasAppointment: true },
    ],
  );
  assert.equal(q.length, 1);
  assert.equal(q[0].sr, 'Uput za kardiologa ističe 20.12. Treba li mi novi uput od izabranog lekara?');
  assert.equal(q[0].topic, 'appointments');
});

test('questions for a visit: attached, same specialty or same doctor', async () => {
  const { questionsForVisit, sameDoctor } = await import('../src/features/questions/auto.ts');
  const q = (
    id: number,
    specialty: string | null,
    doctor: string | null,
    appointmentId: number | null,
    answered = false,
  ) => ({
    id,
    specialty,
    doctor,
    appointmentId,
    answered,
  });
  const visit = { id: 5, specialty: 'cardiology', doctor: 'dr Jelena Markovic' };
  const all = [
    q(1, 'cardiology', null, null),
    q(2, 'pulmonology', 'prim. dr Jelena Marković', null),
    q(3, 'pulmonology', null, 5),
    q(4, 'cardiology', null, 0),
    q(5, 'cardiology', null, 9),
    q(6, 'cardiology', null, null, true),
    q(7, null, null, null),
  ];
  assert.deepEqual(
    questionsForVisit(all, visit).map((x) => x.id),
    [1, 2, 3],
  );
  assert.deepEqual(
    questionsForVisit(all, visit, true).map((x) => x.id),
    [1, 2, 3, 6],
  );
  assert.equal(sameDoctor('Prim. dr Petar Petrović', 'dr Petar Petrovic'), true);
  assert.equal(sameDoctor('dr Petar Petrović', 'dr Ana Petrović'), false);
  assert.equal(sameDoctor('dr', 'dr'), false);
});
