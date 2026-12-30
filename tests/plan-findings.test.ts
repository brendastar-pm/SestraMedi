/// <reference types="node" />
// Defects found by the emulator flows (e2e/), pinned down where plain logic can show them.
// `todo` = known and reported: it runs and is reported, but does not fail the suite. Remove it with the fix.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { themed } from '../src/theme.ts';

test('LEK-07: a list made with themed() can be drawn ("Danas" draws its parts of the day from one)', {
  todo: 'finding 15: "Danas" shows no medicines',
}, () => {
  const parts = themed(() => [{ key: 'morning' }, { key: 'noon' }, { key: 'evening' }]);
  assert.deepEqual(Array.from(parts.map((p) => p.key)), ['morning', 'noon', 'evening']);
  assert.equal(parts.filter(Boolean).length, 3);
});
