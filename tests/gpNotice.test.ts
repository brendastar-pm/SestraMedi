/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gpVisitAhead, joinIds, parseIds, postInChat, showOnToday } from '../src/features/therapy/gpNotice.ts';

test('the chat tells about waiting medicines once, and again only for a new one', () => {
  const told = parseIds(null);
  assert.equal(postInChat([3, 7], told, false), true);
  const after = parseIds(joinIds([...told, 3, 7]));
  assert.equal(postInChat([3, 7], after, false), false, 'not again after a restart');
  assert.equal(postInChat([7, 3], after, false), false);
  assert.equal(postInChat([3, 7, 9], after, false), true, 'a new waiting medicine');
  assert.equal(postInChat([], after, false), false, 'all prescribed');
  assert.equal(postInChat([12], parseIds(''), true), false, 'a GP visit is booked');
});

test('a GP visit ahead, not one in the past or with another doctor', () => {
  const today = '2026-12-28';
  assert.equal(gpVisitAhead([{ date: '2027-01-05', specialty: 'gp' }], today), true);
  assert.equal(gpVisitAhead([{ date: '2026-12-28', specialty: 'gp' }], today), true);
  assert.equal(gpVisitAhead([{ date: '2026-12-20', specialty: 'gp' }], today), false);
  assert.equal(gpVisitAhead([{ date: '2027-01-05', specialty: 'cardiology' }], today), false);
});

test('Danas: hidden after "Sakrij" until a new medicine waits', () => {
  assert.equal(showOnToday([3], parseIds('')), true);
  assert.equal(showOnToday([3], parseIds('3')), false);
  assert.equal(showOnToday([3, 4], parseIds('3')), true);
  assert.equal(showOnToday([], parseIds('')), false);
  assert.equal(joinIds([7, 3, 3]), '3,7');
  assert.deepEqual([...parseIds('3,x,,7')], [3, 7]);
});
