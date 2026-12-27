import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { Chips } from '../../components/Chips';
import { useDictation } from '../../components/useDictation';
import { Button } from '../../components/ui/Button';
import { DateField } from '../../components/ui/DateField';
import { Icon } from '../../components/ui/Icon';
import { Text, TextInput } from '../../components/ui/Text';
import {
  DEFAULT_VALIDITY_MONTHS,
  normalizeDate,
  parseReferral,
  parseReferralDictation,
  SPECIALTY_CHOICES,
  specialtyByKey,
  specialtyForSr,
} from '../../features/appointments/parse';
import { addReferral, getReferralFields, listReferrals, saveReferralFields } from '../../features/appointments/store';
import { getDocument } from '../../features/documents/store';
import { formatDmy, parseDmy } from '../../features/forms/datetime';
import { useI18n } from '../../i18n/I18nProvider';
import { theme, themed } from '../../theme';
import { KeyboardSafe } from '../../components/KeyboardSafe';

interface Form {
  specialty: string | null;
  doctor: string;
  issuedOn: string;
  validUntil: string;
  institution: string;
  note: string;
}

function specialtyName(key: string | null): string {
  return specialtyByKey(key)?.en ?? '';
}

const EMPTY: Form = { specialty: null, doctor: '', issuedOn: '', validUntil: '', institution: '', note: '' };

/**
 * A referral: typed, told by voice (voice=1) or checked after a photo (docId). What was read is
 * only a suggestion; the user confirms every field before it is saved.
 */
