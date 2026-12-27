import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Label } from '../../components/ui/Label';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../../components/ui/Text';
import { openMaps } from '../../components/openMaps';
import { QuestionCard } from '../../components/QuestionCard';
import { mapsUrl, specialtyByKey, specialtyForSr } from '../../features/appointments/parse';
import { fromIso, getAppointment, type Appointment } from '../../features/appointments/store';
import { questionsForVisit } from '../../features/questions/auto';
import {
  addQuestion,
  attachQuestion,
  listQuestions,
  syncProposedQuestions,
  type Question,
} from '../../features/questions/store';
import { weekdayOf } from '../../features/therapy/schedule';
import { useI18n } from '../../i18n/I18nProvider';
import { theme, themed } from '../../theme';
import { KeyboardSafe } from '../../components/KeyboardSafe';
import { CalendarButton } from '../../components/CalendarButton';

/** One appointment, with the questions to ask at it and their answers. */
export default function AppointmentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useSQLiteContext();
  const { t, lang } = useI18n();
  const [appt, setAppt] = useState<Appointment | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [draft, setDraft] = useState('');
  const [withAnswered, setWithAnswered] = useState(false);
  const [picking, setPicking] = useState(false);

  const reload = useCallback(() => {
    syncProposedQuestions(db)
      .then(() => Promise.all([getAppointment(db, Number(id)), listQuestions(db)]))
      .then(([a, qs]) => {
        setAppt(a);
        setQuestions(qs);
      })
      .catch((e) => console.warn('Loading appointment failed', e));
  }, [db, id]);
  useFocusEffect(reload);

  if (!appt) return null;
  const spec = specialtyByKey(appt.specialty);
  const specName = spec ? (lang === 'sr' ? spec.sr : spec.en) : null;
  const visit = { id: appt.id, specialty: appt.specialty, doctor: appt.doctor };
  const mine = questionsForVisit(questions, visit, withAnswered).sort(
    (a, b) => Number(a.answered) - Number(b.answered),
  );
  const openCount = questionsForVisit(questions, visit).length;
  const mineIds = new Set(questionsForVisit(questions, visit, true).map((q) => q.id));
  const others = questions.filter((q) => !q.answered && !mineIds.has(q.id));
  const [y, m, d] = appt.date.split('-').map(Number);
  const weekday = t(`day.full.${weekdayOf(new Date(y, m - 1, d))}` as 'day.full.0');

  async function add() {
    if (!draft.trim()) return;
    await addQuestion(db, draft, { topic: 'other', specialty: appt!.specialty, appointmentId: appt!.id });
    setDraft('');
    reload();
  }

  return (
    <KeyboardSafe>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <Stack.Screen options={{ title: t('visit.title') }} />
        <View style={styles.card}>
          <Text style={styles.when}>
            {weekday}, {fromIso(appt.date)}.{appt.time ? ` ${t('appt.at')} ${appt.time}` : ''}
          </Text>
          <Text style={styles.body}>{[appt.doctor, specName].filter(Boolean).join(', ') || t('appt.doctorUnknown')}</Text>
          {appt.institution || appt.address ? (
            <Text style={styles.body}>{[appt.institution, appt.address].filter(Boolean).join(', ')}</Text>
          ) : null}
          {appt.note ? <Text style={styles.meta}>{appt.note}</Text> : null}
          <View style={styles.row}>
            {mapsUrl(appt.institution, appt.address) ? (
              <Pressable
                accessibilityRole="link"
                style={[styles.small, styles.primary]}
                onPress={() => openMaps(t, appt.institution, appt.address)}
              >
                <Label icon="pin" style={[styles.smallText, styles.primaryText]}>{t('appt.openMaps')}</Label>
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              style={styles.small}
              onPress={() => router.push({ pathname: '/appointments/edit', params: { id: String(appt.id) } })}
            >
              <Label icon="edit" style={styles.smallText}>{t('appt.edit')}</Label>
            </Pressable>
            <CalendarButton appt={appt} />
            {appt.sourceType === 'document' && appt.sourceId ? (
              <Pressable
                accessibilityRole="button"
                style={styles.small}
                onPress={() => router.push({ pathname: '/document/[id]', params: { id: String(appt.sourceId) } })}
              >
                <Label icon="doc" style={styles.smallText}>{t('appt.referral')}</Label>
              </Pressable>
            ) : null}
          </View>
        </View>

        <Text accessibilityRole="header" style={styles.heading}>
          {t('visit.questions')} ({openCount})
        </Text>
        <Text style={styles.note}>
          {spec
            ? t('visit.matchNote').replace('{who}', lang === 'sr' ? specialtyForSr(spec.key) : spec.en)
            : t('visit.matchNoteNoSpecialty')}
        </Text>
        <Pressable
          accessibilityRole="switch"
          accessibilityState={{ checked: withAnswered }}
          style={styles.toggle}
          onPress={() => setWithAnswered(!withAnswered)}
        >
          <Label icon={withAnswered ? 'check' : 'stop'} style={styles.link}>
            {t('visit.withAnswered')}
          </Label>
        </Pressable>
        {mine.length === 0 ? <Text style={styles.empty}>{t('visit.none')}</Text> : null}
        {mine.map((q) => (
          <QuestionCard key={q.id} q={q} onChange={reload} visitId={appt.id} />
        ))}

        <TextInput
          accessibilityLabel={t('visit.addPlaceholder')}
          placeholder={t('visit.addPlaceholder')}
          value={draft}
          onChangeText={setDraft}
          multiline
          style={styles.input}
        />
        <Pressable
          accessibilityRole="button"
          disabled={!draft.trim()}
          style={[styles.button, !draft.trim() && styles.disabled]}
          onPress={add}
        >
          <Text style={styles.buttonText}>{t('questions.add')}</Text>
        </Pressable>

        {others.length ? (
          <Pressable accessibilityRole="button" style={styles.secondary} onPress={() => setPicking(!picking)}>
            <Text style={styles.secondaryText}>
              {picking ? t('visit.hideOthers') : `${t('visit.pickOthers')} (${others.length})`}
            </Text>
          </Pressable>
        ) : null}
        {picking
          ? others.map((q) => (
              <View key={q.id} style={styles.card}>
                <Text style={styles.body}>{lang === 'sr' ? q.sr : q.en}</Text>
                <Pressable
                  accessibilityRole="button"
                  style={[styles.small, styles.primary]}
                  onPress={async () => {
                    await attachQuestion(db, q.id, appt.id);
                    reload();
                  }}
                >
                  <Text style={[styles.smallText, styles.primaryText]}>+ {t('visit.attach')}</Text>
                </Pressable>
              </View>
            ))
          : null}
      </ScrollView>
    </KeyboardSafe>
  );
}

const styles = themed(() => StyleSheet.create({
  page: { padding: theme.space.md, gap: theme.space.sm, paddingBottom: theme.space.lg * 2 },
  card: {
    padding: theme.space.md,
    borderRadius: theme.radius,
    backgroundColor: theme.color.surface,
    gap: theme.space.sm,
  },
  when: { fontSize: theme.font.title, fontWeight: '700', color: theme.color.text },
  body: { fontSize: theme.font.body, color: theme.color.text },
  meta: { fontSize: theme.font.small, color: theme.color.textMuted },
  note: { fontSize: theme.font.small, color: theme.color.textMuted },
  heading: { fontSize: theme.font.title, fontWeight: '700', color: theme.color.text, marginTop: theme.space.md },
  empty: { fontSize: theme.font.body, color: theme.color.textMuted },
  toggle: { minHeight: theme.touch, justifyContent: 'center' },
  link: { fontSize: theme.font.body, color: theme.color.primary, fontWeight: '600' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.space.sm },
  input: {
    minHeight: theme.touch,
    borderWidth: theme.stroke,
    borderColor: theme.color.border,
    borderRadius: 12,
    padding: theme.space.sm,
    fontSize: theme.font.body,
    color: theme.color.text,
    backgroundColor: theme.color.surface,
    textAlignVertical: 'top',
    marginTop: theme.space.md,
  },
  button: {
    minHeight: theme.touch,
    borderRadius: theme.radius,
    backgroundColor: theme.color.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { fontSize: theme.font.body, color: theme.color.onPrimary, fontWeight: '600' },
  disabled: { opacity: 0.4 },
  secondary: {
    minHeight: theme.touch,
    borderRadius: theme.radius,
    borderWidth: 2,
    borderColor: theme.color.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.space.md,
  },
  secondaryText: { fontSize: theme.font.body, color: theme.color.primary, fontWeight: '600' },
  small: {
    minHeight: theme.touch,
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius,
    borderWidth: 2,
    borderColor: theme.color.primary,
    justifyContent: 'center',
  },
  smallText: { fontSize: theme.font.small, color: theme.color.primary, fontWeight: '600' },
  primary: { backgroundColor: theme.color.primary },
  primaryText: { color: theme.color.onPrimary },
}));
