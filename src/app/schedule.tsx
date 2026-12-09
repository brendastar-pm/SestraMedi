import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/ui/Text';
import { Chips } from '../components/Chips';
import { specialtyByKey } from '../features/appointments/parse';
import { listAppointments, syncReferralAppointments, type Appointment } from '../features/appointments/store';
import { disableReminders, enableReminders, remindersEnabled, rescheduleReminders } from '../features/therapy/notify';
import { addDays, dayPlan, dayTitle, isoDate, weekOf, weekTitle, type DayPlan } from '../features/therapy/day';
import { KIND_ICON, reasonText } from '../features/therapy/labels';
import { listTherapy, readTherapyFromNewDocuments, type TherapyItem } from '../features/therapy/store';
import { useI18n } from '../i18n/I18nProvider';
import { theme } from '../theme';

type Mode = 'day' | 'week';

function fromParam(iso: string | undefined): Date | undefined {
  const m = iso?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : undefined;
}

/** The suggested schedule for any day or week: therapy from the doctor's instructions, and appointments. */
export default function ScheduleScreen() {
  const db = useSQLiteContext();
  const { t, lang } = useI18n();
  const [items, setItems] = useState<TherapyItem[] | null>(null);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const params = useLocalSearchParams<{ date?: string; time?: string }>();
  const [date, setDate] = useState(() => fromParam(params.date) ?? new Date());
  const [mode, setMode] = useState<Mode>('day');
  const [reminders, setReminders] = useState<boolean | null>(null);
  const [reminderNote, setReminderNote] = useState<string | null>(null);

  // Opened from a reminder: show that day (adjusted while rendering, not in an effect).
  const [shownParam, setShownParam] = useState(params.date);
  if (params.date !== shownParam) {
    setShownParam(params.date);
    const d = fromParam(params.date);
    if (d) {
      setDate(d);
      setMode('day');
    }
  }

  useFocusEffect(
    useCallback(() => {
      readTherapyFromNewDocuments(db)
        .then(() => Promise.all([listTherapy(db), syncReferralAppointments(db).then(() => listAppointments(db))]))
        .then(([all, appts]) => {
          setItems(all);
          setAppointments(appts);
          return Promise.all([remindersEnabled(db), rescheduleReminders(db, lang)]);
        })
        .then(([on]) => setReminders(on))
        .catch((e) => console.warn('Loading schedule failed', e));
    }, [db, lang]),
  );

  if (!items) return null;
  const today = new Date();
  const isToday = isoDate(date) === isoDate(today);
  const step = mode === 'day' ? 1 : 7;
  const title = mode === 'day' ? dayTitle(date, lang) : weekTitle(date, lang);
  const inThisWeek = weekOf(date).some((d) => isoDate(d) === isoDate(today));

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Chips
        options={[
          { value: 'day', label: t('schedule.viewDay') },
          { value: 'week', label: t('schedule.viewWeek') },
        ]}
        selected={[mode]}
        onToggle={(v) => setMode(v as Mode)}
      />
      <View style={styles.nav}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={mode === 'day' ? t('schedule.prevDay') : t('schedule.prevWeek')}
          style={styles.navButton}
          onPress={() => setDate(addDays(date, -step))}
        >
          <Text style={styles.navText}>‹</Text>
        </Pressable>
        <View style={styles.navTitle}>
          <Text style={styles.date}>{title}</Text>
          {mode === 'day' && isToday ? <Text style={styles.todayTag}>{t('day.today')}</Text> : null}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={mode === 'day' ? t('schedule.nextDay') : t('schedule.nextWeek')}
          style={styles.navButton}
          onPress={() => setDate(addDays(date, step))}
        >
          <Text style={styles.navText}>›</Text>
        </Pressable>
      </View>
      {(mode === 'day' && !isToday) || (mode === 'week' && !inThisWeek) ? (
        <Pressable accessibilityRole="button" style={styles.todayButton} onPress={() => setDate(new Date())}>
          <Text style={styles.todayButtonText}>{t('schedule.backToToday')}</Text>
        </Pressable>
      ) : null}
      <Text style={styles.note}>{t('schedule.note')}</Text>
      {reminders !== null ? (
        <Pressable
          accessibilityRole="switch"
          accessibilityState={{ checked: reminders }}
          style={styles.reminders}
          onPress={async () => {
            if (reminders) {
              await disableReminders(db);
              setReminders(false);
              setReminderNote(null);
              return;
            }
            const r = await enableReminders(db, lang);
            setReminders(r !== 'no_notifications');
            setReminderNote(
              r === 'on' ? null : t(r === 'no_notifications' ? 'reminders.denied' : 'reminders.notExact'),
            );
          }}
        >
          <Text style={styles.remindersText}>
            {reminders ? '🔔' : '🔕'} {t('reminders.toggle')}: {reminders ? t('reminders.on') : t('reminders.off')}
          </Text>
          <Text style={styles.reason}>{t('reminders.hint')}</Text>
        </Pressable>
      ) : null}
      {reminderNote ? <Text style={styles.warnText}>{reminderNote}</Text> : null}
      {items.length === 0 && appointments.length === 0 ? <Text style={styles.empty}>{t('schedule.empty')}</Text> : null}

      {mode === 'day' ? (
        <Day plan={dayPlan(items, appointments, date)} />
      ) : (
        weekOf(date).map((d) => {
          const plan = dayPlan(items, appointments, d);
          const current = isoDate(d) === isoDate(today);
          return (
            <View key={isoDate(d)} style={styles.weekDay}>
              <Pressable
                accessibilityRole="button"
                accessibilityHint={t('schedule.openDay')}
                style={styles.weekHeader}
                onPress={() => {
                  setDate(d);
                  setMode('day');
                }}
              >
                <Text style={[styles.heading, current && styles.current]}>
                  {dayTitle(d, lang).replace(/ \d{4}\.?$/, '')}
                  {current ? ` (${t('day.today')})` : ''} ›
                </Text>
              </Pressable>
              <Day plan={plan} compact />
            </View>
          );
        })
      )}
    </ScrollView>
  );
}

