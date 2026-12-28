import { Chips } from './Chips';
import type { DocKind } from '../features/documents/parse';
import { useI18n } from '../i18n/I18nProvider';
import { groupOf, type KindGroup } from '../features/documents/filter';

export { groupOf, type KindGroup } from '../features/documents/filter';

const GROUP_KIND: Record<KindGroup, DocKind> = {
  referral: 'referral',
  result: 'lab_result',
  report: 'specialist_report',
  prescription: 'prescription',
  other: 'other',
};

/** "Uput · Nalaz · Izveštaj · Recept · Ostalo": the user says what a document is. */
export function KindPicker({ kind, onPick }: { kind: DocKind; onPick: (kind: DocKind) => void }) {
  const { t } = useI18n();
  const groups: KindGroup[] = ['referral', 'result', 'report', 'prescription', 'other'];
  return (
    <Chips
      wrap
      options={groups.map((g) => ({ value: g, label: t(`doc.kind.${g}`) }))}
      selected={[groupOf(kind)]}
      onToggle={(g) => {
        if (g !== groupOf(kind)) onPick(GROUP_KIND[g]);
      }}
    />
  );
}
