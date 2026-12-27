import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { specialtyByKey } from '../features/appointments/parse';
import type { Appointment } from '../features/appointments/store';
import { addDays, isoDate } from '../features/therapy/day';
import { useI18n } from '../i18n/I18nProvider';
import { theme, themed } from '../theme';
import { Badge } from './ui/Badge';
import { Icon } from './ui/Icon';
import { Text } from './ui/Text';

/** "DANAS" / "SUTRA" / "12.12." above the time. */
function whenLabel(date: string, today: Date, t: (k: 'day.today' | 'day.tomorrow') => string): string {
  if (date === isoDate(today)) return t('day.today').toUpperCase();
  if (date === isoDate(addDays(today, 1))) return t('day.tomorrow').toUpperCase();
  const [, m, d] = date.split('-');
  return `${Number(d)}.${Number(m)}.`;
}

/** An appointment: when on the left, who and where on the right (design system "Termin"). */
export function AppointmentCard({ a, note }: { a: Appointment; note?: string }) {
  const { t, lang } = useI18n();
  const s = specialtyByKey(a.specialty);
  const spec = s ? (lang === 'sr' ? s.sr : s.en) : null;
  const who = [spec ? spec[0].toUpperCase() + spec.slice(1) : null, a.doctor].filter(Boolean).join(', ') || t('schedule.appointment');
  const where = [a.institution, a.address].filter(Boolean).join(', ');
  return (
    <Pressable
      accessibilityRole="button"
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
      onPress={() => router.push({ pathname: '/appointments/[id]', params: { id: String(a.id) } })}
    >
      <View style={styles.when}>
        <Text style={styles.whenLabel}>{whenLabel(a.date, new Date(), t)}</Text>
        <Text style={styles.time}>{a.time ?? '—'}</Text>
      </View>
      <View style={styles.body}>
        <Text style={styles.who}>{who}</Text>
        {where ? (
          <View style={styles.where}>
            <Icon name="pin" size={16} color={theme.color.textMuted} />
            <Text style={styles.whereText}>{where}</Text>
          </View>
        ) : null}
        {a.approx ? <Badge label={t('visit.approx')} tone="attention" icon="clock" /> : null}
        {note ? <Badge label={note} tone="info" /> : null}
      </View>
    </Pressable>
  );
}

const styles = themed(() => StyleSheet.create({
  card: {
    flexDirection: 'row',
    gap: 14,
    padding: 14,
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radii.card,
    backgroundColor: theme.color.surface,
    alignItems: 'flex-start',
  },
  pressed: { opacity: 0.85 },
  when: {
    width: 64,
    alignItems: 'center',
    paddingVertical: 6,
    borderRadius: theme.radii.chip,
    backgroundColor: theme.color.infoBg,
  },
  whenLabel: { fontSize: 13, fontWeight: '800', color: theme.color.infoText },
  time: { fontSize: 19, fontWeight: '800', color: theme.color.text },
  body: { flex: 1, gap: 4, minWidth: 0 },
  who: { ...theme.type.strong, color: theme.color.text },
  where: { flexDirection: 'row', gap: 4, alignItems: 'flex-start' },
  whereText: { flex: 1, fontSize: 15, lineHeight: 20, color: theme.color.textMuted },
}));
