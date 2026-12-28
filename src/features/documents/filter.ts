import { isoOf, type DocKind } from './parse.ts';

/** The five kinds the user chooses from (Uput · Nalaz · Izveštaj · Recept · Ostalo). */
export type KindGroup = 'referral' | 'result' | 'report' | 'prescription' | 'other';

/** The five choices shown to the user, for the many kinds the reader tells apart. */
export function groupOf(kind: DocKind): KindGroup {
  if (kind === 'referral' || kind === 'prescription' || kind === 'other') return kind;
  if (kind === 'specialist_report' || kind === 'discharge') return 'report';
  return 'result';
}

/** Sve · Nalazi · Izveštaji · Uputi · Recepti · Ostalo: one filter for each choice. */
export type DocFilter = 'all' | 'results' | 'reports' | 'referrals' | 'prescriptions' | 'other';

export const DOC_FILTERS: DocFilter[] = ['all', 'results', 'reports', 'referrals', 'prescriptions', 'other'];

const FILTER_GROUP: Record<Exclude<DocFilter, 'all'>, KindGroup> = {
  results: 'result',
  reports: 'report',
  referrals: 'referral',
  prescriptions: 'prescription',
  other: 'other',
};

/** Which list a document kind belongs to on the "Dokumenti" screen. */
export function matchesFilter(kind: DocKind, filter: DocFilter): boolean {
  return filter === 'all' || groupOf(kind) === FILTER_GROUP[filter];
}

/** Case- and accent-insensitive search over the words shown in a row. */
export function matchesSearch(fields: (string | null | undefined)[], query: string): boolean {
  const fold = (s: string) =>
    s
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/đ/g, 'dj');
  const q = fold(query.trim());
  if (!q) return true;
  return fold(fields.filter(Boolean).join(' ')).includes(q);
}

/**
 * Newest first by the date the document was written (read from it, or set by the user); a
 * document without one goes by the day it was added. Same day: the one added later first.
 */
export function byDocumentDate<T extends { id: number; parsed: { date?: string }; createdAt: string }>(docs: T[]): T[] {
  const key = (d: T) => isoOf(d.parsed.date) ?? d.createdAt.slice(0, 10);
  return [...docs].sort((a, b) => (key(a) === key(b) ? b.id - a.id : key(a) < key(b) ? 1 : -1));
}
