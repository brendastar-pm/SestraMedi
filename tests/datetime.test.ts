/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkTime, formatDmy, formatTimeDigits, monthGrid, parseDmy } from '../src/features/forms/datetime.ts';

test('the colon comes by itself, letters are dropped', () => {
  assert.equal(formatTimeDigits('0'), '0');
  assert.equal(formatTimeDigits('09'), '09');
  assert.equal(formatTimeDigits('093'), '09:3');
  assert.equal(formatTimeDigits('0930'), '09:30');
  assert.equal(formatTimeDigits('09:305'), '09:30');
  assert.equal(formatTimeDigits('9h30'), '93:0');
});

test('times from 00:00 to 24:00 are accepted, others refused with a reason', () => {
  assert.deepEqual(checkTime(''), { ok: true, value: null });
  assert.deepEqual(checkTime('9'), { ok: true, value: '09:00' });
  assert.deepEqual(checkTime('09:30'), { ok: true, value: '09:30' });
  assert.deepEqual(checkTime('24:00'), { ok: true, value: '24:00' });
  assert.deepEqual(checkTime('24:30'), { ok: false, error: 'hours' });
  assert.deepEqual(checkTime('25:00'), { ok: false, error: 'hours' });
  assert.deepEqual(checkTime('10:75'), { ok: false, error: 'minutes' });
  assert.deepEqual(checkTime('10:3'), { ok: false, error: 'incomplete' });
});

test('a month starts on Monday', () => {
  const dec = monthGrid(2026, 11); // December 2026 starts on a Tuesday
  assert.deepEqual(dec[0], [null, 1, 2, 3, 4, 5, 6]);
  assert.equal(dec.flat().filter(Boolean).length, 31);
  assert.equal(dec.every((w) => w.length === 7), true);
});

test('dates as dd.mm.yyyy', () => {
  assert.equal(formatDmy(parseDmy('5.1.2027')!), '05.01.2027');
  assert.equal(parseDmy('31.02.2027'), undefined);
});
