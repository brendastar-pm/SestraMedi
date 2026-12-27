import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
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
import {
  listTherapy,
  readTherapyFromNewDocuments,
  therapyOffer,
  waitingOffers,
  syncPrescribing,
  type TherapyItem,
} from '../../features/therapy/store';
import { specialtyByKey } from '../../features/appointments/parse';
import { TherapyOfferCard } from '../../components/TherapyOfferCard';
import type { TherapyOffer } from '../../features/therapy/offer';
import { genitive, reminderText } from '../../features/therapy/prescribing';
import { useI18n } from '../../i18n/I18nProvider';
import type { StringKey } from '../../i18n/strings';
import { theme, themed } from '../../theme';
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
  const { t, lang } = useI18n();
  const [items, setItems] = useState<TherapyItem[] | null>(null);
  const [filter, setFilter] = useState<TherapyFilter>(EMPTY_FILTER);
  const [showFilters, setShowFilters] = useState(false);
  const [view, setView] = useState<'list' | 'days'>('list');
  // Documents whose medicines wait for a yes; "?offer=5" (from Mila) shows that one even if decided.
  const { offer: offerParam } = useLocalSearchParams<{ offer?: string }>();
  const [offers, setOffers] = useState<TherapyOffer[]>([]);

  const reload = useCallback(() => {
    listTherapy(db)
      .then(setItems)
      .catch((e) => console.warn('Loading therapy failed', e));
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      (async () => {
        await readTherapyFromNewDocuments(db);
        await syncPrescribing(db);
        const waiting = await waitingOffers(db);
        const asked = offerParam ? await therapyOffer(db, Number(offerParam)) : null;
        setOffers(asked && !waiting.some((o) => o.documentId === asked.documentId) ? [asked, ...waiting] : waiting);
        setItems(await listTherapy(db));
      })().catch((e) => console.warn('Loading therapy failed', e));
    }, [db, offerParam]),
  );

  if (!items) return null;
  const shown = items.filter((i) => matches(i, filter));
  const active = shown.filter((i) => i.active);
  const current = active.filter((i) => i.kind === 'medication' && i.prescribedStatus !== 'pending');
  const pending = active.filter((i) => i.kind === 'medication' && i.prescribedStatus === 'pending');
  const advice = active.filter((i) => i.kind !== 'medication');
  const pendingFrom = pending
    .map((i) => specialtyByKey(i.recommendedBy))
    .filter((x): x is NonNullable<typeof x> => !!x)
    .map((sp) => (lang === 'sr' ? genitive(sp.sr) : sp.en));
  const ended = shown.filter((i) => !i.active);
  const dupes = duplicateNames(items.filter((i) => i.active));
  const filtered = JSON.stringify(filter) !== JSON.stringify(EMPTY_FILTER);
  const today = weekdayOf(new Date());

  return (
    <KeyboardSafe>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <ScreenTitle title={t('section.medications')} />
        <Text style={styles.note}>{t('therapy.note')}</Text>
        {offers.map((o) => (
          <View key={o.documentId} style={styles.offer}>
            <TherapyOfferCard offer={o} onAnswered={reload} label={t('offer.waiting')} />
          </View>
        ))}
        {items.length === 0 && !offers.length ? <Text style={styles.empty}>{t('therapy.empty')}</Text> : null}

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
            {current.length ? (
              <Text accessibilityRole="header" style={styles.heading}>
                {t('therapy.current')}
              </Text>
            ) : null}
            {current.map((i) => (
              <Row key={i.id} item={i} duplicate={dupes.has(fold(i.name))} full />
            ))}
            {pending.length ? (
              <>
                <Text accessibilityRole="header" style={styles.heading}>
                  {t('therapy.pendingTitle')}
                </Text>
                <View style={styles.pendingBox}>
                  <Text style={styles.pendingText}>{reminderText(pendingFrom, lang)}</Text>
                  <Pressable
                    accessibilityRole="link"
                    style={styles.pendingLink}
                    onPress={() => router.push('/appointments')}
                  >
                    <Text style={styles.link}>{t('therapy.bookGp')}</Text>
                  </Pressable>
                </View>
              </>
            ) : null}
            {pending.map((i) => (
              <Row key={i.id} item={i} duplicate={dupes.has(fold(i.name))} full />
            ))}
            {advice.length ? (
              <Text accessibilityRole="header" style={styles.heading}>
                {t('therapy.advice')}
              </Text>
            ) : null}
            {advice.map((i) => (
              <Row key={i.id} item={i} duplicate={false} />
            ))}
            {ended.length ? <Text accessibilityRole="header" style={styles.heading}>{t('therapy.ended')}</Text> : null}
            {ended.map((i) => (
              <Row key={i.id} item={i} duplicate={false} />
            ))}
          </>
        ) : (
          groupByWeekday(active).map((day, d) => (
            <View key={d} style={styles.day}>
              <Text accessibilityRole="header" style={styles.heading}>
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

function Row({
  item,
  duplicate,
  times,
  full,
}: {
  item: TherapyItem;
  duplicate: boolean;
  times?: boolean;
  full?: boolean;
}) {
  const { t } = useI18n();
  const period = [
    item.startDate ? `${t('therapy.since')} ${item.startDate}` : '',
    item.endDate ? t('therapy.until').replace('{date}', item.endDate) : '',
  ]
    .filter(Boolean)
    .join(' ');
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
        {full && item.plan.times.length ? (
          <Text style={styles.detail}>
            {t('therapy.at')} {item.plan.times.join(', ')}
          </Text>
        ) : null}
        {full && period ? <Text style={styles.detail}>{period}</Text> : null}
        {item.stopped && item.stoppedOn ? (
          <Text style={styles.detail}>
            {t('therapy.stoppedOn').replace('{date}', item.stoppedOn.split('-').reverse().join('.'))}
          </Text>
        ) : null}
        {full ? (
          item.doctor ? (
            <Text style={styles.origin}>
              {t('therapy.prescriber')}: {item.doctor}
            </Text>
          ) : null
        ) : origin ? (
          <Text style={styles.origin}>{origin}</Text>
        ) : null}
        {item.prescribedStatus || item.needsReview || duplicate ? (
          <View style={styles.badges}>
            {item.prescribedStatus === 'pending' ? (
              <Badge icon="clock" tone="attention" label={t('therapy.waitingGp')} />
            ) : null}
            {item.prescribedStatus === 'prescribed' ? (
              <Badge
                icon="check"
                tone="success"
                label={`${t('therapy.prescribedByGp')}${item.prescribedOn ? ` ${item.prescribedOn}` : ''}`}
              />
            ) : null}
            {item.needsReview ? <Badge icon="alert" tone="attention" label={t('therapy.review')} /> : null}
            {duplicate ? <Badge icon="alert" tone="attention" label={t('therapy.duplicate')} /> : null}
          </View>
        ) : null}
      </View>
      <Icon name="chevron" size={20} color={theme.color.textMuted} />
    </Pressable>
  );
}

const styles = themed(() => StyleSheet.create({
  offer: {
    gap: theme.space.sm,
    padding: theme.space.md,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: theme.color.primary,
    backgroundColor: theme.color.surface,
  },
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
    borderWidth: theme.stroke,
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
  // Earlier therapy: a quieter card, never faded text (WCAG 1.4.3).
  ended: { backgroundColor: theme.color.neutralBg },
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
  pendingBox: {
    padding: theme.space.md,
    borderRadius: theme.radii.card,
    backgroundColor: theme.color.attentionBg,
    gap: 4,
  },
  pendingText: { ...theme.type.body, color: theme.color.attentionText },
  pendingLink: { minHeight: theme.touchMin, justifyContent: 'center' },
  link: { ...theme.type.strong, color: theme.color.primary, textDecorationLine: 'underline' },
}));
