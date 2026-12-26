/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanTranscript,
  estimateSeconds,
  firstSentences,
  toFilePath,
  wavLoudness,
  SILENCE_LEVEL,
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

function wav(samples: number[]): Uint8Array {
  const b = new Uint8Array(44 + samples.length * 2);
  const v = new DataView(b.buffer);
  const put = (at: number, s: string) => b.set([...s].map((c) => c.charCodeAt(0)), at);
  put(0, 'RIFF');
  v.setUint32(4, 36 + samples.length * 2, true);
  put(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, 16000, true);
  v.setUint32(28, 32000, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  put(36, 'data');
  v.setUint32(40, samples.length * 2, true);
  samples.forEach((x, i) => v.setInt16(44 + i * 2, x, true));
  return b;
}

test('a silent recording is recognised, speech is not', () => {
  const silence = wav(Array.from({ length: 16000 }, () => Math.round((Math.random() - 0.5) * 40)));
  assert.ok(wavLoudness(silence) < SILENCE_LEVEL);
  // One second of silence, then 0.2 s of a 300 Hz tone at a quarter of full scale.
  const speech = wav([
    ...Array.from({ length: 16000 }, () => 0),
    ...Array.from({ length: 3200 }, (_, i) => Math.round(8000 * Math.sin((2 * Math.PI * 300 * i) / 16000))),
  ]);
  assert.ok(wavLoudness(speech) > 0.1);
  assert.equal(wavLoudness(new Uint8Array([1, 2, 3])), 0);
});
