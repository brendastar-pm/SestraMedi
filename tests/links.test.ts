/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findPageMentions, linkPages } from '../src/features/nurse/links.ts';

test('the greeting links lekovima, terminima and nalazima inside the sentence', () => {
  assert.deepEqual(linkPages('Pitajte me o lekovima, terminima ili nalazima.'), [
    { text: 'Pitajte me o ' },
    { text: 'lekovima', page: 'medications' },
    { text: ', ' },
    { text: 'terminima', page: 'appointments' },
    { text: ' ili ' },
    { text: 'nalazima', page: 'reports' },
    { text: '.' },
  ]);
});

test('Serbian forms of each page word', () => {
  const forms: [string, string][] = [
    ['lek', 'medications'],
    ['Lekovi', 'medications'],
    ['lekova', 'medications'],
    ['terapiju', 'medications'],
    ['termin', 'appointments'],
    ['termini', 'appointments'],
    ['uput', 'appointments'],
    ['uputi', 'appointments'],
    ['uputima', 'appointments'],
    ['nalaz', 'reports'],
    ['nalazi', 'reports'],
    ['dokument', 'documents'],
    ['dokumenta', 'documents'],
    ['dokumentima', 'documents'],
    ['raspored', 'schedule'],
    ['rasporedu', 'schedule'],
    ['pitanja za lekara', 'questions'],
    ['Podešavanja', 'settings'],
  ];
  for (const [word, page] of forms) assert.deepEqual(findPageMentions(`Vidi ${word} ovde.`), [page], word);
});

test('each page once; ordinary words are not links', () => {
  assert.deepEqual(findPageMentions('Uput je sačuvan. Uput i termin vidite u Terminima.'), ['appointments']);
  assert.deepEqual(findPageMentions('Dobar dan! Danas je lep dan.'), []);
  assert.deepEqual(findPageMentions('Lekar, lekarka, uputstvo, nalazište, terminal.'), []);
  assert.deepEqual(findPageMentions('Pogledajte „Danas“.'), ['schedule']);
  // The text comes back whole.
  const t = 'Zapišite pitanja za lekara i ponesite nalaze.';
  assert.equal(linkPages(t).map((s) => s.text).join(''), t);
});
