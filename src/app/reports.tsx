import { router, useFocusEffect } from 'expo-router';
import { ScreenTitle } from '../components/ui/ScreenTitle';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Badge } from '../components/ui/Badge';
import { Icon } from '../components/ui/Icon';
import { Text } from '../components/ui/Text';
import { Chips } from '../components/Chips';
import { TrendChart } from '../components/TrendChart';
import { kindLabel, type DocKind } from '../features/documents/parse';
import { listDocuments, type StoredDocument } from '../features/documents/store';
import {
  findTakenDate,
  isResult,
  measuredLabels,
  resultValues,
  seriesFor,
  type ResultEntry,
} from '../features/reports/labs';
import { latestMetrics } from '../features/reports/metrics';
import { useI18n } from '../i18n/I18nProvider';
import { theme, themed } from '../theme';
import { VaultImage } from '../components/VaultImage';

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
  const [order, setOrder] = useState<'name' | 'recent'>('name');
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const trendY = useRef(0);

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
  const latest = useMemo(() => latestMetrics(rows ?? [], lang, order), [rows, lang, order]);

  function openTrend(l: string) {
    setKinds([]);
    setLabel(l);
    setTimeout(() => scroll.current?.scrollTo({ y: trendY.current, animated: true }), 300);
  }

  if (!rows) return null;
  const presentKinds = [...new Set(rows.map((r) => r.kind))];

  return (
    <ScrollView ref={scroll} contentContainerStyle={styles.page}>
      <ScreenTitle title={t('section.reports')} />
      <Text style={styles.note}>{t('reports.note')}</Text>
      {rows.length === 0 ? <Text style={styles.empty}>{t('reports.empty')}</Text> : null}

      {latest.length ? (
        <View style={styles.table}>
          <View style={styles.tableTop}>
            <Text style={styles.tableTitle}>{t('reports.latestTitle')}</Text>
            <Chips
              options={[
                { value: 'name' as const, label: t('reports.sortName') },
                { value: 'recent' as const, label: t('reports.sortRecent') },
              ]}
              selected={[order]}
              onToggle={setOrder}
            />
          </View>
          <View style={[styles.tr, styles.th]}>
            <Text style={[styles.thText, styles.cName]}>{t('reports.colName')}</Text>
            <Text style={[styles.thText, styles.cValue]}>{t('reports.colValue')}</Text>
            <Text style={[styles.thText, styles.cRange]}>{t('reports.colRange')}</Text>
          </View>
          {latest.map((m) => (
            <Pressable
              key={m.key}
              accessibilityRole="button"
              accessibilityHint={t('reports.rowHint')}
              style={({ pressed }) => [styles.tr, pressed ? styles.trPressed : null]}
              onPress={() => openTrend(m.name)}
            >
              <View style={styles.cName}>
                <Text style={styles.tdName}>{m.name}</Text>
                <Text style={styles.tdDate}>{m.date}.</Text>
              </View>
              <View style={styles.cValue}>
                <Text style={styles.tdValue}>
                  {m.value}
                  {m.unit ? <Text style={styles.tdUnit}> {m.unit}</Text> : null}
                </Text>
                {m.flag ? <Badge label={m.flag} tone="attention" /> : null}
              </View>
              <Text style={[styles.tdRange, styles.cRange, m.range ? null : styles.tdNone]}>
                {m.range ?? t('reports.rangeNoneShort')}
              </Text>
            </Pressable>
          ))}
          <Text style={styles.meta}>{t('reports.latestNote')}</Text>
        </View>
      ) : null}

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

      {shown.map((r) => (
        <View key={r.documentId} style={styles.card}>
          <View style={styles.head}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('reports.openOriginal')}
              onPress={() =>
                r.doc.previewPath
                  ? router.push({ pathname: '/viewer/[id]', params: { id: String(r.documentId) } })
                  : router.push({ pathname: '/document/[id]', params: { id: String(r.documentId) } })
              }
              style={styles.thumb}
            >
              {r.doc.previewPath ? (
                <VaultImage uri={r.doc.previewPath} style={styles.thumbImage} resizeMode="cover" />
              ) : (
                <Icon name="doc" />
              )}
            </Pressable>
            <Pressable
              accessibilityRole="button"
              style={styles.headText}
              onPress={() => router.push({ pathname: '/document/[id]', params: { id: String(r.documentId) } })}
            >
              <Text style={styles.kind}>{kindLabel(r.kind, lang).replace(/^./, (c) => c.toUpperCase())}</Text>
              <Text style={styles.meta}>
                {r.date
                  ? `${r.date.date}. · ${t(r.date.source === 'taken' ? 'reports.taken' : 'reports.issued')}`
                  : t('reports.noDate')}
              </Text>
              {r.doc.parsed.institution || r.doc.parsed.doctor ? (
                <Text style={styles.meta} numberOfLines={4}>
                  {[r.doc.parsed.institution, r.doc.parsed.doctor].filter(Boolean).join(' · ')}
                </Text>
              ) : null}
            </Pressable>
          </View>
          {r.values.length === 0 ? <Text style={styles.meta}>{t('reports.noValues')}</Text> : null}
          {r.values.map((v, i) => (
            <View key={v.label} style={[styles.valueRow, i === 0 ? styles.firstValue : null]}>
              <View style={styles.valueLine}>
                <Text style={styles.valueLabel}>{v.label}</Text>
                <Text style={styles.value}>
                  {v.value}
                  {v.unit ? <Text style={styles.unit}> {v.unit}</Text> : null}
                </Text>
              </View>
              <View style={styles.valueLine}>
                <Text style={styles.range}>
                  {v.range ? `${t('reports.rangePrinted')}: ${v.range}` : t('reports.rangeNone')}
                </Text>
                {v.flag ? <Badge label={`${t('reports.flagLabel')}: ${v.flag}`} tone="attention" /> : null}
              </View>
            </View>
          ))}
        </View>
      ))}

      {shown.length ? (
        <>
          <Text accessibilityRole="header" style={styles.heading} onLayout={(e) => (trendY.current = e.nativeEvent.layout.y)}>
            {t('reports.trend')}
          </Text>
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
  if (!series.length) return <Text style={styles.meta}>{t('reports.trendNone')}</Text>;
  const single = series.every((s) => s.points.length < 2);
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
          {s.points.length > 1 ? <TrendChart series={s} rangeLabel={t('reports.rangeBand')} /> : null}
          {s.points.map((p) => (
            <Pressable
              key={`${p.documentId}-${p.date}`}
              accessibilityRole="button"
              style={styles.pointRow}
              accessibilityHint={t('reports.openReport')}
              onPress={() => router.push({ pathname: '/document/[id]', params: { id: String(p.documentId) } })}
            >
              <Text style={styles.pointDate}>{p.date}.</Text>
              <Text style={styles.pointValue}>
                {p.printed}
                {s.unit ? ` ${s.unit}` : ''}
              </Text>
              {p.flag ? (
                <View style={styles.flagCell}>
                  <Badge label={p.flag} tone="attention" />
                </View>
              ) : null}
              <Icon name="doc" size={20} color={theme.color.primary} />
            </Pressable>
          ))}
        </View>
      ))}
      <Text style={styles.meta}>{single ? t('reports.trendNone') : t('reports.chartNote')}</Text>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  page: { padding: theme.space.md, gap: theme.space.sm, paddingBottom: theme.space.lg * 2 },
  note: { fontSize: theme.font.small, color: theme.color.textMuted },
  empty: { fontSize: theme.font.body, color: theme.color.text, marginTop: theme.space.md },
  heading: { fontSize: theme.font.title, fontWeight: '600', color: theme.color.text, marginTop: theme.space.md },
  card: { padding: theme.space.md, borderRadius: theme.radii.card, backgroundColor: theme.color.surface, gap: 4 },
  head: { flexDirection: 'row', gap: theme.space.gap, alignItems: 'flex-start', paddingBottom: 8 },
  thumb: {
    width: 64,
    height: 80,
    borderRadius: theme.radii.thumb,
    backgroundColor: theme.color.background,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  thumbImage: { width: 64, height: 80 },
  headText: { flex: 1, minHeight: theme.touchMin, gap: 2 },
  kind: { ...theme.type.strong, color: theme.color.text },
  valueRow: { borderTopWidth: theme.stroke, borderTopColor: theme.color.divider, paddingVertical: 10, gap: 4 },
  firstValue: {},
  valueLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: theme.space.sm, flexWrap: 'wrap' },
  valueLabel: { flex: 1, ...theme.type.strong, color: theme.color.text },
  value: { fontSize: 20, fontWeight: '800', color: theme.color.text },
  unit: { fontSize: 15, fontWeight: '600', color: theme.color.textMuted },
  range: { flex: 1, fontSize: 15, lineHeight: 20, color: theme.color.textMuted },
  meta: { fontSize: theme.font.small, color: theme.color.textMuted },
  trend: { gap: theme.space.sm },
  table: { backgroundColor: theme.color.surface, borderRadius: theme.radii.card, padding: theme.space.md, gap: 0 },
  tableTop: { gap: theme.space.sm, paddingBottom: theme.space.sm },
  tableTitle: { ...theme.type.title, color: theme.color.text },
  tr: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: theme.touch,
    paddingVertical: 8,
    borderTopWidth: theme.stroke,
    borderTopColor: theme.color.divider,
  },
  trPressed: { backgroundColor: theme.color.tabActiveBg },
  th: { minHeight: 0, borderTopWidth: 0, paddingVertical: 4 },
  thText: { fontSize: 14, fontWeight: '700', color: theme.color.textMuted },
  // 360 dp phone: about 296 dp inside the card. Name with its date under it, then value, then range.
  cName: { flex: 1.25 },
  cValue: { flex: 1, alignItems: 'flex-start', gap: 2 },
  cRange: { flex: 0.95 },
  tdName: { fontSize: 15, lineHeight: 20, fontWeight: '700', color: theme.color.text },
  tdDate: { fontSize: 14, lineHeight: 18, color: theme.color.textMuted },
  tdValue: { fontSize: 16, lineHeight: 21, fontWeight: '800', color: theme.color.text },
  tdUnit: { fontSize: 14, fontWeight: '600', color: theme.color.textMuted },
  tdRange: { fontSize: 15, lineHeight: 20, color: theme.color.text },
  tdNone: { color: theme.color.textMuted, fontStyle: 'italic' },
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
  flagCell: { justifyContent: 'center' },
  pointDate: { fontSize: 15, color: theme.color.textMuted, width: 104 },
  pointValue: { flex: 1, fontSize: 16, fontWeight: '700', color: theme.color.text },
}));
