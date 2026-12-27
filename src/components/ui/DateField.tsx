import { useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { formatDmy, monthGrid, parseDmy } from '../../features/forms/datetime';
import { useI18n } from '../../i18n/I18nProvider';
import { theme, themed } from '../../theme';
import { Icon } from './Icon';
import { Text } from './Text';
import { useReduceMotion } from './useReduceMotion';

const MONTHS = {
  sr: ['januar', 'februar', 'mart', 'april', 'maj', 'jun', 'jul', 'avgust', 'septembar', 'oktobar', 'novembar', 'decembar'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
};
const WEEKDAYS = { sr: ['Po', 'Ut', 'Sr', 'Če', 'Pe', 'Su', 'Ne'], en: ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'] };

/** A date field that opens a calendar (today first), shown as dd.mm.yyyy. Nothing to type. */
export function DateField({
  label,
  value,
  onChange,
  hint,
  error,
}: {
  label: string;
  /** dd.mm.yyyy or '' */
  value: string;
  onChange: (value: string) => void;
  hint?: string;
  error?: string;
}) {
  const { t, lang } = useI18n();
  const reduceMotion = useReduceMotion();
  const [open, setOpen] = useState(false);
  const picked = parseDmy(value);
  const start = picked ?? new Date();
  const [shown, setShown] = useState({ y: start.getFullYear(), m: start.getMonth() });
  const today = new Date();

  function openCalendar() {
    const d = parseDmy(value) ?? new Date();
    setShown({ y: d.getFullYear(), m: d.getMonth() });
    setOpen(true);
  }
  function move(n: number) {
    const d = new Date(shown.y, shown.m + n, 1);
    setShown({ y: d.getFullYear(), m: d.getMonth() });
  }
  function choose(day: number) {
    onChange(formatDmy(new Date(shown.y, shown.m, day)));
    setOpen(false);
  }
  const same = (d: Date | undefined, day: number) =>
    !!d && d.getFullYear() === shown.y && d.getMonth() === shown.m && d.getDate() === day;

  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value || t('date.none')}`}
        accessibilityHint={t('date.open')}
        onPress={openCalendar}
        style={[styles.box, error ? styles.boxError : null]}
      >
        <Text style={[styles.value, !value && styles.placeholder]}>{value || t('date.choose')}</Text>
        <Icon name="today" color={theme.color.primary} />
      </Pressable>
      {error ? <Text style={styles.error}>{error}</Text> : hint ? <Text style={styles.hint}>{hint}</Text> : null}

      <Modal visible={open} transparent animationType={reduceMotion ? 'none' : 'fade'} onRequestClose={() => setOpen(false)}>
        <Pressable accessibilityRole="button" style={styles.backdrop} onPress={() => setOpen(false)} accessibilityLabel={t('cancel')} />
        <View style={styles.sheet}>
          <View style={styles.head}>
            <Pressable accessibilityRole="button" accessibilityLabel={t('date.prev')} onPress={() => move(-1)} style={styles.nav}>
              <Icon name="back" />
            </Pressable>
            <Text style={styles.month} accessibilityRole="header">
              {MONTHS[lang][shown.m]} {shown.y}.
            </Text>
            <Pressable accessibilityRole="button" accessibilityLabel={t('date.next')} onPress={() => move(1)} style={styles.nav}>
              <Icon name="chevron" />
            </Pressable>
          </View>
          <View style={styles.week}>
            {WEEKDAYS[lang].map((w) => (
              <Text key={w} style={styles.weekday}>
                {w}
              </Text>
            ))}
          </View>
          {monthGrid(shown.y, shown.m).map((week, i) => (
            <View key={i} style={styles.week}>
              {week.map((day, j) =>
                day ? (
                  <Pressable
                    key={j}
                    accessibilityRole="button"
                    accessibilityLabel={`${day}. ${MONTHS[lang][shown.m]} ${shown.y}.`}
                    accessibilityState={{ selected: same(picked, day) }}
                    onPress={() => choose(day)}
                    style={[styles.day, same(today, day) && styles.today, same(picked, day) && styles.picked]}
                  >
                    <Text style={[styles.dayText, same(picked, day) && styles.pickedText]}>{day}</Text>
                  </Pressable>
                ) : (
                  <View key={j} style={styles.day} />
                ),
              )}
            </View>
          ))}
          <View style={styles.actions}>
            <Pressable accessibilityRole="button" style={styles.action} onPress={() => setOpen(false)}>
              <Text style={styles.actionText}>{t('cancel')}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              style={styles.action}
              onPress={() => {
                onChange(formatDmy(today));
                setOpen(false);
              }}
            >
              <Text style={[styles.actionText, styles.primaryText]}>{t('date.today')}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  field: { gap: 4 },
  label: { ...theme.type.label, color: theme.color.textMuted },
  box: {
    minHeight: theme.touch,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: theme.space.md,
    borderRadius: 16,
    borderWidth: theme.stroke,
    borderColor: theme.color.border,
    backgroundColor: theme.color.surface,
  },
  boxError: { borderColor: theme.color.danger, borderWidth: 2 },
  value: { ...theme.type.body, color: theme.color.text },
  placeholder: { color: theme.color.textMuted },
  hint: { fontSize: 15, lineHeight: 20, color: theme.color.textMuted },
  error: { fontSize: 15, lineHeight: 20, color: theme.color.danger, fontWeight: '700' },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(20,50,58,0.35)' },
  sheet: {
    marginTop: 'auto',
    marginBottom: 'auto',
    marginHorizontal: theme.space.md,
    padding: theme.space.md,
    borderRadius: theme.radii.card,
    backgroundColor: theme.color.surface,
    gap: 4,
  },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  nav: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.color.background },
  month: { ...theme.type.strong, color: theme.color.text },
  week: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', ...theme.type.label, color: theme.color.textMuted, paddingVertical: 4 },
  day: { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22 },
  today: { borderWidth: 2, borderColor: theme.color.primary },
  picked: { backgroundColor: theme.color.primary },
  dayText: { fontSize: 17, fontWeight: '700', color: theme.color.text },
  pickedText: { color: theme.color.onPrimary },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: theme.space.sm, marginTop: 4 },
  action: { minHeight: 48, paddingHorizontal: theme.space.md, justifyContent: 'center' },
  actionText: { fontSize: 17, fontWeight: '800', color: theme.color.text },
  primaryText: { color: theme.color.primary },
}));
