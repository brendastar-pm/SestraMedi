import type { ComponentProps } from 'react';
import { Text as RNText, TextInput as RNTextInput } from 'react-native';
import { theme } from '../../theme';

/**
 * Text and TextInput in the Amiva font (Nunito). The font is built into the app; fontWeight picks
 * the matching face (400, 600, 700, 800). React 19 passes `ref` as an ordinary prop.
 */
const font = { fontFamily: theme.fontFamily };

export function Text({ style, ...props }: ComponentProps<typeof RNText>) {
  return <RNText {...props} style={[font, style]} />;
}

export function TextInput({ style, ...props }: ComponentProps<typeof RNTextInput>) {
  return <RNTextInput {...props} style={[font, style]} />;
}
