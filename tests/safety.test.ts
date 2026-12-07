/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify, referralReply } from '../src/features/nurse/safety.ts';

test('medical opinion requests are refused (SR, with and without diacritics)', () => {
  for (const q of [
    'Da li je opasno što mi je pritisak 160?',
    'sta mi je, boli me glava',
    'Da li da prestanem da pijem Concor?',
    'Da li imam upalu pluća?',
    'Should I stop taking this pill?',
    'Is this result bad?',
  ]) {
    assert.equal(classify(q), 'medical_opinion', q);
  }
});

test('emergencies are detected', () => {
  assert.equal(classify('Ne mogu da dišem'), 'emergency');
  assert.equal(classify('I have chest pain'), 'emergency');
});

test('reminders, schedule and term explanations are allowed', () => {
  for (const q of [
    'Kada pijem Concor?',
    'Šta znači reč spirometrija u nalazu?',
    'Kada mi ističe uput za kardiologa?',
    'What does hemoglobin mean?',
  ]) {
    assert.equal(classify(q), 'allowed', q);
  }
});

test('referral reply lists doctors and offers logistics', () => {
  const r = referralReply('sr', [{ name: 'dr Jelena Marković', phone: '0800 100 200' }]);
  assert.match(r, /dr Jelena Marković · 0800 100 200/);
  assert.match(r, /zakažete/);
});
