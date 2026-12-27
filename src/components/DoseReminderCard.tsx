import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { useKept } from './useKept';
import { Pressable, StyleSheet, View } from 'react-native';
import { Icon } from './ui/Icon';
import { Text } from './ui/Text';
import { markTakenFromReminder, snoozeReminder, type DoseData } from '../features/therapy/notify';
import { findMark } from '../features/therapy/adherence';
import { listDoseLog } from '../features/therapy/doses';
import { listTherapy } from '../features/therapy/store';
import { useI18n } from '../i18n/I18nProvider';
import { theme, themed } from '../theme';

/** A medicine reminder in the chat: what to take at that time, "Popila sam" and "Kasnije". */
export function DoseReminderCard({ dose }: { dose: DoseData }) {
  const db = useSQLiteContext();
  const { t, lang } = useI18n();
  const [names, setNames] = useState<string[]>([]);
  const k = `dose.${dose.date}.${dose.time}.${dose.itemIds.join(',')}`;
  const [state, setState] = useKept<'ask' | 'later' | 'taken' | 'snoozed'>(`${k}.state`, 'ask');
  const [snoozedFor, setSnoozedFor] = useKept(`${k}.snoozed`, 0);

  useEffect(() => {
    Promise.all([listTherapy(db), listDoseLog(db, dose.date)])
      .then(([items, log]) => {
        setNames(
          items
            .filter((i) => dose.itemIds.includes(i.id))
            .map((i) => [i.name, i.dose].filter(Boolean).join(' ')),
        );
        if (dose.itemIds.length && dose.itemIds.every((id) => findMark(log, id, dose.date, dose.time)?.status === 'taken'))
          setState('taken');
      })
      .catch((e) => console.warn('Loading the reminder failed', e));
  }, [db, dose, setState]);

  const snooze = async (minutes: number) => {
    await snoozeReminder(
      dose,
      minutes,
      lang === 'sr' ? `Podsetnik za ${dose.time}` : `Reminder for ${dose.time}`,
      names.join('; '),
    );
    setSnoozedFor(minutes);
    setState('snoozed');
  };

  return (
    <View style={styles.card}>
      <Text style={styles.title}>{t('remind.title').replace('{time}', dose.time)}</Text>
      {names.map((n) => (
        <Text key={n} style={styles.text}>
          • {n}
        </Text>
      ))}
      {state === 'ask' ? (
        <View style={styles.row}>
          <Pressable
            accessibilityRole="button"
            style={[styles.button, styles.primary]}
            onPress={async () => {
              await markTakenFromReminder(db, dose, lang);
              setState('taken');
            }}
          >
            <Icon name="check" color={theme.color.onPrimary} />
            <Text style={[styles.buttonText, { color: theme.color.onPrimary }]}>{t('dose.take')}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" style={styles.button} onPress={() => setState('later')}>
            <Text style={styles.buttonText}>{t('remind.later')}</Text>
          </Pressable>
        </View>
      ) : null}
      {state === 'later' ? (
        <View style={styles.row}>
          {[10, 30].map((m) => (
            <Pressable key={m} accessibilityRole="button" style={styles.button} onPress={() => snooze(m)}>
              <Text style={styles.buttonText}>{t('remind.inMinutes').replace('{n}', String(m))}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {state === 'taken' ? (
        <Pressable
          accessibilityRole="link"
          style={styles.link}
          onPress={() => router.push({ pathname: '/schedule', params: { date: dose.date } })}
        >
          <View style={styles.row}>
            <Icon name="check" color={theme.color.success} />
            <Text style={[styles.text, styles.linkText]}>{t('remind.done')}</Text>
          </View>
        </Pressable>
      ) : null}
      {state === 'snoozed' ? (
        <Text style={styles.text}>{t('remind.snoozed').replace('{n}', String(snoozedFor))}</Text>
      ) : null}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  card: { gap: 6 },
  title: { ...theme.type.strong, color: theme.color.text },
  text: { ...theme.type.body, color: theme.color.text },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: theme.space.sm },
  button: {
    minHeight: theme.touchMin,
    paddingHorizontal: theme.space.md,
    borderRadius: 24,
    borderWidth: 2,
    borderColor: theme.color.primary,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  primary: { backgroundColor: theme.color.primary },
  buttonText: { ...theme.type.strong, color: theme.color.primary },
  link: { minHeight: theme.touchMin, justifyContent: 'center' },
  linkText: { color: theme.color.primary, textDecorationLine: 'underline' },
}));
