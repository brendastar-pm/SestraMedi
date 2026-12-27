import { router, useFocusEffect } from 'expo-router';
import { ScreenTitle } from '../components/ui/ScreenTitle';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../components/ui/Text';
import { Chips } from '../components/Chips';
import { QuestionCard } from '../components/QuestionCard';
import { specialtyByKey } from '../features/appointments/parse';
import { fromIso, listAppointments, type Appointment } from '../features/appointments/store';
import { filterQuestions, isForVisit, type QuestionFilter, type Topic } from '../features/questions/auto';
import { isoDate } from '../features/therapy/day';
import {
  addQuestion,
  listQuestions,
  syncProposedQuestions,
  type Question,
} from '../features/questions/store';
import { useI18n } from '../i18n/I18nProvider';
import { theme, themed } from '../theme';
import { KeyboardSafe } from '../components/KeyboardSafe';
import { Badge } from '../components/ui/Badge';
import { groupByDoctor, title } from '../features/questions/groups';

const TOPICS: Topic[] = ['therapy', 'results', 'schedule', 'appointments', 'documents', 'other'];

/** All questions for the doctor: proposed by the app or written by the user, with where they came from. */
export default function QuestionsScreen() {
  const db = useSQLiteContext();
  const { t, lang } = useI18n();
  const [questions, setQuestions] = useState<Question[] | null>(null);
  const [filter, setFilter] = useState<QuestionFilter>({ topic: null, subject: null, status: 'open', order: 'newest' });
  const [draft, setDraft] = useState('');
  const [visits, setVisits] = useState<Appointment[]>([]);

  const reload = useCallback(() => {
    syncProposedQuestions(db)
      .then(() => Promise.all([listQuestions(db), listAppointments(db)]))
      .then(([qs, appts]) => {
        setQuestions(qs);
        setVisits(appts.filter((a) => a.date >= isoDate(new Date())));
      })
      .catch((e) => console.warn('Loading questions failed', e));
  }, [db]);
  useFocusEffect(reload);

  const subjects = useMemo(
    () => [...new Set((questions ?? []).map((q) => q.subject).filter((s): s is string => !!s))].sort(),
    [questions],
  );
  if (!questions) return null;
  const shown = filterQuestions(questions, filter);
  const groups = groupByDoctor(shown, visits, (k) => {
    const spec = specialtyByKey(k);
    return spec ? (lang === 'sr' ? spec.sr : spec.en) : k;
  });

  /** The first upcoming appointment the question will be asked at. */
  function visitFor(q: Question) {
    if (q.answered) return null;
    const v = visits.find((a) => isForVisit(q, a));
    if (!v) return null;
    const spec = specialtyByKey(v.specialty);
    return {
      id: v.id,
      label: [fromIso(v.date), v.time, spec ? (lang === 'sr' ? spec.sr : spec.en) : v.doctor].filter(Boolean).join(' '),
    };
  }

  async function add() {
    if (!draft.trim()) return;
    await addQuestion(db, draft, { topic: filter.topic ?? 'other' });
    setDraft('');
    reload();
  }

  return (
    <KeyboardSafe>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <ScreenTitle title={t('section.questions')} />
        <Text style={styles.note}>{t('questions.note')}</Text>

        <View style={styles.addRow}>
          <TextInput
            accessibilityLabel={t('questions.addPlaceholder')}
            placeholder={t('questions.addPlaceholder')}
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
        </View>

        <Text style={styles.label}>{t('questions.status')}</Text>
        <Chips
          options={(['open', 'answered', 'all'] as const).map((s) => ({ value: s, label: t(`questions.${s}`) }))}
          selected={[filter.status]}
          onToggle={(status) => setFilter({ ...filter, status })}
        />
        <Text style={styles.label}>{t('questions.topic')}</Text>
        <Chips
          options={[
            { value: '*', label: t('reports.all') },
            ...TOPICS.map((tp) => ({ value: tp, label: t(`topic.${tp}`) })),
            ...subjects.map((s) => ({ value: `@${s}`, label: s })),
          ]}
          selected={[filter.subject ? `@${filter.subject}` : (filter.topic ?? '*')]}
          onToggle={(v) => {
            if (v === '*') setFilter({ ...filter, topic: null, subject: null });
            else if (v.startsWith('@')) setFilter({ ...filter, topic: null, subject: v.slice(1) });
            else setFilter({ ...filter, topic: v as Topic, subject: null });
          }}
        />
        <Text style={styles.label}>{t('questions.order')}</Text>
        <Chips
          options={(['newest', 'oldest'] as const).map((o) => ({ value: o, label: t(`questions.${o}`) }))}
          selected={[filter.order]}
          onToggle={(order) => setFilter({ ...filter, order })}
        />

        {shown.length === 0 ? <Text style={styles.empty}>{t('questions.empty')}</Text> : null}
        {groups.map((g) => (
          <View key={g.key} style={styles.group}>
            <View style={styles.groupHead}>
              <View style={styles.groupTitleRow}>
                <Text accessibilityRole="header" style={styles.groupTitle}>
                  {g.key === 'none'
                    ? t('questions.noDoctor')
                    : title(g, (k) => {
                        const spec = specialtyByKey(k);
                        return spec ? (lang === 'sr' ? spec.sr : spec.en) : k;
                      })}
                </Text>
                <Badge
                  label={t('questions.count').replace('{n}', String(g.open))}
                  tone={g.open ? 'info' : 'neutral'}
                />
              </View>
              {g.next ? (
                <Pressable
                  accessibilityRole="link"
                  style={styles.source}
                  onPress={() =>
                    router.push({ pathname: '/appointments/[id]', params: { id: String(g.next!.id) } })
                  }
                >
                  <Text style={styles.link}>
                    {t('questions.nextVisit')}: {fromIso(g.next.date)}
                    {g.next.time ? ` ${t('appt.at')} ${g.next.time}` : ''}
                  </Text>
                </Pressable>
              ) : g.key !== 'none' ? (
                <Text style={styles.meta}>{t('questions.noVisit')}</Text>
              ) : null}
            </View>
            {g.questions.map((q) => (
              <QuestionCard key={q.id} q={q} onChange={reload} visitLabel={visitFor(q)} />
            ))}
          </View>
        ))}
      </ScrollView>
    </KeyboardSafe>
  );
}

