import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { theme, themed } from '../../theme';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

type Variant = 'primary' | 'secondary' | 'text' | 'danger';

/** Design system buttons: main (petrol), secondary (outline), text. 56 dp; 52 dp inside a card. */
export function Button({
  label,
  onPress,
  variant = 'primary',
  icon,
  compact,
  disabled,
  style,
  accessibilityLabel,
}: {
  label: string;
  onPress?: () => void;
  variant?: Variant;
  icon?: IconName;
  /** Inside a card: 52 dp and not full width. */
  compact?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  const color =
    variant === 'primary' ? theme.color.onPrimary : variant === 'text' ? theme.color.primary : variant === 'danger' ? theme.color.danger : theme.color.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        compact ? styles.compact : styles.full,
        styles[variant],
        disabled && styles.disabled,
        pressed && styles.pressed,
        style,
      ]}
    >
      <View style={styles.row}>
        {icon ? <Icon name={icon} size={22} color={color} /> : null}
        <Text style={[styles.label, { color }, variant === 'text' && styles.underline]}>{label}</Text>
      </View>
    </Pressable>
  );
}

const styles = themed(() => StyleSheet.create({
  base: { justifyContent: 'center', alignItems: 'center', paddingHorizontal: 22 },
  full: { minHeight: theme.touch, borderRadius: theme.radii.button, alignSelf: 'stretch' },
  compact: { minHeight: 52, borderRadius: 26, alignSelf: 'flex-start' },
  primary: { backgroundColor: theme.color.primary },
  secondary: { backgroundColor: theme.color.surface, borderWidth: 2, borderColor: theme.color.text },
  danger: { backgroundColor: theme.color.surface, borderWidth: 2, borderColor: theme.color.danger },
  text: { backgroundColor: 'transparent', minHeight: theme.touchMin },
  disabled: { opacity: 0.45 },
  pressed: { opacity: 0.8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: theme.space.sm },
  label: { fontSize: 18, fontWeight: '800', textAlign: 'center' },
  underline: { textDecorationLine: 'underline' },
}));
