import { Pressable, ScrollView, StyleSheet } from 'react-native';
import { Text } from './ui/Text';
import { theme } from '../theme';

/** A row of large, tappable choices. Scrolls sideways when it does not fit. */
export function Chips<T extends string>({
  options,
  selected,
  onToggle,
  wrap = false,
}: {
  options: { value: T; label: string }[];
  selected: T[];
  onToggle: (value: T) => void;
  wrap?: boolean;
}) {
  const chips = options.map((o) => {
    const on = selected.includes(o.value);
    return (
      <Pressable
        key={o.value}
        accessibilityRole="button"
        accessibilityState={{ selected: on }}
        onPress={() => onToggle(o.value)}
        style={[styles.chip, on && styles.on]}
      >
        <Text style={[styles.text, on && styles.onText]}>{o.label}</Text>
      </Pressable>
    );
  });
  if (wrap)
    return (
      <ScrollView contentContainerStyle={styles.wrap} scrollEnabled={false}>
        {chips}
      </ScrollView>
    );
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {chips}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: theme.space.sm, paddingVertical: theme.space.xs },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.space.sm, paddingVertical: theme.space.xs },
  chip: {
    minHeight: theme.touch - 8,
    paddingHorizontal: theme.space.md,
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: theme.color.primary,
    backgroundColor: theme.color.surface,
    justifyContent: 'center',
  },
  on: { backgroundColor: theme.color.primary },
  text: { fontSize: theme.font.small, color: theme.color.primary, fontWeight: '600' },
  onText: { color: theme.color.onPrimary },
});
