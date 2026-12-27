/**
 * What Mila offers to add from a newly read document. Nothing is written until the user says so:
 * reading a photo can go wrong (1,25 mg read as 125 mg), so every item is shown to check first.
 */
import { findAuthorSpecialty } from '../appointments/parse.ts';
import { extractTherapy, fold, type TherapyDraft } from './extract.ts';
import { initialStatus, type PrescribedStatus } from './prescribing.ts';

export interface OfferItem extends TherapyDraft {
  key: string;
  /** 'pending': a specialist's recommendation, waiting for the GP; 'prescribed': on a prescription. */
  status: PrescribedStatus;
  /** Already on the list from this document: unticked, to avoid a duplicate. */
  listed: boolean;
}

export interface TherapyOffer {
  documentId: number;
  documentName: string;
  doctor: string | null;
  institution: string | null;
  /** The specialty key of the doctor who wrote it, when the text says. */
  authorSpecialty: string | null;
  items: OfferItem[];
}

export interface OfferDocument {
  id: number;
  name: string;
  kind: string;
  text: string;
  doctor: string | null;
  institution: string | null;
}

// "1,25 mg" and "1.25 mg", "Concor Cor" and "concor cor" are the same item.
const norm = (x: string) => fold(x).replace(/,/g, '.').replace(/\s+/g, ' ').trim();
const same = (a: { name: string; dose?: string | null }, b: { name: string; dose?: string | null }) =>
  norm(a.name) === norm(b.name) && norm(a.dose ?? '') === norm(b.dose ?? '');

export function buildOffer(doc: OfferDocument, listed: { name: string; dose: string | null }[] = []): TherapyOffer {
  // Lab results list measured values, not therapy ("1 ml urina" is not a medicine).
  const drafts = doc.kind === 'lab_result' ? [] : extractTherapy(doc.text);
  const author = findAuthorSpecialty(doc.text)?.key ?? null;
  return {
    documentId: doc.id,
    documentName: doc.name,
    doctor: doc.doctor,
    institution: doc.institution,
    authorSpecialty: author,
    items: drafts.map((d, i) => ({
      ...d,
      key: `${doc.id}-${i}`,
      status: initialStatus(d.kind, author, doc.kind),
      listed: listed.some((l) => same(l, d)),
    })),
  };
}

/** "1 stavku", "3 stavke", "5 stavki". */
export function itemsSr(n: number): string {
  const ten = n % 10;
  const hundred = n % 100;
  if (ten === 1 && hundred !== 11) return `${n} stavku`;
  if (ten >= 2 && ten <= 4 && (hundred < 12 || hundred > 14)) return `${n} stavke`;
  return `${n} stavki`;
}
