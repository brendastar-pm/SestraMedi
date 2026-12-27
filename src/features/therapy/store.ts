import type { SQLiteDatabase } from 'expo-sqlite';
import { findDiagnosis, type TherapyDraft, type TherapyKind } from './extract';
import { buildOffer, type TherapyOffer } from './offer';
import { findAuthorSpecialty, specialtyByKey } from '../appointments/parse';
import { genitive, gpQuestion, initialStatus, type PrescribedStatus } from './prescribing';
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
  /** YYYY-MM-DD: when the doctor stopped it, if the user said so. */
  stoppedOn: string | null;
  shiftMinutes: number;
  weekday: number | null;
  /** Derived from the instructions. */
  parsed: Instructions;
  plan: Plan;
  active: boolean;
  /** dd.mm.yyyy, when a duration was written. */
  endDate: string | null;
  /** A specialist's medicine: waiting for the general practitioner, or prescribed by them. */
  prescribedStatus: PrescribedStatus;
  /** dd.mm.yyyy, when the user marked it prescribed. */
  prescribedOn: string | null;
  /** The specialty of the doctor who recommended it (specialty key), when read. */
  recommendedBy: string | null;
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
  stopped_on: string | null;
  shift_minutes: number;
  weekday: number | null;
  prescribed_status: string | null;
  prescribed_on: string | null;
  recommended_by: string | null;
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
    stoppedOn: r.stopped_on,
    shiftMinutes: r.shift_minutes ?? 0,
    weekday: r.weekday,
    parsed,
    plan: planItem(kind, parsed, DEFAULT_ANCHORS, {
      shiftMinutes: r.shift_minutes ?? 0,
      ...(r.weekday !== null ? { weekday: r.weekday } : {}),
    }),
    active: isActive(start, parsed, today, !!r.stopped),
    endDate: end ? ddmmyyyy(end) : null,
    prescribedStatus: (r.prescribed_status as PrescribedStatus) ?? null,
    prescribedOn: r.prescribed_on,
    recommendedBy: r.recommended_by,
  };
}

const SELECT = `SELECT t.*, d.name AS document_name FROM therapy_items t
  LEFT JOIN documents d ON d.id = t.document_id`;

export async function listTherapy(db: SQLiteDatabase, today = new Date()): Promise<TherapyItem[]> {
  const rows = await db.getAllAsync<Row>(`${SELECT} WHERE t.removed = 0 ORDER BY t.id`);
  return rows.map((r) => fromRow(r, today));
}

export async function getTherapyItem(db: SQLiteDatabase, id: number, today = new Date()): Promise<TherapyItem | null> {
  const row = await db.getFirstAsync<Row>(`${SELECT} WHERE t.id = ?`, id);
  return row ? fromRow(row, today) : null;
}

interface DocRow {
  id: number;
  name: string;
  extracted_text: string | null;
  kind: string;
  doctor: string | null;
  institution: string | null;
  issued_on: string | null;
  created_at: string;
}

// documents.therapy_read: 0 not read yet, 2 offered and waiting for the user's yes, 1 decided.

/** What can be added from one document, nothing written. Null when the document is gone. */
export async function therapyOffer(db: SQLiteDatabase, documentId: number): Promise<TherapyOffer | null> {
  const doc = await db.getFirstAsync<DocRow>(
    `SELECT id, name, extracted_text, COALESCE(kind_override, kind) AS kind, doctor, institution, issued_on, created_at
     FROM documents WHERE id = ?`,
    documentId,
  );
  if (!doc) return null;
  const listed = await db.getAllAsync<{ name: string; dose: string | null }>(
    'SELECT name, dose FROM therapy_items WHERE document_id = ? AND removed = 0',
    documentId,
  );
  return buildOffer({ ...doc, text: doc.extracted_text ?? '' }, listed);
}

/** A newly saved document: its therapy waits for the user's yes. Returns the offer, or null if none. */
export async function offerTherapy(db: SQLiteDatabase, documentId: number): Promise<TherapyOffer | null> {
  const offer = await therapyOffer(db, documentId);
  const any = !!offer?.items.some((i) => !i.listed);
  await db.runAsync('UPDATE documents SET therapy_read = ? WHERE id = ?', any ? 2 : 1, documentId);
  return any ? offer : null;
}

