/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KEEP_MESSAGES, savedHistory, toSaved, type ChatMessage } from '../src/features/nurse/history.ts';

test('cards waiting for a yes are not kept; their words are', () => {
  const action: ChatMessage = { id: 'a', author: 'nurse', body: 'Da označim?', action: { x: 1 } };
  assert.deepEqual(toSaved(action), { id: 'a', author: 'nurse', body: 'Da označim?' });
  assert.equal(toSaved({ id: 'd', author: 'nurse', body: '', dose: { x: 1 } }), null);
  assert.equal(toSaved({ id: 'o', author: 'nurse', body: '', offer: { x: 1 } }), null);
  const ask: ChatMessage = { id: 'p', author: 'nurse', body: 'Upisati termin?', appointment: { state: 'ask' } };
  assert.equal(toSaved(ask)?.appointment, undefined);
  const saved: ChatMessage = { id: 's', author: 'nurse', body: '', appointment: { state: 'saved' } };
  assert.deepEqual(toSaved(saved)?.appointment, { state: 'saved' });
});

test('the greeting is kept once, with the rest, and old messages go first', () => {
  const msgs: ChatMessage[] = [{ id: 'greeting', author: 'nurse', body: 'Zdravo' }];
  for (let i = 0; i < KEEP_MESSAGES + 5; i++) msgs.push({ id: `u${i}`, author: 'user', body: `p${i}` });
  const kept = savedHistory(msgs);
  assert.equal(kept.length, KEEP_MESSAGES);
  assert.equal(kept[kept.length - 1].id, `u${KEEP_MESSAGES + 4}`);
  assert.equal(savedHistory([msgs[0]]).filter((m) => m.id === 'greeting').length, 1);
});
