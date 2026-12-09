import { Stack, router } from 'expo-router';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { Pressable, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { DB_NAME, initDatabase } from '../data/db';
import { I18nProvider, useI18n } from '../i18n/I18nProvider';
import { theme } from '../theme';

function MenuButton() {
  const { t } = useI18n();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('menu')}
      onPress={() => router.push('/menu')}
      style={{ minWidth: theme.touch, minHeight: theme.touch, justifyContent: 'center', alignItems: 'center' }}
    >
      <Text style={{ fontSize: 30, color: theme.color.onPrimary }}>☰</Text>
    </Pressable>
  );
}

function AppStack() {
  const { t } = useI18n();
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: theme.color.primary },
        headerTintColor: theme.color.onPrimary,
        headerTitleStyle: { fontSize: theme.font.title },
        contentStyle: { backgroundColor: theme.color.background },
      }}
    >
      <Stack.Screen name="index" options={{ title: t('appName'), headerRight: () => <MenuButton /> }} />
      <Stack.Screen name="menu" options={{ title: t('menu'), presentation: 'modal' }} />
      <Stack.Screen name="privacy" options={{ title: t('section.privacy') }} />
      <Stack.Screen name="language" options={{ title: t('section.language') }} />
      <Stack.Screen name="documents" options={{ title: t('section.documents') }} />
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
          <StatusBar style="light" />
          <AppStack />
        </I18nProvider>
      </SQLiteProvider>
    </SafeAreaProvider>
  );
}
