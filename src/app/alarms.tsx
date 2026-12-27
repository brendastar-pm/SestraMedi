import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { Linking, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Text } from '../components/ui/Text';
import { alarmStatus, enableReminders, remindersEnabled, testAlarm } from '../features/therapy/notify';
import { useI18n } from '../i18n/I18nProvider';
import type { StringKey } from '../i18n/strings';
import { theme, themed } from '../theme';

const PACKAGE = 'com.sestramedi.app';

/** Opens a settings screen by its action; when the phone does not have it, the app's own settings. */
async function openIntent(action: string, extras?: { key: string; value: string }[]): Promise<void> {
  try {
    await Linking.sendIntent(action, extras);
  } catch {
    await Linking.openSettings();
  }
}

const XIAOMI_STEPS: { text: StringKey; button: StringKey; open: () => Promise<void> }[] = [
  {
    text: 'alarms.step.autostart',
    button: 'alarms.open.autostart',
    open: () => openIntent('miui.intent.action.OP_AUTO_START'),
  },
  {
    text: 'alarms.step.battery',
    button: 'alarms.open.app',
    open: () => Linking.openSettings(),
  },
  {
    text: 'alarms.step.notifications',
    button: 'alarms.open.notifications',
    open: () =>
      openIntent('android.settings.APP_NOTIFICATION_SETTINGS', [
        { key: 'android.provider.extra.APP_PACKAGE', value: PACKAGE },
      ]),
  },
];

/** "Proveri alarme": whether reminders can ring, a test alarm, and what to change on Xiaomi phones. */
export default function AlarmsScreen() {
  const db = useSQLiteContext();
  const { t, lang } = useI18n();
  const [status, setStatus] = useState<{ on: boolean; notifications: boolean; exact: boolean } | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(() => {
    Promise.all([remindersEnabled(db), alarmStatus()])
      .then(([on, s]) => setStatus({ on, ...s }))
      .catch((e) => console.warn('Reading the alarm status failed', e));
  }, [db]);
  useFocusEffect(load);

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Text accessibilityRole="header" style={styles.title}>
        {t('alarms.title')}
      </Text>
      <Text style={styles.body}>{t('alarms.intro')}</Text>

      {status ? (
        <View style={styles.card}>
          <Badge
            icon={status.on ? 'check' : 'alert'}
            tone={status.on ? 'success' : 'attention'}
            label={t(status.on ? 'alarms.remindersOn' : 'alarms.remindersOff')}
          />
          <Badge
            icon={status.notifications ? 'check' : 'alert'}
            tone={status.notifications ? 'success' : 'attention'}
            label={t(status.notifications ? 'alarms.notificationsOk' : 'alarms.notificationsOff')}
          />
          {Platform.OS === 'android' ? (
            <Badge
              icon={status.exact ? 'check' : 'alert'}
              tone={status.exact ? 'success' : 'attention'}
              label={t(status.exact ? 'alarms.exactOk' : 'alarms.exactOff')}
            />
          ) : null}
          {!status.on || !status.notifications || !status.exact ? (
            <Button
              compact
              label={t('alarms.turnOn')}
              onPress={async () => {
                await enableReminders(db, lang);
                load();
              }}
            />
          ) : null}
        </View>
      ) : null}

      <View style={styles.card}>
        <Text style={styles.strong}>{t('alarms.testTitle')}</Text>
        <Text style={styles.body}>{t('alarms.testHint')}</Text>
        <Button
          icon="bell"
          label={t('alarms.test')}
          onPress={async () => {
            const r = await testAlarm(lang);
            setNote(t(r === 'ok' ? 'alarms.testSet' : 'alarms.notificationsOff'));
          }}
        />
        {note ? (
          <Text style={styles.body} accessibilityLiveRegion="polite">
            {note}
          </Text>
        ) : null}
      </View>

      {Platform.OS === 'android' ? (
        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.strong}>
            {t('alarms.xiaomiTitle')}
          </Text>
          <Text style={styles.body}>{t('alarms.xiaomiIntro')}</Text>
          {XIAOMI_STEPS.map((s, i) => (
            <View key={s.text} style={styles.step}>
              <Text style={styles.body}>
                {i + 1}. {t(s.text)}
              </Text>
              <Button compact variant="secondary" label={t(s.button)} onPress={() => s.open()} />
            </View>
          ))}
          <Text style={styles.muted}>{t('alarms.xiaomiAfter')}</Text>
        </View>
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
  step: { gap: theme.space.xs, paddingTop: theme.space.xs },
}));
