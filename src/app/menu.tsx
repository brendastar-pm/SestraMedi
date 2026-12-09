import { router, type Href } from 'expo-router';
import { Pressable, ScrollView, StyleSheet } from 'react-native';
import { Text } from '../components/ui/Text';
import { useI18n } from '../i18n/I18nProvider';
import type { StringKey } from '../i18n/strings';
import { theme } from '../theme';

const ITEMS: { label: StringKey; href: Href }[] = [
  { label: 'section.schedule', href: '/schedule' },
  { label: 'section.appointments', href: '/appointments' },
  { label: 'section.medications', href: '/therapy' },
  { label: 'section.reports', href: '/reports' },
  { label: 'section.questions', href: '/questions' },
  { label: 'section.documents', href: '/documents' },
  { label: 'section.privacy', href: '/privacy' },
  { label: 'section.language', href: '/language' },
];

/** Everything except the chat lives here (hamburger menu). */
export default function MenuScreen() {
  const { t } = useI18n();
  return (
    <ScrollView contentContainerStyle={styles.list}>
      {ITEMS.map((item) => (
        <Pressable
          key={item.label}
          accessibilityRole="button"
          style={styles.item}
          onPress={() => {
            router.back();
            router.push(item.href);
          }}
        >
          <Text style={styles.label}>{t(item.label)}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  list: { padding: theme.space.md, gap: theme.space.sm },
  item: {
    minHeight: theme.touch + 8,
    justifyContent: 'center',
    paddingHorizontal: theme.space.lg,
    borderRadius: theme.radius,
    backgroundColor: theme.color.surface,
  },
  label: { fontSize: theme.font.body, color: theme.color.text },
});
