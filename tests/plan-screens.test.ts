/// <reference types="node" />
// Guards the emulator flows in e2e/: a plain text they look for must still exist in the app
// (src/i18n/strings.ts), so a changed label is noticed here and not after an hour on the emulator.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { strings } from '../src/i18n/strings.ts';

const E2E = new URL('../e2e/', import.meta.url);
const texts = [...Object.values(strings.sr), ...Object.values(strings.en)];
// From the sample documents, the language list and Android itself.
const OTHER = /^(Concor|Tritace|Lasix|Aspirin|Holesterol|OK$|Test$|English$|Wait$|Srpski|\d|\$\{|„?Kontrola|Šta sve možeš\?$|Uput za)/;

test('every text the emulator flows look for exists in the app', () => {
  const missing: string[] = [];
  for (const dir of ['flows', 'common', 'alarms']) {
    for (const name of readdirSync(new URL(`${dir}/`, E2E)).filter((n) => n.endsWith('.yaml'))) {
      const yaml = readFileSync(new URL(`${dir}/${name}`, E2E), 'utf8');
      for (const m of yaml.matchAll(/(?:tapOn|visible|assertVisible|element|PAGE): '([^']+)'/g)) {
        const plain = m[1].split(/\.\*|\[|\(/)[0].replace(/: \S.*$/, '').trim();
        if (!plain || OTHER.test(plain)) continue;
        if (!texts.some((t) => t.includes(plain) || plain.startsWith(t))) missing.push(`${dir}/${name}: ${m[1]}`);
      }
    }
  }
  assert.deepEqual(missing, []);
});
