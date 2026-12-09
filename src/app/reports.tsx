import { router, useFocusEffect } from 'expo-router';
import { ScreenTitle } from '../components/ui/ScreenTitle';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/ui/Text';
import { Chips } from '../components/Chips';
import { TrendChart } from '../components/TrendChart';
import { kindLabel, type DocKind } from '../features/documents/parse';
import { listDocuments, type StoredDocument } from '../features/documents/store';
import {
  findTakenDate,
  formatResultValue,
  isFlagged,
  isResult,
  measuredLabels,
  resultValues,
  seriesFor,
  type ResultEntry,
} from '../features/reports/labs';
import { useI18n } from '../i18n/I18nProvider';
import { theme } from '../theme';

interface Row extends ResultEntry {
  doc: StoredDocument;
}

function sortKey(r: Row): string {
  const d = r.date?.date;
  return d ? `${d.slice(6)}${d.slice(3, 5)}${d.slice(0, 2)}` : '0';
}

/** Results (lab, EKG, spirometry…): when they were taken, what the report marked, and values over time. */
export default function ReportsScreen() {
  const db = useSQLiteContext();
  const { t, lang } = useI18n();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [kinds, setKinds] = useState<DocKind[]>([]);
  const [label, setLabel] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      listDocuments(db)
        .then((docs) =>
          docs
            .filter((d) => isResult(d.parsed.kind))
            .map((d) => {
              const date = findTakenDate(d.text);
              return {
                doc: d,
                documentId: d.id,
                kind: d.parsed.kind,
                ...(date ? { date } : {}),
                values: resultValues(d.text),
              };
            }),
        )
        .then((r) => setRows(r.sort((a, b) => sortKey(b).localeCompare(sortKey(a)))))
        .catch((e) => console.warn('Loading results failed', e));
    }, [db]),
  );

  const shown = useMemo(() => (rows ?? []).filter((r) => !kinds.length || kinds.includes(r.kind)), [rows, kinds]);
  const labels = useMemo(() => measuredLabels(shown).slice(0, 30), [shown]);
  const series = useMemo(() => (label ? seriesFor(shown, label) : []), [shown, label]);

  if (!rows) return null;
  const presentKinds = [...new Set(rows.map((r) => r.kind))];

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <ScreenTitle title={t('section.reports')} />
      <Text style={styles.note}>{t('reports.note')}</Text>
      {rows.length === 0 ? <Text style={styles.empty}>{t('reports.empty')}</Text> : null}

      {presentKinds.length > 1 ? (
        <Chips
          options={[
            { value: 'all' as const, label: t('reports.all') },
            ...presentKinds.map((k) => ({ value: k, label: kindLabel(k, lang) })),
          ]}
          selected={kinds.length ? kinds : ['all' as const]}
          onToggle={(v) => {
            setLabel(null);
            if (v === 'all') setKinds([]);
            else setKinds((ks) => (ks.includes(v) ? ks.filter((k) => k !== v) : [...ks, v]));
          }}
        />
      ) : null}

      {shown.map((r) => {
        const flagged = r.values.filter(isFlagged);
        return (
          <Pressable
            key={r.documentId}
            accessibilityRole="button"
            style={styles.card}
            onPress={() => router.push({ pathname: '/document/[id]', params: { id: String(r.documentId) } })}
          >
            <Text style={styles.kind}>{kindLabel(r.kind, lang)}</Text>
            <Text style={styles.date}>
              {r.date
                ? `${r.date.date}. (${t(r.date.source === 'taken' ? 'reports.taken' : 'reports.issued')})`
                : t('reports.noDate')}
            </Text>
            <Text style={styles.meta}>
              {[r.doc.parsed.doctor, r.doc.name, t('reports.values').replace('{n}', String(r.values.length))]
                .filter(Boolean)
                .join(' · ')}
            </Text>
            {flagged.length ? (
              <View style={styles.flagBox}>
                <Text style={styles.flagTitle}>{t('reports.flagged')}:</Text>
                {flagged.map((v) => (
                  <Text key={v.label} style={styles.flagText}>
                    • {formatResultValue(v, t('reports.ref'))}
                  </Text>
                ))}
              </View>
            ) : r.values.length ? (
              <Text style={styles.meta}>{t('reports.flaggedNone')}</Text>
            ) : null}
          </Pressable>
        );
      })}

      {shown.length ? (
        <>
          <Text style={styles.heading}>{t('reports.trend')}</Text>
          {labels.length ? (
            <>
              <Text style={styles.meta}>{t('reports.trendHint')}</Text>
              <Chips
                wrap
                options={labels.map((l) => ({ value: l, label: l }))}
                selected={label ? [label] : []}
                onToggle={(v) => setLabel((cur) => (cur === v ? null : v))}
              />
            </>
          ) : null}
          {label ? <Trend series={series} /> : null}
        </>
      ) : null}
    </ScrollView>
  );
}

