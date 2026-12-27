import type { SQLiteDatabase } from 'expo-sqlite';
import type { VisitMark } from '../therapy/adherence';
import { addTextDocument, listDocuments, setDocumentKind, type StoredDocument } from '../documents/store';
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
  /** Who issued it, as the user confirmed it or as printed. */
  issuedBy?: string;
  note?: string;
}

/** A referral's fields as the user confirmed them in the form. */
export interface ReferralFields {
  specialty?: string | null;
  doctor?: string | null;
  /** dd.mm.yyyy */
  issuedOn?: string | null;
  /** dd.mm.yyyy */
  validUntil?: string | null;
  institution?: string | null;
  note?: string | null;
}

interface FieldsRow {
  document_id: number;
  specialty: string | null;
  doctor: string | null;
  issued_on: string | null;
  institution: string | null;
  note: string | null;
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
  /** Counted from "kontrola za 3 meseca": the real date is not known yet. */
  approx: boolean;
  /** The report's words the appointment was read from. */
  quote: string | null;
  /** What the user wrote down after the day: was there, was not, or it was cancelled. */
  visitStatus: VisitMark | null;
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
  approx?: boolean;
  quote?: string | null;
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
  approx: number;
  quote: string | null;
  visit_status: string | null;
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
  const fieldRows = await db.getAllAsync<FieldsRow>('SELECT * FROM referral_fields');
  const confirmed = new Map(fieldRows.map((f) => [f.document_id, f]));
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
      const read = parseReferral(document.text);
      const f = confirmed.get(document.id);
      // What the user confirmed in the form wins over what was read.
      const info: ReferralInfo = {
        ...read,
        ...(f?.specialty ? { specialty: f.specialty } : {}),
        ...(f?.issued_on ? { issuedOn: f.issued_on } : {}),
        ...(f?.institution ? { institution: f.institution } : {}),
      };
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
        ...(f?.doctor || document.parsed.doctor ? { issuedBy: f?.doctor ?? document.parsed.doctor } : {}),
        ...(f?.note ? { note: f.note } : {}),
      };
    });
}

/** Saves what the user confirmed for a referral document (photographed, typed or told). */
export async function saveReferralFields(db: SQLiteDatabase, documentId: number, f: ReferralFields): Promise<void> {
  await setDocumentKind(db, documentId, 'referral');
  await db.runAsync(
    `INSERT INTO referral_fields (document_id, specialty, doctor, issued_on, institution, note) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(document_id) DO UPDATE SET specialty = excluded.specialty, doctor = excluded.doctor,
       issued_on = excluded.issued_on, institution = excluded.institution, note = excluded.note`,
    documentId,
    clean(f.specialty),
    clean(f.doctor),
    clean(f.issuedOn),
    clean(f.institution),
    clean(f.note),
  );
  await setReferralValidity(db, documentId, clean(f.validUntil));
}

/** The text kept for a referral that has no paper: what the user typed or said, as a document. */
export function referralText(f: ReferralFields, specialtyName: string | null): string {
  return [
    'UPUT',
    specialtyName ? `Uput za: ${specialtyName}` : null,
    f.doctor ? `Izdao: ${f.doctor}` : null,
    f.issuedOn ? `Datum izdavanja: ${f.issuedOn}` : null,
    f.validUntil ? `Važi do: ${f.validUntil}` : null,
    f.institution ? `Upućuje se: ${f.institution}` : null,
    f.note ? `Napomena: ${f.note}` : null,
  ]
    .filter(Boolean)
    .join('\n');
}

/** A referral typed or told by voice: kept as a text document, so it is listed like a paper one. */
export async function addReferral(
  db: SQLiteDatabase,
  f: ReferralFields,
  specialtyName: string | null,
  name: string,
): Promise<number> {
  const doc = await addTextDocument(db, name, referralText(f, specialtyName), 'referral');
  await saveReferralFields(db, doc.id, f);
  return doc.id;
}

export async function getReferralFields(db: SQLiteDatabase, documentId: number): Promise<ReferralFields | null> {
  const r = await db.getFirstAsync<FieldsRow>('SELECT * FROM referral_fields WHERE document_id = ?', documentId);
  return r
    ? { specialty: r.specialty, doctor: r.doctor, issuedOn: r.issued_on, institution: r.institution, note: r.note }
    : null;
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
    approx: r.approx === 1,
    quote: r.quote,
    visitStatus: (r.visit_status as VisitMark | null) ?? null,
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
  source: 'manual' | 'chat' | 'document' = 'manual',
  sourceId: number | null = null,
): Promise<number> {
  const res = await db.runAsync(
    `INSERT INTO appointments (date, time, specialty, doctor, institution, address, note, source_type, source_id, approx, quote)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    toIso(a.date),
    clean(a.time),
    clean(a.specialty),
    clean(a.doctor),
    clean(a.institution),
    clean(a.address),
    clean(a.note),
    source,
    sourceId,
    a.approx ? 1 : 0,
    clean(a.quote),
  );
  return res.lastInsertRowId;
}

export async function updateAppointment(db: SQLiteDatabase, id: number, a: AppointmentInput): Promise<void> {
  await db.runAsync(
    `UPDATE appointments SET date = ?, time = ?, specialty = ?, doctor = ?, institution = ?, address = ?, note = ?, approx = ?
     WHERE id = ?`,
    toIso(a.date),
    clean(a.time),
    clean(a.specialty),
    clean(a.doctor),
    clean(a.institution),
    clean(a.address),
    clean(a.note),
    a.approx ? 1 : 0,
    id,
  );
}

/** The appointment already written down from this document, if any (so it is offered once). */
export async function appointmentFromDocument(db: SQLiteDatabase, documentId: number): Promise<Appointment | null> {
  return (await listAppointments(db)).find((a) => a.sourceType === 'document' && a.sourceId === documentId) ?? null;
}

/** Soft delete: an appointment read from a referral is not added again. */
export async function deleteAppointment(db: SQLiteDatabase, id: number): Promise<void> {
  await db.runAsync('UPDATE appointments SET deleted = 1 WHERE id = ?', id);
}

/** Undo of deleteAppointment. */
export async function restoreAppointment(db: SQLiteDatabase, id: number): Promise<void> {
  await db.runAsync('UPDATE appointments SET deleted = 0 WHERE id = ?', id);
}

export { findAuthorSpecialty };

/** "Bila sam", "Nisam bila", "Otkazano", or null to take it back. */
export async function setVisitStatus(db: SQLiteDatabase, id: number, status: VisitMark | null): Promise<void> {
  await db.runAsync(
    "UPDATE appointments SET visit_status = ?, visit_status_at = CASE WHEN ? IS NULL THEN NULL ELSE datetime('now') END WHERE id = ?",
    status,
    status,
    id,
  );
}