/** Documents whose therapy still waits for the user's yes ("Ne sada" keeps them here). */
export async function waitingOffers(db: SQLiteDatabase): Promise<TherapyOffer[]> {
  const rows = await db.getAllAsync<{ id: number }>('SELECT id FROM documents WHERE therapy_read = 2 ORDER BY id');
  const offers: TherapyOffer[] = [];
  for (const r of rows) {
    const o = await therapyOffer(db, r.id);
    if (o?.items.some((i) => !i.listed)) offers.push(o);
    else await db.runAsync('UPDATE documents SET therapy_read = 1 WHERE id = ?', r.id);
  }
  return offers;
}

/** Documents added before offers existed are offered too, never added unasked. */
export async function readTherapyFromNewDocuments(db: SQLiteDatabase): Promise<void> {
  const rows = await db.getAllAsync<{ id: number }>('SELECT id FROM documents WHERE therapy_read = 0');
  for (const r of rows) await offerTherapy(db, r.id);
}

/** The user's yes: the ticked items, as corrected, go to "Lekovi". Returns the new ids, for undo. */
export async function addTherapyItems(
  db: SQLiteDatabase,
  documentId: number,
  items: (TherapyDraft & { edited?: boolean })[],
): Promise<number[]> {
  const doc = await db.getFirstAsync<DocRow>(
    'SELECT id, name, extracted_text, kind, doctor, institution, issued_on, created_at FROM documents WHERE id = ?',
    documentId,
  );
  if (!doc) return [];
  const diagnosis = findDiagnosis(doc.extracted_text ?? '') ?? null;
  // Without a date on the document, the therapy starts when it was added.
  const start = doc.issued_on ?? ddmmyyyy(new Date(doc.created_at.replace(' ', 'T') + 'Z'));
  const ids: number[] = [];
  for (const i of items) {
    const r = await db.runAsync(
      `INSERT INTO therapy_items (document_id, kind, name, dose, instructions, source_line, start_date,
         doctor, institution, diagnosis, needs_review, edited)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      doc.id,
      i.kind,
      i.name.trim(),
      i.dose?.trim() || null,
      i.instructions.trim(),
      i.sourceLine,
      start,
      doc.doctor,
      doc.institution,
      diagnosis,
      i.needsReview && !i.edited ? 1 : 0,
      i.edited ? 1 : 0,
    );
    ids.push(r.lastInsertRowId);
  }
  await db.runAsync('UPDATE documents SET therapy_read = 1 WHERE id = ?', doc.id);
  await syncPrescribing(db);
  return ids;
}

/** Undo of the yes: the items and what came with them are gone, and the offer waits again. */
export async function removeTherapyImport(db: SQLiteDatabase, documentId: number, ids: number[]): Promise<void> {
  for (const id of ids) {
    await db.runAsync("DELETE FROM questions WHERE auto_key = 'gp-rx:' || ?", id);
    await db.runAsync('DELETE FROM dose_log WHERE therapy_id = ?', id);
    await db.runAsync('DELETE FROM therapy_items WHERE id = ?', id);
  }
  await db.runAsync('UPDATE documents SET therapy_read = 2 WHERE id = ?', documentId);
}

/** "Ne sada": nothing written; the document stays offered on "Lekovi". */
export async function offerAgain(db: SQLiteDatabase, documentId: number): Promise<void> {
  await db.runAsync('UPDATE documents SET therapy_read = 2 WHERE id = ?', documentId);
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

/**
 * Marks an item as finished (e.g. the doctor stopped it, from `on`, YYYY-MM-DD). It stays in the
 * list, under the earlier therapy. `false` puts it back.
 */
export async function setTherapyStopped(db: SQLiteDatabase, id: number, stopped: boolean, on?: string): Promise<void> {
  await db.runAsync(
    'UPDATE therapy_items SET stopped = ?, stopped_on = ?, stop_reason = ? WHERE id = ?',
    stopped ? 1 : 0,
    stopped ? (on ?? null) : null,
    stopped ? 'doctor' : null,
    id,
  );
}

export type RemoveReason = 'wrong' | 'duplicate' | 'other';

/** Taken off the list (written wrongly, a duplicate…). Kept hidden, so it can be put back. */
export async function removeTherapyItem(db: SQLiteDatabase, id: number, reason: RemoveReason): Promise<void> {
  await db.runAsync('UPDATE therapy_items SET removed = 1, stop_reason = ? WHERE id = ?', reason, id);
}

export async function restoreTherapyItem(db: SQLiteDatabase, id: number): Promise<void> {
  await db.runAsync('UPDATE therapy_items SET removed = 0, stop_reason = NULL WHERE id = ?', id);
}

export async function deleteTherapyForDocument(db: SQLiteDatabase, documentId: number): Promise<void> {
  await db.runAsync('DELETE FROM dose_log WHERE therapy_id IN (SELECT id FROM therapy_items WHERE document_id = ?)', documentId);
  await db.runAsync('DELETE FROM therapy_items WHERE document_id = ?', documentId);
}

/**
 * Marks each medicine a specialist recommended as waiting for the general practitioner, once,
 * and puts a question for the GP on the list for each one still waiting.
 */
export async function syncPrescribing(db: SQLiteDatabase): Promise<void> {
  const rows = await db.getAllAsync<{ id: number; kind: string; text: string | null; doc_kind: string | null }>(
    `SELECT t.id, t.kind, d.extracted_text AS text, COALESCE(d.kind_override, d.kind) AS doc_kind
     FROM therapy_items t LEFT JOIN documents d ON d.id = t.document_id
     WHERE t.prescribing_checked = 0`,
  );
  for (const r of rows) {
    const author = findAuthorSpecialty(r.text ?? '')?.key ?? null;
    const status = initialStatus(r.kind as TherapyKind, author, r.doc_kind ?? '');
    await db.runAsync(
      'UPDATE therapy_items SET prescribed_status = ?, recommended_by = ?, prescribing_checked = 1 WHERE id = ?',
      status,
      author,
      r.id,
    );
  }
  // One question for the GP per waiting medicine; answered once it is prescribed.
  const pending = await db.getAllAsync<{ id: number; name: string; dose: string | null; text: string | null }>(
    `SELECT t.id, t.name, t.dose, d.extracted_text AS text FROM therapy_items t
     LEFT JOIN documents d ON d.id = t.document_id
     WHERE t.prescribed_status = 'pending' AND t.stopped = 0
       AND NOT EXISTS (SELECT 1 FROM questions q WHERE q.auto_key = 'gp-rx:' || t.id)`,
  );
  for (const p of pending) {
    const spec = specialtyByKey(findAuthorSpecialty(p.text ?? '')?.key);
    const sr = gpQuestion({ name: p.name, dose: p.dose, specialty: spec?.key ?? null }, spec ? genitive(spec.sr) : null, 'sr');
    const en = gpQuestion({ name: p.name, dose: p.dose, specialty: spec?.key ?? null }, spec?.en ?? null, 'en');
    await db.runAsync(
      `INSERT INTO questions (auto_key, text_sr, text_en, topic, source_type, source_id, specialty)
       VALUES (?, ?, ?, 'therapy', 'therapy', ?, 'gp')`,
      `gp-rx:${p.id}`,
      sr,
      en,
      p.id,
    );
  }
}

/** The user says the GP prescribed it (date: dd.mm.yyyy), or takes that back (null). */
export async function setPrescribed(db: SQLiteDatabase, id: number, date: string | null): Promise<void> {
  await db.runAsync(
    'UPDATE therapy_items SET prescribed_status = ?, prescribed_on = ? WHERE id = ?',
    date ? 'prescribed' : 'pending',
    date,
    id,
  );
  await db.runAsync(
    `UPDATE questions SET answered = ?, answered_at = CASE WHEN ? THEN datetime('now') ELSE NULL END
     WHERE auto_key = ?`,
    date ? 1 : 0,
    date ? 1 : 0,
    `gp-rx:${id}`,
  );
}
