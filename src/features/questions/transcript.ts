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
