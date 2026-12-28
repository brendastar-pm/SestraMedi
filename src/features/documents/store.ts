import { recognizeText } from '@infinitered/react-native-mlkit-text-recognition';
import * as Crypto from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import type { SQLiteDatabase } from 'expo-sqlite';
import PdfThumbnail from 'react-native-pdf-thumbnail';
import { deleteRecordingsWhere } from '../questions/recordings';
import { parseDocument, type DocKind, type ParsedDocument } from './parse';
import { byDocumentDate } from './filter';
import { writeSealed } from '../privacy/vault';

/**
 * Documents live only in the app's private storage (not backed up, not visible to other apps)
 * and their text is read on the device with ML Kit. Nothing here talks to the network.
 * The files are encrypted (privacy/vault.ts): only the cache holds a plain copy, and only while
 * a file is read or shown.
 */

export interface PickedFile {
  uri: string;
  name: string;
  mimeType?: string | null;
}

export interface StoredDocument {
  id: number;
  filePath: string;
  name: string;
  mimeType: string;
  /** Page images for a PDF, the file itself for an image. */
  previewPath: string | null;
  parsed: ParsedDocument;
  text: string;
  createdAt: string;
  /** Where parsed.date comes from: read from the text, set by the user, or not known. */
  dateFrom: 'read' | 'user' | 'none';
}

interface DocumentRow {
  id: number;
  file_path: string;
  kind: string;
  doctor: string | null;
  institution: string | null;
  issued_on: string | null;
  extracted_text: string | null;
  name: string | null;
  mime_type: string | null;
  preview_path: string | null;
  meta_json: string | null;
  kind_override: string | null;
  date_override: string | null;
  created_at: string;
}

const MAX_PDF_PAGES = 5;

