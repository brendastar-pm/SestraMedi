/**
 * The format of an encrypted file: "AMV1", then the 12-byte IV, the AES-256-GCM ciphertext and
 * the 16-byte tag. A file without the header is from before encryption and is read as it is,
 * until the migration seals it. Pure: tested in tests/sealed.test.ts.
 */

export const MAGIC = new Uint8Array([0x41, 0x4d, 0x56, 0x31]); // "AMV1"
export const IV_LENGTH = 12;
export const TAG_LENGTH = 16;

export function isSealed(bytes: Uint8Array): boolean {
  return bytes.length >= MAGIC.length + IV_LENGTH + TAG_LENGTH && MAGIC.every((b, i) => bytes[i] === b);
}

/** Header + IV + ciphertext + tag. */
export function wrap(combined: Uint8Array): Uint8Array {
  const out = new Uint8Array(MAGIC.length + combined.length);
  out.set(MAGIC, 0);
  out.set(combined, MAGIC.length);
  return out;
}

/** IV + ciphertext + tag, without the header. */
export function unwrap(bytes: Uint8Array): Uint8Array {
  if (!isSealed(bytes)) throw new Error('Not an encrypted file');
  return bytes.subarray(MAGIC.length);
}

/**
 * The name of the decrypted copy in the cache: the same for the same file during a session, and
 * with the original extension, so an image or a recording opens as what it is.
 */
export function plainName(path: string, hashHex: string): string {
  const ext = path.match(/\.([a-z0-9]{2,5})$/i)?.[1]?.toLowerCase() ?? 'bin';
  return `${hashHex.slice(0, 32)}.${ext}`;
}
