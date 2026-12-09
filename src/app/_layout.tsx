import { Stack, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as Notifications from 'expo-notifications';
import { SQLiteProvider, useSQLiteContext } from 'expo-sqlite';
import { useEffect } from 'react';
import { AppState, Pressable, View } from 'react-native';
import { AmivaMark, Icon } from '../components/ui/Icon';
import { Text } from '../components/ui/Text';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { DB_NAME, initDatabase } from '../data/db';
import { rescheduleReminders } from '../features/therapy/notify';
import { I18nProvider, useI18n } from '../i18n/I18nProvider';
import { theme } from '../theme';

function MenuButton() {
  const { t } = useI18n();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('menu')}
      onPress={() => router.push('/menu')}
      style={{ minWidth: theme.touchMin, minHeight: theme.touchMin, justifyContent: 'center', alignItems: 'center' }}
    >
      <Icon name="menu" size={26} />
    </Pressable>
  );
}

/** The calm chat header: Mila's initial, her name and role, the Amiva mark. */
function MilaTitle() {
  const { t } = useI18n();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <View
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
        <Text style={{ fontSize: 14, fontWeight: '600', color: theme.color.textMuted, lineHeight: 17 }}>
          {t('chat.assistant')}
        </Text>
      </View>
    </View>
  );
}

function ChatHeaderRight() {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <AmivaMark size={30} />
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
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') rescheduleReminders(db, lang);
    });
    return () => sub.remove();
  }, [db, lang]);

  useEffect(() => {
    const data = last?.notification.request.content.data as { kind?: string; date?: string; time?: string } | undefined;
    if (data?.kind === 'therapy' && data.date)
      router.push({ pathname: '/schedule', params: { date: data.date, time: data.time ?? '' } });
  }, [last]);
  return null;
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
      <Stack.Screen name="privacy" options={{ title: t('section.privacy') }} />
      <Stack.Screen name="language" options={{ title: t('section.language') }} />
      <Stack.Screen name="documents" options={{ title: t('docs.title') }} />
      <Stack.Screen name="document/[id]" options={{ title: t('document.title') }} />
      <Stack.Screen name="viewer/[id]" options={{ title: t('document.title') }} />
      <Stack.Screen name="therapy/index" options={{ title: t('section.medications') }} />
      <Stack.Screen name="therapy/[id]" options={{ title: t('section.medications') }} />
      <Stack.Screen name="schedule" options={{ title: t('section.schedule') }} />
      <Stack.Screen name="reports" options={{ title: t('section.reports') }} />
      <Stack.Screen name="questions" options={{ title: t('section.questions') }} />
      <Stack.Screen name="appointments/index" options={{ title: t('section.appointments') }} />
      <Stack.Screen name="appointments/[id]" options={{ title: t('visit.title') }} />
      <Stack.Screen name="appointments/edit" options={{ title: t('appt.add') }} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <SQLiteProvider databaseName={DB_NAME} onInit={initDatabase}>
        <I18nProvider>
          <StatusBar style="dark" />
          <AppStack />
          <Reminders />
        </I18nProvider>
      </SQLiteProvider>
    </SafeAreaProvider>
  );
}
