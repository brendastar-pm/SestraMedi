/**
 * Helpers for the text made from a recorded answer. Pure module, tested in tests/transcript.test.ts.
 */

const CYR: Record<string, string> = {
  А: 'A',
  Б: 'B',
  В: 'V',
  Г: 'G',
  Д: 'D',
  Ђ: 'Đ',
  Е: 'E',
  Ж: 'Ž',
  З: 'Z',
  И: 'I',
  Ј: 'J',
  К: 'K',
  Л: 'L',
  Љ: 'Lj',
  М: 'M',
  Н: 'N',
  Њ: 'Nj',
  О: 'O',
  П: 'P',
  Р: 'R',
  С: 'S',
  Т: 'T',
  Ћ: 'Ć',
  У: 'U',
  Ф: 'F',
  Х: 'H',
  Ц: 'C',
  Ч: 'Č',
  Џ: 'Dž',
  Ш: 'Š',
};

/** Whisper often writes Serbian in Cyrillic; the app is in Latin script. */
export function toLatin(text: string): string {
  return text.replace(/[Ѐ-ӿ]/g, (ch) => {
    const up = CYR[ch];
    if (up) return up;
    const lower = CYR[ch.toUpperCase()];
    return lower ? lower.toLowerCase() : ch;
  });
}

/** Joins Whisper's segments into readable text: no doubled spaces, no "[muzika]"-style marks. */
export function cleanTranscript(text: string): string {
  return text
    .replace(/\[[^\]]*\]|\([^)]*(muzik|music|smeh|laugh)[^)]*\)/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\p{Ll}/u, (c) => c.toUpperCase());
}

/**
 * The first sentences, as a preview in the list. Not a summary: only the beginning of the text.
 * Returns null when the whole text is short enough to show.
 */
export function firstSentences(text: string, sentences = 2, maxChars = 160): string | null {
  if (text.length <= maxChars) return null;
  const parts = text.match(/[^.!?]+[.!?]+(\s|$)/g) ?? [];
  let out = parts.slice(0, sentences).join('').trim();
  if (!out || out.length > maxChars) out = text.slice(0, maxChars).replace(/\s+\S*$/, '');
  return out.length < text.length ? out + ' …' : null;
}

/** Expected processing time from earlier runs on this phone (seconds of work per second of audio). */
export function estimateSeconds(audioSeconds: number, ratio: number | null): number {
  return Math.round(audioSeconds * (ratio && ratio > 0 ? ratio : 1));
}

/**
 * A path whisper.rn can open. The phone's recorder answers "file:/data/…" (one slash), which
 * whisper.rn does not recognise as a file URI, so it reads nothing and says "Invalid WAV file".
 */
export function toFilePath(uri: string): string {
  return uri.startsWith('file:') ? decodeURIComponent(uri.replace(/^file:\/*/, '/')) : uri;
}

/**
 * How loud the loudest 50 ms of a 16-bit PCM WAV is (RMS, 0–1). Whisper invents words for a
 * silent recording, so a recording with no speech is not sent to it at all.
 */
export function wavLoudness(bytes: Uint8Array): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));
  if (bytes.length < 12 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') return 0;
  let at = 12;
  let rate = 16000;
  let start = -1;
  let end = bytes.length;
  while (at + 8 <= bytes.length) {
    const size = view.getUint32(at + 4, true);
    if (tag(at) === 'fmt ') rate = view.getUint32(at + 12, true) || rate;
    if (tag(at) === 'data') {
      start = at + 8;
      end = Math.min(bytes.length, start + size || bytes.length);
      break;
    }
    at += 8 + size + (size % 2);
  }
  if (start < 0) return 0;
  const window = Math.max(1, Math.round(rate / 20));
  let best = 0;
  let sum = 0;
  let n = 0;
  for (let i = start; i + 1 < end; i += 2) {
    const v = view.getInt16(i, true) / 32768;
    sum += v * v;
    n += 1;
    if (n === window) {
      best = Math.max(best, Math.sqrt(sum / n));
      sum = 0;
      n = 0;
    }
  }
  if (n > 0) best = Math.max(best, Math.sqrt(sum / n));
  return best;
}

/** Below this the recording holds no speech (a quiet voice near the phone is around 0.03–0.3). */
export const SILENCE_LEVEL = 0.01;