function Day({ plan, compact = false }: { plan: DayPlan<TherapyItem, Appointment>; compact?: boolean }) {
  const { t } = useI18n();
  const empty =
    !plan.timed.length &&
    !plan.appointments.length &&
    !plan.allDay.length &&
    !plan.asNeeded.length &&
    !plan.unknown.length;
  if (empty) return <Text style={styles.reason}>{t('schedule.nothing')}</Text>;
  if (compact) return <CompactDay plan={plan} />;
  return (
    <>
      {plan.appointments.map((a) => (
        <AppointmentRow key={`a${a.id}`} a={a} />
      ))}
      {plan.timed.map((e, i) =>
        'appointment' in e ? (
          <AppointmentRow key={`a${e.appointment.id}`} a={e.appointment} />
        ) : (
          <Pressable
            key={`${e.therapy.id}-${e.time}-${i}`}
            accessibilityRole="button"
            style={styles.entry}
            onPress={() => open(e.therapy)}
          >
            <Text style={styles.time}>{e.time}</Text>
            <View style={styles.body}>
              <Text style={styles.name}>
                {KIND_ICON[e.therapy.kind]} {[e.therapy.name, e.therapy.dose].filter(Boolean).join(' ')}
              </Text>
              {compact ? null : (
                <>
                  <Badge item={e.therapy} />
                  <Text style={styles.reason}>{reasonText(e.therapy, t)}</Text>
                </>
              )}
            </View>
          </Pressable>
        ),
      )}
      <Group title={t('schedule.allDay')} items={plan.allDay} compact={compact} />
      <Group title={t('schedule.asNeeded')} items={plan.asNeeded} compact={compact} />
      <Group title={t('schedule.check')} items={plan.unknown} compact={compact} />
    </>
  );
}

/** The week view: one line per time with all its items, so a week fits on a few screens. */
function CompactDay({ plan }: { plan: DayPlan<TherapyItem, Appointment> }) {
  const { t } = useI18n();
  const rows: ({ time: string; names: string[] } | { appointment: Appointment })[] = [];
  for (const a of plan.appointments) rows.push({ appointment: a });
  for (const e of plan.timed) {
    if ('appointment' in e) {
      rows.push({ appointment: e.appointment });
      continue;
    }
    const name = `${KIND_ICON[e.therapy.kind]} ${e.therapy.name}`;
    const last = rows[rows.length - 1];
    if (last && 'time' in last && last.time === e.time) last.names.push(name);
    else rows.push({ time: e.time, names: [name] });
  }
  const extra = [...plan.allDay, ...plan.asNeeded, ...plan.unknown];
  return (
    <View style={styles.compact}>
      {rows.map((r, i) =>
        'appointment' in r ? (
          <AppointmentRow key={`a${r.appointment.id}`} a={r.appointment} />
        ) : (
          <View key={`${r.time}-${i}`} style={styles.compactRow}>
            <Text style={styles.compactTime}>{r.time}</Text>
            <Text style={styles.compactNames}>{r.names.join(', ')}</Text>
          </View>
        ),
      )}
      {extra.length ? (
        <View style={styles.compactRow}>
          <Text style={styles.compactTime}>{t('schedule.anyTime')}</Text>
          <Text style={styles.compactNames}>{extra.map((i) => `${KIND_ICON[i.kind]} ${i.name}`).join(', ')}</Text>
        </View>
      ) : null}
    </View>
  );
}

