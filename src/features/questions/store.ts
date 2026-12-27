import type { SQLiteDatabase } from 'expo-sqlite';
import { findAuthorSpecialty, parseReferral, specialtyByKey, specialtyForSr } from '../appointments/parse';
import { deleteRecordingsWhere, keepRecording, removeRecording } from './recordings';
import { listAppointments, listReferrals } from '../appointments/store';
import { listDocuments } from '../documents/store';
import { findTakenDate, isResult, resultValues } from '../reports/labs';
import { listTherapy, syncPrescribing } from '../therapy/store';
import { proposeQuestions, type Topic } from './auto';

/** A question for the doctor, kept in the encrypted database. */
export interface Question {
  id: number;
  autoKey: string | null;
  sr: string;
  en: string;
  topic: Topic;
  subject: string | null;
  sourceType: 'therapy' | 'document' | 'manual';
  sourceId: number | null;
  answered: boolean;
  answer: string | null;
  answeredAt: string | null;
  /** "YYYY-MM-DD HH:MM:SS", UTC */
  createdAt: string;
  /** The specialist the question is for (specialty key), when known. */
  specialty: string | null;
  doctor: string | null;
  /** null: matched to appointments by specialty or doctor; 0: never by itself; > 0: that appointment. */
  appointmentId: number | null;
  /** A recorded answer, kept only in the app's private folder. */
  audioPath: string | null;
  audioSeconds: number | null;
  /** Text made on the phone from the recording ("automatic, check against the recording"). */
  transcript: string | null;
}

interface Row {
  id: number;
  auto_key: string | null;
  text_sr: string;
  text_en: string;
  topic: string;
  subject: string | null;
  source_type: string;
  source_id: number | null;
  answered: number;
  answer: string | null;
  answered_at: string | null;
  created_at: string;
  specialty: string | null;
  doctor: string | null;
  appointment_id: number | null;
  audio_path: string | null;
  audio_seconds: number | null;
  transcript: string | null;
}

function fromRow(r: Row): Question {
  return {
    id: r.id,
    autoKey: r.auto_key,
    sr: r.text_sr,
    en: r.text_en,
    topic: r.topic as Topic,
    subject: r.subject,
    sourceType: r.source_type as Question['sourceType'],
    sourceId: r.source_id,
    answered: !!r.answered,
    answer: r.answer,
    answeredAt: r.answered_at,
    createdAt: r.created_at,
    specialty: r.specialty,
    doctor: r.doctor,
    appointmentId: r.appointment_id,
    audioPath: r.audio_path,
    audioSeconds: r.audio_seconds,
    transcript: r.transcript,
  };
}

/**
 * Adds the questions the app proposes from the current therapy and results. Each is added once
 * (by its key); an answered or deleted one is not proposed again. Questions whose source is gone
 * (the item or document was deleted) are removed if still open.
 */
async function referralFacts(db: SQLiteDatabase) {
  const booked = new Set((await listAppointments(db)).map((a) => a.specialty).filter((s): s is string => !!s));
  return (await listReferrals(db))
    .filter((r) => r.validUntil && r.days !== undefined)
    .map((r) => ({
      documentId: r.document.id,
      forSr: specialtyForSr(r.info.specialty),
      forEn: specialtyByKey(r.info.specialty)?.en ?? '',
      validUntil: r.validUntil!,
      daysLeft: r.days!,
      hasAppointment: !!r.info.appointment || (!!r.info.specialty && booked.has(r.info.specialty)),
    }));
}

