import { router, type Href } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Icon, type IconName } from '../components/ui/Icon';
import { Text } from '../components/ui/Text';
import { useI18n } from '../i18n/I18nProvider';
import type { StringKey } from '../i18n/strings';
import { theme } from '../theme';

const GROUPS: { label: StringKey; href: Href; icon: IconName }[][] = [
  [
    { label: 'section.schedule', href: '/schedule', icon: 'today' },
    { label: 'section.appointments', href: '/appointments', icon: 'stethoscope' },
    { label: 'section.medications', href: '/therapy', icon: 'pill' },
  ],
  [
    { label: 'section.documents', href: '/documents', icon: 'doc' },
    { label: 'section.reports', href: '/reports', icon: 'chart' },
    { label: 'section.questions', href: '/questions', icon: 'question' },
  ],
  [
    { label: 'section.privacy', href: '/privacy', icon: 'lock' },
    { label: 'section.language', href: '/language', icon: 'globe' },
  ],
];

/** Everything except the chat lives here: list rows in white cards, like the "Papiri" list. */
export default function MenuScreen() {
  const { t } = useI18n();
  return (
    <ScrollView contentContainerStyle={styles.page}>
      {GROUPS.map((group, g) => (
        <View key={g} style={styles.card}>
          {group.map((item, i) => (
            <Pressable
              key={item.label}
              accessibilityRole="button"
              style={({ pressed }) => [styles.row, i > 0 && styles.divider, pressed && styles.pressed]}
              onPress={() => {
                router.back();
                router.push(item.href);
              }}
            >
              <View style={styles.tile}>
                <Icon name={item.icon} />
              </View>
              <Text style={styles.label}>{t(item.label)}</Text>
              <Icon name="chevron" size={20} color={theme.color.textMuted} />
            </Pressable>
          ))}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: theme.space.md, gap: theme.space.gap },
  card: { backgroundColor: theme.color.surface, borderRadius: theme.radii.card, paddingHorizontal: theme.space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: theme.space.gap, minHeight: theme.touch + 8 },
  divider: { borderTopWidth: 1, borderTopColor: theme.color.divider },
  pressed: { opacity: 0.7 },
  tile: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.color.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { flex: 1, ...theme.type.strong, color: theme.color.text },
});
