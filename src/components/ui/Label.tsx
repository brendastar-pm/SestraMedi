import { StyleSheet, View, type StyleProp, type TextStyle } from 'react-native';
import type { ReactNode } from 'react';
import { theme, themed } from '../../theme';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

/** A line icon in front of text, in the text's colour (instead of an emoji). */
export function Label({
  icon,
  style,
  color,
  children,
}: {
  icon: IconName;
  style?: StyleProp<TextStyle>;
  color?: string;
  children: ReactNode;
}) {
  const flat = StyleSheet.flatten(style) ?? {};
  const c = color ?? (typeof flat.color === 'string' ? flat.color : theme.color.text);
  const size = Math.round(Math.min(24, Math.max(18, (flat.fontSize ?? 18) + 2)));
  return (
    <View style={styles.row}>
      <Icon name={icon} size={size} color={c} />
      <Text style={[style, styles.text]}>{children}</Text>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  text: { flexShrink: 1 },
}));
