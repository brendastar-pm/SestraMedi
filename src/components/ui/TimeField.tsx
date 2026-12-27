import { StyleSheet, View } from 'react-native';
import { formatTimeDigits } from '../../features/forms/datetime';
import { theme, themed } from '../../theme';
import { Text, TextInput } from './Text';

/** A time typed as digits only on the number pad; the ":" comes by itself (0930 → 09:30). */
export function TimeField({
  label,
  value,
  onChange,
  hint,
  error,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
  error?: string;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={(v) => onChange(formatTimeDigits(v))}
        keyboardType="number-pad"
        inputMode="numeric"
        maxLength={5}
        placeholder="––:––"
        placeholderTextColor={theme.color.textMuted}
        style={[styles.input, error ? styles.inputError : null]}
      />
      {error ? <Text style={styles.error}>{error}</Text> : hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  field: { gap: 4 },
  label: { ...theme.type.label, color: theme.color.textMuted },
  input: {
    minHeight: theme.touch,
    width: 140,
    paddingHorizontal: theme.space.md,
    borderRadius: 16,
    borderWidth: theme.stroke,
    borderColor: theme.color.border,
    backgroundColor: theme.color.surface,
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: 1,
    color: theme.color.text,
  },
  inputError: { borderColor: theme.color.danger, borderWidth: 2 },
  hint: { fontSize: 15, lineHeight: 20, color: theme.color.textMuted },
  error: { fontSize: 15, lineHeight: 20, color: theme.color.danger, fontWeight: '700' },
}));
