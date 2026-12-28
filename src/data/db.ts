import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import type { SQLiteDatabase } from 'expo-sqlite';
import { deleteAllDocumentFiles } from '../features/documents/store';
import { deleteAllRecordings } from '../features/questions/recordings';
import { deleteFileKey, purgePlain } from '../features/privacy/vault';

export const DB_NAME = 'sestramedi.db';
const KEY_NAME = 'sestramedi.db.key';

/** Random 256-bit key, created on first launch and kept in Keychain / Keystore only. */
async function getOrCreateKey(): Promise<string> {
  const existing = await SecureStore.getItemAsync(KEY_NAME);
  if (existing) return existing;
  const bytes = Crypto.getRandomBytes(32);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  await SecureStore.setItemAsync(KEY_NAME, hex, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
  return hex;
}

const MIGRATIONS: string[] = [
  `CREATE TABLE IF NOT EXISTS messages (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     author TEXT NOT NULL CHECK (author IN ('nurse','user')),
     kind TEXT NOT NULL DEFAULT 'text',
     body TEXT NOT NULL,
     created_at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE TABLE IF NOT EXISTS consents (
     purpose TEXT PRIMARY KEY,
     granted INTEGER NOT NULL,
     updated_at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE TABLE IF NOT EXISTS documents (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     file_path TEXT NOT NULL,
     kind TEXT NOT NULL,
     doctor TEXT,
     institution TEXT,
     issued_on TEXT,
     extracted_text TEXT,
     created_at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE TABLE IF NOT EXISTS disclosure_log (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     recipient TEXT NOT NULL,
     purpose TEXT NOT NULL,
     summary TEXT NOT NULL,
     created_at TEXT NOT NULL DEFAULT (datetime('now'))
   );`,
  `CREATE TABLE IF NOT EXISTS settings (
     key TEXT PRIMARY KEY,
     value TEXT NOT NULL
   );`,
  `ALTER TABLE documents ADD COLUMN name TEXT;
   ALTER TABLE documents ADD COLUMN mime_type TEXT;
   ALTER TABLE documents ADD COLUMN preview_path TEXT;
   ALTER TABLE documents ADD COLUMN meta_json TEXT;`,
  `CREATE TABLE IF NOT EXISTS therapy_items (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     document_id INTEGER REFERENCES documents(id) ON DELETE CASCADE,
     kind TEXT NOT NULL,
     name TEXT NOT NULL,
     dose TEXT,
     instructions TEXT NOT NULL DEFAULT '',
     source_line TEXT,
     start_date TEXT,
     doctor TEXT,
     institution TEXT,
     diagnosis TEXT,
     needs_review INTEGER NOT NULL DEFAULT 0,
     edited INTEGER NOT NULL DEFAULT 0,
     stopped INTEGER NOT NULL DEFAULT 0,
     shift_minutes INTEGER NOT NULL DEFAULT 0,
     weekday INTEGER,
     created_at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   ALTER TABLE documents ADD COLUMN therapy_read INTEGER NOT NULL DEFAULT 0;`,
  // Re-read therapy with the improved reader (lab results skipped). Only test data existed then.
  `DELETE FROM therapy_items WHERE edited = 0;
   UPDATE documents SET therapy_read = 0;`,
  `CREATE TABLE IF NOT EXISTS questions (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     auto_key TEXT UNIQUE,
     text_sr TEXT NOT NULL,
     text_en TEXT NOT NULL,
     topic TEXT NOT NULL DEFAULT 'other',
     subject TEXT,
     source_type TEXT NOT NULL DEFAULT 'manual',
     source_id INTEGER,
     answered INTEGER NOT NULL DEFAULT 0,
     answer TEXT,
     answered_at TEXT,
     deleted INTEGER NOT NULL DEFAULT 0,
     created_at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   INSERT OR IGNORE INTO questions (auto_key, text_sr, text_en, topic, source_type, source_id)
     SELECT 'doc-note:' || id, json_extract(meta_json, '$.question'), json_extract(meta_json, '$.question'),
            'documents', 'document', id
     FROM documents WHERE json_extract(meta_json, '$.question') <> '';`,
  // Appointments (from a referral, typed on the page, or confirmed in the chat) and the
  // validity of a referral when the user corrects it.
  `CREATE TABLE IF NOT EXISTS appointments (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     auto_key TEXT UNIQUE,
     date TEXT NOT NULL,
     time TEXT,
     specialty TEXT,
     doctor TEXT,
     institution TEXT,
     address TEXT,
     note TEXT,
     source_type TEXT NOT NULL DEFAULT 'manual',
     source_id INTEGER,
     deleted INTEGER NOT NULL DEFAULT 0,
     created_at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE TABLE IF NOT EXISTS referral_edits (
     document_id INTEGER PRIMARY KEY,
     valid_until TEXT NOT NULL
   );`,
  // Questions for a visit: the specialist they are for, the appointment they are attached to
  // (0 = not shown on any appointment by itself) and a recorded answer.
  `ALTER TABLE questions ADD COLUMN specialty TEXT;
   ALTER TABLE questions ADD COLUMN doctor TEXT;
   ALTER TABLE questions ADD COLUMN appointment_id INTEGER;
   ALTER TABLE questions ADD COLUMN audio_path TEXT;
   ALTER TABLE questions ADD COLUMN audio_seconds INTEGER;`,
  // 9: text made on the phone from the recorded answer (editable), and when.
  `ALTER TABLE questions ADD COLUMN transcript TEXT;
   ALTER TABLE questions ADD COLUMN transcript_at TEXT;`,
  // 10: the kind the user chose for a document ("Uput"), a referral's fields as the user confirmed
  // them, and appointments read from a report ("kontrola za 3 meseca" is only approximate).
  `ALTER TABLE documents ADD COLUMN kind_override TEXT;
   CREATE TABLE IF NOT EXISTS referral_fields (
     document_id INTEGER PRIMARY KEY,
     specialty TEXT,
     doctor TEXT,
     issued_on TEXT,
     institution TEXT,
     note TEXT
   );
   ALTER TABLE appointments ADD COLUMN approx INTEGER NOT NULL DEFAULT 0;
   ALTER TABLE appointments ADD COLUMN quote TEXT;`,
  // 11: a specialist's medicine waits for the general practitioner to prescribe it.
  `ALTER TABLE therapy_items ADD COLUMN prescribed_status TEXT;
   ALTER TABLE therapy_items ADD COLUMN prescribed_on TEXT;
   ALTER TABLE therapy_items ADD COLUMN prescribing_checked INTEGER NOT NULL DEFAULT 0;
   ALTER TABLE therapy_items ADD COLUMN recommended_by TEXT;`,
  // 12: doses the user marked taken or not, and whether a visit happened.
  `CREATE TABLE IF NOT EXISTS dose_log (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     therapy_id INTEGER NOT NULL,
     date TEXT NOT NULL,
     planned TEXT NOT NULL DEFAULT '',
     status TEXT NOT NULL CHECK (status IN ('taken','skipped')),
     taken_at TEXT,
     noted_at TEXT NOT NULL DEFAULT (datetime('now')),
     UNIQUE (therapy_id, date, planned)
   );
   ALTER TABLE appointments ADD COLUMN visit_status TEXT;
   ALTER TABLE appointments ADD COLUMN visit_status_at TEXT;`,
  // 13: the phone's calendar (opt-in): which appointments go there, and the event made for each.
  `ALTER TABLE appointments ADD COLUMN calendar_wanted INTEGER NOT NULL DEFAULT 0;
   ALTER TABLE appointments ADD COLUMN calendar_event_id TEXT;
   ALTER TABLE appointments ADD COLUMN calendar_key TEXT;`,
  // 14: what Mila did on request (with undo), and why a medicine left the list.
  `CREATE TABLE IF NOT EXISTS action_log (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     action TEXT NOT NULL,
     params_json TEXT NOT NULL,
     summary TEXT NOT NULL,
     status TEXT NOT NULL CHECK (status IN ('done','undone','pending','cancelled','failed')),
     created_at TEXT NOT NULL DEFAULT (datetime('now')),
     undone_at TEXT
   );
   ALTER TABLE therapy_items ADD COLUMN stopped_on TEXT;
   ALTER TABLE therapy_items ADD COLUMN stop_reason TEXT;
   ALTER TABLE therapy_items ADD COLUMN removed INTEGER NOT NULL DEFAULT 0;`,
  // 15: the document's date as the user set it (when it could not be read, or was read wrong).
  `ALTER TABLE documents ADD COLUMN date_override TEXT;`,
];

export async function getSetting(db: SQLiteDatabase, key: string): Promise<string | null> {
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', key);
  return row?.value ?? null;
}

export async function setSetting(db: SQLiteDatabase, key: string, value: string): Promise<void> {
  await db.runAsync(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    key,
    value,
  );
}

/** Pass as SQLiteProvider onInit: unlocks the encrypted database and runs migrations. */
export async function initDatabase(db: SQLiteDatabase): Promise<void> {
  const key = await getOrCreateKey();
  await db.execAsync(`PRAGMA key = "x'${key}'"`);
  if (!__DEV__) {
    const cipher = await db.getFirstAsync<{ cipher_version: string }>('PRAGMA cipher_version');
    if (!cipher) throw new Error('SQLCipher is not available: refusing to store health data unencrypted.');
  }
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  let version = row?.user_version ?? 0;
  while (version < MIGRATIONS.length) {
    await db.execAsync(MIGRATIONS[version]);
    version += 1;
    await db.execAsync(`PRAGMA user_version = ${version}`);
  }
}

/** GDPR art. 17: erase everything this app stores on the device. */
export async function deleteAllData(db: SQLiteDatabase): Promise<void> {
  await db.execAsync(
    'DELETE FROM messages; DELETE FROM consents; DELETE FROM questions; DELETE FROM appointments; DELETE FROM referral_edits; DELETE FROM referral_fields; DELETE FROM therapy_items; DELETE FROM dose_log; DELETE FROM action_log; DELETE FROM documents; DELETE FROM disclosure_log; DELETE FROM settings;',
  );
  deleteAllDocumentFiles();
  deleteAllRecordings();
  purgePlain();
  // Without the key no copy of a file could ever be read again; a new one is made when needed.
  await deleteFileKey();
  // TODO(phase 4): also delete cloud backup copies.
}
