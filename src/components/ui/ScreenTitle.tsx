import { StyleSheet } from 'react-native';
import { theme } from '../../theme';
import { Text } from './Text';

/** The big title at the top of a screen (30/800). */
export function ScreenTitle({ title }: { title: string }) {
  return (
    <Text accessibilityRole="header" style={styles.title}>
      {title}
    </Text>
  );
}

const styles = StyleSheet.create({
  title: { ...theme.type.display, color: theme.color.text, marginBottom: 4 },
});
