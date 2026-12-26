import {
  AESEncryptionKey,
  AESSealedData,
  CryptoDigestAlgorithm,
  aesDecryptAsync,
  aesEncryptAsync,
  digestStringAsync,
} from 'expo-crypto';
import { Directory, File, FileMode, Paths } from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';
import { IV_LENGTH, MAGIC, TAG_LENGTH, isSealed, plainName, unwrap, wrap } from './sealed';

/**
 * Documents, page images and recorded answers are encrypted on the phone with AES-256-GCM, each
 * file with its own random IV. The key is made on the phone and kept only in the Android
 * Keystore / iOS Keychain (this device, while unlocked). A file is decrypted into the app's cache
 * only while it is shown or played, and the cache is emptied when the app starts and when it goes
 * to the background.
 */

const KEY_NAME = 'amiva.files.key';
let key: Promise<AESEncryptionKey> | null = null;

function fileKey(): Promise<AESEncryptionKey> {
  key ??= (async () => {
    const stored = await SecureStore.getItemAsync(KEY_NAME);
    if (stored) return AESEncryptionKey.import(stored, 'base64');
    const k = await AESEncryptionKey.generate(256);
    await SecureStore.setItemAsync(KEY_NAME, await k.encoded('base64'), {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
    return k;
  })();
  key.catch(() => (key = null));
  return key;
}

/** "Obriši sve podatke": without the key, no copy of a file can be read again. */
export async function deleteFileKey(): Promise<void> {
  key = null;
  await SecureStore.deleteItemAsync(KEY_NAME);
}

export async function sealBytes(plain: Uint8Array): Promise<Uint8Array> {
  const sealed = await aesEncryptAsync(plain, await fileKey(), { nonce: { length: IV_LENGTH }, tagLength: TAG_LENGTH });
  return wrap(await sealed.combined());
}

export async function openBytes(bytes: Uint8Array): Promise<Uint8Array> {
  if (!isSealed(bytes)) return bytes;
  const data = AESSealedData.fromCombined(unwrap(bytes), { ivLength: IV_LENGTH, tagLength: TAG_LENGTH });
  return aesDecryptAsync(data, await fileKey());
}

/** True when the file starts with the encrypted header; reads only the first bytes. */
export function isSealedFile(file: File): boolean {
  if (!file.exists) return false;
  const h = file.open(FileMode.ReadOnly);
  try {
    const head = h.readBytesSync(MAGIC.length + IV_LENGTH + TAG_LENGTH);
    return isSealed(head);
  } finally {
    h.close();
  }
}

/** Writes `plain` encrypted to `dest` (through a temporary file, so a crash leaves no half file). */
export async function writeSealed(dest: File, plain: Uint8Array): Promise<void> {
  const tmp = new File(dest.parentDirectory, `${dest.name}.tmp`);
  if (tmp.exists) tmp.delete();
  await tmp.write(await sealBytes(plain));
  if (dest.exists) dest.delete();
  await tmp.move(dest);
}

/** Encrypts a file that is still plain, in place. Safe to call again. */
export async function sealInPlace(file: File): Promise<boolean> {
  if (!file.exists || isSealedFile(file)) return false;
  await writeSealed(file, await file.bytes());
  return true;
}

// ---------- Decrypted copies, only while in use ----------

function plainDir(): Directory {
  const dir = new Directory(Paths.cache, 'plain');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

const pending = new Map<string, Promise<string>>();

/** Bumped when the cache is emptied, so views that show a decrypted copy ask for it again. */
let epoch = 0;
const listeners = new Set<() => void>();
export function vaultEpoch(): number {
  return epoch;
}
/** The app is in front again: views showing a deleted decrypted copy make a new one. */
export function refreshVaultViews(): void {
  listeners.forEach((fn) => fn());
}
export function onVaultPurge(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/**
 * A URI the image view, the player or the text reader can open: a decrypted copy in the cache,
 * or the file itself while it is not encrypted yet.
 */
export function plainUri(uri: string): Promise<string> {
  let p = pending.get(uri);
  if (!p) {
    p = (async () => {
      const src = new File(uri);
      if (!isSealedFile(src)) return src.uri;
      const name = plainName(uri, await digestStringAsync(CryptoDigestAlgorithm.SHA256, uri));
      const out = new File(plainDir(), name);
      if (!out.exists) {
        const tmp = new File(plainDir(), `${name}.tmp`);
        await tmp.write(await openBytes(await src.bytes()));
        await tmp.move(out);
      }
      return out.uri;
    })();
    pending.set(uri, p);
    p.catch(() => pending.delete(uri));
  }
  return p;
}

let keepOnce = false;
/** Another app is about to show a decrypted copy: the next trip to the background keeps the cache. */
export function keepPlainWhileAway(): void {
  keepOnce = true;
}

/** Deletes every decrypted copy. Called when the app starts and when it goes to the background. */
export function purgePlain(reason: 'start' | 'background' = 'start'): void {
  if (reason === 'background' && keepOnce) {
    keepOnce = false;
    return;
  }
  keepOnce = false;
  pending.clear();
  // Views ask again only when the app is back in front (refreshVaultViews), not while it is away.
  epoch += 1;
  try {
    const dir = new Directory(Paths.cache, 'plain');
    if (dir.exists) dir.delete();
  } catch (e) {
    console.warn('Emptying the decrypted cache failed', e);
  }
}

// ---------- Migration ----------

function filesIn(dir: Directory): File[] {
  if (!dir.exists) return [];
  return dir.list().flatMap((x) => (x instanceof Directory ? filesIn(x) : x instanceof File ? [x] : []));
}

/** Documents and recordings that are still plain. */
export function plainFiles(): File[] {
  return ['documents', 'recordings']
    .flatMap((d) => filesIn(new Directory(Paths.document, d)))
    .filter((f) => !f.name.endsWith('.tmp') && !isSealedFile(f));
}

/** Encrypts what was stored before encryption existed. Idempotent: sealed files are skipped. */
export async function encryptExistingFiles(onProgress?: (done: number, total: number) => void): Promise<number> {
  const files = plainFiles();
  let done = 0;
  for (const f of files) {
    try {
      await sealInPlace(f);
    } catch (e) {
      console.warn('Encrypting a file failed', f.name, e);
    }
    done += 1;
    onProgress?.(done, files.length);
  }
  return files.length;
}
