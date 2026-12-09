import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../../components/ui/Text';
import { Chips } from '../../components/Chips';
import { normalizeDate, normalizeTime, SPECIALTIES } from '../../features/appointments/parse';
import { addAppointment, fromIso, getAppointment, updateAppointment } from '../../features/appointments/store';
import { useI18n } from '../../i18n/I18nProvider';
import { theme } from '../../theme';

interface Form {
  date: string;
  time: string;
  specialty: string | null;
  doctor: string;
  institution: string;
  address: string;
  note: string;
}

const EMPTY: Form = { date: '', time: '', specialty: null, doctor: '', institution: '', address: '', note: '' };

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
  }>();
  const id = params.id ? Number(params.id) : null;
  const [form, setForm] = useState<Form>({
    ...EMPTY,
    date: params.date ?? '',
    time: params.time ?? '',
    specialty: params.specialty ?? null,
    doctor: params.doctor ?? '',
    institution: params.institution ?? '',
  });
  const [errors, setErrors] = useState<{ date?: boolean; time?: boolean }>({});

  useEffect(() => {
    if (!id) return;
    getAppointment(db, id).then((a) => {
      if (!a) return;
      setForm({
        date: fromIso(a.date),
        time: a.time ?? '',
        specialty: a.specialty,
        doctor: a.doctor ?? '',
        institution: a.institution ?? '',
        address: a.address ?? '',
        note: a.note ?? '',
      });
    });
  }, [db, id]);

  async function save() {
    const date = normalizeDate(form.date);
    const time = normalizeTime(form.time);
    if (!date || time === undefined) {
      setErrors({ date: !date, time: time === undefined });
      return;
    }
    const input = { ...form, date, time };
    if (id) await updateAppointment(db, id, input);
    else await addAppointment(db, input, params.source === 'chat' ? 'chat' : 'manual');
    if (params.source === 'chat') router.replace('/appointments');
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
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: id ? t('appt.editTitle') : t('appt.add') }} />
      {field('date', t('appt.date'), { placeholder: 'dd.mm.gggg', keyboardType: 'numbers-and-punctuation' })}
      {errors.date ? <Text style={styles.error}>{t('appt.badDate')}</Text> : null}
      {field('time', t('appt.time'), { placeholder: '10:30', keyboardType: 'numbers-and-punctuation' })}
      {errors.time ? <Text style={styles.error}>{t('appt.badTime')}</Text> : null}
      {field('doctor', t('appt.doctor'), { placeholder: 'dr …' })}
      {field('institution', t('appt.institution'), { placeholder: 'KBC …, Dom zdravlja …' })}
      {field('address', t('appt.address'))}
      <Text style={styles.label}>{t('appt.specialty')}</Text>
      <Chips
        wrap
        selected={[form.specialty ?? '']}
        options={[
          { value: '', label: '—' },
          ...SPECIALTIES.map((s) => ({ value: s.key, label: lang === 'sr' ? s.sr : s.en })),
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
  );
}

const styles = StyleSheet.create({
  page: { padding: theme.space.md, gap: theme.space.sm, paddingBottom: theme.space.lg * 2 },
  field: { gap: theme.space.xs },
  label: { fontSize: theme.font.small, color: theme.color.textMuted, marginTop: theme.space.xs },
  error: { fontSize: theme.font.small, color: theme.color.danger },
  input: {
    minHeight: theme.touch,
    borderWidth: 1,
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
});
