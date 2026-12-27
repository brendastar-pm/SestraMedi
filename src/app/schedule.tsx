import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useContext, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { Text } from '../components/ui/Text';
import { Chips } from '../components/Chips';
import { AppointmentCard } from '../components/AppointmentCard';
import { Badge } from '../components/ui/Badge';
import { Icon, type IconName } from '../components/ui/Icon';
import { listAppointments, syncReferralAppointments, type Appointment } from '../features/appointments/store';
import { disableReminders, enableReminders, remindersEnabled, rescheduleReminders } from '../features/therapy/notify';
import {
  addDays,
  dayPlan,
  dayTitle,
  isoDate,
  partOfDay,
  weekOf,
  weekTitle,
  type DayPart,
  type DayPlan,
} from '../features/therapy/day';
import { KIND_ICON_NAME, reasonText } from '../features/therapy/labels';
import { listTherapy, readTherapyFromNewDocuments, type TherapyItem, syncPrescribing } from '../features/therapy/store';
import { GpReminder } from '../components/GpReminder';
import { DayLog, DoseControls, VisitControls } from '../components/DoseControls';
import { DateField } from '../components/ui/DateField';
import { formatDmy, parseDmy } from '../features/forms/datetime';
import { dayProgress, type DoseLogEntry } from '../features/therapy/adherence';
import { listDoseLog } from '../features/therapy/doses';
import { useI18n } from '../i18n/I18nProvider';
import { theme, themed } from '../theme';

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
  const [log, setLog] = useState<DoseLogEntry[]>([]);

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

  const loadAll = useCallback(() => {
    readTherapyFromNewDocuments(db)
      .then(() => syncPrescribing(db))
      .then(() => Promise.all([listTherapy(db), syncReferralAppointments(db).then(() => listAppointments(db))]))
      .then(([all, appts]) => {
        setItems(all);
        setAppointments(appts);
        return Promise.all([remindersEnabled(db), rescheduleReminders(db, lang)]);
      })
      .then(([on]) => setReminders(on))
      .catch((e) => console.warn('Loading schedule failed', e));
  }, [db, lang]);
  const dayIso = isoDate(date);
  const loadLog = useCallback(() => {
    listDoseLog(db, dayIso)
      .then(setLog)
      .catch((e) => console.warn('Loading the dose log failed', e));
  }, [db, dayIso]);
  useFocusEffect(loadAll);
  useFocusEffect(loadLog);
  // After a dose or a visit is marked: the reminders change too (a dose taken is not reminded).
  const reload = useCallback(() => {
    loadLog();
    loadAll();
  }, [loadLog, loadAll]);

  if (!items) return null;
  const today = new Date();
  const isToday = isoDate(date) === isoDate(today);
  const step = mode === 'day' ? 1 : 7;
  const inThisWeek = weekOf(date).some((d) => isoDate(d) === isoDate(today));
  const big = mode === 'day' ? (isToday ? t('schedule.todayTitle') : dayTitle(date, lang).split(',')[0]) : weekTitle(date, lang);
  const sub = mode === 'day' ? (isToday ? dayTitle(date, lang) : dayTitle(date, lang).replace(/^[^,]+, /, '')).replace(/ \d{4}\.?$/, '') : null;

  async function toggleReminders() {
    if (reminders) {
      await disableReminders(db);
      setReminders(false);
      setReminderNote(null);
      return;
    }
    const r = await enableReminders(db, lang);
    setReminders(r !== 'no_notifications');
    setReminderNote(r === 'on' ? null : t(r === 'no_notifications' ? 'reminders.denied' : 'reminders.notExact'));
  }

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <View style={styles.top}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={mode === 'day' ? t('schedule.prevDay') : t('schedule.prevWeek')}
          style={styles.navButton}
          onPress={() => setDate(addDays(date, -step))}
        >
          <Icon name="back" />
        </Pressable>
        <View style={styles.titleBox}>
          {sub ? <Text style={styles.sub}>{sub}</Text> : null}
          <Text style={mode === 'day' ? styles.display : styles.weekTitle} accessibilityRole="header">
            {big}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={mode === 'day' ? t('schedule.nextDay') : t('schedule.nextWeek')}
          style={styles.navButton}
          onPress={() => setDate(addDays(date, step))}
        >
          <Icon name="chevron" />
        </Pressable>
      </View>
      {isToday ? <GpReminder items={items} /> : null}
      <DateField
        label={t('schedule.pickDay')}
        value={formatDmy(date)}
        onChange={(v) => {
          const d = parseDmy(v);
          if (d) {
            setDate(d);
            setMode('day');
          }
        }}
      />
      <View style={styles.modeRow}>
        <Chips
          options={[
            { value: 'day', label: t('schedule.viewDay') },
            { value: 'week', label: t('schedule.viewWeek') },
          ]}
          selected={[mode]}
          onToggle={(v) => setMode(v as Mode)}
        />
        {(mode === 'day' && !isToday) || (mode === 'week' && !inThisWeek) ? (
          <Pressable accessibilityRole="button" style={styles.todayButton} onPress={() => setDate(new Date())}>
            <Text style={styles.todayButtonText}>{t('schedule.backToToday')}</Text>
          </Pressable>
        ) : null}
      </View>

      {items.length === 0 && appointments.length === 0 ? <Text style={styles.empty}>{t('schedule.empty')}</Text> : null}

      {mode === 'day' ? (
        <DayLog.Provider value={{ date: dayIso, log, reload }}>
          <Day plan={dayPlan(items, appointments, date)} onChange={reload} />
        </DayLog.Provider>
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
                <Text style={[styles.weekDayTitle, current && styles.current]}>
                  {dayTitle(d, lang).replace(/ \d{4}\.?$/, '')}
                  {current ? ` · ${t('day.today')}` : ''}
                </Text>
                <Icon name="chevron" size={20} color={theme.color.textMuted} />
              </Pressable>
              <CompactDay plan={plan} />
            </View>
          );
        })
      )}

      {reminders !== null ? (
        <View style={styles.card}>
          <View style={styles.reminderRow}>
            <Icon name="bell" color={theme.color.attentionText} />
            <View style={styles.flex}>
              <Text style={styles.strong}>{t('reminders.toggle')}</Text>
              <Text style={styles.muted}>{t('reminders.hint')}</Text>
            </View>
            <Switch
              value={reminders}
              onValueChange={toggleReminders}
              accessibilityLabel={t('reminders.toggle')}
              trackColor={{ true: theme.color.primary, false: theme.color.border }}
              thumbColor={theme.color.surface}
            />
          </View>
          {reminderNote ? <Badge label={reminderNote} tone="attention" /> : null}
        </View>
      ) : null}
      <Text style={styles.note}>{t('schedule.note')}</Text>
    </ScrollView>
  );
}

