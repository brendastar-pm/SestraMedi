import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from './ui/Text';
import { theme, themed } from '../theme';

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
      // A plain wrapping row: a ScrollView here, inside the chat's list, could grow without end.
      <View style={styles.wrap}>{chips}</View>
    );
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {chips}
    </ScrollView>
  );
}

const styles = themed(() => StyleSheet.create({
  row: { gap: theme.space.sm, paddingVertical: theme.space.xs },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.space.sm, paddingVertical: theme.space.xs },
  chip: {
    minHeight: 40,
    paddingHorizontal: theme.space.md,
    borderRadius: 20,
    borderWidth: theme.stroke,
    borderColor: theme.color.border,
    backgroundColor: theme.color.surface,
    justifyContent: 'center',
  },
  on: { backgroundColor: theme.color.text, borderColor: theme.color.text },
  text: { fontSize: 15, color: theme.color.text, fontWeight: '700' },
  onText: { color: theme.color.onPrimary },
}));
