/**
 * Words in Mila's messages that name a page of the app ("lekovima", "terminima", "nalazima"),
 * so the chat can make each one a link inside the sentence. Pure: tested in tests/links.test.ts.
 */

export type PageKey = 'schedule' | 'appointments' | 'medications' | 'documents' | 'reports' | 'questions' | 'settings';

export const PAGE_ROUTE: Record<PageKey, string> = {
  schedule: '/schedule',
  appointments: '/appointments',
  medications: '/therapy',
  documents: '/documents',
  reports: '/reports',
  questions: '/questions',
  settings: '/settings',
};

// Serbian forms (all cases) and English. Matched on whole words, case ignored.
// "Danas" is a page only in quotes, otherwise it is just "today".
const PAGES: [PageKey, string][] = [
  ['questions', 'pitanj(?:a|ima|e)? za lekar[a-zčćšžđ]*|questions? for the doctor'],
  ['schedule', 'raspored(?:a|u|om|i)?|schedule|[„"]danas[“"]|[„"]today[“"]'],
  ['appointments', 'termin(?:a|u|om|i|e|ima)?|uput(?:a|u|om|i|e|ima)?|appointments?|referrals?'],
  ['medications', 'lek(?:a|u|om|ovi|ova|ove|ovima)?|terapij(?:a|e|u|om|i)|medicines?|medications?|therapy'],
  ['documents', 'dokument(?:a|u|om|i|e|ima)?|documents?'],
  ['reports', 'nalaz(?:a|u|om|i|e|ima)?|results?'],
  ['settings', 'podešavanj(?:a|ima|u|e)|privatnost(?:i)?|settings|privacy'],
];

const LETTER = 'A-Za-zČĆŠŽĐčćšžđ';
const WORDS = new RegExp(
  `(?<![${LETTER}])(?:${PAGES.map(([, re]) => `(${re})`).join('|')})(?![${LETTER}])`,
  'giu',
);

export type Span = { text: string; page?: PageKey };

/**
 * The text cut into plain pieces and page words. Each page is linked once, at its first mention,
 * so a sentence does not turn into a row of links.
 */
export function linkPages(text: string): Span[] {
  const out: Span[] = [];
  const seen = new Set<PageKey>();
  let last = 0;
  for (const m of text.matchAll(WORDS)) {
    const group = m.slice(1).findIndex((g) => g !== undefined);
    const page = PAGES[group][0];
    if (seen.has(page)) continue;
    seen.add(page);
    if (m.index > last) out.push({ text: text.slice(last, m.index) });
    out.push({ text: m[0], page });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

/** The pages a text names, in order. */
export function findPageMentions(text: string): PageKey[] {
  return linkPages(text).flatMap((s) => (s.page ? [s.page] : []));
}