const PARTS: { key: DayPart; icon: IconName; color: string }[] = themed(() => [
  { key: 'morning', icon: 'sun', color: theme.color.attention },
  { key: 'noon', icon: 'noon', color: theme.color.info },
  { key: 'evening', icon: 'moon', color: theme.color.text },
]);

function Day({ plan, onChange }: { plan: DayPlan<TherapyItem, Appointment>; onChange: () => void }) {
  const { t } = useI18n();
  const ctx = useContext(DayLog);
  const empty =
    !plan.timed.length && !plan.appointments.length && !plan.allDay.length && !plan.asNeeded.length && !plan.unknown.length;
  if (empty) return <Text style={styles.muted}>{t('schedule.nothing')}</Text>;
  const appts = [
    ...plan.appointments,
    ...plan.timed.flatMap((e) => ('appointment' in e ? [e.appointment] : [])),
  ];
  const therapy = plan.timed.flatMap((e) => ('therapy' in e ? [e] : []));
  // The doses of the day: medicines with a time, and those to take some time that day.
  const doses = [
    ...therapy.filter((e) => e.therapy.kind === 'medication').map((e) => ({ therapyId: e.therapy.id, planned: e.time })),
    ...[...plan.allDay, ...plan.unknown].filter((i) => i.kind === 'medication').map((i) => ({ therapyId: i.id, planned: '' })),
  ];
  const progress = ctx ? dayProgress(doses, ctx.date, ctx.log) : null;
  return (
    <>
      {progress && progress.total ? (
        <Text style={styles.progress} accessibilityLiveRegion="polite">
          {t('dose.progress').replace('{taken}', String(progress.taken)).replace('{total}', String(progress.total))}
        </Text>
      ) : null}
      {appts.map((a) => (
        <View key={`a${a.id}`} style={styles.visit}>
          <AppointmentCard a={a} />
          <VisitControls a={a} onChange={onChange} />
        </View>
      ))}
      {PARTS.map((p) => {
        const rows = therapy.filter((e) => partOfDay(e.time) === p.key);
        if (!rows.length) return null;
        return (
          <View key={p.key} style={styles.group}>
            <View style={styles.groupHead}>
              <Icon name={p.icon} size={20} color={p.color} />
              <Text accessibilityRole="header" style={styles.groupTitle}>{t(`daypart.${p.key}`)}</Text>
            </View>
            {rows.map((e, i) => (
              <Row key={`${e.therapy.id}-${e.time}`} item={e.therapy} time={e.time} first={i === 0} log />
            ))}
          </View>
        );
      })}
      <Group title={t('schedule.allDay')} items={plan.allDay} icon="clock" log />
      <Group title={t('schedule.asNeeded')} items={plan.asNeeded} icon="pill" />
      <Group title={t('schedule.check')} items={plan.unknown} icon="question" log />
    </>
  );
}

