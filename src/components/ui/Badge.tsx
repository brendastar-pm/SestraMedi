import { StyleSheet, View } from 'react-native';
import { theme, themed } from '../../theme';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

export type Tone = 'success' | 'attention' | 'error' | 'neutral' | 'info';

const TONES: Record<Tone, { bg: string; fg: string }> = themed(() => ({
  success: { bg: theme.color.successBg, fg: theme.color.successText },
  attention: { bg: theme.color.attentionBg, fg: theme.color.attentionText },
  error: { bg: theme.color.errorBg, fg: theme.color.danger },
  neutral: { bg: theme.color.neutralBg, fg: theme.color.text },
  info: { bg: theme.color.infoBg, fg: theme.color.infoText },
}));

/** A status label: a word and a colour, never colour alone. */
export function Badge({ label, tone = 'neutral', icon }: { label: string; tone?: Tone; icon?: IconName }) {
  const c = TONES[tone];
  return (
    // Jak kontrast: no tint behind the word, a frame in the word's colour instead.
    <View style={[styles.badge, { backgroundColor: c.bg }, theme.look === 'contrast' && { borderWidth: 2, borderColor: c.fg }]}>
      {icon ? <Icon name={icon} size={16} color={c.fg} strokeWidth={2.5} /> : null}
      <Text style={[styles.text, { color: c.fg }]}>{label}</Text>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingVertical: 5,
    paddingHorizontal: 12,
    borderRadius: theme.radii.chip,
  },
  text: { fontSize: 15, fontWeight: '700', lineHeight: 18 },
}));