function Trend({ series }: { series: ReturnType<typeof seriesFor> }) {
  const { t } = useI18n();
  if (!series.length || series.every((s) => s.points.length < 2)) {
    return <Text style={styles.meta}>{t('reports.trendNone')}</Text>;
  }
  return (
    <View style={styles.trend}>
      {series.length > 1 ? (
        <Text style={styles.warn}>
          {t('reports.unitMismatch').replace('{units}', series.map((s) => s.unit ?? '—').join(', '))}
        </Text>
      ) : null}
      {series.map((s) => (
        <View key={s.unit ?? '-'} style={styles.trend}>
          <Text style={styles.seriesTitle}>
            {s.label}
            {s.unit ? ` (${s.unit})` : ''}
          </Text>
          <TrendChart series={s} rangeLabel={t('reports.rangeBand')} />
          {s.points.map((p) => (
            <Pressable
              key={`${p.documentId}-${p.date}`}
              accessibilityRole="button"
              style={styles.pointRow}
              onPress={() => router.push({ pathname: '/document/[id]', params: { id: String(p.documentId) } })}
            >
              <Text style={styles.pointDate}>{p.date}.</Text>
              <Text style={styles.pointValue}>
                {p.printed}
                {s.unit ? ` ${s.unit}` : ''}
                {p.flag ? `  (${t('reports.flagLabel')}: ${p.flag})` : ''}
              </Text>
            </Pressable>
          ))}
        </View>
      ))}
      <Text style={styles.meta}>{t('reports.chartNote')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { padding: theme.space.md, gap: theme.space.sm, paddingBottom: theme.space.lg * 2 },
  note: { fontSize: theme.font.small, color: theme.color.textMuted },
  empty: { fontSize: theme.font.body, color: theme.color.text, marginTop: theme.space.md },
  heading: { fontSize: theme.font.title, fontWeight: '600', color: theme.color.text, marginTop: theme.space.md },
  card: {
    minHeight: theme.touch + 16,
    padding: theme.space.md,
    borderRadius: theme.radius,
    backgroundColor: theme.color.surface,
    gap: 4,
  },
  kind: { fontSize: theme.font.body, fontWeight: '700', color: theme.color.text },
  date: { fontSize: theme.font.body, color: theme.color.primary, fontWeight: '600' },
  meta: { fontSize: theme.font.small, color: theme.color.textMuted },
  flagBox: { backgroundColor: theme.color.attentionBg, borderRadius: 12, padding: theme.space.sm, gap: 2, marginTop: 4 },
  flagTitle: { fontSize: theme.font.small, color: theme.color.attentionText, fontWeight: '700' },
  flagText: { fontSize: theme.font.small, color: theme.color.attentionText },
  trend: { gap: theme.space.sm },
  warn: {
    fontSize: theme.font.small,
    color: theme.color.attentionText,
    backgroundColor: theme.color.attentionBg,
    padding: theme.space.sm,
    borderRadius: 12,
  },
  seriesTitle: { fontSize: theme.font.body, fontWeight: '700', color: theme.color.text },
  pointRow: {
    minHeight: theme.touch,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.md,
    paddingHorizontal: theme.space.md,
    borderRadius: 12,
    backgroundColor: theme.color.surface,
  },
  pointDate: { fontSize: theme.font.body, color: theme.color.textMuted, width: 130 },
  pointValue: { flex: 1, fontSize: theme.font.body, color: theme.color.text },
});