/** One item: icon, name and dose, how to take it; the time on the right; "Fleksibilno" when it can move. */
function Row({ item, time, first, log }: { item: TherapyItem; time?: string; first?: boolean; log?: boolean }) {
  const { t } = useI18n();
  const name = [item.name, item.dose].filter(Boolean).join(' ');
  return (
    <View style={[!first && styles.divider, styles.rowBox]}>
    <Pressable
      accessibilityRole="button"
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      onPress={() => open(item)}
    >
      <View style={styles.rowIcon}>
        <Icon name={KIND_ICON_NAME[item.kind]} size={22} />
      </View>
      <View style={styles.flex}>
        <Text style={styles.strong}>{[item.name, item.dose].filter(Boolean).join(' ')}</Text>
        <Text style={styles.muted}>{reasonText(item, t)}</Text>
        {time && !item.plan.fixed ? (
          <View style={styles.badge}>
            <Badge label={t('schedule.flexible')} tone="neutral" />
          </View>
        ) : null}
      </View>
      {time ? <Text style={styles.rowTime}>{time}</Text> : null}
    </Pressable>
      {log && item.kind === 'medication' ? <DoseControls therapyId={item.id} planned={time ?? ''} name={name} /> : null}
    </View>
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
    const last = rows[rows.length - 1];
    if (last && 'time' in last && last.time === e.time) last.names.push(e.therapy.name);
    else rows.push({ time: e.time, names: [e.therapy.name] });
  }
  const extra = [...plan.allDay, ...plan.asNeeded, ...plan.unknown];
  if (!rows.length && !extra.length) return <Text style={styles.muted}>{t('schedule.nothing')}</Text>;
  return (
    <View style={styles.compact}>
      {rows.map((r, i) =>
        'appointment' in r ? (
          <AppointmentCard key={`a${r.appointment.id}`} a={r.appointment} />
        ) : (
          <View key={`${r.time}-${i}`} style={[styles.compactRow, i > 0 && styles.divider]}>
            <Text style={styles.compactTime}>{r.time}</Text>
            <Text style={styles.compactNames}>{r.names.join(', ')}</Text>
          </View>
        ),
      )}
      {extra.length ? (
        <View style={[styles.compactRow, rows.length > 0 && styles.divider]}>
          <Text style={styles.compactTime}>{t('schedule.anyTime')}</Text>
          <Text style={styles.compactNames}>{extra.map((i) => i.name).join(', ')}</Text>
        </View>
      ) : null}
    </View>
  );
}

