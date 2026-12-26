/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { genitive, gpQuestion, initialStatus, reminderText } from '../src/features/therapy/prescribing.ts';

test('a specialist’s medicine waits for the GP; a prescription or the GP’s own does not', () => {
  assert.equal(initialStatus('medication', 'cardiology', 'specialist_report'), 'pending');
  assert.equal(initialStatus('medication', 'cardiology', 'prescription'), 'prescribed');
  assert.equal(initialStatus('medication', 'gp', 'specialist_report'), null);
  assert.equal(initialStatus('medication', null, 'discharge'), null);
  assert.equal(initialStatus('diet', 'cardiology', 'specialist_report'), null);
});

test('question and reminder in plain Serbian', () => {
  assert.equal(genitive('kardiolog'), 'kardiologa');
  assert.equal(genitive('psihijatar'), 'psihijatra');
  assert.equal(genitive('fizijatar'), 'fizijatra');
  assert.equal(genitive('internista'), 'interniste');
  assert.equal(genitive('hirurg'), 'hirurga');
  assert.equal(genitive('ORL'), 'ORL lekara');
  assert.equal(
    gpQuestion({ name: 'Concor', dose: '5 mg', specialty: 'cardiology' }, 'kardiologa', 'sr'),
    'Da li možete da mi propišete Concor 5 mg, prema preporuci kardiologa?',
  );
  assert.equal(
    reminderText(['kardiologa', 'neurologa', 'kardiologa'], 'sr'),
    'Ponesite preporuku kardiologa i neurologa izabranom lekaru da Vam propiše terapiju.',
  );
  assert.equal(reminderText([], 'sr'), 'Ponesite preporuku specijaliste izabranom lekaru da Vam propiše terapiju.');
});
