import { router, useFocusEffect } from 'expo-router';
import { ScreenTitle } from '../../components/ui/ScreenTitle';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../../components/ui/Text';
import { Chips } from '../../components/Chips';
import { Badge } from '../../components/ui/Badge';
import { Icon } from '../../components/ui/Icon';
import { fold, type TherapyKind } from '../../features/therapy/extract';
import {
  EMPTY_FILTER,
  groupByWeekday,
  matches,
  type PartOfDay,
  type Period,
  type TherapyFilter,
} from '../../features/therapy/filters';
import { KIND_ICON_NAME, frequencyText } from '../../features/therapy/labels';
import { duplicateNames, weekdayOf } from '../../features/therapy/schedule';
import { listTherapy, readTherapyFromNewDocuments, type TherapyItem } from '../../features/therapy/store';
import { useI18n } from '../../i18n/I18nProvider';
import type { StringKey } from '../../i18n/strings';
import { theme } from '../../theme';
import { KeyboardSafe } from '../../components/KeyboardSafe';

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
    <KeyboardSafe>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <ScreenTitle title={t('section.medications')} />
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
              options={KINDS.map((k) => ({ value: k, label: t(`kind.${k}` as StringKey) }))}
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
    </KeyboardSafe>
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
      <View style={styles.icon}>
        <Icon name={KIND_ICON_NAME[item.kind]} />
      </View>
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
        {item.needsReview || duplicate ? (
          <View style={styles.badges}>
            {item.needsReview ? <Badge icon="alert" tone="attention" label={t('therapy.review')} /> : null}
            {duplicate ? <Badge icon="alert" tone="attention" label={t('therapy.duplicate')} /> : null}
          </View>
        ) : null}
      </View>
      <Icon name="chevron" size={20} color={theme.color.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  filterButton: {
    minHeight: theme.touchMin,
    borderRadius: 24,
    borderWidth: 2,
    borderColor: theme.color.text,
    backgroundColor: theme.color.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterButtonText: { fontSize: 17, color: theme.color.text, fontWeight: '800' },
  filters: {
    gap: theme.space.xs,
    padding: theme.space.md,
    borderRadius: theme.radii.card,
    backgroundColor: theme.color.surface,
  },
  label: { ...theme.type.label, color: theme.color.textMuted, marginTop: theme.space.sm },
  input: {
    height: 48,
    borderWidth: 1,
    borderColor: theme.color.border,
    borderRadius: 24,
    paddingHorizontal: theme.space.md,
    fontSize: 17,
    color: theme.color.text,
    backgroundColor: theme.color.background,
  },
  day: { gap: theme.space.sm },
  page: { padding: theme.space.md, gap: theme.space.gap, paddingBottom: theme.space.xl },
  note: { ...theme.type.small, fontWeight: '400', color: theme.color.textMuted },
  empty: { ...theme.type.body, color: theme.color.text, marginTop: theme.space.md },
  heading: { ...theme.type.title, color: theme.color.text, marginTop: theme.space.sm },
  card: {
    minHeight: theme.touch + 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.gap,
    paddingVertical: 14,
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radii.card,
    backgroundColor: theme.color.surface,
  },
  ended: { opacity: 0.6 },
  icon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.color.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { flex: 1, gap: 2, minWidth: 0 },
  name: { ...theme.type.strong, color: theme.color.text },
  detail: { fontSize: 15, lineHeight: 20, color: theme.color.textMuted },
  origin: { fontSize: 15, lineHeight: 20, color: theme.color.textMuted },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.space.xs, paddingTop: 4 },
});
