import { Stack, router } from 'expo-router';
import { calendarChanged } from '../features/calendar/sync';
import { StatusBar } from 'expo-status-bar';
import * as Notifications from 'expo-notifications';
import { SQLiteProvider, useSQLiteContext } from 'expo-sqlite';
import { useEffect, useRef } from 'react';
import { AppState, Pressable, useWindowDimensions, View } from 'react-native';
import { AmivaMark, Icon } from '../components/ui/Icon';
import { Text } from '../components/ui/Text';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { DB_NAME, initDatabase } from '../data/db';
import { rescheduleReminders, markTakenFromReminder, snoozeReminder, SNOOZE_MINUTES, type DoseData } from '../features/therapy/notify';
import { I18nProvider, useI18n } from '../i18n/I18nProvider';
import { theme } from '../theme';
import { FileVault } from '../components/FileVault';
import { DisplayProvider, Redraw, useDisplay } from '../features/display/DisplayProvider';

function MenuButton() {
  const { t } = useI18n();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('menu')}
      onPress={() => router.push('/menu')}
      style={{
        width: theme.touchMin,
        height: theme.touchMin,
        borderRadius: theme.touchMin / 2,
        backgroundColor: theme.color.background,
        justifyContent: 'center',
        alignItems: 'center',
      }}
    >
      <Icon name="menu" />
    </Pressable>
  );
}

/** Top-level screens: "‹ Razgovor" goes back to the chat. */
function BackToChat() {
  const { t } = useI18n();
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => router.dismissTo('/')}
      style={{ minHeight: theme.touchMin, flexDirection: 'row', alignItems: 'center', gap: 2, paddingRight: 8 }}
    >
      <Icon name="back" color={theme.color.primary} />
      <Text style={{ fontSize: 17, fontWeight: '800', color: theme.color.primary }}>{t('nav.toChat')}</Text>
    </Pressable>
  );
}

/** The calm chat header: Mila's initial, her name and role, the Amiva mark. */
function MilaTitle() {
  const { t } = useI18n();
  // With big letters (the phone's and the app's) the bar keeps one line: the name, without the subtitle.
  const big = useWindowDimensions().fontScale * theme.textScale > 1.3;
  return (
    <View
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}
      accessible
      accessibilityRole="header"
      accessibilityLabel={`Mila, ${t('chat.assistant')}`}
    >
      <View
        importantForAccessibility="no-hide-descendants"
        style={{
          width: 44,
          height: 44,
          borderRadius: 22,
          backgroundColor: theme.color.tabActiveBg,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={{ fontSize: 19, fontWeight: '800', color: theme.color.primary }}>M</Text>
      </View>
      <View>
        <Text style={{ fontSize: 19, fontWeight: '800', color: theme.color.text, lineHeight: 23 }}>Mila</Text>
        {big ? null : (
          <Text style={{ fontSize: 14, fontWeight: '600', color: theme.color.textMuted, lineHeight: 17 }}>
            {t('chat.assistant')}
          </Text>
        )}
      </View>
    </View>
  );
}

function ChatHeaderRight() {
  const big = useWindowDimensions().fontScale * theme.textScale > 1.3;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      {big ? null : <AmivaMark size={28} />}
      <MenuButton />
    </View>
  );
}

// A reminder that arrives while the app is open is still shown and heard.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

