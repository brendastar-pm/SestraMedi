import { useSQLiteContext } from 'expo-sqlite';
import { Label } from './ui/Label';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { Text, TextInput } from './ui/Text';
import { saveTranscript, type Question } from '../features/questions/store';
import { estimateSeconds, firstSentences } from '../features/questions/transcript';
import {
  canTranscribe,
  jobFor,
  MODEL_MB,
  modelReady,
  speedRatio,
  startTranscription,
  subscribe,
} from '../features/questions/whisper';
import { useI18n } from '../i18n/I18nProvider';
import type { StringKey } from '../i18n/strings';
import { theme, themed } from '../theme';

function minutes(seconds: number): string {
  return String(Math.max(1, Math.round(seconds / 60)));
}

/** The written form of a recorded answer: made on the phone, marked as automatic, editable. */
export function AnswerTranscript({ q, onChange }: { q: Question; onChange: () => void }) {
  const db = useSQLiteContext();
  const { t } = useI18n();
  const job = useSyncExternalStore(subscribe, () => jobFor(q.id));
  const [full, setFull] = useState(false);
  const [edit, setEdit] = useState<string | null>(null);
  const [ratio, setRatio] = useState<number | null>(null);

  useEffect(() => {
    speedRatio(db).then(setRatio);
  }, [db, job]);

  if (!q.audioPath) return null;
  const seconds = q.audioSeconds ?? 0;

  function start() {
    const run = () => startTranscription(db, q.id, q.audioPath!, seconds, onChange);
    const wait = t('transcript.estimate').replace('{min}', minutes(estimateSeconds(seconds, ratio)));
    if (modelReady()) {
      if (estimateSeconds(seconds, ratio) > 120)
        Alert.alert(t('transcript.make'), wait, [
          { text: t('cancel'), style: 'cancel' },
          { text: t('transcript.go'), onPress: run },
        ]);
      else run();
      return;
    }
    // The model is downloaded once, only after the user agrees.
    Alert.alert(
      t('transcript.modelTitle'),
      t('transcript.modelText').replace('{mb}', String(MODEL_MB)) + '\n\n' + wait,
      [
        { text: t('cancel'), style: 'cancel' },
        { text: t('transcript.download'), onPress: run },
      ],
    );
  }

  if (edit !== null)
    return (
      <View style={styles.box}>
        <TextInput
          accessibilityLabel={t('transcript.label')}
          value={edit}
          onChangeText={setEdit}
          multiline
          autoFocus
          style={styles.input}
        />
        <View style={styles.row}>
          <Pressable accessibilityRole="button" style={styles.small} onPress={() => setEdit(null)}>
            <Text style={styles.smallText}>{t('cancel')}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            style={[styles.small, styles.primary]}
            onPress={async () => {
              await saveTranscript(db, q.id, edit);
              setEdit(null);
              onChange();
            }}
          >
            <Text style={[styles.smallText, styles.primaryText]}>{t('questions.saveNotes')}</Text>
          </Pressable>
        </View>
      </View>
    );

  if (q.transcript !== null) {
    const preview = full ? null : firstSentences(q.transcript);
    return (
      <View style={styles.box}>
        <Label icon="edit" style={styles.label}>{t('transcript.label')}</Label>
        <Text style={styles.text}>{q.transcript ? (preview ?? q.transcript) : t('transcript.empty')}</Text>
        <View style={styles.row}>
          {preview ? (
            <Pressable accessibilityRole="button" style={styles.small} onPress={() => setFull(true)}>
              <Text style={styles.smallText}>{t('transcript.showAll')}</Text>
            </Pressable>
          ) : null}
          <Pressable accessibilityRole="button" style={styles.small} onPress={() => setEdit(q.transcript ?? '')}>
            <Label icon="edit" style={styles.smallText}>{t('transcript.edit')}</Label>
          </Pressable>
        </View>
      </View>
    );
  }

  if (!canTranscribe(q.audioPath)) return <Text style={styles.meta}>{t('transcript.oldFormat')}</Text>;

  if (job && !job.error) {
    const pct = Math.round(job.progress * 100);
    const what =
      job.phase === 'download'
        ? t('transcript.downloading').replace('{mb}', String(MODEL_MB))
        : job.phase === 'waiting'
          ? t('transcript.waiting')
          : t('transcript.working');
    return (
      <View style={styles.box} accessibilityLiveRegion="polite">
        <Text style={styles.text}>
          ⏳ {what} {job.phase === 'waiting' ? '' : `${pct}%`}
        </Text>
        <View style={styles.bar}>
          <View style={[styles.fill, { width: `${pct}%` }]} />
        </View>
        <Text style={styles.meta}>{t('transcript.background')}</Text>
      </View>
    );
  }

  return (
    <View style={styles.box}>
      {job?.error ? <Text style={styles.error}>{t(`transcript.error.${job.error}` as StringKey)}</Text> : null}
      <Pressable accessibilityRole="button" style={[styles.small, styles.primary, styles.self]} onPress={start}>
        <Label icon="edit" style={[styles.smallText, styles.primaryText]}>{t('transcript.make')}</Label>
      </Pressable>
      <Text style={styles.meta}>{t('transcript.hint')}</Text>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  box: { gap: theme.space.sm },
  label: { fontSize: theme.font.small, fontWeight: '700', color: theme.color.attentionText },
  text: { fontSize: theme.font.body, color: theme.color.text },
  meta: { fontSize: theme.font.small, color: theme.color.textMuted },
  error: { fontSize: theme.font.small, color: theme.color.danger },
  row: { flexDirection: 'row', gap: theme.space.sm, flexWrap: 'wrap' },
  bar: { height: 10, borderRadius: 5, backgroundColor: theme.color.border, overflow: 'hidden' },
  fill: { height: 10, backgroundColor: theme.color.primary },
  input: {
    minHeight: 140,
    borderWidth: theme.stroke,
    borderColor: theme.color.border,
    borderRadius: 12,
    padding: theme.space.sm,
    fontSize: theme.font.body,
    color: theme.color.text,
    backgroundColor: theme.color.surface,
    textAlignVertical: 'top',
  },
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
  self: { alignSelf: 'flex-start' },
  primaryText: { color: theme.color.onPrimary },
}));
