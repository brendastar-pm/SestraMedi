/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appliesOn, dayPlan, dayTitle, partOfDay, weekOf, weekTitle } from '../src/features/therapy/day.ts';
import { readInstructions, type Plan } from '../src/features/therapy/schedule.ts';

function item(id: number, instructions: string, plan: Partial<Plan>, startDate: string | null = '01.12.2026') {
  return {
    id,
    startDate,
    stopped: false,
    parsed: readInstructions(instructions),
    plan: { times: [], fixed: false, reason: 'once_daily' as const, ...plan },
  };
}

test('an item applies from its start until a written duration ends', () => {
  const prednizon = item(1, '1x1 ujutru 7 dana', { times: ['07:45'] }, '05.12.2026');
  assert.equal(appliesOn(prednizon, new Date(2026, 11, 4)), false);
  assert.equal(appliesOn(prednizon, new Date(2026, 11, 5)), true);
  assert.equal(appliesOn(prednizon, new Date(2026, 11, 11)), true);
  assert.equal(appliesOn(prednizon, new Date(2026, 11, 12)), false);
  // Weekly: only on its day (0 = Monday). 7.12.2026 is a Monday.
  const weekly = item(2, '1x nedeljno', { times: ['08:00'], weekday: 0, reason: 'weekly' });
  assert.equal(appliesOn(weekly, new Date(2026, 11, 7)), true);
  assert.equal(appliesOn(weekly, new Date(2026, 11, 8)), false);
  // Stopped or without a start date.
  assert.equal(appliesOn({ ...weekly, stopped: true }, new Date(2026, 11, 7)), false);
  assert.equal(appliesOn(item(3, '1x1', { times: ['08:00'] }, null), new Date(2020, 0, 1)), true);
});

test('a day: therapy and appointments in time order', () => {
  const items = [
    item(1, '2x1', { times: ['08:00', '20:00'] }),
    item(2, 'kiseonik 15 h dnevno', { reason: 'all_day' }),
    item(3, 'po potrebi', { reason: 'as_needed' }),
  ];
  const appts = [
    { id: 10, date: '2026-12-15', time: '10:30' },
    { id: 11, date: '2026-12-15', time: '08:00' },
    { id: 12, date: '2026-12-15', time: null },
    { id: 13, date: '2026-12-16', time: '09:00' },
  ];
  const p = dayPlan(items, appts, new Date(2026, 11, 15));
  assert.deepEqual(
    p.timed.map((e) => ('appointment' in e ? `${e.time} A${e.appointment.id}` : `${e.time} T${e.therapy.id}`)),
    ['08:00 A11', '08:00 T1', '10:30 A10', '20:00 T1'],
  );
  assert.deepEqual(
    p.appointments.map((a) => a.id),
    [12],
  );
  assert.deepEqual(
    p.allDay.map((i) => i.id),
    [2],
  );
  assert.deepEqual(
    p.asNeeded.map((i) => i.id),
    [3],
  );
});

test('week and titles', () => {
  const w = weekOf(new Date(2026, 11, 9));
  assert.equal(w[0].getDate(), 7);
  assert.equal(w[6].getDate(), 13);
  assert.equal(dayTitle(new Date(2026, 11, 9), 'sr'), 'Sreda, 9. decembar 2026.');
  assert.equal(dayTitle(new Date(2026, 11, 9), 'en'), 'Wednesday, 9 December 2026');
  assert.equal(weekTitle(new Date(2026, 11, 9), 'sr'), '7–13. decembar 2026.');
  assert.equal(weekTitle(new Date(2026, 11, 30), 'sr'), '28. decembar – 3. januar 2027.');
});

test('times are grouped into morning, noon and evening', () => {
  assert.deepEqual(['06:30', '11:59', '12:00', '16:59', '17:00', '23:00'].map(partOfDay), [
    'morning',
    'morning',
    'noon',
    'noon',
    'evening',
    'evening',
  ]);
});
