import {
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
  useAudioStream,
} from 'expo-audio';
import { Label } from './ui/Label';
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { Text, TextInput } from './ui/Text';
import { getSetting, setSetting } from '../data/db';
import { AnswerTranscript } from './AnswerTranscript';
import { recordingExists, recordingUri } from '../features/questions/recordings';
import { usePlainUri } from './usePlainUri';
import { specialtyByKey, specialtyForSr } from '../features/appointments/parse';
import {
  answerQuestion,
  attachQuestion,
  deleteQuestion,
  deleteRecording,
  saveNotes,
  saveRecording,
  type Question,
} from '../features/questions/store';
import { useI18n } from '../i18n/I18nProvider';
import type { StringKey } from '../i18n/strings';
import { theme, themed } from '../theme';

/** "2026-12-09 17:10:00" (UTC) → "09.12.2026." in local time. */
export function formatCreated(utc: string): string {
  const d = new Date(utc.replace(' ', 'T') + 'Z');
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}.`;
}

function mmss(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

const CONSENT_KEY = 'recording.consent_reminder_shown';

interface Props {
  q: Question;
  onChange: () => void;
  /** On an appointment: the question can be taken off this visit. */
  visitId?: number;
  /** On the questions page: the visit the question will be asked at. */
  visitLabel?: { id: number; label: string } | null;
}

/** One question for the doctor: where it came from, and the answer as notes and/or a recording. */
export function QuestionCard({ q, onChange, visitId, visitLabel }: Props) {
  const db = useSQLiteContext();
  const { t, lang } = useI18n();
  const [notes, setNotes] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const spec = specialtyByKey(q.specialty);

  function openSource() {
    if (q.sourceType === 'therapy' && q.sourceId)
      router.push({ pathname: '/therapy/[id]', params: { id: String(q.sourceId) } });
    if (q.sourceType === 'document' && q.sourceId)
      router.push({ pathname: '/document/[id]', params: { id: String(q.sourceId) } });
  }

  async function startRecording() {
    const shown = await getSetting(db, CONSENT_KEY);
    if (shown) {
      setRecording(true);
      return;
    }
    Alert.alert(t('rec.consentTitle'), t('rec.consentText'), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('rec.consentOk'),
        onPress: async () => {
          await setSetting(db, CONSENT_KEY, '1');
          setRecording(true);
        },
      },
    ]);
  }

  return (
    <View style={[styles.card, q.answered && styles.answered]}>
      <Text style={styles.meta}>
        {formatCreated(q.createdAt)} · {t(`topic.${q.topic}` as StringKey)}
        {q.subject ? ` · ${q.subject}` : ''}
      </Text>
      <Text style={styles.question}>{lang === 'sr' ? q.sr : q.en}</Text>
      {spec || q.doctor ? (
        <Text style={styles.meta}>
          {t('questions.forDoctor')}:{' '}
          {[q.doctor, spec ? (lang === 'sr' ? specialtyForSr(spec.key) : spec.en) : null].filter(Boolean).join(', ')}
        </Text>
      ) : null}
      {q.sourceType !== 'manual' ? (
        <Pressable accessibilityRole="link" style={styles.source} onPress={openSource}>
          <Text style={styles.link}>
            {t('questions.from')}: {t(q.sourceType === 'therapy' ? 'questions.fromTherapy' : 'questions.fromDocument')}{' '}
            ›
          </Text>
        </Pressable>
      ) : (
        <Text style={styles.meta}>
          {t('questions.from')}: {t('questions.fromManual')}
        </Text>
      )}
      {visitLabel ? (
        <Pressable
          accessibilityRole="link"
          style={styles.source}
          onPress={() => router.push({ pathname: '/appointments/[id]', params: { id: String(visitLabel.id) } })}
        >
          <Label icon="stethoscope" style={styles.link}>
            {t('questions.atVisit')}: {visitLabel.label}
          </Label>
        </Pressable>
      ) : null}

      {/* The answer: notes, a recording, or both. */}
      {q.answer && notes === null ? (
        <Text style={styles.answer}>
          <Text style={styles.bold}>
            {t('questions.notes')}
            {q.answeredAt ? ` (${formatCreated(q.answeredAt)})` : ''}:{' '}
          </Text>
          {q.answer}
        </Text>
      ) : null}
      {q.audioPath ? (
        <Playback
          path={q.audioPath}
          seconds={q.audioSeconds ?? 0}
          onDelete={() =>
            Alert.alert(t('rec.delete'), t('rec.deleteText'), [
              { text: t('cancel'), style: 'cancel' },
              {
                text: t('rec.delete'),
                style: 'destructive',
                onPress: async () => {
                  await deleteRecording(db, q.id);
                  onChange();
                },
              },
            ])
          }
        />
      ) : null}
      {q.audioPath && !recording ? <AnswerTranscript q={q} onChange={onChange} /> : null}

      {notes !== null ? (
        <>
          <TextInput
            accessibilityLabel={t('questions.notesPlaceholder')}
            placeholder={t('questions.notesPlaceholder')}
            value={notes}
            onChangeText={setNotes}
            multiline
            autoFocus
            style={styles.input}
          />
          <View style={styles.row}>
            <Pressable accessibilityRole="button" style={styles.small} onPress={() => setNotes(null)}>
              <Text style={styles.smallText}>{t('cancel')}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              style={[styles.small, styles.primary]}
              onPress={async () => {
                await saveNotes(db, q.id, notes);
                setNotes(null);
                onChange();
              }}
            >
              <Text style={[styles.smallText, styles.primaryText]}>{t('questions.saveNotes')}</Text>
            </Pressable>
          </View>
        </>
      ) : recording ? (
        <Recorder
          onCancel={() => setRecording(false)}
          onSaved={async (uri, seconds) => {
            await saveRecording(db, q.id, uri, seconds);
            setRecording(false);
            onChange();
          }}
        />
      ) : (
        <View style={styles.row}>
          <Pressable accessibilityRole="button" style={[styles.small, styles.primary]} onPress={startRecording}>
            <Label icon="mic" style={[styles.smallText, styles.primaryText]}>
              {q.audioPath ? t('rec.again') : t('rec.record')}
            </Label>
          </Pressable>
          <Pressable accessibilityRole="button" style={styles.small} onPress={() => setNotes(q.answer ?? '')}>
            <Label icon="edit" style={styles.smallText}>{q.answer ? t('questions.editNotes') : t('questions.writeNotes')}</Label>
          </Pressable>
        </View>
      )}

      {notes === null && !recording ? (
        <View style={styles.row}>
          {q.answered ? (
            <Pressable
              accessibilityRole="button"
              style={styles.small}
              onPress={async () => {
                await answerQuestion(db, q.id, null);
                onChange();
              }}
            >
              <Text style={styles.smallText}>{t('questions.reopen')}</Text>
            </Pressable>
          ) : null}
          {q.answered && q.sourceType === 'therapy' ? (
            <Pressable accessibilityRole="button" style={styles.small} onPress={openSource}>
              <Text style={styles.smallText}>{t('questions.editItem')}</Text>
            </Pressable>
          ) : null}
          {visitId ? (
            <Pressable
              accessibilityRole="button"
              style={styles.small}
              onPress={async () => {
                await attachQuestion(db, q.id, 0);
                onChange();
              }}
            >
              <Text style={styles.smallText}>{t('visit.detach')}</Text>
            </Pressable>
          ) : null}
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
                    onChange();
                  },
                },
              ])
            }
          >
            <Text style={styles.smallText}>{t('questions.delete')}</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

/**
 * Records the doctor's answer. The microphone is asked for only now, when the user starts.
 * Saved as WAV, 16 kHz mono: what whisper.cpp reads to make the text (about 2 MB per minute).
 */
function Recorder({ onCancel, onSaved }: { onCancel: () => void; onSaved: (uri: string, seconds: number) => void }) {
  const { t } = useI18n();
  const { stream } = useAudioStream({ sampleRate: 16000, channels: 1, encoding: 'int16' });
  const [denied, setDenied] = useState(false);
  const [started, setStarted] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const startedAt = useRef(0);

  useEffect(() => {
    if (!started) return;
    const id = setInterval(() => setElapsed((Date.now() - startedAt.current) / 1000), 500);
    return () => clearInterval(id);
  }, [started]);

  async function start() {
    const perm = await requestRecordingPermissionsAsync();
    if (!perm.granted) {
      setDenied(true);
      return;
    }
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await stream.start();
    await stream.startFileRecordingAsync({ format: 'wav' });
    startedAt.current = Date.now();
    setStarted(true);
  }

  async function stop() {
    const result = await stream.stopFileRecordingAsync();
    stream.stop();
    await setAudioModeAsync({ allowsRecording: false });
    if (result.uri) onSaved(result.uri, result.duration);
    else onCancel();
  }

  async function cancel() {
    if (started) stream.stop();
    await setAudioModeAsync({ allowsRecording: false });
    onCancel();
  }

  return (
    <View style={styles.recorder}>
      <Text style={styles.meta}>{t('rec.hint')}</Text>
      {denied ? <Text style={styles.error}>{t('rec.denied')}</Text> : null}
      {started ? <Label icon="record" color={theme.color.danger} style={styles.timer}>{mmss(elapsed)}</Label> : null}
      <View style={styles.row}>
        <Pressable accessibilityRole="button" style={styles.small} onPress={cancel}>
          <Text style={styles.smallText}>{t('cancel')}</Text>
        </Pressable>
        {started ? (
          <Pressable accessibilityRole="button" style={[styles.small, styles.stop]} onPress={stop}>
            <Text style={[styles.smallText, styles.primaryText]}>⏹ {t('rec.stop')}</Text>
          </Pressable>
        ) : (
          <Pressable accessibilityRole="button" style={[styles.small, styles.stop]} onPress={start}>
            <Label icon="record" color={theme.color.danger} style={[styles.smallText, styles.primaryText]}>{t('rec.start')}</Label>
          </Pressable>
        )}
      </View>
    </View>
  );
}

function Playback({ path, seconds, onDelete }: { path: string; seconds: number; onDelete: () => void }) {
  const { t } = useI18n();
  const plain = usePlainUri(recordingUri(path));
  const player = useAudioPlayer(plain);
  const exists = recordingExists(path);
  const status = useAudioPlayerStatus(player);
  const total = status.duration || seconds;
  if (!exists)
    return (
      <View style={styles.playback}>
        <Text style={styles.error}>{t('rec.missing')}</Text>
        <Pressable accessibilityRole="button" style={styles.small} onPress={onDelete}>
          <Label icon="trash" style={styles.smallText}>{t('rec.delete')}</Label>
        </Pressable>
      </View>
    );
  return (
    <View style={styles.playback}>
      <Text style={styles.answer}>
        <Label icon="mic" style={styles.bold}>{t('rec.answer')}: </Label>
        {status.playing ? `${mmss(status.currentTime)} / ${mmss(total)}` : mmss(total)}
      </Text>
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          style={[styles.small, styles.primary]}
          onPress={() => {
            if (status.playing) player.pause();
            else {
              // After recording, Android may still route sound for a call: switch back to playback.
              setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
              if (status.didJustFinish || status.currentTime >= total - 0.2) player.seekTo(0);
              player.play();
            }
          }}
        >
          <Text style={[styles.smallText, styles.primaryText]}>
            {status.playing ? `⏸ ${t('rec.pause')}` : `▶ ${t('rec.play')}`}
          </Text>
        </Pressable>
        <Pressable accessibilityRole="button" style={styles.small} onPress={onDelete}>
          <Label icon="trash" style={styles.smallText}>{t('rec.delete')}</Label>
        </Pressable>
      </View>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  card: {
    padding: theme.space.md,
    borderRadius: theme.radius,
    backgroundColor: theme.color.surface,
    gap: theme.space.sm,
  },
  answered: { opacity: 0.85 },
  meta: { fontSize: theme.font.small, color: theme.color.textMuted },
  question: { fontSize: theme.font.body, color: theme.color.text, fontWeight: '600' },
  source: { minHeight: 44, justifyContent: 'center' },
  link: { fontSize: theme.font.small, color: theme.color.primary, textDecorationLine: 'underline' },
  answer: { fontSize: theme.font.body, color: theme.color.text },
  bold: { fontWeight: '700' },
  error: { fontSize: theme.font.small, color: theme.color.danger },
  timer: { fontSize: theme.font.title, fontWeight: '700', color: theme.color.text },
  recorder: { gap: theme.space.sm, padding: theme.space.sm, borderRadius: 12, backgroundColor: theme.color.errorBg },
  playback: { gap: theme.space.sm },
  row: { flexDirection: 'row', gap: theme.space.sm, flexWrap: 'wrap' },
  input: {
    minHeight: 120,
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
  primaryText: { color: theme.color.onPrimary },
  stop: { backgroundColor: theme.color.danger, borderColor: theme.color.danger },
}));
