import type { ComponentProps } from 'react';
import { StyleSheet, Text as RNText, TextInput as RNTextInput } from 'react-native';
import { phoneMultiplierCap, theme } from '../../theme';

/**
 * Text and TextInput in the Amiva font (Nunito). The font is built into the app; fontWeight picks
 * the matching face (400, 600, 700, 800). React 19 passes `ref` as an ordinary prop.
 *
 * "Veličina slova" (theme.textScale) enlarges every text on top of the phone's own letter size;
 * the two together stay at most MAX_TEXT_SCALE, so lines still wrap and screens still fit.
 */
const font = { fontFamily: theme.fontFamily };

function scaled(style: ComponentProps<typeof RNText>['style']) {
  const k = theme.textScale;
  if (k === 1) return null;
  const flat = StyleSheet.flatten(style) ?? {};
  // A text inside a text without its own size takes the outer (already larger) size.
  return {
    ...(typeof flat.fontSize === 'number' ? { fontSize: flat.fontSize * k } : null),
    ...(typeof flat.lineHeight === 'number' ? { lineHeight: flat.lineHeight * k } : null),
  };
}

export function Text({ style, maxFontSizeMultiplier, ...props }: ComponentProps<typeof RNText>) {
  return (
    <RNText
      maxFontSizeMultiplier={maxFontSizeMultiplier ?? phoneMultiplierCap(theme.textScale)}
      {...props}
      style={[font, style, scaled(style)]}
    />
  );
}

/** A field's edge is always 3:1 against the page (WCAG 1.4.11), whatever the screen's style says. */
export function TextInput({ style, maxFontSizeMultiplier, ...props }: ComponentProps<typeof RNTextInput>) {
  const flat = StyleSheet.flatten(style) ?? {};
  const edged =
    flat.borderWidth || flat.borderBottomWidth
      ? { borderColor: theme.color.inputBorder, ...(flat.borderWidth ? { borderWidth: Math.max(flat.borderWidth, theme.stroke) } : null) }
      : null;
  return (
    <RNTextInput
      placeholderTextColor={theme.color.textMuted}
      maxFontSizeMultiplier={maxFontSizeMultiplier ?? phoneMultiplierCap(theme.textScale)}
      {...props}
      style={[font, style, scaled(style as ComponentProps<typeof RNText>['style']), edged]}
    />
  );
}
