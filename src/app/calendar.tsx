import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { Button } from '../components/ui/Button';
import { Icon } from '../components/ui/Icon';
import { Text } from '../components/ui/Text';
import type { CalendarChoice } from '../features/calendar/mapping';
import {
  calendarPermission,
  calendarSettings,
  chooseCalendar,
  defaultCalendar,
  listCalendars,
  removeAllFromCalendar,
  setAppointmentInCalendar,
  setCalendarOption,
  syncCalendar,
  type CalendarSettings,
} from '../features/calendar/sync';
import { useI18n } from '../i18n/I18nProvider';
import { theme, themed } from '../theme';

/**
 * "Google kalendar": appointments go into a calendar on the phone, which Google syncs to all the
 * user's devices. Off until turned on here; the permission is asked only then.
 */
export default function CalendarScreen() {
  const db = useSQLiteContext();
  const { t, lang } = useI18n();
  const params = useLocalSearchParams<{ add?: string }>();
  const [s, setS] = useState<CalendarSettings | null>(null);
  const [choices, setChoices] = useState<CalendarChoice[] | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [denied, setDenied] = useState(false);

  const load = useCallback(() => {
    calendarSettings(db)
      .then(setS)
      .catch((e) => console.warn('Reading calendar settings failed', e));
  }, [db]);
  useFocusEffect(load);

  async function start() {
    if (!(await calendarPermission(true))) {
      setDenied(true);
      return;
    }
    setDenied(false);
    const list = (await listCalendars()).filter((c) => c.writable);
    setChoices(list);
    setPicked(s?.calendarId || defaultCalendar(list)?.id || null);
  }

  async function confirm() {
    const c = choices?.find((x) => x.id === picked);
    if (!c) return;
    // From one appointment ("Dodaj u Google kalendar"): only that one, unless all are chosen later.
    if (params.add && !s?.on) {
      await setCalendarOption(db, 'auto', false);
      await setAppointmentInCalendar(db, Number(params.add), true, lang);
    }
    const n = await chooseCalendar(db, c, lang);
    setChoices(null);
    setNote(t('cal.done').replace('{n}', String(n)).replace('{account}', c.account || c.title));
    load();
  }

  if (!s) return null;

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Text accessibilityRole="header" style={styles.title}>
        {t('cal.title')}
      </Text>
      <Text style={styles.body}>{t('cal.intro')}</Text>
      <View style={styles.card}>
        <Text style={styles.strong}>{t('cal.whatTitle')}</Text>
        <Text style={styles.body}>{t('cal.what')}</Text>
      </View>

      {!s.on && !choices ? (
        <Button icon="today" label={t('cal.turnOn')} onPress={start} />
      ) : null}
      {denied ? <Text style={styles.body}>{t('cal.denied')}</Text> : null}

      {choices ? (
        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.strong}>
            {t('cal.pick')}
          </Text>
          {choices.length === 0 ? <Text style={styles.body}>{t('cal.none')}</Text> : null}
          {choices.map((c) => (
            <Pressable
              key={c.id}
              accessibilityRole="radio"
              accessibilityState={{ checked: picked === c.id }}
              style={[styles.choice, picked === c.id && styles.choiceOn]}
              onPress={() => setPicked(c.id)}
            >
              <View style={styles.flex}>
                <Text style={styles.strong}>{c.title}</Text>
                <Text style={styles.muted}>{c.account}</Text>
              </View>
              {picked === c.id ? <Icon name="check" color={theme.color.primary} /> : null}
            </Pressable>
          ))}
          <Button label={t('cal.confirm')} disabled={!picked} onPress={confirm} />
          <Button variant="text" label={t('cancel')} onPress={() => setChoices(null)} />
        </View>
      ) : null}

      {note ? (
        <Text style={styles.body} accessibilityLiveRegion="polite">
          {note}
        </Text>
      ) : null}

      {s.on && !choices ? (
        <>
          <View style={styles.card}>
            <Text style={styles.muted}>{t('cal.writingTo')}</Text>
            <Text style={styles.strong}>{s.account}</Text>
            <Button compact variant="secondary" label={t('cal.change')} onPress={start} />
          </View>
          <View style={styles.row}>
            <Text style={[styles.body, styles.flex]}>{t('cal.auto')}</Text>
            <Switch
              accessibilityLabel={t('cal.auto')}
              value={s.auto}
              onValueChange={async (v) => {
                await setCalendarOption(db, 'auto', v);
                await syncCalendar(db, lang);
                load();
              }}
            />
          </View>
          <View style={styles.row}>
            <Text style={[styles.body, styles.flex]}>{t('cal.reminders')}</Text>
            <Switch
              accessibilityLabel={t('cal.reminders')}
              value={s.reminders}
              onValueChange={async (v) => {
                await setCalendarOption(db, 'reminders', v);
                await syncCalendar(db, lang);
                load();
              }}
            />
          </View>
          <Text style={styles.muted}>{t('cal.approxNote')}</Text>
          <Button
            variant="danger"
            label={t('cal.removeAll')}
            onPress={() =>
              Alert.alert(t('cal.removeAll'), t('cal.removeAllConfirm'), [
                { text: t('cancel'), style: 'cancel' },
                {
                  text: t('cal.removeAllYes'),
                  style: 'destructive',
                  onPress: async () => {
                    const n = await removeAllFromCalendar(db, lang);
                    setNote(t('cal.removed').replace('{n}', String(n)));
                    load();
                  },
                },
              ])
            }
          />
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = themed(() => StyleSheet.create({
  page: { padding: theme.space.md, gap: theme.space.gap, paddingBottom: theme.space.xl },
  title: { ...theme.type.display, color: theme.color.text },
  card: { backgroundColor: theme.color.surface, borderRadius: theme.radii.card, padding: theme.space.md, gap: theme.space.sm },
  strong: { ...theme.type.strong, color: theme.color.text },
  body: { ...theme.type.body, color: theme.color.text },
  muted: { ...theme.type.small, fontWeight: '400', color: theme.color.textMuted },
  flex: { flex: 1 },
  row: {
    minHeight: theme.touch,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.md,
    backgroundColor: theme.color.surface,
    borderRadius: theme.radii.card,
    paddingHorizontal: theme.space.md,
  },
  choice: {
    minHeight: theme.touch,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.sm,
    padding: theme.space.sm,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: theme.color.border,
  },
  choiceOn: { borderColor: theme.color.primary },
}));
