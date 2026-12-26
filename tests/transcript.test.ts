/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanTranscript,
  estimateSeconds,
  firstSentences,
  toFilePath,
  toLatin,
} from '../src/features/questions/transcript.ts';

test('Cyrillic Serbian becomes Latin', () => {
  assert.equal(toLatin('Џемпер, љубав, Његош, ћуфте и ђак.'), 'Džemper, ljubav, Njegoš, ćufte i đak.');
  assert.equal(toLatin('Пијте Конкор ујутру.'), 'Pijte Konkor ujutru.');
  assert.equal(toLatin('Latinica ostaje.'), 'Latinica ostaje.');
});

test('marks and extra spaces are removed', () => {
  assert.equal(cleanTranscript(' [muzika]  Uzimajte   lek [BLANK_AUDIO] posle jela. '), 'Uzimajte lek posle jela.');
  assert.equal(cleanTranscript('lek, uzimajte ujutru.'), 'Lek, uzimajte ujutru.');
});

test('preview shows the first sentences only for long text', () => {
  assert.equal(firstSentences('Kratko.'), null);
  const long =
    'Lek uzimajte ujutru posle doručka. Kontrola je za tri meseca. ' +
    'Ako se pojavi otok nogu, javite se izabranom lekaru. Laboratoriju ponovite pre kontrole i donesite nalaz.';
  assert.equal(firstSentences(long), 'Lek uzimajte ujutru posle doručka. Kontrola je za tri meseca. …');
});

test('estimate uses the measured speed, or real time before the first run', () => {
  assert.equal(estimateSeconds(60, null), 60);
  assert.equal(estimateSeconds(60, 0.5), 30);
});

test('recording URIs become plain file paths for whisper', () => {
  assert.equal(toFilePath('file:/data/user/0/app/cache/a.wav'), '/data/user/0/app/cache/a.wav');
  assert.equal(toFilePath('file:///data/user/0/app/files/b%20c.wav'), '/data/user/0/app/files/b c.wav');
  assert.equal(toFilePath('/data/x.wav'), '/data/x.wav');
});
