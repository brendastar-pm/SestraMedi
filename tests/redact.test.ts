/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { redact } from '../src/features/privacy/redact.ts';

test('removes JMBG, LBO, phone and email', () => {
  const r = redact(
    'Pacijent JMBG 0101950715123, LBO 12345678901, tel. 064 123 4567, mail milena@example.com',
  );
  assert.equal(r.text, 'Pacijent JMBG [JMBG], LBO [LBO], tel. [TELEFON], mail [EMAIL]');
  assert.deepEqual(r.counts, { JMBG: 1, LBO: 1, TELEFON: 1, EMAIL: 1, IME: 0 });
});

test('removes known names, case-insensitive, without touching other words', () => {
  const r = redact('MILENA Petrović, rođena 1950. Nalaz za Milenu.', {
    knownNames: ['Milena', 'Petrović'],
  });
  assert.equal(r.text, '[IME] [IME], rođena 1950. Nalaz za Milenu.');
});

test('keeps lab values and dates', () => {
  const text = 'Hemoglobin 128 g/L, datum 07.12.2026, doza 2.5 mg';
  assert.equal(redact(text).text, text);
});

test('phone with country code', () => {
  assert.equal(redact('Zovite +381 11 3456 789').text, 'Zovite [TELEFON]');
});
