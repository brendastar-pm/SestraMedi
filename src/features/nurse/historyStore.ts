import type { SQLiteDatabase } from 'expo-sqlite';
import { savedHistory, type ChatMessage } from './history';

/** The conversation as it was when the app was last closed (oldest first). Empty: a new chat. */
export async function loadHistory<M extends ChatMessage>(db: SQLiteDatabase): Promise<M[]> {
  const rows = await db.getAllAsync<{ body: string }>("SELECT body FROM messages WHERE kind = 'json' ORDER BY id");
  const out: M[] = [];
  for (const r of rows) {
    try {
      out.push(JSON.parse(r.body) as M);
    } catch {
      // A row that cannot be read is left out.
    }
  }
  return out;
}

/** A text as an SQL string literal (single quotes doubled). */
function literal(s: string): string {
  return `'${s.replace(/'/g, "''")}'`;
}

let saving: Promise<void> = Promise.resolve();

/**
 * Writes the conversation over the one kept (only what is worth keeping, see history.ts).
 * One statement batch, so it is all or nothing and no other query runs in the middle of it;
 * saves wait for each other.
 */
export function saveHistory<M extends ChatMessage>(db: SQLiteDatabase, messages: M[]): Promise<void> {
  const kept = savedHistory(messages);
  const sql = [
    'BEGIN;',
    "DELETE FROM messages WHERE kind = 'json';",
    ...kept.map((m) => `INSERT INTO messages (author, kind, body) VALUES (${literal(m.author)}, 'json', ${literal(JSON.stringify(m))});`),
    'COMMIT;',
  ].join('\n');
  const next = saving.then(() =>
    db.execAsync(sql).catch(async (e) => {
      await db.execAsync('ROLLBACK;').catch(() => undefined);
      throw e;
    }),
  );
  saving = next.catch(() => undefined);
  return next;
}
