import type { DocKind } from './parse';

export type DocFilter = 'all' | 'reports' | 'referrals' | 'prescriptions';

/** Which list a document kind belongs to on the "Papiri" screen. */
export function matchesFilter(kind: DocKind, filter: DocFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'referrals') return kind === 'referral';
  if (filter === 'prescriptions') return kind === 'prescription';
  return kind !== 'referral' && kind !== 'prescription';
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