export default function ReferralEdit() {
  const db = useSQLiteContext();
  const { t, lang } = useI18n();
  const params = useLocalSearchParams<{ docId?: string; voice?: string }>();
  const docId = params.docId ? Number(params.docId) : null;
  const [form, setForm] = useState<Form>({ ...EMPTY, issuedOn: docId ? '' : formatDmy(new Date()) });
  const [heard, setHeard] = useState<string | null>(null);
  const [errors, setErrors] = useState<{ issuedOn?: boolean; validUntil?: boolean }>({});
  const dictation = useDictation((text) => {
    setHeard(text);
    const d = parseReferralDictation(text, new Date());
    setForm((f) => ({
      ...f,
      ...(d.specialty ? { specialty: d.specialty } : {}),
      ...(d.doctor ? { doctor: d.doctor } : {}),
      ...(d.issuedOn ? { issuedOn: d.issuedOn } : {}),
      ...(d.validUntil ? { validUntil: d.validUntil } : {}),
      ...(d.institution ? { institution: d.institution } : {}),
    }));
  });
  const started = useRef(false);

  // A photographed referral: what was read from it, or what the user confirmed before.
  useEffect(() => {
    if (!docId) return;
    (async () => {
      const doc = await getDocument(db, docId);
      if (!doc) return;
      const saved = await getReferralFields(db, docId);
      const current = (await listReferrals(db)).find((r) => r.document.id === docId);
      const read = parseReferral(doc.text);
      setForm({
        specialty: saved?.specialty ?? read.specialty ?? null,
        doctor: saved?.doctor ?? doc.parsed.doctor ?? '',
        issuedOn: saved?.issuedOn ?? read.issuedOn ?? doc.parsed.date ?? '',
        validUntil: current?.validityAssumed ? '' : (current?.validUntil ?? ''),
        institution: saved?.institution ?? read.institution ?? '',
        note: saved?.note ?? '',
      });
    })();
  }, [db, docId]);

  // "Izgovori": the recording starts as soon as the form opens.
  useEffect(() => {
    if (params.voice === '1' && !started.current) {
      started.current = true;
      dictation.toggle();
    }
  }, [params.voice, dictation]);

  async function save() {
    const issuedOn = form.issuedOn ? normalizeDate(form.issuedOn) : undefined;
    const validUntil = form.validUntil ? normalizeDate(form.validUntil) : undefined;
    if ((form.issuedOn && !issuedOn) || (form.validUntil && !validUntil)) {
      setErrors({ issuedOn: !!form.issuedOn && !issuedOn, validUntil: !!form.validUntil && !validUntil });
      return;
    }
    // No validity written: six months from the issue date, as on the referral list.
    let until = validUntil ?? null;
    if (!until && issuedOn) {
      const d = parseDmy(issuedOn)!;
      d.setMonth(d.getMonth() + DEFAULT_VALIDITY_MONTHS);
      until = formatDmy(d);
    }
    const fields = { ...form, issuedOn: issuedOn ?? null, validUntil: until };
    if (docId) await saveReferralFields(db, docId, fields);
    else {
      const spec = form.specialty ? specialtyForSr(form.specialty) : null;
      const name = spec ? (lang === 'sr' ? `Uput za ${spec}` : `${t('referral.docName')} – ${specialtyName(form.specialty)}`) : t('referral.docName');
      await addReferral(db, fields, spec, name);
    }
    router.replace('/appointments');
  }

  const text = (key: keyof Form, label: string, placeholder?: string) => (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={(form[key] as string) ?? ''}
        onChangeText={(v) => setForm({ ...form, [key]: v })}
        placeholder={placeholder}
        placeholderTextColor={theme.color.textMuted}
        style={styles.input}
        multiline={key === 'note'}
      />
    </View>
  );

  const busy = dictation.state === 'download' || dictation.state === 'transcribe';
  return (
    <KeyboardSafe>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <Stack.Screen options={{ title: docId ? t('referral.edit') : t('referral.add') }} />
        <Text style={styles.note}>{t('referral.formNote')}</Text>

        <View style={styles.card}>
          <Text style={styles.muted}>{t('referral.voiceHint')}</Text>
          {dictation.state === 'recording' ? (
            <View style={styles.row}>
              <Icon name="record" size={20} color={theme.color.danger} />
              <Text style={styles.strong}>
                {Math.floor(dictation.elapsed)} s · {t('mic.recording')}
              </Text>
            </View>
          ) : busy ? (
            <View style={styles.row}>
              <ActivityIndicator color={theme.color.primary} />
              <Text style={styles.strong}>
                {dictation.state === 'download'
                  ? `${t('mic.downloading')} ${Math.round(dictation.progress * 100)}%`
                  : t('mic.working')}
              </Text>
            </View>
          ) : null}
          <Button
            label={dictation.state === 'recording' ? t('mic.stop') : t('referral.voiceButton')}
            icon={dictation.state === 'recording' ? 'stop' : 'mic'}
            variant={dictation.state === 'recording' ? 'danger' : 'secondary'}
            disabled={busy}
            onPress={dictation.toggle}
          />
          {heard ? (
            <Text style={styles.muted}>
              {t('referral.heard')}: „{heard}“
            </Text>
          ) : null}
        </View>

        <Text style={styles.label}>{t('referral.fSpecialty')}</Text>
        <Chips
          wrap
          selected={[form.specialty ?? '']}
          options={SPECIALTY_CHOICES.map((s) => ({ value: s.key, label: lang === 'sr' ? s.sr : s.en }))}
          onToggle={(v) => setForm({ ...form, specialty: v === form.specialty ? null : v })}
        />
        {text('doctor', t('referral.fDoctor'), 'dr …')}
        <DateField
          label={t('referral.fIssued')}
          value={form.issuedOn}
          onChange={(issuedOn) => setForm({ ...form, issuedOn })}
          error={errors.issuedOn ? t('appt.badDate') : undefined}
        />
        <DateField
          label={t('referral.fValid')}
          value={form.validUntil}
          onChange={(validUntil) => setForm({ ...form, validUntil })}
          hint={t('referral.fValidHint')}
          error={errors.validUntil ? t('appt.badDate') : undefined}
        />
        {text('institution', t('referral.fInstitution'), 'KBC …, Dom zdravlja …')}
        {text('note', t('referral.fNote'))}
        <Button label={t('referral.save')} onPress={save} disabled={busy || dictation.state === 'recording'} />
        <Button label={t('cancel')} variant="secondary" onPress={() => router.back()} />
      </ScrollView>
    </KeyboardSafe>
  );
}

const styles = themed(() => StyleSheet.create({
  page: { padding: theme.space.md, gap: theme.space.gap, paddingBottom: theme.space.xl * 2 },
  note: { fontSize: 15, lineHeight: 20, color: theme.color.textMuted },
  card: { backgroundColor: theme.color.surface, borderRadius: theme.radii.card, padding: theme.space.md, gap: theme.space.gap },
  row: { flexDirection: 'row', alignItems: 'center', gap: theme.space.sm },
  strong: { ...theme.type.strong, color: theme.color.text, flex: 1 },
  muted: { fontSize: 15, lineHeight: 20, color: theme.color.textMuted },
  field: { gap: 4 },
  label: { ...theme.type.label, color: theme.color.textMuted, marginTop: 4 },
  input: {
    minHeight: theme.touch,
    paddingHorizontal: theme.space.md,
    borderRadius: 16,
    borderWidth: theme.stroke,
    borderColor: theme.color.border,
    backgroundColor: theme.color.surface,
    fontSize: 18,
    color: theme.color.text,
  },
}));
