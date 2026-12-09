import { Directory, File, Paths } from 'expo-file-system';
import type { SQLiteDatabase } from 'expo-sqlite';

/** Recorded answers live only in the app's private folder; never uploaded, never transcribed. */
function recordingsDir(): Directory {
  const dir = new Directory(Paths.document, 'recordings');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

/** Moves the recorder's temporary file into the private folder and returns its path. */
export function keepRecording(uri: string, questionId: number): string {
  const src = new File(uri);
  const ext = uri.match(/\.([a-z0-9]{2,4})$/i)?.[1] ?? 'm4a';
  const dest = new File(recordingsDir(), `q${questionId}-${Date.now()}.${ext}`);
  src.move(dest);
  return dest.uri;
}

export function removeRecording(path: string): void {
  try {
    const f = new File(path);
    if (f.exists) f.delete();
  } catch (e) {
    console.warn('Deleting a recording failed', e);
  }
}

export function deleteAllRecordings(): void {
  const dir = new Directory(Paths.document, 'recordings');
  if (dir.exists) dir.delete();
}

/** Removes the recordings of questions that are about to be deleted with their source. */
export async function deleteRecordingsWhere(db: SQLiteDatabase, where: string, ...args: number[]): Promise<void> {
  const rows = await db.getAllAsync<{ audio_path: string }>(
    `SELECT audio_path FROM questions WHERE audio_path IS NOT NULL AND (${where})`,
    ...args,
  );
  for (const r of rows) removeRecording(r.audio_path);
}
