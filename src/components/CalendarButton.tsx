import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { Label } from './ui/Label';
import { Text } from './ui/Text';
import type { Appointment } from '../features/appointments/store';
import { appointmentCalendarState, calendarSettings, setAppointmentInCalendar } from '../features/calendar/sync';
import { useI18n } from '../i18n/I18nProvider';
import { theme, themed } from '../theme';

/** On one appointment: "Dodaj u Google kalendar", or that it is there and how to take it out. */
export function CalendarButton({ appt }: { appt: Appointment }) {
  const db = useSQLiteContext();
  const { t, lang } = useI18n();
  const [state, setState] = useState<{ on: boolean; auto: boolean; wanted: boolean; inCalendar: boolean } | null>(null);

  const load = useCallback(() => {
    Promise.all([calendarSettings(db), appointmentCalendarState(db, appt.id)])
      .then(([s, a]) => setState({ on: s.on, auto: s.auto, ...a }))
      .catch((e) => console.warn('Reading the calendar state failed', e));
  }, [db, appt.id]);
  useFocusEffect(load);

  if (!state) return null;
  if (appt.approx) return <Text style={styles.note}>{t('cal.approx')}</Text>;

  const inside = state.inCalendar || (state.on && (state.auto || state.wanted));
  if (inside) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityHint={state.auto ? t('cal.autoHint') : undefined}
        style={styles.small}
        onPress={async () => {
          if (state.auto) router.push('/calendar');
          else {
            await setAppointmentInCalendar(db, appt.id, false, lang);
            load();
          }
        }}
      >
        <Label icon="check" style={styles.smallText}>
          {state.auto ? t('cal.inCalendar') : t('cal.removeOne')}
        </Label>
      </Pressable>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      style={styles.small}
      onPress={async () => {
        if (!state.on) {
          router.push({ pathname: '/calendar', params: { add: String(appt.id) } });
          return;
        }
        await setAppointmentInCalendar(db, appt.id, true, lang);
        load();
      }}
    >
      <Label icon="today" style={styles.smallText}>
        {t('cal.addOne')}
      </Label>
    </Pressable>
  );
}

const styles = themed(() => StyleSheet.create({
  small: {
    minHeight: theme.touchMin,
    paddingHorizontal: theme.space.md,
    borderRadius: 24,
    borderWidth: 2,
    borderColor: theme.color.primary,
    justifyContent: 'center',
  },
  smallText: { ...theme.type.strong, color: theme.color.primary },
  note: { ...theme.type.small, fontWeight: '400', color: theme.color.textMuted },
}));
