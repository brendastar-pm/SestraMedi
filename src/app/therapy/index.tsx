import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../../components/ui/Text';
import { Chips } from '../../components/Chips';
import { fold, type TherapyKind } from '../../features/therapy/extract';
import {
  EMPTY_FILTER,
  groupByWeekday,
  matches,
  type PartOfDay,
  type Period,
  type TherapyFilter,
} from '../../features/therapy/filters';
import { KIND_ICON, frequencyText } from '../../features/therapy/labels';
import { duplicateNames, weekdayOf } from '../../features/therapy/schedule';
import { listTherapy, readTherapyFromNewDocuments, type TherapyItem } from '../../features/therapy/store';
import { useI18n } from '../../i18n/I18nProvider';
import type { StringKey } from '../../i18n/strings';
import { theme } from '../../theme';

const KINDS: TherapyKind[] = ['medication', 'diet', 'activity', 'monitoring', 'other'];
const PERIODS: Period[] = ['all', 'active', '30d', '90d', '365d'];
const PARTS: PartOfDay[] = ['morning', 'noon', 'evening', 'night'];

function toggle<T>(list: T[], v: T): T[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

/** Everything the doctors prescribed, read from the documents, each item linked to its source. */
export default function TherapyScreen() {
  const db = useSQLiteContext();
  const { t } = useI18n();
  const [items, setItems] = useState<TherapyItem[] | null>(null);
  const [filter, setFilter] = useState<TherapyFilter>(EMPTY_FILTER);
  const [showFilters, setShowFilters] = useState(false);
  const [view, setView] = useState<'list' | 'days'>('list');

  useFocusEffect(
    useCallback(() => {
      readTherapyFromNewDocuments(db)
        .then(() => listTherapy(db))
        .then(setItems)
        .catch((e) => console.warn('Loading therapy failed', e));
    }, [db]),
  );

  if (!items) return null;
  const shown = items.filter((i) => matches(i, filter));
  const active = shown.filter((i) => i.active);
  const ended = shown.filter((i) => !i.active);
  const dupes = duplicateNames(items.filter((i) => i.active));
  const filtered = JSON.stringify(filter) !== JSON.stringify(EMPTY_FILTER);
  const today = weekdayOf(new Date());

  return (
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <Text style={styles.note}>{t('therapy.note')}</Text>
      {items.length === 0 ? <Text style={styles.empty}>{t('therapy.empty')}</Text> : null}

      {items.length ? (
        <>
          <Chips
            options={[
              { value: 'list' as const, label: t('view.list') },
              { value: 'days' as const, label: t('view.days') },
            ]}
            selected={[view]}
            onToggle={setView}
          />
          <Pressable accessibilityRole="button" style={styles.filterButton} onPress={() => setShowFilters((v) => !v)}>
            <Text style={styles.filterButtonText}>
              {showFilters ? t('filter.hide') : t('filter.show')}
              {filtered ? ' •' : ''}
            </Text>
          </Pressable>
        </>
      ) : null}

      {showFilters ? (
        <View style={styles.filters}>
          <Text style={styles.label}>{t('filter.kind')}</Text>
          <Chips
            wrap
            options={KINDS.map((k) => ({ value: k, label: `${KIND_ICON[k]} ${t(`kind.${k}` as StringKey)}` }))}
            selected={filter.kinds}
            onToggle={(k) => setFilter({ ...filter, kinds: toggle(filter.kinds, k) })}
          />
          <Text style={styles.label}>{t('filter.name')}</Text>
          <TextInput
            accessibilityLabel={t('filter.name')}
            value={filter.name}
            onChangeText={(name) => setFilter({ ...filter, name })}
            style={styles.input}
          />
          <Text style={styles.label}>{t('filter.period')}</Text>
          <Chips
            wrap
            options={PERIODS.map((p) => ({ value: p, label: t(`period.${p}` as StringKey) }))}
            selected={[filter.period]}
            onToggle={(period) => setFilter({ ...filter, period })}
          />
          <Text style={styles.label}>{t('filter.partOfDay')}</Text>
          <Chips
            wrap
            options={PARTS.map((p) => ({ value: p, label: t(`part.${p}` as StringKey) }))}
            selected={filter.parts}
            onToggle={(p) => setFilter({ ...filter, parts: toggle(filter.parts, p) })}
          />
          {filtered ? (
            <Pressable accessibilityRole="button" style={styles.filterButton} onPress={() => setFilter(EMPTY_FILTER)}>
              <Text style={styles.filterButtonText}>{t('filter.clear')}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {filtered ? (
        <Text style={styles.label}>
          {t('filter.count').replace('{n}', String(shown.length)).replace('{total}', String(items.length))}
        </Text>
      ) : null}

      {view === 'list' ? (
        <>
          {active.length ? <Text style={styles.heading}>{t('therapy.active')}</Text> : null}
          {active.map((i) => (
            <Row key={i.id} item={i} duplicate={dupes.has(fold(i.name))} />
          ))}
          {ended.length ? <Text style={styles.heading}>{t('therapy.ended')}</Text> : null}
          {ended.map((i) => (
            <Row key={i.id} item={i} duplicate={false} />
          ))}
        </>
      ) : (
        groupByWeekday(active).map((day, d) => (
          <View key={d} style={styles.day}>
            <Text style={styles.heading}>
              {t(`day.full.${d}` as StringKey)}
              {d === today ? ` (${t('day.today')})` : ''}
            </Text>
            {[...day]
              .sort((a, b) => (a.plan.times[0] ?? '99').localeCompare(b.plan.times[0] ?? '99'))
              .map((i) => (
                <Row key={i.id} item={i} duplicate={dupes.has(fold(i.name))} times />
              ))}
          </View>
        ))
      )}
    </ScrollView>
  );
}

function Row({ item, duplicate, times }: { item: TherapyItem; duplicate: boolean; times?: boolean }) {
  const { t } = useI18n();
  const origin = [item.doctor, item.startDate].filter(Boolean).join(' · ');
  return (
    <Pressable
      accessibilityRole="button"
      style={[styles.card, !item.active && styles.ended]}
      onPress={() => router.push({ pathname: '/therapy/[id]', params: { id: String(item.id) } })}
    >
      <Text style={styles.icon}>{KIND_ICON[item.kind]}</Text>
      <View style={styles.body}>
        <Text style={styles.name}>
          {times && item.plan.times.length ? `${item.plan.times.join(', ')}  ` : ''}
          {[item.name, item.dose].filter(Boolean).join(' ')}
        </Text>
        {item.kind === 'medication' ? (
          <Text style={styles.detail}>{item.instructions || frequencyText(item, t)}</Text>
        ) : (
          <Text style={styles.detail}>{t(`kind.${item.kind}`)}</Text>
        )}
        {origin ? <Text style={styles.origin}>{origin}</Text> : null}
        <View style={styles.badges}>
          {item.needsReview ? <Text style={[styles.badge, styles.review]}>⚠️ {t('therapy.review')}</Text> : null}
          {duplicate ? <Text style={[styles.badge, styles.review]}>⚠️ {t('therapy.duplicate')}</Text> : null}
        </View>
      </View>
      <Text style={styles.chevron}>›</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  filterButton: {
    minHeight: theme.touch,
    borderRadius: theme.radius,
    borderWidth: 1.5,
    borderColor: theme.color.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterButtonText: { fontSize: theme.font.body, color: theme.color.primary, fontWeight: '600' },
  filters: {
    gap: theme.space.xs,
    padding: theme.space.md,
    borderRadius: theme.radius,
    backgroundColor: theme.color.surface,
  },
  label: { fontSize: theme.font.small, color: theme.color.textMuted, marginTop: theme.space.xs },
  input: {
    minHeight: theme.touch,
    borderWidth: 1,
    borderColor: theme.color.border,
    borderRadius: 12,
    paddingHorizontal: theme.space.md,
    fontSize: theme.font.body,
    color: theme.color.text,
  },
  day: { gap: theme.space.sm },
  page: { padding: theme.space.md, gap: theme.space.sm },
  note: { fontSize: theme.font.small, color: theme.color.textMuted },
  empty: { fontSize: theme.font.body, color: theme.color.text, marginTop: theme.space.md },
  heading: { fontSize: theme.font.title, color: theme.color.text, fontWeight: '600', marginTop: theme.space.md },
  card: {
    minHeight: theme.touch + 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.md,
    padding: theme.space.md,
    borderRadius: theme.radius,
    backgroundColor: theme.color.surface,
  },
  ended: { opacity: 0.6 },
  icon: { fontSize: 30 },
  body: { flex: 1, gap: 2 },
  name: { fontSize: theme.font.body, color: theme.color.text, fontWeight: '600' },
  detail: { fontSize: theme.font.small, color: theme.color.text },
  origin: { fontSize: theme.font.small, color: theme.color.textMuted },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.space.xs },
  badge: {
    fontSize: theme.font.small - 1,
    paddingHorizontal: theme.space.sm,
    paddingVertical: 2,
    borderRadius: 8,
    overflow: 'hidden',
  },
  review: { backgroundColor: '#FDF0C8', color: '#6B4E00' },
  chevron: { fontSize: 32, color: theme.color.textMuted },
});
