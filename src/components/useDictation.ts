import { requestRecordingPermissionsAsync, setAudioModeAsync, useAudioStream } from 'expo-audio';
import { File } from 'expo-file-system';
import { useEffect, useRef, useState } from 'react';
import { Alert, Linking } from 'react-native';
import { downloadModel, MODEL_MB, modelReady, transcribeFile } from '../features/questions/whisper';
import { useI18n } from '../i18n/I18nProvider';

export type DictationState = 'idle' | 'recording' | 'download' | 'transcribe';

/**
 * Speak instead of typing: tap to record, tap again to stop; the words come back as text,
 * made on the phone (Whisper). The recording is deleted as soon as the text is made.
 */
export function useDictation(onText: (text: string) => void) {
  const { t } = useI18n();
  const { stream } = useAudioStream({ sampleRate: 16000, channels: 1, encoding: 'int16' });
  const [state, setState] = useState<DictationState>('idle');
  const [elapsed, setElapsed] = useState(0);
  const [progress, setProgress] = useState(0);
  const startedAt = useRef(0);
  // A second tap while the microphone is still starting must not start it twice.
  const starting = useRef(false);

  useEffect(() => {
    if (state !== 'recording') return;
    const id = setInterval(() => setElapsed((Date.now() - startedAt.current) / 1000), 500);
    return () => clearInterval(id);
  }, [state]);

  async function start() {
    if (starting.current) return;
    starting.current = true;
    try {
      await begin();
    } finally {
      starting.current = false;
    }
  }

  async function begin() {
    const perm = await requestRecordingPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(t('mic.deniedTitle'), t('mic.denied'), [
        { text: t('cancel'), style: 'cancel' },
        ...(perm.canAskAgain ? [] : [{ text: t('mic.openSettings'), onPress: () => Linking.openSettings() }]),
      ]);
      return;
    }
    try {
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await stream.start();
      await stream.startFileRecordingAsync({ format: 'wav' });
      startedAt.current = Date.now();
      setElapsed(0);
      setState('recording');
    } catch (e) {
      console.warn('Recording did not start', e);
      Alert.alert(t('mic.failedTitle'), t('mic.failed'));
      await setAudioModeAsync({ allowsRecording: false }).catch(() => {});
      setState('idle');
    }
  }

  async function ensureModel(): Promise<boolean> {
    if (modelReady()) return true;
    const ok = await new Promise<boolean>((resolve) =>
      Alert.alert(t('transcript.modelTitle'), t('transcript.modelText').replace('{mb}', String(MODEL_MB)), [
        { text: t('cancel'), style: 'cancel', onPress: () => resolve(false) },
        { text: t('transcript.download'), onPress: () => resolve(true) },
      ]),
    );
    if (!ok) return false;
    setState('download');
    setProgress(0);
    try {
      await downloadModel(setProgress);
      return true;
    } catch (e) {
      console.warn('Model download failed', e);
      Alert.alert(t('mic.failedTitle'), t('transcript.error.download'));
      return false;
    }
  }

  async function stop() {
    let uri: string | null = null;
    try {
      const result = await stream.stopFileRecordingAsync();
      uri = result.uri ?? null;
    } finally {
      stream.stop();
      await setAudioModeAsync({ allowsRecording: false }).catch(() => {});
    }
    if (!uri) {
      setState('idle');
      return;
    }
    try {
      if (!(await ensureModel())) return;
      setState('transcribe');
      setProgress(0);
      const text = await transcribeFile(uri, setProgress);
      if (text.trim()) onText(text.trim());
      else Alert.alert(t('mic.emptyTitle'), t('mic.empty'));
    } catch (e) {
      console.warn('Dictation failed', e);
      Alert.alert(t('mic.failedTitle'), t('transcript.error.transcribe'));
    } finally {
      const f = new File(uri);
      if (f.exists) f.delete();
      setState('idle');
    }
  }

  /** The one button: start, or stop and make the text. Busy while the text is being made. */
  function toggle() {
    if (state === 'idle') start();
    else if (state === 'recording') stop();
  }

  return { state, elapsed, progress, toggle };
}