const styles = themed(() => StyleSheet.create({
  page: { padding: theme.space.md, gap: theme.space.sm, paddingBottom: theme.space.lg * 2 },
  note: { fontSize: theme.font.small, color: theme.color.textMuted },
  label: { fontSize: theme.font.small, color: theme.color.textMuted, marginTop: theme.space.xs },
  empty: { fontSize: theme.font.body, color: theme.color.text, marginTop: theme.space.md },
  addRow: { gap: theme.space.sm },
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
  card: {
    padding: theme.space.md,
    borderRadius: theme.radius,
    backgroundColor: theme.color.surface,
    gap: theme.space.sm,
  },
  answered: { opacity: 0.75 },
  group: { gap: theme.space.sm, marginTop: theme.space.md },
  groupHead: { gap: 2 },
  groupTitleRow: { flexDirection: 'row', alignItems: 'center', gap: theme.space.sm, flexWrap: 'wrap' },
  groupTitle: { ...theme.type.title, color: theme.color.text, flexShrink: 1 },
  meta: { fontSize: theme.font.small, color: theme.color.textMuted },
  question: { fontSize: theme.font.body, color: theme.color.text, fontWeight: '600' },
  source: { minHeight: 44, justifyContent: 'center' },
  link: { fontSize: theme.font.small, color: theme.color.primary, textDecorationLine: 'underline' },
  answer: { fontSize: theme.font.body, color: theme.color.text },
  bold: { fontWeight: '700' },
  row: { flexDirection: 'row', gap: theme.space.sm, flexWrap: 'wrap' },
  small: {
    minHeight: theme.touch,
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius,
    borderWidth: 1.5,
    borderColor: theme.color.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  smallText: { fontSize: theme.font.small, color: theme.color.primary, fontWeight: '600' },
  primary: { backgroundColor: theme.color.primary },
  primaryText: { color: theme.color.onPrimary },
}));
