import type { SQLiteDatabase } from 'expo-sqlite';
import { specialtyByKey, specialtyForSr } from '../appointments/parse';
import { listAppointments, listReferrals } from '../appointments/store';
import { listDocuments } from '../documents/store';
import { findTakenDate, isResult, resultValues } from '../reports/labs';
import { listTherapy } from '../therapy/store';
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
}

export async function listQuestions(db: SQLiteDatabase): Promise<Question[]> {
  const rows = await db.getAllAsync<Row>('SELECT * FROM questions WHERE deleted = 0');
  return rows.map(fromRow);
}

export async function addQuestion(
  db: SQLiteDatabase,
  text: string,
  opts: { topic: Topic; sourceType?: 'therapy' | 'document' | 'manual'; sourceId?: number; autoKey?: string },
): Promise<void> {
  await db.runAsync(
    `INSERT INTO questions (auto_key, text_sr, text_en, topic, source_type, source_id) VALUES (?, ?, ?, ?, ?, ?)`,
    opts.autoKey ?? null,
    text.trim(),
    text.trim(),
    opts.topic,
    opts.sourceType ?? 'manual',
    opts.sourceId ?? null,
  );
}

export async function answerQuestion(db: SQLiteDatabase, id: number, answer: string | null): Promise<void> {
  if (answer === null) {
    await db.runAsync('UPDATE questions SET answered = 0, answer = NULL, answered_at = NULL WHERE id = ?', id);
  } else {
    await db.runAsync(
      "UPDATE questions SET answered = 1, answer = ?, answered_at = datetime('now') WHERE id = ?",
      answer.trim(),
      id,
    );
  }
}

/** Hidden, not removed: a proposed question must not come back. */
export async function deleteQuestion(db: SQLiteDatabase, id: number): Promise<void> {
  await db.runAsync('UPDATE questions SET deleted = 1 WHERE id = ?', id);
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
