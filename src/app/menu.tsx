import { ScrollView, StyleSheet } from 'react-native';
import { MenuList, type MenuItem } from '../components/MenuList';
import { theme, themed } from '../theme';

const ITEMS: MenuItem[] = [
  { label: 'section.schedule', desc: 'menu.desc.schedule', href: '/schedule', icon: 'today' },
  { label: 'section.appointments', desc: 'menu.desc.appointments', href: '/appointments', icon: 'stethoscope' },
  { label: 'section.medications', desc: 'menu.desc.medications', href: '/therapy', icon: 'pill' },
  { label: 'section.documents', desc: 'menu.desc.documents', href: '/documents', icon: 'doc' },
  { label: 'section.reports', desc: 'menu.desc.reports', href: '/reports', icon: 'chart' },
  { label: 'section.questions', desc: 'menu.desc.questions', href: '/questions', icon: 'question' },
  { label: 'section.settings', desc: 'menu.desc.settings', href: '/settings', icon: 'gear' },
];

/** Everything except the chat lives behind the menu button. */
export default function MenuScreen() {
  return (
    <ScrollView contentContainerStyle={styles.page}>
      <MenuList items={ITEMS} fromModal />
    </ScrollView>
  );
}

const styles = themed(() => StyleSheet.create({
  page: { padding: theme.space.md },
}));
