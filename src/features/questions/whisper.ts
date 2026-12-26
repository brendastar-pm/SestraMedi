import * as Crypto from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import type { SQLiteDatabase } from 'expo-sqlite';
import { initWhisper, type WhisperContext } from 'whisper.rn/index';
import { getSetting, setSetting } from '../../data/db';
import { recordingUri } from './recordings';
import { plainUri } from '../privacy/vault';
import { saveTranscript } from './store';
import { cleanTranscript, SILENCE_LEVEL, toFilePath, toLatin, wavLoudness } from './transcript';

/**
 * Turns a recorded answer into text on the phone (whisper.cpp). The recording never leaves the
 * phone. The only network use is downloading the model once, after the user agrees.
 */
/**
 * The "small" multilingual model. "base" (60 MB) wrote Serbian with many wrong words
 * ("preglet kod kar diologa"); "small" gets the same sentences right. It is larger and slower,
 * so it is downloaded only once the user agrees, and an older model is removed after.
 */
export const MODEL = {
  name: 'ggml-small-q5_1.bin',
  // The official whisper.cpp models.
  url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small-q5_1.bin',
  bytes: 190085487,
  sha256: 'ae85e4a935d7a567bd102fe55afc16bb595bdb618e11b2fc7591bc08120411bb',
};
export const MODEL_MB = Math.round(MODEL.bytes / 1024 / 1024);

const SPEED_KEY = 'whisper.speed_ratio';

function modelDir(): Directory {
  const dir = new Directory(Paths.document, 'models');
  if (!dir.exists) dir.create({ idempotent: true, intermediates: true });
  return dir;
}

function modelFile(): File {
  return new File(modelDir(), MODEL.name);
}

export function modelReady(): boolean {
  const f = modelFile();
  return f.exists && f.size === MODEL.bytes;
}

/** Downloads the model and checks it against the published SHA-256; a wrong file is deleted. */
export async function downloadModel(onProgress: (fraction: number) => void, signal?: AbortSignal): Promise<void> {
  const tmp = new File(modelDir(), MODEL.name + '.part');
  if (tmp.exists) tmp.delete();
  await File.downloadFileAsync(MODEL.url, tmp, {
    idempotent: true,
    signal,
    onProgress: ({ bytesWritten, totalBytes }) =>
      onProgress(bytesWritten / (totalBytes > 0 ? totalBytes : MODEL.bytes)),
  });
  const digest = await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, new Uint8Array(await tmp.arrayBuffer()));
  const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  if (hex !== MODEL.sha256) {
    tmp.delete();
    throw new Error('checksum');
  }
  const dest = modelFile();
  if (dest.exists) dest.delete();
  await tmp.move(dest);
  // A model from an earlier version (ggml-base) is no longer used: free the space.
  for (const item of modelDir().list()) {
    if (item instanceof File && item.name.startsWith('ggml-') && item.name !== MODEL.name) item.delete();
  }
}

let context: Promise<WhisperContext> | null = null;

export async function deleteModel(): Promise<void> {
  if (context) {
    const c = await context.catch(() => null);
    context = null;
    await c?.release();
  }
  const dir = new Directory(Paths.document, 'models');
  if (dir.exists) dir.delete();
}

/** Seconds of work per second of audio, measured on this phone. */
export async function speedRatio(db: SQLiteDatabase): Promise<number | null> {
  const v = Number(await getSetting(db, SPEED_KEY));
  return v > 0 ? v : null;
}

// --- Jobs: run in the background, survive leaving the screen, one at a time. ---

export interface Job {
  questionId: number;
  phase: 'waiting' | 'download' | 'transcribe';
  progress: number;
  error?: 'download' | 'checksum' | 'transcribe';
}

const jobs = new Map<number, Job>();
const listeners = new Set<() => void>();
let queue: Promise<void> = Promise.resolve();

function emit() {
  for (const l of listeners) l();
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function jobFor(questionId: number): Job | undefined {
  return jobs.get(questionId);
}

/** Only WAV recordings can be read by whisper.cpp; older ones were AAC (.m4a). */
export function canTranscribe(audioPath: string): boolean {
  return /\.wav$/i.test(audioPath);
}

export function startTranscription(
  db: SQLiteDatabase,
  questionId: number,
  audioPath: string,
  audioSeconds: number,
  onDone: () => void,
): void {
  if (jobs.has(questionId) && !jobs.get(questionId)?.error) return;
  const set = (job: Omit<Job, 'questionId'>) => {
    jobs.set(questionId, { questionId, ...job });
    emit();
  };
  set({ phase: 'waiting', progress: 0 });
  queue = queue.then(async () => {
    if (!modelReady()) {
      try {
        set({ phase: 'download', progress: 0 });
        await downloadModel((f) => set({ phase: 'download', progress: f }));
      } catch (e) {
        console.warn('Model download failed', e);
        set({ phase: 'download', progress: 0, error: String(e).includes('checksum') ? 'checksum' : 'download' });
        return;
      }
    }
    set({ phase: 'transcribe', progress: 0 });
    const started = Date.now();
    try {
      if (!context) context = initWhisper({ filePath: modelFile().uri });
      const ctx = await context;
      const audio = await plainUri(recordingUri(audioPath));
      const { promise } = ctx.transcribe(toFilePath(audio), {
        language: 'sr',
        maxThreads: 4,
        // Nudges Whisper towards Latin script and medical vocabulary.
        prompt: 'Terapija, lek, doza, nalazi, kontrola, pritisak, laboratorija.',
        onProgress: (p: number) => set({ phase: 'transcribe', progress: p / 100 }),
      });
      const result = await promise;
      const text = cleanTranscript(toLatin(result.result));
      await saveTranscript(db, questionId, text);
      if (audioSeconds > 0) await setSetting(db, SPEED_KEY, String((Date.now() - started) / 1000 / audioSeconds));
      console.log(`Transcribed ${audioSeconds}s of audio in ${(Date.now() - started) / 1000}s`);
      jobs.delete(questionId);
      emit();
      onDone();
    } catch (e) {
      console.warn('Transcription failed', e);
      context = null;
      set({ phase: 'transcribe', progress: 0, error: 'transcribe' });
    }
  });
}

/**
 * Text from any WAV recording (the chat's microphone, a referral told by voice), on the phone.
 * The model must be there already (see downloadModel); runs after any other transcription.
 */
export function transcribeFile(uri: string, onProgress?: (fraction: number) => void): Promise<string> {
  const run = queue.then(async () => {
    if (!context) context = initWhisper({ filePath: modelFile().uri });
    const ctx = await context;
    const audio = new File(uri);
    if (audio.exists && wavLoudness(await audio.bytes()) < SILENCE_LEVEL) return '';
    const { promise } = ctx.transcribe(toFilePath(uri), {
      language: 'sr',
      maxThreads: 4,
      prompt: 'Terapija, lek, doza, nalazi, kontrola, pritisak, laboratorija, uput, kardiolog, termin.',
      onProgress: (p: number) => onProgress?.(p / 100),
    });
    const result = await promise;
    return cleanTranscript(toLatin(result.result));
  });
  queue = run.then(
    () => undefined,
    () => {
      context = null;
    },
  );
  return run;
}
