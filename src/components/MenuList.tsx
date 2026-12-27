import { router, type Href } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { useI18n } from '../i18n/I18nProvider';
import type { StringKey } from '../i18n/strings';
import { theme, themed } from '../theme';
import { Icon, type IconName } from './ui/Icon';
import { Text } from './ui/Text';

export interface MenuItem {
  label: StringKey;
  desc: StringKey;
  href: Href;
  icon: IconName;
}

/** Design system menu: a white card of rows (icon in a soft circle, title, short description, chevron). */
export function MenuList({ items, fromModal }: { items: MenuItem[]; fromModal?: boolean }) {
  const { t } = useI18n();
  return (
    <View style={styles.card}>
      {items.map((item, i) => (
        <Pressable
          key={item.label}
          accessibilityRole="button"
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          onPress={() => {
            if (fromModal) router.back();
            router.push(item.href);
          }}
        >
          {i > 0 ? <View style={styles.divider} /> : null}
          <View style={styles.circle}>
            <Icon name={item.icon} color={theme.color.primary} />
          </View>
          <View style={styles.texts}>
            <Text style={styles.title}>{t(item.label)}</Text>
            <Text style={styles.desc}>{t(item.desc)}</Text>
          </View>
          <Icon name="chevron" size={20} color={theme.color.textMuted} />
        </Pressable>
      ))}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  card: {
    backgroundColor: theme.color.surface,
    borderRadius: theme.radii.card,
    paddingVertical: 4,
    paddingHorizontal: 14,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 64, paddingVertical: 8 },
  pressed: { opacity: 0.7 },
  divider: { position: 'absolute', top: 0, left: 56, right: 0, height: 1, backgroundColor: theme.color.divider },
  circle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: theme.color.tabActiveBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  texts: { flex: 1, minWidth: 0 },
  title: { ...theme.type.strong, color: theme.color.text },
  desc: { fontSize: 15, lineHeight: 20, color: theme.color.textMuted },
}));
