/// <reference types="node" />
/** Izgled i čitanje: text size, the looks, reading aloud, and Mila's commands for them. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { applyDisplay, combinedScale, MAX_TEXT_SCALE, PALETTES, TEXT_STEPS, theme, themed } from '../src/theme.ts';
import { pickVoice, speechText } from '../src/features/speech/text.ts';
import { parseCommand } from '../src/features/actions/parse.ts';
import { strings } from '../src/i18n/strings.ts';

test('text size: four steps, and never past the cap together with the phone’s size', () => {
  assert.deepEqual([...TEXT_STEPS], [1, 1.15, 1.3, 1.5]);
  for (const step of TEXT_STEPS)
    for (const phone of [0.85, 1, 1.15, 1.3, 1.5, 1.8, 2]) {
      const k = combinedScale(step, phone);
      assert.ok(k <= Math.max(MAX_TEXT_SCALE, phone) + 1e-9, `${step}×${phone}`);
      // Never smaller than what the phone alone would give, nor than the app's step.
      assert.ok(k >= Math.min(phone, MAX_TEXT_SCALE) - 1e-9 && k >= step * Math.min(phone, 1) - 1e-9, `${step}×${phone}`);
    }
  assert.equal(combinedScale(1.5, 1), 1.5);
  assert.equal(combinedScale(1.5, 2), 2);
});

test('every look has every colour, and switching changes the screens’ styles', () => {
  const keys = Object.keys(PALETTES.standard).sort();
  for (const p of Object.values(PALETTES)) assert.deepEqual(Object.keys(p).sort(), keys);
  const styles = themed(() => ({ page: { backgroundColor: theme.color.background, borderWidth: theme.stroke } }));
  applyDisplay('dark', 1.3);
  assert.equal(styles.page.backgroundColor, PALETTES.dark.background);
  assert.equal(theme.textScale, 1.3);
  applyDisplay('contrast', 1);
  assert.equal(styles.page.backgroundColor, '#FFFFFF');
  assert.equal(styles.page.borderWidth, 2);
  // A white rounded card on the white page gets a dark edge in Jak kontrast.
  const cards = themed(() => ({ card: { backgroundColor: theme.color.surface, borderRadius: 20 }, flat: { backgroundColor: theme.color.surface } }));
  assert.equal((cards.card as { borderWidth?: number }).borderWidth, 2);
  assert.equal((cards.flat as { borderWidth?: number }).borderWidth, undefined);
  applyDisplay('standard', 1);
  assert.equal((cards.card as { borderWidth?: number }).borderWidth, undefined);
  assert.equal(styles.page.borderWidth, 1);
  assert.equal(styles.page.backgroundColor, PALETTES.standard.background);
});

test('no screen keeps a fixed light colour that would break Tamni', () => {
  for (const f of ['src/app/index.tsx', 'src/app/display.tsx', 'src/app/schedule.tsx', 'src/components/ActionCard.tsx']) {
    const s = readFileSync(f, 'utf8');
    assert.ok(!/'#(F{3}|F{6})'|'white'/i.test(s), f);
    assert.ok(!/=\s*StyleSheet\.create\(/.test(s) || !/theme\.color/.test(s.slice(s.indexOf('StyleSheet.create'))), `${f}: styles go through themed()`);
  }
});

test('read aloud: plain words, no addresses or symbols', () => {
  assert.equal(speechText('**Concor** 1.25 mg ujutru.', 'sr'), 'Concor 1,25 miligrama ujutru.');
  assert.equal(speechText('Pregled je 25.12.2026. u 09:30.', 'sr'), 'Pregled je 25.12.2026. u 09:30.');
  assert.equal(speechText('Pogledajte [Lekove](amiva://therapy) 💊', 'sr'), 'Pogledajte Lekove');
  assert.equal(speechText('Danas:\n• Concor 5 mg\n• Lasix 40 mg', 'sr'), 'Danas: Concor 5 miligrama. Lasix 40 miligrama');
  assert.equal(speechText('Take 2.5 mg, see https://example.org now', 'en'), 'Take 2.5 milligrams, see now');
  assert.equal(speechText('Kod dr Petrovića, „Kardiologija“', 'sr'), 'Kod doktor Petrovića, Kardiologija');
});

test('voice: Serbian on the phone, never one that needs the internet', () => {
  const voices = [
    { identifier: 'sr-rs-x-net-network', language: 'sr-RS', quality: 'Enhanced' },
    { identifier: 'sr-rs-x-loc-local', language: 'sr-RS', quality: 'Default' },
    { identifier: 'hr-hr-x-local', language: 'hr-HR' },
    { identifier: 'en-us-x-local', language: 'en-US' },
  ];
  assert.deepEqual(pickVoice(voices, 'sr'), { identifier: 'sr-rs-x-loc-local', exact: true });
  assert.deepEqual(pickVoice(voices.slice(2), 'sr'), { identifier: 'hr-hr-x-local', exact: false });
  assert.equal(pickVoice([voices[0], voices[3]], 'sr'), null);
  assert.deepEqual(pickVoice(voices, 'en'), { identifier: 'en-us-x-local', exact: true });
  // What the emulator's Google engine lists without Serbian voice data: "sr" is not a voice.
  const google = [
    { identifier: 'sr', language: 'sr', quality: 'Default' },
    { identifier: 'hr-HR-language', language: 'hr-HR', quality: 'Enhanced' },
    { identifier: 'hr-hr-x-hra-network', language: 'hr-HR', quality: 'Enhanced' },
    { identifier: 'hr-hr-x-hra-local', language: 'hr-HR', quality: 'Enhanced' },
  ];
  assert.deepEqual(pickVoice(google, 'sr'), { identifier: 'hr-hr-x-hra-local', exact: false });
  assert.equal(pickVoice(google.slice(0, 3), 'sr'), null);
});

const data = { meds: [], appointments: [], questions: [], documents: [] } as unknown as Parameters<typeof parseCommand>[1];
const now = new Date(2026, 11, 27, 10, 0);
function act(text: string) {
  const r = parseCommand(text, data, 'sr', now) as { kind: string; id?: string; params?: Record<string, unknown> };
  return r;
}

test('Mila: "povećaj slova", "jak kontrast", "čitaj mi naglas"', () => {
  const cases: [string, string, Record<string, unknown>][] = [
    ['Povećaj slova', 'display.textSize', { textDelta: 1 }],
    ['povecaj tekst', 'display.textSize', { textDelta: 1 }],
    ['Hoću veća slova', 'display.textSize', { textDelta: 1 }],
    ['Smanji slova', 'display.textSize', { textDelta: -1 }],
    ['Najveća slova', 'display.textSize', { textStep: 3 }],
    ['Vrati normalna slova', 'display.textSize', { textStep: 0 }],
    ['Uključi jak kontrast', 'display.look', { look: 'contrast' }],
    ['Isključi kontrast', 'display.look', { look: 'standard' }],
    ['Tamni režim', 'display.look', { look: 'dark' }],
    ['Prebaci na tamnu temu', 'display.look', { look: 'dark' }],
    ['Čitaj mi naglas', 'display.readAloud', { on: true }],
    ['citaj odgovore naglas', 'display.readAloud', { on: true }],
    ['Nemoj da čitaš naglas', 'display.readAloud', { on: false }],
  ];
  for (const [text, id, params] of cases) {
    const r = act(text);
    assert.equal(r.id, id, text);
    for (const [k, v] of Object.entries(params)) assert.equal(r.params?.[k], v, `${text}: ${k}`);
  }
  assert.equal(act('Otvori izgled').params?.page, '/display');
});

test('the new words exist in both languages', () => {
  for (const k of Object.keys(strings.sr).filter((x) => x.startsWith('display.') || x.startsWith('chat.read')))
    assert.ok(strings.en[k as keyof typeof strings.en], k);
});
