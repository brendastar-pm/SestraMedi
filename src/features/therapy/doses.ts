import type { SQLiteDatabase } from 'expo-sqlite';
import type { DoseLogEntry, DoseMark } from './adherence';

/** The doses written down for the days from `from` to `to` (YYYY-MM-DD), in the encrypted database. */
export async function listDoseLog(db: SQLiteDatabase, from: string, to: string = from): Promise<DoseLogEntry[]> {
  const rows = await db.getAllAsync<{
    therapy_id: number;
    date: string;
    planned: string;
    status: string;
    taken_at: string | null;
  }>('SELECT therapy_id, date, planned, status, taken_at FROM dose_log WHERE date BETWEEN ? AND ?', from, to);
  return rows.map((r) => ({
    therapyId: r.therapy_id,
    date: r.date,
    planned: r.planned,
    status: r.status as DoseMark,
    takenAt: r.taken_at,
  }));
}

/** "Popila sam" (with the time) or "Nisam popila", for today or an earlier day. */
export async function markDose(
  db: SQLiteDatabase,
  therapyId: number,
  date: string,
  planned: string,
  status: DoseMark,
  takenAt: string | null,
): Promise<void> {
  await db.runAsync(
    `INSERT INTO dose_log (therapy_id, date, planned, status, taken_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (therapy_id, date, planned) DO UPDATE SET status = excluded.status, taken_at = excluded.taken_at,
       noted_at = datetime('now')`,
    therapyId,
    date,
    planned,
    status,
    status === 'taken' ? takenAt : null,
  );
}

/** Takes a mark back. */
export async function unmarkDose(db: SQLiteDatabase, therapyId: number, date: string, planned: string): Promise<void> {
  await db.runAsync('DELETE FROM dose_log WHERE therapy_id = ? AND date = ? AND planned = ?', therapyId, date, planned);
}