function AppointmentRow({ a }: { a: Appointment }) {
  const { t, lang } = useI18n();
  const s = specialtyByKey(a.specialty);
  const who = [a.doctor, s ? (lang === 'sr' ? s.sr : s.en) : null].filter(Boolean).join(', ');
  return (
    <Pressable
      accessibilityRole="button"
      style={[styles.entry, styles.appointment]}
      onPress={() => router.push({ pathname: '/appointments/[id]', params: { id: String(a.id) } })}
    >
      <Text style={styles.time}>{a.time ?? '—'}</Text>
      <View style={styles.body}>
        <Text style={styles.name}>
          🩺 {t('schedule.appointment')}
          {who ? `: ${who}` : ''}
        </Text>
        {a.institution ? <Text style={styles.reason}>{a.institution}</Text> : null}
      </View>
    </Pressable>
  );
}

function open(item: TherapyItem) {
  router.push({ pathname: '/therapy/[id]', params: { id: String(item.id) } });
}

function Badge({ item }: { item: TherapyItem }) {
  const { t } = useI18n();
  const flexible = !item.plan.fixed;
  return (
    <Text style={[styles.badge, flexible ? styles.flexible : styles.fixed]}>
      {flexible ? t('schedule.flexible') : t('schedule.fixed')}
    </Text>
  );
}

function Group({ title, items, compact }: { title: string; items: TherapyItem[]; compact?: boolean }) {
  if (!items.length) return null;
  return (
    <View style={styles.group}>
      <Text style={compact ? styles.subheading : styles.heading}>{title}</Text>
      {items.map((item) => (
        <Pressable key={item.id} accessibilityRole="button" style={styles.entry} onPress={() => open(item)}>
          <View style={styles.body}>
            <Text style={styles.name}>
              {KIND_ICON[item.kind]} {[item.name, item.dose].filter(Boolean).join(' ')}
            </Text>
          </View>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { padding: theme.space.md, gap: theme.space.sm, paddingBottom: theme.space.lg * 2 },
  date: { fontSize: theme.font.body + 2, fontWeight: '700', color: theme.color.text, textAlign: 'center' },
  note: { fontSize: theme.font.small, color: theme.color.textMuted, marginBottom: theme.space.sm },
  empty: { fontSize: theme.font.body, color: theme.color.text },
  entry: {
    minHeight: theme.touch + 8,
    flexDirection: 'row',
    gap: theme.space.md,
    padding: theme.space.md,
    borderRadius: theme.radius,
    backgroundColor: theme.color.surface,
  },
  time: { fontSize: theme.font.title, fontWeight: '700', color: theme.color.primary, width: 76 },
  body: { flex: 1, gap: 4 },
  name: { fontSize: theme.font.body, fontWeight: '600', color: theme.color.text },
  reason: { fontSize: theme.font.small, color: theme.color.textMuted },
  badge: {
    alignSelf: 'flex-start',
    fontSize: theme.font.small - 1,
    paddingHorizontal: theme.space.sm,
    paddingVertical: 2,
    borderRadius: 8,
    overflow: 'hidden',
  },
  flexible: { backgroundColor: '#DCEBFF', color: '#123E7A' },
  fixed: { backgroundColor: '#E6F2EF', color: theme.color.primary },
  group: { gap: theme.space.sm, marginTop: theme.space.md },
  heading: { fontSize: theme.font.title, fontWeight: '600', color: theme.color.text },
  subheading: { fontSize: theme.font.body, fontWeight: '600', color: theme.color.textMuted },
  current: { color: theme.color.primary },
  nav: { flexDirection: 'row', alignItems: 'center', gap: theme.space.sm },
  navButton: {
    width: theme.touch,
    height: theme.touch,
    borderRadius: theme.radius,
    borderWidth: 2,
    borderColor: theme.color.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navText: { fontSize: 32, color: theme.color.primary, fontWeight: '700', marginTop: -4 },
  navTitle: { flex: 1, alignItems: 'center' },
  todayTag: { fontSize: theme.font.small, color: theme.color.primary, fontWeight: '600' },
  todayButton: {
    minHeight: theme.touch,
    alignSelf: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.space.md,
  },
  todayButtonText: {
    fontSize: theme.font.body,
    color: theme.color.primary,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  appointment: { borderLeftWidth: 6, borderLeftColor: '#7A3E9D' },
  reminders: {
    minHeight: theme.touch,
    padding: theme.space.sm,
    borderRadius: theme.radius,
    borderWidth: 2,
    borderColor: theme.color.primary,
    justifyContent: 'center',
    gap: 2,
  },
  remindersText: { fontSize: theme.font.body, color: theme.color.primary, fontWeight: '600' },
  warnText: { fontSize: theme.font.small, color: '#8A5A00' },
  compact: { gap: 2, padding: theme.space.sm, borderRadius: theme.radius, backgroundColor: theme.color.surface },
  compactRow: { flexDirection: 'row', gap: theme.space.sm, paddingVertical: 4 },
  compactTime: { width: 76, fontSize: theme.font.small, fontWeight: '700', color: theme.color.primary },
  compactNames: { flex: 1, fontSize: theme.font.small, color: theme.color.text },
  weekDay: { gap: theme.space.sm, marginTop: theme.space.md },
  weekHeader: { minHeight: theme.touch, justifyContent: 'center' },
});
