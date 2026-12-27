import * as Speech from 'expo-speech';
import { localVoices } from '../../../modules/amiva-voices';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, AppState, Linking, Platform } from 'react-native';
import { pickVoice, RATES, speechText, type Lang, type ReadRate } from './text';

/**
 * Reading aloud with the phone's own speech engine (Android TextToSpeech): the text does not leave
 * the phone, and a voice that needs the internet is never chosen.
 */

export type VoiceState = 'ok' | 'close' | 'none';

let speakingId: string | null = null;
const listeners = new Set<(id: string | null) => void>();
function setSpeaking(id: string | null) {
  speakingId = id;
  for (const l of listeners) l(id);
}

/** Which message is being read now (null: none). */
export function onSpeaking(l: (id: string | null) => void): () => void {
  listeners.add(l);
  l(speakingId);
  return () => {
    listeners.delete(l);
  };
}

const voiceCache: Partial<Record<Lang, { identifier: string; exact: boolean } | null>> = {};

async function voiceFor(lang: Lang) {
  if (lang in voiceCache) return voiceCache[lang]!;
  // Android: only voices installed on the phone (see modules/amiva-voices); elsewhere the list
  // from the speech engine, without the ones marked as needing the internet.
  const voices = (await localVoices().catch(() => null)) ?? (await Speech.getAvailableVoicesAsync().catch(() => []));
  const v = pickVoice(voices, lang);
  // An empty list can mean the engine is still starting: ask again next time.
  if (voices.length) voiceCache[lang] = v;
  return v;
}

/** Forget the chosen voices (after the user installed one). */
export function refreshVoices() {
  delete voiceCache.sr;
  delete voiceCache.en;
}

export async function voiceState(lang: Lang): Promise<VoiceState> {
  const v = await voiceFor(lang);
  return !v ? 'none' : v.exact ? 'ok' : 'close';
}

/** Reads one text; a text already being read stops first. Resolves false when there is no voice. */
export async function speak(id: string, text: string, lang: Lang, rate: ReadRate): Promise<boolean> {
  stopSpeaking();
  const v = await voiceFor(lang);
  if (!v) return false;
  const words = speechText(text, lang);
  if (!words) return true;
  setSpeaking(id);
  const done = () => {
    if (speakingId === id) setSpeaking(null);
  };
  Speech.speak(words, {
    language: lang === 'sr' ? 'sr-RS' : 'en-US',
    voice: v.identifier,
    rate: RATES[rate],
    onDone: done,
    onStopped: done,
    onError: done,
  });
  return true;
}

export function stopSpeaking() {
  if (speakingId) setSpeaking(null);
  Speech.stop();
}

// A call, the home button or another app: reading stops.
AppState.addEventListener('change', (s) => {
  if (s !== 'active') stopSpeaking();
});

/** The phone's speech settings, where a Serbian voice can be installed. */
export async function openSpeechSettings(): Promise<void> {
  if (Platform.OS !== 'android') return Linking.openSettings();
  try {
    await Linking.sendIntent('com.android.settings.TTS_SETTINGS');
  } catch {
    try {
      await Linking.sendIntent('android.speech.tts.engine.INSTALL_TTS_DATA');
    } catch {
      await Linking.openSettings();
    }
  }
  refreshVoices();
}

/** True while TalkBack (or another screen reader) is on: then Mila does not read by herself. */
export function useScreenReader(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isScreenReaderEnabled().then(setOn).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('screenReaderChanged', setOn);
    return () => sub.remove();
  }, []);
  return on;
}

/** The id of the message being read now. */
export function useSpeaking(): string | null {
  const [id, setId] = useState<string | null>(speakingId);
  useEffect(() => onSpeaking(setId), []);
  return id;
}
