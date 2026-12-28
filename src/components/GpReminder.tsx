import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { getSetting, setSetting } from '../data/db';
import { joinIds, parseIds, showOnToday } from '../features/therapy/gpNotice';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from './ui/Text';
import { Icon } from './ui/Icon';
import { specialtyByKey } from '../features/appointments/parse';
import { genitive, reminderText } from '../features/therapy/prescribing';
import type { TherapyItem } from '../features/therapy/store';
import { useI18n } from '../i18n/I18nProvider';
import { theme, themed } from '../theme';

/** Medicines a specialist recommended that the GP has not prescribed yet. */
export function pendingPrescriptions(items: TherapyItem[]): TherapyItem[] {
  return items.filter((i) => i.active && i.kind === 'medication' && i.prescribedStatus === 'pending');
}

export function gpReminderText(items: TherapyItem[], lang: 'sr' | 'en'): string {
  const from = pendingPrescriptions(items)
    .map((i) => specialtyByKey(i.recommendedBy))
    .filter((s): s is NonNullable<typeof s> => !!s)
    .map((s) => (lang === 'sr' ? genitive(s.sr) : s.en));
  return reminderText(from, lang);
}

/** "Ponesite preporuku kardiologa izabranom lekaru…", with the medicines and a way to book. */
export function GpReminder({ items }: { items: TherapyItem[] }) {
  const { t, lang } = useI18n();
  const db = useSQLiteContext();
  const pending = pendingPrescriptions(items);
  // Hidden with "Sakrij" until another medicine is waiting.
  const [hidden, setHidden] = useState<Set<number> | null>(null);
  useEffect(() => {
    getSetting(db, 'gpNotice.hidden').then((s) => setHidden(parseIds(s)));
  }, [db]);
  if (!hidden || !showOnToday(pending.map((i) => i.id), hidden)) return null;
  function hide() {
    const next = new Set([...(hidden ?? []), ...pending.map((i) => i.id)]);
    setHidden(next);
    setSetting(db, 'gpNotice.hidden', joinIds(next));
  }
  return (
    <View style={styles.box} accessibilityRole="summary">
      <View style={styles.row}>
        <Icon name="alert" color={theme.color.attentionText} />
        <Text style={styles.text}>{gpReminderText(items, lang)}</Text>
      </View>
      <Text style={styles.list}>
        {pending.map((i) => [i.name, i.dose].filter(Boolean).join(' ')).join(', ')}
      </Text>
      <View style={styles.links}>
        <Pressable accessibilityRole="link" style={styles.link} onPress={() => router.push('/appointments')}>
          <Text style={styles.linkText}>{t('therapy.bookGp')}</Text>
        </Pressable>
        <Pressable accessibilityRole="link" style={styles.link} onPress={() => router.push('/therapy')}>
          <Text style={styles.linkText}>{t('therapy.current')}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityHint={t('gp.hideHint')} style={styles.link} onPress={hide}>
          <Text style={styles.linkText}>{t('gp.hide')}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  box: { padding: theme.space.md, borderRadius: theme.radii.card, backgroundColor: theme.color.attentionBg, gap: 6 },
  row: { flexDirection: 'row', gap: theme.space.sm, alignItems: 'flex-start' },
  text: { flex: 1, ...theme.type.body, color: theme.color.attentionText },
  list: { ...theme.type.strong, color: theme.color.attentionText },
  links: { flexDirection: 'row', flexWrap: 'wrap', columnGap: theme.space.md },
  link: { minHeight: theme.touchMin, justifyContent: 'center' },
  linkText: { ...theme.type.strong, color: theme.color.primary, textDecorationLine: 'underline' },
}));
