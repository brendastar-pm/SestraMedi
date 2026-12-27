import { Stack, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { Text } from '../../components/ui/Text';
import { useI18n } from '../../i18n/I18nProvider';
import type { StringKey } from '../../i18n/strings';
import { theme, themed } from '../../theme';

const SECTIONS = ['schedule', 'appointments', 'medications', 'reports', 'documents'] as const;

/** Placeholder for menu sections that are built in later phases. */
export default function SectionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useI18n();
  const known = (SECTIONS as readonly string[]).includes(id);
  const title = known ? t(`section.${id}` as StringKey) : '';
  return (
    <View style={styles.box}>
      <Stack.Screen options={{ title }} />
      <Text style={styles.text}>{t('comingSoon')}</Text>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  box: { flex: 1, padding: theme.space.lg },
  text: { fontSize: theme.font.body, color: theme.color.textMuted },
}));
