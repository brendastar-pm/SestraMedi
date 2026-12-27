import { router, Stack, useLocalSearchParams } from 'expo-router';
import { calendarChanged } from '../../features/calendar/sync';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../../components/ui/Text';
import { Chips } from '../../components/Chips';
import { DateField } from '../../components/ui/DateField';
import { TimeField } from '../../components/ui/TimeField';
import { checkTime, timeToField } from '../../features/forms/datetime';
import { normalizeDate, SPECIALTY_CHOICES } from '../../features/appointments/parse';
import { addAppointment, fromIso, getAppointment, updateAppointment } from '../../features/appointments/store';
import { useI18n } from '../../i18n/I18nProvider';
import { theme, themed } from '../../theme';
import { KeyboardSafe } from '../../components/KeyboardSafe';

interface Form {
  date: string;
  time: string;
  specialty: string | null;
  doctor: string;
  institution: string;
  address: string;
  note: string;
  approx: boolean;
}

const EMPTY: Form = { date: '', time: '', specialty: null, doctor: '', institution: '', address: '', note: '', approx: false };

/**
 * Add or change an appointment. Opened from the page (empty), from an appointment (id), or from
 * the chat's "Izmeni" with the read values as params (source=chat).
 */
export default function AppointmentEdit() {
  const db = useSQLiteContext();
  const { t, lang } = useI18n();
  const params = useLocalSearchParams<{
    id?: string;
    source?: string;
    date?: string;
    time?: string;
    specialty?: string;
    doctor?: string;
    institution?: string;
    /** Read from a report: the document, its words, and whether the date is only counted. */
    sourceId?: string;
    quote?: string;
    approx?: string;
  }>();
  const id = params.id ? Number(params.id) : null;
  const [form, setForm] = useState<Form>({
    ...EMPTY,
    date: params.date ?? '',
    time: timeToField(params.time),
    approx: params.approx === '1',
    specialty: params.specialty ?? null,
    doctor: params.doctor ?? '',
    institution: params.institution ?? '',
  });
  const [errors, setErrors] = useState<{ date?: boolean; time?: string }>({});

  useEffect(() => {
    if (!id) return;
    getAppointment(db, id).then((a) => {
      if (!a) return;
      setForm({
        date: fromIso(a.date),
        time: timeToField(a.time),
        specialty: a.specialty,
        doctor: a.doctor ?? '',
        institution: a.institution ?? '',
        address: a.address ?? '',
        note: a.note ?? '',
        approx: a.approx,
      });
    });
  }, [db, id]);

  async function save() {
    const date = normalizeDate(form.date);
    const time = checkTime(form.time);
    if (!date || !time.ok) {
      setErrors({ date: !date, ...(time.ok ? {} : { time: t(`time.err.${time.error}`) }) });
      return;
    }
    const input = { ...form, date, time: time.value, quote: params.quote ?? null };
    const sourceId = params.sourceId ? Number(params.sourceId) : null;
    if (id) await updateAppointment(db, id, input);
    else
      await addAppointment(
        db,
        input,
        sourceId ? 'document' : params.source === 'chat' ? 'chat' : 'manual',
        sourceId,
      );
    calendarChanged(db, lang);
    if (params.source === 'chat' || params.source === 'document') router.replace('/appointments');
    else router.back();
  }

  const field = (key: keyof Form, label: string, extra: object = {}) => (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={(form[key] as string) ?? ''}
        onChangeText={(v) => setForm({ ...form, [key]: v })}
        style={styles.input}
        {...extra}
      />
    </View>
  );

  return (
    <KeyboardSafe>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <Stack.Screen options={{ title: id ? t('appt.editTitle') : t('appt.add') }} />
        {params.quote ? (
          <View style={styles.quote}>
            <Text style={styles.label}>{t('visit.fromReport')}</Text>
            <Text style={styles.quoteText}>„{params.quote}“</Text>
          </View>
        ) : null}
        <DateField
          label={t('appt.date')}
          value={form.date}
          onChange={(date) => setForm({ ...form, date, approx: false })}
          error={errors.date ? t('appt.badDate') : undefined}
        />
        {form.approx ? (
          <Chips
            wrap
            options={[{ value: 'approx', label: t('appt.approxToggle') }]}
            selected={['approx']}
            onToggle={() => setForm({ ...form, approx: false })}
          />
        ) : null}
        {form.approx ? <Text style={styles.hint}>{t('visit.approxHint')}</Text> : null}
        <TimeField
          label={t('appt.time')}
          value={form.time}
          onChange={(time) => setForm({ ...form, time })}
          hint={t('time.hint')}
          error={errors.time}
        />
        {field('doctor', t('appt.doctor'), { placeholder: 'dr …' })}
        {field('institution', t('appt.institution'), { placeholder: 'KBC …, Dom zdravlja …' })}
        {field('address', t('appt.address'))}
        <Text style={styles.label}>{t('appt.specialty')}</Text>
        <Chips
          wrap
          selected={[form.specialty ?? '']}
          options={[
            { value: '', label: '—' },
            ...SPECIALTY_CHOICES.map((s) => ({ value: s.key, label: lang === 'sr' ? s.sr : s.en })),
          ]}
          onToggle={(v) => setForm({ ...form, specialty: v || null })}
        />
        {field('note', t('appt.note'), { multiline: true })}
        <Pressable accessibilityRole="button" style={styles.button} onPress={save}>
          <Text style={styles.buttonText}>{t('appt.save')}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" style={styles.secondary} onPress={() => router.back()}>
          <Text style={styles.secondaryText}>{t('cancel')}</Text>
        </Pressable>
      </ScrollView>
    </KeyboardSafe>
  );
}

const styles = themed(() => StyleSheet.create({
  page: { padding: theme.space.md, gap: theme.space.sm, paddingBottom: theme.space.lg * 2 },
  field: { gap: theme.space.xs },
  label: { fontSize: theme.font.small, color: theme.color.textMuted, marginTop: theme.space.xs },
  error: { fontSize: theme.font.small, color: theme.color.danger },
  hint: { fontSize: 15, lineHeight: 20, color: theme.color.textMuted },
  quote: { padding: theme.space.md, borderRadius: theme.radii.card, backgroundColor: theme.color.surface, gap: 4 },
  quoteText: { ...theme.type.body, fontStyle: 'italic', color: theme.color.text },
  input: {
    minHeight: theme.touch,
    borderWidth: theme.stroke,
    borderColor: theme.color.border,
    borderRadius: 12,
    paddingHorizontal: theme.space.sm,
    fontSize: theme.font.body,
    color: theme.color.text,
    backgroundColor: theme.color.surface,
  },
  button: {
    minHeight: theme.touch,
    marginTop: theme.space.md,
    borderRadius: theme.radius,
    backgroundColor: theme.color.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { fontSize: theme.font.body, color: theme.color.onPrimary, fontWeight: '600' },
  secondary: {
    minHeight: theme.touch,
    borderRadius: theme.radius,
    borderWidth: 2,
    borderColor: theme.color.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: { fontSize: theme.font.body, color: theme.color.primary, fontWeight: '600' },
}));
