import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../components/ui/Text';
import { useI18n } from '../i18n/I18nProvider';
import type { Lang } from '../i18n/strings';
import { theme, themed } from '../theme';

const OPTIONS: { lang: Lang; label: string }[] = [
  { lang: 'sr', label: 'Srpski (latinica)' },
  { lang: 'en', label: 'English' },
];

export default function LanguageScreen() {
  const { lang, setLang } = useI18n();
  return (
    <View style={styles.list}>
      {OPTIONS.map((o) => (
        <Pressable
          key={o.lang}
          accessibilityRole="radio"
          accessibilityState={{ selected: lang === o.lang }}
          style={[styles.item, lang === o.lang && styles.selected]}
          onPress={() => {
            setLang(o.lang);
            router.back();
          }}
        >
          <Text style={styles.label}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  list: { padding: theme.space.md, gap: theme.space.sm },
  item: {
    minHeight: theme.touch + 8,
    justifyContent: 'center',
    paddingHorizontal: theme.space.lg,
    borderRadius: theme.radius,
    backgroundColor: theme.color.surface,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  selected: { borderColor: theme.color.primary },
  label: { fontSize: theme.font.body, color: theme.color.text },
}));
