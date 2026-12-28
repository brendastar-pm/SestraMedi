/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { byDocumentDate, DOC_FILTERS, matchesFilter, matchesSearch } from '../src/features/documents/filter.ts';

test('one filter for each kind the user picks: Nalaz, Izveštaj, Uput, Recept, Ostalo', () => {
  assert.equal(matchesFilter('referral', 'referrals'), true);
  assert.equal(matchesFilter('referral', 'reports'), false);
  assert.equal(matchesFilter('prescription', 'prescriptions'), true);
  assert.equal(matchesFilter('lab_result', 'results'), true);
  assert.equal(matchesFilter('spirometry', 'results'), true);
  assert.equal(matchesFilter('lab_result', 'reports'), false);
  assert.equal(matchesFilter('specialist_report', 'reports'), true);
  assert.equal(matchesFilter('discharge', 'reports'), true);
  assert.equal(matchesFilter('other', 'other'), true);
  assert.equal(matchesFilter('ecg', 'all'), true);
  assert.deepEqual(DOC_FILTERS, ['all', 'results', 'reports', 'referrals', 'prescriptions', 'other']);
});

test('newest first by the date on the document, else by the day it was added', () => {
  const d = (id: number, date: string | undefined, createdAt: string) => ({ id, parsed: { date }, createdAt });
  const sorted = byDocumentDate([
    d(1, '28.12.2026', '2026-12-28 10:00:00'),
    d(2, '03.03.2025', '2026-12-28 11:00:00'),
    d(3, undefined, '2026-12-01 09:00:00'),
    d(4, '15.06.2026', '2026-12-20 09:00:00'),
    d(5, '28.12.2026', '2026-12-28 12:00:00'),
  ]);
  assert.deepEqual(sorted.map((x) => x.id), [5, 1, 3, 4, 2]);
});

test('search ignores case and accents', () => {
  assert.equal(matchesSearch(['Nalaz kardiologa', 'dr Ilić'], 'ilic'), true);
  assert.equal(matchesSearch(['Uput', null], 'KARD'), false);
  assert.equal(matchesSearch(['Đorđević'], 'djordj'), true);
  assert.equal(matchesSearch(['x'], '  '), true);
});