/** Keeps therapy reminders up to date, and opens the schedule at the time a reminder was for. */
function Reminders() {
  const db = useSQLiteContext();
  const { lang } = useI18n();
  const last = Notifications.useLastNotificationResponse();

  useEffect(() => {
    rescheduleReminders(db, lang);
    calendarChanged(db, lang);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        rescheduleReminders(db, lang);
        calendarChanged(db, lang);
      }
    });
    return () => sub.remove();
  }, [db, lang]);

  // Each response once: the same one is returned again after a restart.
  const handled = useRef<string | null>(null);
  useEffect(() => {
    if (!last) return;
    const id = `${last.notification.request.identifier}:${last.actionIdentifier}:${last.notification.date}`;
    if (handled.current === id) return;
    handled.current = id;
    const data = last.notification.request.content.data as Partial<DoseData> | undefined;
    if (!data?.date || !data.time || !(data.kind === 'therapy' || data.kind === 'therapy-snooze')) return;
    const d = { kind: data.kind, date: data.date, time: data.time, itemIds: data.itemIds ?? [] } as DoseData;
    Notifications.dismissNotificationAsync(last.notification.request.identifier).catch(() => {});
    if (last.actionIdentifier === 'taken') {
      markTakenFromReminder(db, d, lang).catch((e) => console.warn('Marking from a reminder failed', e));
      router.navigate({ pathname: '/', params: { reminder: `${d.date}|${d.time}|${d.itemIds.join(',')}`, done: '1' } });
    } else if (last.actionIdentifier === 'snooze') {
      const c = last.notification.request.content;
      snoozeReminder(d, SNOOZE_MINUTES, c.title?.replace(/^💊 /, '') ?? '', c.body ?? '').catch((e) =>
        console.warn('Snoozing failed', e),
      );
    } else {
      // Tapped: the reminder opens in the chat, with "Popila sam" and "Kasnije".
      router.navigate({ pathname: '/', params: { reminder: `${d.date}|${d.time}|${d.itemIds.join(',')}` } });
    }
  }, [last, db, lang]);
  return null;
}

/** A screen opened from the menu: the title is big in the screen itself, the header has "‹ Razgovor" and the menu. */
function top(title: string) {
  return {
    title,
    headerTitle: () => null,
    headerBackVisible: false,
    headerLeft: () => <BackToChat />,
    headerRight: () => <MenuButton />,
  };
}

/** A screen inside a section: the usual back arrow, its title, and the menu. */
function inner(title: string) {
  return { title, headerRight: () => <MenuButton /> };
}

function AppStack() {
  const { t } = useI18n();
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: theme.color.surface },
        headerTintColor: theme.color.text,
        headerShadowVisible: false,
        headerTitleStyle: { fontSize: 20, fontFamily: theme.fontFamily, fontWeight: '800' },
        contentStyle: { backgroundColor: theme.color.background },
      }}
    >
      <Stack.Screen
        name="index"
        options={{ title: t('appName'), headerTitle: () => <MilaTitle />, headerRight: () => <ChatHeaderRight /> }}
      />
      <Stack.Screen name="menu" options={{ title: t('menu'), presentation: 'modal' }} />
      <Stack.Screen name="schedule" options={top(t('section.schedule'))} />
      <Stack.Screen name="appointments/index" options={top(t('section.appointments'))} />
      <Stack.Screen name="therapy/index" options={top(t('section.medications'))} />
      <Stack.Screen name="documents" options={top(t('section.documents'))} />
      <Stack.Screen name="reports" options={top(t('section.reports'))} />
      <Stack.Screen name="questions" options={top(t('section.questions'))} />
      <Stack.Screen name="settings" options={top(t('section.settings'))} />
      <Stack.Screen name="privacy" options={inner(t('section.privacy'))} />
      <Stack.Screen name="display" options={inner(t('section.display'))} />
      <Stack.Screen name="language" options={inner(t('section.language'))} />
      <Stack.Screen name="alarms" options={inner(t('section.alarms'))} />
      <Stack.Screen name="calendar" options={inner(t('section.calendar'))} />
      <Stack.Screen name="document/[id]" options={inner(t('document.title'))} />
      <Stack.Screen name="viewer/[id]" options={inner(t('document.title'))} />
      <Stack.Screen name="therapy/[id]" options={inner(t('section.medications'))} />
      <Stack.Screen name="appointments/[id]" options={inner(t('visit.title'))} />
      <Stack.Screen name="appointments/edit" options={inner(t('appt.add'))} />
      <Stack.Screen name="referral/edit" options={inner(t('referral.formTitle'))} />
    </Stack>
  );
}

/** Light status bar icons on the dark look. */
function Bar() {
  const { drawKey } = useDisplay();
  return <StatusBar style={drawKey.startsWith('dark') ? 'light' : 'dark'} />;
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <SQLiteProvider databaseName={DB_NAME} onInit={initDatabase}>
        <I18nProvider>
          <DisplayProvider>
            <Bar />
            <Redraw>
              <AppStack />
            </Redraw>
            <Reminders />
            <FileVault />
          </DisplayProvider>
        </I18nProvider>
      </SQLiteProvider>
    </SafeAreaProvider>
  );
}
