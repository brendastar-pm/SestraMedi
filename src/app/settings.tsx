import { ScrollView, StyleSheet } from 'react-native';
import { MenuList, type MenuItem } from '../components/MenuList';
import { ScreenTitle } from '../components/ui/ScreenTitle';
import { useI18n } from '../i18n/I18nProvider';
import { theme, themed } from '../theme';

const ITEMS: MenuItem[] = [
  { label: 'section.privacy', desc: 'settings.desc.privacy', href: '/privacy', icon: 'lock' },
  { label: 'section.display', desc: 'settings.desc.display', href: '/display', icon: 'textSize' },
  { label: 'section.language', desc: 'settings.desc.language', href: '/language', icon: 'globe' },
  { label: 'section.calendar', desc: 'settings.desc.calendar', href: '/calendar', icon: 'today' },
  { label: 'section.alarms', desc: 'settings.desc.alarms', href: '/alarms', icon: 'bell' },
];

/** Privacy and data (including the speech model, "glas") and language. */
export default function SettingsScreen() {
  const { t } = useI18n();
  return (
    <ScrollView contentContainerStyle={styles.page}>
      <ScreenTitle title={t('section.settings')} />
      <MenuList items={ITEMS} />
    </ScrollView>
  );
}

const styles = themed(() => StyleSheet.create({
  page: { padding: theme.space.md, gap: theme.space.gap },
}));
