import type { ComponentProps } from 'react';
import { StyleSheet, Text as RNText, TextInput as RNTextInput } from 'react-native';
import { theme } from '../../theme';

/**
 * Text and TextInput in the Amiva font (Nunito). The font is built into the app; fontWeight picks
 * the matching face (400, 600, 700, 800). React 19 passes `ref` as an ordinary prop.
 */
const font = { fontFamily: theme.fontFamily };

export function Text({ style, ...props }: ComponentProps<typeof RNText>) {
  return <RNText {...props} style={[font, style]} />;
}

/** A field's edge is always 3:1 against the page (WCAG 1.4.11), whatever the screen's style says. */
export function TextInput({ style, ...props }: ComponentProps<typeof RNTextInput>) {
  const flat = StyleSheet.flatten(style) ?? {};
  const edged = flat.borderWidth || flat.borderBottomWidth ? { borderColor: theme.color.inputBorder } : null;
  return (
    <RNTextInput placeholderTextColor={theme.color.textMuted} {...props} style={[font, style, edged]} />
  );
}
