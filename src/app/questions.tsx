import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Chips } from '../components/Chips';
import { filterQuestions, type QuestionFilter, type Topic } from '../features/questions/auto';
import {
  addQuestion,
  answerQuestion,
  deleteQuestion,
  listQuestions,
  syncProposedQuestions,
  type Question,
} from '../features/questions/store';
import { useI18n } from '../i18n/I18nProvider';
import type { StringKey } from '../i18n/strings';
import { theme } from '../theme';

const TOPICS: Topic[] = ['therapy', 'results', 'schedule', 'appointments', 'documents', 'other'];

/** "2026-12-09 17:10:00" (UTC) → "09.12.2026." in local time. */
function formatCreated(utc: string): string {
  const d = new Date(utc.replace(' ', 'T') + 'Z');
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}.`;
}

/** All questions for the doctor: proposed by the app or written by the user, with where they came from. */
export default function QuestionsScreen() {
  const db = useSQLiteContext();
  const { t, lang } = useI18n();
  const [questions, setQuestions] = useState<Question[] | null>(null);
  const [filter, setFilter] = useState<QuestionFilter>({ topic: null, subject: null, status: 'open', order: 'newest' });
  const [draft, setDraft] = useState('');
  const [answering, setAnswering] = useState<{ id: number; text: string } | null>(null);

  const reload = useCallback(() => {
    syncProposedQuestions(db)
      .then(() => listQuestions(db))
      .then(setQuestions)
      .catch((e) => console.warn('Loading questions failed', e));
  }, [db]);
  useFocusEffect(reload);

  const subjects = useMemo(
    () => [...new Set((questions ?? []).map((q) => q.subject).filter((s): s is string => !!s))].sort(),
    [questions],
  );
  if (!questions) return null;
  const shown = filterQuestions(questions, filter);

  async function add() {
    if (!draft.trim()) return;
    await addQuestion(db, draft, { topic: filter.topic ?? 'other' });
    setDraft('');
    reload();
  }

  function openSource(q: Question) {
    if (q.sourceType === 'therapy' && q.sourceId)
      router.push({ pathname: '/therapy/[id]', params: { id: String(q.sourceId) } });
    if (q.sourceType === 'document' && q.sourceId)
      router.push({ pathname: '/document/[id]', params: { id: String(q.sourceId) } });
  }

  return (
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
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
          ...subjects.map((s) => ({ value: `@${s}`, label: `💊 ${s}` })),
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
      {shown.map((q) => (
        <View key={q.id} style={[styles.card, q.answered && styles.answered]}>
          <Text style={styles.meta}>
            {formatCreated(q.createdAt)} · {t(`topic.${q.topic}` as StringKey)}
            {q.subject ? ` · ${q.subject}` : ''}
          </Text>
          <Text style={styles.question}>{lang === 'sr' ? q.sr : q.en}</Text>
          {q.sourceType !== 'manual' ? (
            <Pressable accessibilityRole="link" style={styles.source} onPress={() => openSource(q)}>
              <Text style={styles.link}>
                {t('questions.from')}:{' '}
                {t(q.sourceType === 'therapy' ? 'questions.fromTherapy' : 'questions.fromDocument')} ›
              </Text>
            </Pressable>
          ) : (
            <Text style={styles.meta}>
              {t('questions.from')}: {t('questions.fromManual')}
            </Text>
          )}
          {q.answered ? (
            <>
              <Text style={styles.answer}>
                <Text style={styles.bold}>
                  {t('questions.answerLabel')}
                  {q.answeredAt ? ` (${formatCreated(q.answeredAt)})` : ''}:{' '}
                </Text>
                {q.answer || '—'}
              </Text>
              {q.sourceType === 'therapy' ? (
                <Pressable accessibilityRole="button" style={styles.small} onPress={() => openSource(q)}>
                  <Text style={styles.smallText}>{t('questions.editItem')}</Text>
                </Pressable>
              ) : null}
              <Pressable
                accessibilityRole="button"
                style={styles.small}
                onPress={async () => {
                  await answerQuestion(db, q.id, null);
                  reload();
                }}
              >
                <Text style={styles.smallText}>{t('questions.reopen')}</Text>
              </Pressable>
            </>
          ) : answering?.id === q.id ? (
            <>
              <TextInput
                accessibilityLabel={t('questions.answerPlaceholder')}
                placeholder={t('questions.answerPlaceholder')}
                value={answering.text}
                onChangeText={(text) => setAnswering({ id: q.id, text })}
                multiline
                autoFocus
                style={styles.input}
              />
              <View style={styles.row}>
                <Pressable accessibilityRole="button" style={styles.small} onPress={() => setAnswering(null)}>
                  <Text style={styles.smallText}>{t('cancel')}</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  style={[styles.small, styles.primary]}
                  onPress={async () => {
                    await answerQuestion(db, q.id, answering.text);
                    setAnswering(null);
                    reload();
                  }}
                >
                  <Text style={[styles.smallText, styles.primaryText]}>{t('questions.markAnswered')}</Text>
                </Pressable>
              </View>
            </>
          ) : (
            <View style={styles.row}>
              <Pressable
                accessibilityRole="button"
                style={[styles.small, styles.primary]}
                onPress={() => setAnswering({ id: q.id, text: '' })}
              >
                <Text style={[styles.smallText, styles.primaryText]}>{t('questions.answer')}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                style={styles.small}
                onPress={() =>
                  Alert.alert(t('questions.delete'), lang === 'sr' ? q.sr : q.en, [
                    { text: t('cancel'), style: 'cancel' },
                    {
                      text: t('questions.delete'),
                      style: 'destructive',
                      onPress: async () => {
                        await deleteQuestion(db, q.id);
                        reload();
                      },
                    },
                  ])
                }
              >
                <Text style={styles.smallText}>{t('questions.delete')}</Text>
              </Pressable>
            </View>
          )}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: theme.space.md, gap: theme.space.sm, paddingBottom: theme.space.lg * 2 },
  note: { fontSize: theme.font.small, color: theme.color.textMuted },
  label: { fontSize: theme.font.small, color: theme.color.textMuted, marginTop: theme.space.xs },
  empty: { fontSize: theme.font.body, color: theme.color.text, marginTop: theme.space.md },
  addRow: { gap: theme.space.sm },
  input: {
    minHeight: theme.touch,
    borderWidth: 1,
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
});