export async function syncProposedQuestions(db: SQLiteDatabase): Promise<void> {
  await syncPrescribing(db);
  const therapy = await listTherapy(db);
  const docs = await listDocuments(db);
  const proposed = proposeQuestions(
    therapy.map((t) => ({
      id: t.id,
      kind: t.kind,
      name: t.name,
      dose: t.dose,
      active: t.active,
      timesPerDay: t.parsed.timesPerDay,
      everyHours: t.parsed.everyHours,
      weekly: t.parsed.weekly,
      asNeeded: t.parsed.asNeeded,
      hasTiming: t.parsed.timing.length > 0 || t.parsed.clockTimes.length > 0,
      hasDuration: !!(t.parsed.durationDays || t.parsed.ongoing || t.parsed.untilCheckup),
    })),
    docs
      .filter((d) => isResult(d.parsed.kind) && d.text.trim())
      .map((d) => ({
        documentId: d.id,
        name: d.name,
        hasDate: !!findTakenDate(d.text),
        valuesWithoutUnit: resultValues(d.text)
          .filter((v) => !v.unit)
          .map((v) => v.label),
      })),
    await referralFacts(db),
  );
  for (const q of proposed) {
    await db.runAsync(
      `INSERT OR IGNORE INTO questions (auto_key, text_sr, text_en, topic, subject, source_type, source_id)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      q.autoKey,
      q.sr,
      q.en,
      q.topic,
      q.subject ?? null,
      q.source.type,
      q.source.id,
    );
  }
  await db.execAsync(
    `DELETE FROM questions WHERE answered = 0 AND (
       (source_type = 'therapy' AND source_id NOT IN (SELECT id FROM therapy_items)) OR
       (source_type = 'document' AND source_id NOT IN (SELECT id FROM documents)))`,
  );
  await fillSpecialists(db, therapy, docs);
}

/**
 * Which specialist a question is for: the doctor who prescribed the therapy item, or who wrote
 * the document, and that doctor's specialty; for a referral, the specialty it sends to.
 * Filled once; a question the user changed keeps the user's choice.
 */
async function fillSpecialists(
  db: SQLiteDatabase,
  therapy: Awaited<ReturnType<typeof listTherapy>>,
  docs: Awaited<ReturnType<typeof listDocuments>>,
): Promise<void> {
  const rows = await db.getAllAsync<{ id: number; source_type: string; source_id: number }>(
    `SELECT id, source_type, source_id FROM questions
     WHERE deleted = 0 AND specialty IS NULL AND doctor IS NULL AND source_id IS NOT NULL`,
  );
  const docById = new Map(docs.map((d) => [d.id, d]));
  const itemById = new Map(therapy.map((t) => [t.id, t]));
  for (const r of rows) {
    let specialty: string | undefined;
    let doctor: string | undefined;
    if (r.source_type === 'therapy') {
      const item = itemById.get(r.source_id);
      const doc = item?.documentId ? docById.get(item.documentId) : undefined;
      doctor = item?.doctor ?? undefined;
      specialty = doc ? findAuthorSpecialty(doc.text)?.key : undefined;
    } else if (r.source_type === 'document') {
      const doc = docById.get(r.source_id);
      if (doc?.parsed.kind === 'referral') specialty = parseReferral(doc.text).specialty;
      else if (doc) {
        doctor = doc.parsed.doctor;
        specialty = findAuthorSpecialty(doc.text)?.key;
      }
    }
    if (specialty || doctor)
      await db.runAsync(
        'UPDATE questions SET specialty = ?, doctor = ? WHERE id = ?',
        specialty ?? null,
        doctor ?? null,
        r.id,
      );
  }
}

/** Attach to an appointment (id), let it match by specialty (null), or keep it off all appointments (0). */
export async function attachQuestion(db: SQLiteDatabase, id: number, appointmentId: number | null): Promise<void> {
  await db.runAsync('UPDATE questions SET appointment_id = ? WHERE id = ?', appointmentId, id);
}

export async function setQuestionSpecialty(db: SQLiteDatabase, id: number, specialty: string | null): Promise<void> {
  await db.runAsync('UPDATE questions SET specialty = ? WHERE id = ?', specialty, id);
}

/** Notes written while the doctor answers; empty notes and no recording reopen the question. */
export async function saveNotes(db: SQLiteDatabase, id: number, notes: string): Promise<void> {
  const text = notes.trim();
  await db.runAsync(
    `UPDATE questions SET answer = ?,
       answered = CASE WHEN ? <> '' OR audio_path IS NOT NULL THEN 1 ELSE 0 END,
       answered_at = CASE WHEN ? <> '' OR audio_path IS NOT NULL THEN COALESCE(answered_at, datetime('now')) ELSE NULL END
     WHERE id = ?`,
    text || null,
    text,
    text,
    id,
  );
}

/** A recorded answer: the file is moved into the app's private folder; the question counts as answered. */
export async function saveRecording(db: SQLiteDatabase, id: number, uri: string, seconds: number): Promise<void> {
  const old = await db.getFirstAsync<{ audio_path: string | null }>(
    'SELECT audio_path FROM questions WHERE id = ?',
    id,
  );
  const path = await keepRecording(uri, id);
  await db.runAsync(
    `UPDATE questions SET audio_path = ?, audio_seconds = ?, answered = 1, transcript = NULL, transcript_at = NULL,
       answered_at = COALESCE(answered_at, datetime('now')) WHERE id = ?`,
    path,
    Math.round(seconds),
    id,
  );
  if (old?.audio_path) removeRecording(old.audio_path);
}

export async function deleteRecording(db: SQLiteDatabase, id: number): Promise<void> {
  const row = await db.getFirstAsync<{ audio_path: string | null }>(
    'SELECT audio_path FROM questions WHERE id = ?',
    id,
  );
  if (row?.audio_path) removeRecording(row.audio_path);
  await db.runAsync(
    `UPDATE questions SET audio_path = NULL, audio_seconds = NULL, transcript = NULL, transcript_at = NULL,
       answered = CASE WHEN COALESCE(answer, '') <> '' THEN 1 ELSE 0 END,
       answered_at = CASE WHEN COALESCE(answer, '') <> '' THEN answered_at ELSE NULL END
     WHERE id = ?`,
    id,
  );
}

/** The text of a recorded answer: made on the phone, or corrected by the user. */
export async function saveTranscript(db: SQLiteDatabase, id: number, text: string): Promise<void> {
  await db.runAsync(
    "UPDATE questions SET transcript = ?, transcript_at = datetime('now') WHERE id = ? AND audio_path IS NOT NULL",
    text.trim(),
    id,
  );
}

export async function listQuestions(db: SQLiteDatabase): Promise<Question[]> {
  const rows = await db.getAllAsync<Row>('SELECT * FROM questions WHERE deleted = 0');
  return rows.map(fromRow);
}

export async function addQuestion(
  db: SQLiteDatabase,
  text: string,
  opts: {
    topic: Topic;
    sourceType?: 'therapy' | 'document' | 'manual';
    sourceId?: number;
    autoKey?: string;
    specialty?: string | null;
    appointmentId?: number | null;
  },
): Promise<number> {
  const res = await db.runAsync(
    `INSERT INTO questions (auto_key, text_sr, text_en, topic, source_type, source_id, specialty, appointment_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    opts.autoKey ?? null,
    text.trim(),
    text.trim(),
    opts.topic,
    opts.sourceType ?? 'manual',
    opts.sourceId ?? null,
    opts.specialty ?? null,
    opts.appointmentId ?? null,
  );
  return res.lastInsertRowId;
}

export async function answerQuestion(db: SQLiteDatabase, id: number, answer: string | null): Promise<void> {
  if (answer === null) {
    // Reopen: notes and recording stay, the question is asked again.
    await db.runAsync('UPDATE questions SET answered = 0, answered_at = NULL WHERE id = ?', id);
  } else {
    await db.runAsync(
      "UPDATE questions SET answered = 1, answer = ?, answered_at = datetime('now') WHERE id = ?",
      answer.trim(),
      id,
    );
  }
}

/** Hidden, not removed: a proposed question must not come back. Its recording is deleted. */
export async function deleteQuestion(db: SQLiteDatabase, id: number): Promise<void> {
  await deleteRecordingsWhere(db, 'id = ?', id);
  await db.runAsync(
    'UPDATE questions SET deleted = 1, audio_path = NULL, audio_seconds = NULL, transcript = NULL WHERE id = ?',
    id,
  );
}

/** Undo of deleteQuestion (the recording, if any, is gone). */
export async function restoreQuestion(db: SQLiteDatabase, id: number): Promise<void> {
  await db.runAsync('UPDATE questions SET deleted = 0 WHERE id = ?', id);
}

/** The question written on a document page ("Pitanje za lekara"). */
export async function getDocumentNote(db: SQLiteDatabase, documentId: number): Promise<string> {
  const row = await db.getFirstAsync<{ text_sr: string }>(
    'SELECT text_sr FROM questions WHERE auto_key = ? AND deleted = 0',
    `doc-note:${documentId}`,
  );
  return row?.text_sr ?? '';
}

export async function setDocumentNote(db: SQLiteDatabase, documentId: number, text: string): Promise<void> {
  const key = `doc-note:${documentId}`;
  if (!text.trim()) {
    await db.runAsync('DELETE FROM questions WHERE auto_key = ?', key);
    return;
  }
  await db.runAsync(
    `INSERT INTO questions (auto_key, text_sr, text_en, topic, source_type, source_id)
     VALUES (?, ?, ?, 'documents', 'document', ?)
     ON CONFLICT(auto_key) DO UPDATE SET text_sr = excluded.text_sr, text_en = excluded.text_en, deleted = 0`,
    key,
    text.trim(),
    text.trim(),
    documentId,
  );
}
