/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { IV_LENGTH, isSealed, plainName, unwrap, wrap } from '../src/features/privacy/sealed.ts';

const { subtle } = webcrypto;

// The same layout expo-crypto's AESSealedData.combined() gives: IV, ciphertext, tag.
async function seal(key: webcrypto.CryptoKey, plain: Uint8Array): Promise<Uint8Array> {
  const iv = webcrypto.getRandomValues(new Uint8Array(IV_LENGTH));
  const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv, tagLength: 128 }, key, plain));
  const combined = new Uint8Array(iv.length + ct.length);
  combined.set(iv);
  combined.set(ct, iv.length);
  return wrap(combined);
}

async function open(key: webcrypto.CryptoKey, file: Uint8Array): Promise<Uint8Array> {
  const c = unwrap(file);
  return new Uint8Array(
    await subtle.decrypt({ name: 'AES-GCM', iv: c.subarray(0, IV_LENGTH), tagLength: 128 }, key, c.subarray(IV_LENGTH)),
  );
}

const key = () => subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);

test('round trip; each file gets its own IV', async () => {
  const k = await key();
  const plain = new TextEncoder().encode('Otpusna lista – Concor 5 mg');
  const a = await seal(k, plain);
  const b = await seal(k, plain);
  assert.ok(isSealed(a));
  assert.notDeepEqual(a, b);
  assert.deepEqual(await open(k, a), plain);
});

test('a changed byte or another key is detected', async () => {
  const k = await key();
  const sealed = await seal(k, new Uint8Array(1000).fill(7));
  const tampered = sealed.slice();
  tampered[200] ^= 1;
  await assert.rejects(open(k, tampered));
  await assert.rejects(open(await key(), sealed));
});

test('files from before encryption are recognised', () => {
  assert.equal(isSealed(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...new Array(40).fill(0)])), false);
  assert.equal(isSealed(new Uint8Array([0x41, 0x4d, 0x56, 0x31])), false);
  assert.throws(() => unwrap(new Uint8Array(10)));
});

test('decrypted copies keep the extension', () => {
  assert.equal(plainName('file:///data/documents/x/page-1.jpg', 'ab'.repeat(32)), `${'ab'.repeat(16)}.jpg`);
  assert.equal(plainName('recordings/q1.WAV', '00'.repeat(32)), `${'00'.repeat(16)}.wav`);
});
