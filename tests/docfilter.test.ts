/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchesFilter, matchesSearch } from '../src/features/documents/filter.ts';

test('filters put referrals and prescriptions apart from reports', () => {
  assert.equal(matchesFilter('referral', 'referrals'), true);
  assert.equal(matchesFilter('referral', 'reports'), false);
  assert.equal(matchesFilter('prescription', 'prescriptions'), true);
  assert.equal(matchesFilter('lab_result', 'reports'), true);
  assert.equal(matchesFilter('ecg', 'all'), true);
});

test('search ignores case and accents', () => {
  assert.equal(matchesSearch(['Nalaz kardiologa', 'dr Ilić'], 'ilic'), true);
  assert.equal(matchesSearch(['Uput', null], 'KARD'), false);
  assert.equal(matchesSearch(['Đorđević'], 'djordj'), true);
  assert.equal(matchesSearch(['x'], '  '), true);
});
