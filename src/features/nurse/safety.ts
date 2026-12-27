/**
 * Scope guard for the nurse. SestraMedi is NOT a medical device:
 * it helps remember, schedule and explain medical terms written in documents.
 * It never gives a medical opinion, interprets symptoms or changes therapy.
 * When asked for that, it refers the person to their doctor and offers logistics.
 *
 * Runs on the device before any AI call. Pure function, no dependencies.
 */

export type Intent =
  /** Asks for a diagnosis, symptom interpretation, or a therapy change. */
  | 'medical_opinion'
  /** Describes an emergency: call 194 (Serbia) / 112. */
  | 'emergency'
  /** Everything the app may help with: reminders, schedule, explaining terms. */
  | 'allowed';

/** Lowercase and strip Serbian diacritics so "šta" and "sta" match the same. */
const CYR: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', ђ: 'dj', е: 'e', ж: 'z', з: 'z', и: 'i', ј: 'j', к: 'k', л: 'l',
  љ: 'lj', м: 'm', н: 'n', њ: 'nj', о: 'o', п: 'p', р: 'r', с: 's', т: 't', ћ: 'c', у: 'u', ф: 'f', х: 'h',
  ц: 'c', ч: 'c', џ: 'dz', ш: 's',
};

/** Also Cyrillic: "Да ли је нормално" matches the same as "da li je normalno". */
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[а-шђјљњћџ]/g, (c) => CYR[c] ?? c)
    .replace(/đ/g, 'dj')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
}

const EMERGENCY = [
  /ne mogu da disem/, /gusim se/, /bol u grudima/, /onesvest/, /izgubio svest|izgubila svest/,
  /\bcan'?t breathe\b/, /chest pain/, /\bfaint(ed|ing)?\b/, /unconscious/,
];

const MEDICAL_OPINION = [
  // Serbian
  /sta mi je\b/, /da li je (to )?(opasno|ozbiljno|normalno|lose)/, /da li (je )?treba da (prestanem|povecam|smanjim|preskocim|promenim)/,
  /da li (da|mogu da) (prestanem|povecam|smanjim|preskocim|promenim|uzmem jos)/, /dijagnoz/, /simptom/,
  /da li (je|su|mi je|mi su) .*\b(normal\w*|dobar|dobr[aio]|los[aei]?|visok\w*|nizak|nisk\w*|u granicama|u redu|povisen\w*|snizen\w*)\b/,
  /da li (je|su|mi je|mi su) .*\b(normal\w*|dobar|dobr[aio]|los[aei]?|visok\w*|nizak|nisk\w*|u granicama|u redu|povisen\w*|snizen\w*)\b/,
  // Stopping a medicine on one's own: the doctor decides (a doctor having stopped it is allowed).
  /\b(prestacu|prestajem|prestala bih|prestao bih|hocu da prestanem|zelim da prestanem|necu vise( da)? (pijem|piti|uzimam))\b/,
  /\bboli me\b/, /\bbol(ovi)? u\b/, /da li imam\b/, /da li je ovaj nalaz (dobar|los)/, /koliko je ozbiljn/,
  // English
  /what'?s wrong with me/, /is (it|this) (dangerous|serious|normal|bad)/, /is my .* (normal|ok|okay|high|low|good|bad)\b/, /should i (stop|increase|reduce|skip|change)/, /\bi('m| am| will|'ll) (going to )?stop taking\b/,
  /diagnos/, /symptom/, /do i have\b/, /\bit hurts\b/, /\bpain in\b/, /is (my|this) result (good|bad)/,
];

export function classify(text: string): Intent {
  const t = normalize(text);
  if (EMERGENCY.some((p) => p.test(t))) return 'emergency';
  if (MEDICAL_OPINION.some((p) => p.test(t))) return 'medical_opinion';
  return 'allowed';
}

export interface CareContact {
  /** e.g. "dr Jelena Marković, opšta praksa" */
  name: string;
  /** Booking phone, e.g. the call center number. */
  phone?: string;
  institution?: string;
}

export type Lang = 'sr' | 'en';

/** Reply used instead of a medical opinion: refer to a doctor and offer logistics. */
export function referralReply(lang: Lang, contacts: CareContact[]): string {
  const lines = contacts.map((c) =>
    [c.name, c.institution, c.phone].filter(Boolean).join(' · '),
  );
  if (lang === 'en') {
    return [
      "I can't judge that, only a doctor can. I can help you get to one.",
      ...(lines.length ? ['Your doctors:', ...lines] : []),
      'Shall I help you book an appointment or write down your question for the doctor?',
    ].join('\n');
  }
  return [
    'To ne mogu da procenim, to može samo lekar. Mogu da vam pomognem da dođete do njega.',
    ...(lines.length ? ['Vaši lekari:', ...lines] : []),
    'Da li da vam pomognem da zakažete pregled ili da zapišem pitanje za lekara?',
  ].join('\n');
}

export function emergencyReply(lang: Lang): string {
  return lang === 'en'
    ? 'This sounds urgent. Call emergency services now: 194 (ambulance in Serbia) or 112.'
    : 'Ovo zvuči hitno. Odmah pozovite Hitnu pomoć: 194 ili 112.';
}
