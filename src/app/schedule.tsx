import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { KIND_ICON, reasonText, todayLabel } from '../features/therapy/labels';
import { weekdayOf } from '../features/therapy/schedule';
import { listTherapy, readTherapyFromNewDocuments, type TherapyItem } from '../features/therapy/store';
import { useI18n } from '../i18n/I18nProvider';
import type { StringKey } from '../i18n/strings';
import { theme } from '../theme';

interface Entry {
  time: string;
  item: TherapyItem;
}

/** Today's suggested schedule for every active therapy item, from the doctor's instructions. */
export default function ScheduleScreen() {
  const db = useSQLiteContext();
  const { t } = useI18n();
  const [items, setItems] = useState<TherapyItem[] | null>(null);

  useFocusEffect(
    useCallback(() => {
      readTherapyFromNewDocuments(db)
        .then(() => listTherapy(db))
        .then((all) => setItems(all.filter((i) => i.active)))
        .catch((e) => console.warn('Loading schedule failed', e));
    }, [db]),
  );

  if (!items) return null;
  const today = weekdayOf(new Date());
  const timed: Entry[] = [];
  const notToday: TherapyItem[] = [];
  for (const item of items) {
    if (item.plan.weekday !== undefined && item.plan.weekday !== today) {
      notToday.push(item);
      continue;
    }
    for (const time of item.plan.times) timed.push({ time, item });
  }
  timed.sort((a, b) => a.time.localeCompare(b.time));
  const allDay = items.filter((i) => i.plan.reason === 'all_day');
  const asNeeded = items.filter((i) => i.plan.reason === 'as_needed');
  const unknown = items.filter((i) => i.plan.reason === 'unknown');

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Text style={styles.date}>{todayLabel(t)}</Text>
      <Text style={styles.note}>{t('schedule.note')}</Text>
      {items.length === 0 ? <Text style={styles.empty}>{t('schedule.empty')}</Text> : null}

      {timed.map((e, i) => (
        <Pressable
          key={`${e.item.id}-${e.time}-${i}`}
          accessibilityRole="button"
          style={styles.entry}
          onPress={() => open(e.item)}
        >
          <Text style={styles.time}>{e.time}</Text>
          <View style={styles.body}>
            <Text style={styles.name}>
              {KIND_ICON[e.item.kind]} {[e.item.name, e.item.dose].filter(Boolean).join(' ')}
            </Text>
            <Badge item={e.item} />
            <Text style={styles.reason}>{reasonText(e.item, t)}</Text>
          </View>
        </Pressable>
      ))}

      <Group title={t('schedule.allDay')} items={allDay} />
      <Group title={t('schedule.asNeeded')} items={asNeeded} />
      <Group title={t('schedule.check')} items={unknown} />
      {notToday.length ? (
        <Group
          title={t('schedule.notToday')}
          items={notToday}
          extra={(i) => (i.plan.weekday !== undefined ? t(`day.${i.plan.weekday}` as StringKey) : '')}
        />
      ) : null}
    </ScrollView>
  );
}

function open(item: TherapyItem) {
  router.push({ pathname: '/therapy/[id]', params: { id: String(item.id) } });
}

function Badge({ item }: { item: TherapyItem }) {
  const { t } = useI18n();
  const flexible = !item.plan.fixed;
  return (
    <Text style={[styles.badge, flexible ? styles.flexible : styles.fixed]}>
      {flexible ? t('schedule.flexible') : t('schedule.fixed')}
    </Text>
  );
}

function Group({ title, items, extra }: { title: string; items: TherapyItem[]; extra?: (i: TherapyItem) => string }) {
  if (!items.length) return null;
  return (
    <View style={styles.group}>
      <Text style={styles.heading}>{title}</Text>
      {items.map((item) => (
        <Pressable key={item.id} accessibilityRole="button" style={styles.entry} onPress={() => open(item)}>
          <View style={styles.body}>
            <Text style={styles.name}>
              {KIND_ICON[item.kind]} {[item.name, item.dose].filter(Boolean).join(' ')}
            </Text>
            {extra ? <Text style={styles.reason}>{extra(item)}</Text> : null}
          </View>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { padding: theme.space.md, gap: theme.space.sm, paddingBottom: theme.space.lg * 2 },
  date: { fontSize: theme.font.title, fontWeight: '700', color: theme.color.text },
  note: { fontSize: theme.font.small, color: theme.color.textMuted, marginBottom: theme.space.sm },
  empty: { fontSize: theme.font.body, color: theme.color.text },
  entry: {
    minHeight: theme.touch + 8,
    flexDirection: 'row',
    gap: theme.space.md,
    padding: theme.space.md,
    borderRadius: theme.radius,
    backgroundColor: theme.color.surface,
  },
  time: { fontSize: theme.font.title, fontWeight: '700', color: theme.color.primary, width: 76 },
  body: { flex: 1, gap: 4 },
  name: { fontSize: theme.font.body, fontWeight: '600', color: theme.color.text },
  reason: { fontSize: theme.font.small, color: theme.color.textMuted },
  badge: {
    alignSelf: 'flex-start',
    fontSize: theme.font.small - 1,
    paddingHorizontal: theme.space.sm,
    paddingVertical: 2,
    borderRadius: 8,
    overflow: 'hidden',
  },
  flexible: { backgroundColor: '#DCEBFF', color: '#123E7A' },
  fixed: { backgroundColor: '#E6F2EF', color: theme.color.primary },
  group: { gap: theme.space.sm, marginTop: theme.space.md },
  heading: { fontSize: theme.font.title, fontWeight: '600', color: theme.color.text },
});
