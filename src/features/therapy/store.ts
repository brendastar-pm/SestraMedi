import type { SQLiteDatabase } from 'expo-sqlite';
import { findDiagnosis, extractTherapy, type TherapyKind } from './extract';
import {
  DEFAULT_ANCHORS,
  endDate,
  isActive,
  parseDate,
  planItem,
  readInstructions,
  type Instructions,
  type Plan,
} from './schedule';

/**
 * Therapy items live in the encrypted database, each linked to the document it was read from.
 * The doctor, date, institution and diagnosis are copied from that document when the item is made.
 */

export interface TherapyItem {
  id: number;
  documentId: number | null;
  documentName: string | null;
  kind: TherapyKind;
  name: string;
  dose: string | null;
  instructions: string;
  sourceLine: string | null;
  /** dd.mm.yyyy, the document's date. */
  startDate: string | null;
  doctor: string | null;
  institution: string | null;
  diagnosis: string | null;
  needsReview: boolean;
  edited: boolean;
  stopped: boolean;
  shiftMinutes: number;
  weekday: number | null;
  /** Derived from the instructions. */
  parsed: Instructions;
  plan: Plan;
  active: boolean;
  /** dd.mm.yyyy, when a duration was written. */
  endDate: string | null;
}

interface Row {
  id: number;
  document_id: number | null;
  document_name: string | null;
  kind: string;
  name: string;
  dose: string | null;
  instructions: string;
  source_line: string | null;
  start_date: string | null;
  doctor: string | null;
  institution: string | null;
  diagnosis: string | null;
  needs_review: number;
  edited: number;
  stopped: number;
  shift_minutes: number;
  weekday: number | null;
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function ddmmyyyy(d: Date): string {
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
}

function fromRow(r: Row, today: Date): TherapyItem {
  const kind = r.kind as TherapyKind;
  const parsed = readInstructions(r.instructions);
  const start = parseDate(r.start_date);
  const end = endDate(start, parsed);
  return {
    id: r.id,
    documentId: r.document_id,
    documentName: r.document_name,
    kind,
    name: r.name,
    dose: r.dose,
    instructions: r.instructions,
    sourceLine: r.source_line,
    startDate: r.start_date,
    doctor: r.doctor,
    institution: r.institution,
    diagnosis: r.diagnosis,
    needsReview: !!r.needs_review,
    edited: !!r.edited,
    stopped: !!r.stopped,
    shiftMinutes: r.shift_minutes ?? 0,
    weekday: r.weekday,
    parsed,
    plan: planItem(kind, parsed, DEFAULT_ANCHORS, {
      shiftMinutes: r.shift_minutes ?? 0,
      ...(r.weekday !== null ? { weekday: r.weekday } : {}),
    }),
    active: isActive(start, parsed, today, !!r.stopped),
    endDate: end ? ddmmyyyy(end) : null,
  };
}

const SELECT = `SELECT t.*, d.name AS document_name FROM therapy_items t
  LEFT JOIN documents d ON d.id = t.document_id`;

export async function listTherapy(db: SQLiteDatabase, today = new Date()): Promise<TherapyItem[]> {
  const rows = await db.getAllAsync<Row>(`${SELECT} ORDER BY t.id`);
  return rows.map((r) => fromRow(r, today));
}

export async function getTherapyItem(db: SQLiteDatabase, id: number, today = new Date()): Promise<TherapyItem | null> {
  const row = await db.getFirstAsync<Row>(`${SELECT} WHERE t.id = ?`, id);
  return row ? fromRow(row, today) : null;
}

interface DocRow {
  id: number;
  extracted_text: string | null;
  kind: string;
  doctor: string | null;
  institution: string | null;
  issued_on: string | null;
  created_at: string;
}

/** Reads the therapy out of one document and stores it. Returns how many items were added. */
export async function addTherapyFromDocument(db: SQLiteDatabase, documentId: number): Promise<number> {
  const doc = await db.getFirstAsync<DocRow>(
    'SELECT id, extracted_text, kind, doctor, institution, issued_on, created_at FROM documents WHERE id = ?',
    documentId,
  );
  if (!doc) return 0;
  const text = doc.extracted_text ?? '';
  // Lab results list measured values, not therapy ("1 ml urina" is not a medicine).
  const items = doc.kind === 'lab_result' ? [] : extractTherapy(text);
  const diagnosis = findDiagnosis(text) ?? null;
  // Without a date on the document, the therapy starts when it was added.
  const start = doc.issued_on ?? ddmmyyyy(new Date(doc.created_at.replace(' ', 'T') + 'Z'));
  for (const i of items) {
    await db.runAsync(
      `INSERT INTO therapy_items (document_id, kind, name, dose, instructions, source_line, start_date,
         doctor, institution, diagnosis, needs_review)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      doc.id,
      i.kind,
      i.name,
      i.dose ?? null,
      i.instructions,
      i.sourceLine,
      start,
      doc.doctor,
      doc.institution,
      diagnosis,
      i.needsReview ? 1 : 0,
    );
  }
  await db.runAsync('UPDATE documents SET therapy_read = 1 WHERE id = ?', doc.id);
  return items.length;
}

/** Documents added before the therapy list existed are read once, the first time it opens. */
export async function readTherapyFromNewDocuments(db: SQLiteDatabase): Promise<void> {
  const rows = await db.getAllAsync<{ id: number }>('SELECT id FROM documents WHERE therapy_read = 0');
  for (const r of rows) await addTherapyFromDocument(db, r.id);
}

export interface TherapyEdit {
  name: string;
  dose: string | null;
  instructions: string;
}

/** The user's correction of what was read. It is no longer marked for checking. */
export async function updateTherapyItem(db: SQLiteDatabase, id: number, edit: TherapyEdit): Promise<void> {
  await db.runAsync(
    'UPDATE therapy_items SET name = ?, dose = ?, instructions = ?, needs_review = 0, edited = 1 WHERE id = ?',
    edit.name.trim(),
    edit.dose?.trim() || null,
    edit.instructions.trim(),
    id,
  );
}

/** Moves a flexible item (minutes from the suggested time) or picks the day of a weekly one. */
export async function setTherapyChoice(
  db: SQLiteDatabase,
  id: number,
  choice: { shiftMinutes: number; weekday: number | null },
): Promise<void> {
  await db.runAsync(
    'UPDATE therapy_items SET shift_minutes = ?, weekday = ? WHERE id = ?',
    choice.shiftMinutes,
    choice.weekday,
    id,
  );
}

/** Marks an item as finished (e.g. the doctor stopped it). It stays in the list, under "Završene". */
export async function setTherapyStopped(db: SQLiteDatabase, id: number, stopped: boolean): Promise<void> {
  await db.runAsync('UPDATE therapy_items SET stopped = ? WHERE id = ?', stopped ? 1 : 0, id);
}

export async function deleteTherapyForDocument(db: SQLiteDatabase, documentId: number): Promise<void> {
  await db.runAsync('DELETE FROM therapy_items WHERE document_id = ?', documentId);
}