function documentsDir(): Directory {
  const dir = new Directory(Paths.document, 'documents');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

function extensionOf(file: PickedFile): string {
  const fromName = file.name.match(/\.([a-z0-9]{2,5})$/i)?.[1];
  if (fromName) return fromName.toLowerCase();
  if (file.mimeType === 'application/pdf') return 'pdf';
  if (file.mimeType === 'image/png') return 'png';
  return 'jpg';
}

export function isPdf(mimeType: string | null | undefined, name: string): boolean {
  return mimeType === 'application/pdf' || /\.pdf$/i.test(name);
}

function isPlainText(mimeType: string | null | undefined, name: string): boolean {
  return mimeType === 'text/plain' || /\.txt$/i.test(name);
}

/** Text can be read on the device from pictures, PDFs and plain text; other files are only stored. */
export function isReadable(mimeType: string | null | undefined, name: string): boolean {
  return (
    isPdf(mimeType, name) ||
    isPlainText(mimeType, name) ||
    !!mimeType?.startsWith('image/') ||
    /\.(jpe?g|png|webp|heic|bmp)$/i.test(name)
  );
}

/**
 * Reads the text of an image, or of the first pages of a PDF, on the device. Works on the plain
 * copy in the cache; page images are left in `work` to be encrypted.
 */
async function readText(file: File, pdf: boolean, work: Directory): Promise<string> {
  if (!pdf) return (await recognizeText(file.uri)).text;
  const pages = await PdfThumbnail.generateAllPages(file.uri, { quality: 90 });
  const texts: string[] = [];
  for (const [i, page] of pages.entries()) {
    const kept = new File(work, `page-${i + 1}.jpg`);
    await new File(page.uri).move(kept);
    if (i < MAX_PDF_PAGES) texts.push((await recognizeText(kept.uri)).text);
  }
  return texts.join('\n\n');
}

function deleteQuietly(x: File | Directory): void {
  try {
    if (x.exists) x.delete();
  } catch (e) {
    console.warn('Deleting a temporary file failed', e);
  }
}

/** Copies a picked file into private storage, reads it and saves a row in `documents`. */
export async function addDocument(db: SQLiteDatabase, picked: PickedFile): Promise<StoredDocument> {
  const pdf = isPdf(picked.mimeType, picked.name);
  const id = Crypto.randomUUID();
  // Read in the cache, then keep only encrypted copies.
  const work = new Directory(Paths.cache, 'incoming', id);
  work.create({ intermediates: true });
  const name = `original.${extensionOf(picked)}`;
  const input = new File(work, name);
  const picker = new File(picked.uri);
  await picker.copy(input);
  if (picked.uri.startsWith(Paths.cache.uri)) deleteQuietly(picker);

  let text = '';
  const readable = isReadable(picked.mimeType, picked.name);
  const plain = isPlainText(picked.mimeType, picked.name);
  if (plain) {
    text = await input.text();
  } else if (readable) {
    try {
      text = await readText(input, pdf, work);
    } catch (e) {
      console.warn('OCR failed', e);
    }
  }
  const folder = new Directory(documentsDir(), id);
  folder.create();
  const stored = new File(folder, name);
  let preview: string | null = readable && !pdf && !plain ? stored.uri : null;
  try {
    for (const f of work.list()) {
      if (!(f instanceof File)) continue;
      const out = new File(folder, f.name);
      await writeSealed(out, await f.bytes());
      if (f.name === 'page-1.jpg') preview = out.uri;
    }
  } finally {
    deleteQuietly(work);
  }
  const parsed = parseDocument(text);
  const mimeType = picked.mimeType ?? (pdf ? 'application/pdf' : readable ? 'image/jpeg' : 'application/octet-stream');
  const res = await db.runAsync(
    `INSERT INTO documents (file_path, kind, doctor, institution, issued_on, extracted_text, name, mime_type, preview_path, meta_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    stored.uri,
    parsed.kind,
    parsed.doctor ?? null,
    parsed.institution ?? null,
    parsed.date ?? null,
    text,
    picked.name,
    mimeType,
    preview,
    JSON.stringify({}),
  );
  const doc = await getDocument(db, res.lastInsertRowId);
  if (!doc) throw new Error('Document was not saved');
  return doc;
}

function fromRow(r: DocumentRow): StoredDocument {
  const text = r.extracted_text ?? '';
  // Read again from the text, so documents added earlier also get what newer readers find.
  const read = parseDocument(text);
  // The kind the user chose ("Uput") wins over the one read from the text.
  const fresh = r.kind_override ? { ...read, kind: r.kind_override as DocKind } : read;
  const base = text.trim()
    ? fresh
    : {
        ...fresh,
        kind: (r.kind_override ?? r.kind) as ParsedDocument['kind'],
        ...(r.issued_on ? { date: r.issued_on } : {}),
        ...(r.doctor ? { doctor: r.doctor } : {}),
        ...(r.institution ? { institution: r.institution } : {}),
      };
  // The date the user set wins over the one read.
  const parsed = r.date_override ? { ...base, date: r.date_override } : base;
  return {
    id: r.id,
    filePath: r.file_path,
    name: r.name ?? r.file_path.split('/').pop() ?? '',
    mimeType: r.mime_type ?? '',
    previewPath: r.preview_path,
    text: r.extracted_text ?? '',
    createdAt: r.created_at,
    parsed,
    dateFrom: r.date_override ? 'user' : parsed.date ? 'read' : 'none',
  };
}

/** Newest first by the document's own date (see byDocumentDate). */
export async function listDocuments(db: SQLiteDatabase): Promise<StoredDocument[]> {
  const rows = await db.getAllAsync<DocumentRow>('SELECT * FROM documents ORDER BY id DESC');
  return byDocumentDate(rows.map(fromRow));
}

export async function getDocument(db: SQLiteDatabase, id: number): Promise<StoredDocument | null> {
  const row = await db.getFirstAsync<DocumentRow>('SELECT * FROM documents WHERE id = ?', id);
  return row ? fromRow(row) : null;
}

/** The user's choice of what a document is: "Uput", "Nalaz", … (null: as read from the text). */
/** The date the document was written, dd.mm.yyyy; null goes back to the date read from it. */
export async function setDocumentDate(db: SQLiteDatabase, id: number, date: string | null): Promise<void> {
  await db.runAsync('UPDATE documents SET date_override = ? WHERE id = ?', date, id);
}

export async function setDocumentKind(db: SQLiteDatabase, id: number, kind: DocKind | null): Promise<void> {
  await db.runAsync('UPDATE documents SET kind_override = ? WHERE id = ?', kind, id);
}

/** A document that is only text (a referral typed or told by voice), kept like any other. */
export async function addTextDocument(db: SQLiteDatabase, name: string, text: string, kind: DocKind): Promise<StoredDocument> {
  const tmp = new File(Paths.cache, `${Crypto.randomUUID()}.txt`);
  tmp.create();
  await tmp.write(text);
  try {
    const doc = await addDocument(db, { uri: tmp.uri, name, mimeType: 'text/plain' });
    await setDocumentKind(db, doc.id, kind);
    return (await getDocument(db, doc.id)) ?? doc;
  } finally {
    if (tmp.exists) tmp.delete();
  }
}

/** Pictures to show in the viewer: the PDF's page images, or the picture itself. */
export function documentPages(doc: StoredDocument): string[] {
  if (isPdf(doc.mimeType, doc.name)) {
    const folder = new File(doc.filePath).parentDirectory;
    if (!folder.exists) return [];
    return folder
      .list()
      .filter((f): f is File => f instanceof File && /page-\d+\.jpg$/.test(f.uri))
      .sort((a, b) => pageNumber(a.uri) - pageNumber(b.uri))
      .map((f) => f.uri);
  }
  return isReadable(doc.mimeType, doc.name) && doc.previewPath ? [doc.filePath] : [];
}

function pageNumber(uri: string): number {
  return Number(uri.match(/page-(\d+)\.jpg$/)?.[1] ?? 0);
}

export async function deleteDocument(db: SQLiteDatabase, doc: StoredDocument): Promise<void> {
  const folder = new File(doc.filePath).parentDirectory;
  if (folder.exists) folder.delete();
  await deleteRecordingsWhere(db, "source_type = 'document' AND source_id = ?", doc.id);
  await deleteRecordingsWhere(
    db,
    "source_type = 'therapy' AND source_id IN (SELECT id FROM therapy_items WHERE document_id = ?)",
    doc.id,
  );
  // Its therapy items go too: they would have no origin left.
  await db.runAsync('DELETE FROM dose_log WHERE therapy_id IN (SELECT id FROM therapy_items WHERE document_id = ?)', doc.id);
  await db.runAsync('DELETE FROM therapy_items WHERE document_id = ?', doc.id);
  await db.runAsync("DELETE FROM questions WHERE source_type = 'document' AND source_id = ?", doc.id);
  await db.runAsync("DELETE FROM appointments WHERE source_type = 'document' AND source_id = ?", doc.id);
  await db.runAsync('DELETE FROM referral_edits WHERE document_id = ?', doc.id);
  await db.runAsync('DELETE FROM referral_fields WHERE document_id = ?', doc.id);
  await db.runAsync('DELETE FROM documents WHERE id = ?', doc.id);
}

/** GDPR art. 17: removes every stored document file. */
export function deleteAllDocumentFiles(): void {
  const dir = new Directory(Paths.document, 'documents');
  if (dir.exists) dir.delete();
}
