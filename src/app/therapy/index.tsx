import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { fold } from '../../features/therapy/extract';
import { KIND_ICON, frequencyText } from '../../features/therapy/labels';
import { duplicateNames } from '../../features/therapy/schedule';
import { listTherapy, readTherapyFromNewDocuments, type TherapyItem } from '../../features/therapy/store';
import { useI18n } from '../../i18n/I18nProvider';
import { theme } from '../../theme';

/** Everything the doctors prescribed, read from the documents, each item linked to its source. */
export default function TherapyScreen() {
  const db = useSQLiteContext();
  const { t } = useI18n();
  const [items, setItems] = useState<TherapyItem[] | null>(null);

  useFocusEffect(
    useCallback(() => {
      readTherapyFromNewDocuments(db)
        .then(() => listTherapy(db))
        .then(setItems)
        .catch((e) => console.warn('Loading therapy failed', e));
    }, [db]),
  );

  if (!items) return null;
  const active = items.filter((i) => i.active);
  const ended = items.filter((i) => !i.active);
  const dupes = duplicateNames(active);

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Text style={styles.note}>{t('therapy.note')}</Text>
      {items.length === 0 ? <Text style={styles.empty}>{t('therapy.empty')}</Text> : null}
      {active.length ? <Text style={styles.heading}>{t('therapy.active')}</Text> : null}
      {active.map((i) => (
        <Row key={i.id} item={i} duplicate={dupes.has(fold(i.name))} />
      ))}
      {ended.length ? <Text style={styles.heading}>{t('therapy.ended')}</Text> : null}
      {ended.map((i) => (
        <Row key={i.id} item={i} duplicate={false} />
      ))}
    </ScrollView>
  );
}

function Row({ item, duplicate }: { item: TherapyItem; duplicate: boolean }) {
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
        <Text style={styles.name}>{[item.name, item.dose].filter(Boolean).join(' ')}</Text>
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