function open(item: TherapyItem) {
  router.push({ pathname: '/therapy/[id]', params: { id: String(item.id) } });
}

function Group({ title, items, icon, log }: { title: string; items: TherapyItem[]; icon: IconName; log?: boolean }) {
  if (!items.length) return null;
  return (
    <View style={styles.group}>
      <View style={styles.groupHead}>
        <Icon name={icon} size={20} color={theme.color.textMuted} />
        <Text accessibilityRole="header" style={styles.groupTitle}>{title}</Text>
      </View>
      {items.map((item, i) => (
        <Row key={item.id} item={item} first={i === 0} log={log} />
      ))}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  page: { padding: theme.space.md, gap: theme.space.gap, paddingBottom: theme.space.xl * 2 },
  top: { flexDirection: 'row', alignItems: 'center', gap: theme.space.sm },
  titleBox: { flex: 1 },
  sub: { ...theme.type.small, color: theme.color.textMuted },
  display: { ...theme.type.display, color: theme.color.text },
  weekTitle: { ...theme.type.title, color: theme.color.text },
  navButton: {
    width: theme.touchMin,
    height: theme.touchMin,
    borderRadius: theme.touchMin / 2,
    backgroundColor: theme.color.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' },
  todayButton: { minHeight: theme.touchMin, justifyContent: 'center', paddingHorizontal: theme.space.sm },
  todayButtonText: { ...theme.type.strong, color: theme.color.primary, textDecorationLine: 'underline' },
  empty: { ...theme.type.body, color: theme.color.text },
  note: { ...theme.type.small, fontWeight: '400', color: theme.color.textMuted },
  group: { backgroundColor: theme.color.surface, borderRadius: theme.radii.card, paddingHorizontal: theme.space.md, paddingTop: 8, paddingBottom: 6 },
  groupHead: { flexDirection: 'row', alignItems: 'center', gap: theme.space.sm, paddingTop: 8, paddingBottom: 2 },
  groupTitle: { fontSize: 16, fontWeight: '800', color: theme.color.text },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: theme.space.gap, paddingVertical: 10, minHeight: theme.touch },
  divider: { borderTopWidth: theme.stroke, borderTopColor: theme.color.divider },
  pressed: { opacity: 0.7 },
  rowBox: { paddingBottom: 6 },
  progress: { ...theme.type.strong, color: theme.color.text },
  visit: { gap: 4 },
  rowIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.color.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flex: { flex: 1, gap: 2, minWidth: 0 },
  strong: { ...theme.type.strong, color: theme.color.text },
  muted: { fontSize: 15, lineHeight: 20, color: theme.color.textMuted },
  badge: { paddingTop: 4 },
  rowTime: { fontSize: 16, fontWeight: '800', color: theme.color.text, paddingTop: 2 },
  current: { color: theme.color.primary },
  card: { backgroundColor: theme.color.surface, borderRadius: theme.radii.card, padding: theme.space.md, gap: theme.space.sm },
  reminderRow: { flexDirection: 'row', alignItems: 'center', gap: theme.space.gap },
  compact: { gap: 0, paddingHorizontal: theme.space.md, paddingVertical: 4, borderRadius: theme.radii.card, backgroundColor: theme.color.surface },
  compactRow: { flexDirection: 'row', gap: theme.space.gap, paddingVertical: 10 },
  compactTime: { width: 70, fontSize: 15, fontWeight: '800', color: theme.color.text },
  compactNames: { flex: 1, fontSize: 15, lineHeight: 20, color: theme.color.text },
  weekDay: { gap: theme.space.sm, marginTop: theme.space.sm },
  weekHeader: { minHeight: theme.touchMin, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  weekDayTitle: { ...theme.type.strong, color: theme.color.text },
}));
