/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayProgress, defaultTakenAt, doseState, findMark, visitMarks, type DoseLogEntry } from '../src/features/therapy/adherence.ts';

const NOW = new Date(2026, 11, 26, 8, 20); // Saturday 26.12.2026, 08:20
const log: DoseLogEntry[] = [
  { therapyId: 1, date: '2026-12-26', planned: '08:00', status: 'taken', takenAt: '08:04' },
  { therapyId: 2, date: '2026-12-25', planned: '20:00', status: 'skipped', takenAt: null },
];

test('state of a dose', () => {
  assert.equal(doseState('2026-12-26', '08:00', findMark(log, 1, '2026-12-26', '08:00'), NOW), 'taken');
  assert.equal(doseState('2026-12-25', '20:00', findMark(log, 2, '2026-12-25', '20:00'), NOW), 'skipped');
  assert.equal(doseState('2026-12-26', '08:30', undefined, NOW), 'now');
  assert.equal(doseState('2026-12-26', '07:10', undefined, NOW), 'unmarked');
  assert.equal(doseState('2026-12-26', '07:30', undefined, NOW), 'now');
  assert.equal(doseState('2026-12-26', '13:00', undefined, NOW), 'later');
  assert.equal(doseState('2026-12-25', '08:00', undefined, NOW), 'unmarked');
  assert.equal(doseState('2026-12-27', '08:00', undefined, NOW), 'later');
  assert.equal(doseState('2026-12-26', '', undefined, NOW), 'later');
});

test('time written for a dose taken', () => {
  assert.equal(defaultTakenAt('2026-12-26', '08:00', NOW), '08:20');
  assert.equal(defaultTakenAt('2026-12-24', '20:00', NOW), '20:00');
});

test('progress counts only doses marked taken', () => {
  const doses = [
    { therapyId: 1, planned: '08:00' },
    { therapyId: 3, planned: '08:00' },
    { therapyId: 1, planned: '20:00' },
  ];
  assert.deepEqual(dayProgress(doses, '2026-12-26', log), { taken: 1, total: 3 });
});

test('a visit can be marked attended from its day on', () => {
  assert.deepEqual(visitMarks('2026-12-26', NOW), ['attended', 'missed', 'cancelled']);
  assert.deepEqual(visitMarks('2027-01-08', NOW), ['cancelled']);
});
