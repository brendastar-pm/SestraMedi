/**
 * What Mila's words sound like when read aloud: plain sentences, no symbols or addresses.
 * Pure (no React Native), so it is tested in tests/speech.test.ts.
 */
export type Lang = 'sr' | 'en';

const UNITS: Record<Lang, [RegExp, string][]> = {
  sr: [
    [/(\d)\s*mg\b/gi, '$1 miligrama'],
    [/(\d)\s*(mcg|µg)\b/gi, '$1 mikrograma'],
    [/(\d)\s*ml\b/gi, '$1 mililitara'],
    [/(\d)\s*(ij|iu)\b/gi, '$1 internacionalnih jedinica'],
    [/\btbl\.?(?=\s|$)/gi, 'tableta'],
    [/\bdr\.?(?=\s)/gi, 'doktor'],
  ],
  en: [
    [/(\d)\s*mg\b/gi, '$1 milligrams'],
    [/(\d)\s*(mcg|µg)\b/gi, '$1 micrograms'],
    [/(\d)\s*ml\b/gi, '$1 millilitres'],
    [/(\d)\s*iu\b/gi, '$1 international units'],
    [/\bdr\.?(?=\s)/gi, 'doctor'],
  ],
};

export function speechText(text: string, lang: Lang): string {
  let s = text
    // [label](address) → label; bare addresses are not read.
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\b(https?|amiva):\/\/\S+/gi, '')
    // Markdown marks and quotes.
    .replace(/\*\*|__|`|#+\s/g, '')
    .replace(/[„“”"«»]/g, '')
    // Emoji and pictographs.
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '')
    // List marks become pauses.
    .replace(/^\s*[•\-–]\s+/gm, '')
    .replace(/\s*\n+\s*/g, '. ');
  // Decimal point read the Serbian way: 1.25 → 1,25 (not dates like 25.12.2026).
  if (lang === 'sr') s = s.replace(/(^|[^\d.])(\d+)\.(\d+)(?![.\d])/g, '$1$2,$3');
  for (const [re, to] of UNITS[lang]) s = s.replace(re, to);
  return s
    .replace(/\.\s*\./g, '.')
    .replace(/([:.!?])\./g, '$1')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([.,!?])/g, '$1')
    .trim();
}

export interface VoiceInfo {
  identifier: string;
  language: string;
  quality?: string;
  name?: string;
}

/** Languages that read Serbian Latin understandably when no Serbian voice is installed. */
const CLOSE: Record<Lang, string[]> = { sr: ['hr', 'bs'], en: [] };

/**
 * The voice to read with, on this phone only: a voice that needs the internet is never chosen.
 * `exact` false means a close language (Croatian or Bosnian for Serbian).
 */
export function pickVoice(voices: VoiceInfo[], lang: Lang): { identifier: string; exact: boolean } | null {
  // "sr" or "hr-HR-language" only names a language the engine knows; it is not a voice on the
  // phone (Google then reads from its server, or fails without the internet).
  const placeholder = (v: VoiceInfo) => /^[a-z]{2,3}([-_][a-z]{2,4})?(-language)?$/i.test(v.identifier);
  const local = voices.filter((v) => !/network/i.test(v.identifier) && !/network/i.test(v.name ?? '') && !placeholder(v));
  const base = (v: VoiceInfo) => v.language.toLowerCase().replace('_', '-').split('-')[0];
  const best = (list: VoiceInfo[]) =>
    [...list].sort((a, b) => Number(b.quality === 'Enhanced') - Number(a.quality === 'Enhanced'))[0];
  const exact = best(local.filter((v) => base(v) === lang));
  if (exact) return { identifier: exact.identifier, exact: true };
  for (const l of CLOSE[lang]) {
    const v = best(local.filter((x) => base(x) === l));
    if (v) return { identifier: v.identifier, exact: false };
  }
  return null;
}

export type ReadRate = 'slow' | 'normal';
export const RATES: Record<ReadRate, number> = { slow: 0.8, normal: 1 };
