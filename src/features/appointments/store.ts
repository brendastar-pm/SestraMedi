import type { SQLiteDatabase } from 'expo-sqlite';
import { listDocuments, type StoredDocument } from '../documents/store';
import {
  findAuthorSpecialty,
  parseReferral,
  referralStatus,
  suggestDoctor,
  type ReferralInfo,
  type ReferralStatus,
  type SuggestedDoctor,
} from './parse';

/** A referral document with what it says and what the other documents show. */
export interface Referral {
  document: StoredDocument;
  info: ReferralInfo;
  /** The user's correction of the validity, when there is one (dd.mm.yyyy). */
  validUntil?: string;
  validityAssumed: boolean;
  status: ReferralStatus;
  days?: number;
  doctor?: SuggestedDoctor;
}

export interface Appointment {
  id: number;
  /** YYYY-MM-DD */
  date: string;
  /** HH:MM */
  time: string | null;
  specialty: string | null;
  doctor: string | null;
  institution: string | null;
  address: string | null;
  note: string | null;
  sourceType: 'document' | 'manual' | 'chat';
  sourceId: number | null;
}

export interface AppointmentInput {
  /** dd.mm.yyyy */
  date: string;
  time?: string | null;
  specialty?: string | null;
  doctor?: string | null;
  institution?: string | null;
  address?: string | null;
  note?: string | null;
}

interface Row {
  id: number;
  date: string;
  time: string | null;
  specialty: string | null;
  doctor: string | null;
  institution: string | null;
  address: string | null;
  note: string | null;
  source_type: string;
  source_id: number | null;
}

/** dd.mm.yyyy → YYYY-MM-DD, so that dates sort as text. */
export function toIso(ddmmyyyy: string): string {
  const [d, m, y] = ddmmyyyy.split('.');
  return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
}

/** YYYY-MM-DD → dd.mm.yyyy */
export function fromIso(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
}

function docDate(d: StoredDocument): string | undefined {
  return d.parsed.date;
}

export async function listReferrals(db: SQLiteDatabase, today = new Date()): Promise<Referral[]> {
  const docs = await listDocuments(db);
  const edits = await db.getAllAsync<{ document_id: number; valid_until: string }>('SELECT * FROM referral_edits');
  const edited = new Map(edits.map((e) => [e.document_id, e.valid_until]));
  const facts = docs.map((d) => ({
    id: d.id,
    date: docDate(d),
    doctor: d.parsed.doctor,
    text: d.text,
    isReferral: d.parsed.kind === 'referral',
  }));
  return docs
    .filter((d) => d.parsed.kind === 'referral')
    .map((document) => {
      const info = parseReferral(document.text);
      const validUntil = edited.get(document.id) ?? info.validUntil;
      const { status, days } = referralStatus(validUntil, today);
      const doctor = suggestDoctor(info.specialty, info.issuedOn, facts);
      return {
        document,
        info,
        ...(validUntil ? { validUntil } : {}),
        validityAssumed: !edited.has(document.id) && info.validityAssumed,
        status,
        ...(days !== undefined ? { days } : {}),
        ...(doctor ? { doctor } : {}),
      };
    });
}

export async function setReferralValidity(db: SQLiteDatabase, documentId: number, validUntil: string | null) {
  if (!validUntil) await db.runAsync('DELETE FROM referral_edits WHERE document_id = ?', documentId);
  else
    await db.runAsync(
      'INSERT INTO referral_edits (document_id, valid_until) VALUES (?, ?) ON CONFLICT(document_id) DO UPDATE SET valid_until = excluded.valid_until',
      documentId,
      validUntil,
    );
}

/**
 * Appointments printed on referrals become appointment items, once each (by document).
 * A deleted one is not added again. The doctor is filled in only when the documents show one.
 */
export async function syncReferralAppointments(db: SQLiteDatabase): Promise<void> {
  for (const r of await listReferrals(db)) {
    const a = r.info.appointment;
    if (!a) continue;
    await db.runAsync(
      `INSERT OR IGNORE INTO appointments (auto_key, date, time, specialty, doctor, institution, address, source_type, source_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'document', ?)`,
      `doc:${r.document.id}:${a.date}`,
      toIso(a.date),
      a.time ?? null,
      r.info.specialty ?? null,
      // The doctor only when printed with the appointment: a suggestion stays on the referral.
      null,
      r.info.institution ?? null,
      r.info.address ?? null,
      r.document.id,
    );
  }
}

export async function listAppointments(db: SQLiteDatabase): Promise<Appointment[]> {
  const rows = await db.getAllAsync<Row>(
    'SELECT * FROM appointments WHERE deleted = 0 ORDER BY date, COALESCE(time, "99:99")',
  );
  return rows.map((r) => ({
    id: r.id,
    date: r.date,
    time: r.time,
    specialty: r.specialty,
    doctor: r.doctor,
    institution: r.institution,
    address: r.address,
    note: r.note,
    sourceType: r.source_type as Appointment['sourceType'],
    sourceId: r.source_id,
  }));
}

export async function getAppointment(db: SQLiteDatabase, id: number): Promise<Appointment | null> {
  return (await listAppointments(db)).find((a) => a.id === id) ?? null;
}

function clean(v: string | null | undefined): string | null {
  const s = (v ?? '').trim();
  return s ? s : null;
}

export async function addAppointment(
  db: SQLiteDatabase,
  a: AppointmentInput,
  source: 'manual' | 'chat' = 'manual',
): Promise<number> {
  const res = await db.runAsync(
    `INSERT INTO appointments (date, time, specialty, doctor, institution, address, note, source_type)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    toIso(a.date),
    clean(a.time),
    clean(a.specialty),
    clean(a.doctor),
    clean(a.institution),
    clean(a.address),
    clean(a.note),
    source,
  );
  return res.lastInsertRowId;
}

export async function updateAppointment(db: SQLiteDatabase, id: number, a: AppointmentInput): Promise<void> {
  await db.runAsync(
    `UPDATE appointments SET date = ?, time = ?, specialty = ?, doctor = ?, institution = ?, address = ?, note = ?
     WHERE id = ?`,
    toIso(a.date),
    clean(a.time),
    clean(a.specialty),
    clean(a.doctor),
    clean(a.institution),
    clean(a.address),
    clean(a.note),
    id,
  );
}

/** Soft delete: an appointment read from a referral is not added again. */
export async function deleteAppointment(db: SQLiteDatabase, id: number): Promise<void> {
  await db.runAsync('UPDATE appointments SET deleted = 1 WHERE id = ?', id);
}

export { findAuthorSpecialty };
