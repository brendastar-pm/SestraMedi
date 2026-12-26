/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planReminders } from '../src/features/therapy/reminders.ts';
import { readInstructions, type Plan } from '../src/features/therapy/schedule.ts';

function item(id: number, name: string, plan: Partial<Plan>, instructions = '1x1', startDate = '01.12.2026') {
  return {
    id,
    name,
    dose: '5 mg',
    startDate,
    stopped: false,
    parsed: readInstructions(instructions),
    plan: { times: [], fixed: false, reason: 'once_daily' as const, ...plan },
  };
}

test('one reminder per time slot, 10 minutes before, only in the future', () => {
  const items = [
    item(1, 'Concor', { times: ['08:00'] }),
    item(2, 'Tritace', { times: ['08:00', '20:00'] }),
    item(3, 'Kiseonik', { reason: 'all_day' }),
    item(4, 'Prednizon', { times: ['07:45'] }, '1x1 2 dana', '09.12.2026'),
  ];
  const now = new Date(2026, 11, 9, 9, 0);
  const r = planReminders(items, now, 2);
  assert.deepEqual(
    r.map((x) => x.key),
    ['2026-12-09 20:00', '2026-12-10 07:45', '2026-12-10 08:00', '2026-12-10 20:00'],
  );
  const slot = r[2];
  assert.deepEqual(slot.itemIds, [1, 2]);
  assert.equal(slot.at.getHours(), 7);
  assert.equal(slot.at.getMinutes(), 50);
  assert.equal(slot.sr.title, 'Za 10 min, u 08:00');
  assert.equal(slot.sr.body, 'Concor 5 mg; Tritace 5 mg');
  // Prednizon for 2 days from 9.12.: not on 11.12.
  assert.equal(
    planReminders(items, new Date(2026, 11, 11, 0, 0), 1).some((x) => x.itemIds.includes(4)),
    false,
  );
});

test('a reminder that would ring after midnight for an early time stays on its day', () => {
  const r = planReminders([item(1, 'Lek', { times: ['00:05'] })], new Date(2026, 11, 9, 12, 0), 2);
  assert.equal(r[0].key, '2026-12-10 00:05');
  assert.equal(r[0].at.getDate(), 9);
  assert.equal(r[0].at.getHours(), 23);
  assert.equal(r[0].at.getMinutes(), 55);
});

test('both 10 minutes before and at the time; a dose already marked is not reminded', () => {
  const items = [item(1, 'Concor', { times: ['08:00'] }), item(2, 'Tritace', { times: ['08:00'] })];
  const now = new Date(2026, 11, 9, 7, 55);
  const r = planReminders(items, now, 1, 10, { atTime: true });
  // 07:50 has passed: only the one at 08:00 is left today.
  assert.deepEqual(r.map((x) => [x.key, x.phase, x.sr.title]), [['2026-12-09 08:00 due', 'due', 'Sada, u 08:00']]);
  const marked = planReminders(items, new Date(2026, 11, 9, 6, 0), 1, 10, {
    atTime: true,
    marked: (id) => id === 1,
  });
  assert.deepEqual(marked.map((x) => [x.phase, x.sr.body]), [
    ['before', 'Tritace 5 mg'],
    ['due', 'Tritace 5 mg'],
  ]);
  assert.equal(
    planReminders(items, new Date(2026, 11, 9, 6, 0), 1, 10, { atTime: true, marked: () => true }).length,
    0,
  );
});
