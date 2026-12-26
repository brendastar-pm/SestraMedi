/**
 * Who still has to write the prescription. In Serbia a specialist recommends a medicine and the
 * general practitioner (izabrani lekar) prescribes it. The app only keeps track of that step:
 * it never changes a dose and never advises. Pure: tested in tests/prescribing.test.ts.
 */
import type { TherapyKind } from './extract.ts';

/** null: nothing to track (diet, a GP's own therapy); pending: waiting for the GP; prescribed: done. */
export type PrescribedStatus = 'pending' | 'prescribed' | null;

export function initialStatus(
  kind: TherapyKind,
  authorSpecialty: string | null | undefined,
  documentKind: string,
): PrescribedStatus {
  if (kind !== 'medication') return null;
  if (documentKind === 'prescription') return 'prescribed';
  if (authorSpecialty && authorSpecialty !== 'gp') return 'pending';
  return null;
}

export interface PendingItem {
  name: string;
  dose: string | null;
  /** The specialist who recommended it (specialty key). */
  specialty: string | null;
}

/** The question for the GP: "Da li možete da mi propišete Concor 5 mg, prema preporuci kardiologa?" */
export function gpQuestion(item: PendingItem, specialtyGenitive: string | null, lang: 'sr' | 'en'): string {
  const what = [item.name, item.dose].filter(Boolean).join(' ');
  if (lang === 'en') {
    return `Could you prescribe ${what}${specialtyGenitive ? `, as the ${specialtyGenitive} recommended` : ''}?`;
  }
  return `Da li možete da mi propišete ${what}${specialtyGenitive ? `, prema preporuci ${specialtyGenitive}` : ''}?`;
}

/** Serbian genitive for "prema preporuci …": kardiolog → kardiologa. */
export function genitive(name: string): string {
  if (name === 'ORL') return 'ORL lekara';
  if (name.startsWith('lekar ')) return name.replace(/^lekar /, 'lekara ');
  if (/jatar$/.test(name)) return name.replace(/tar$/, 'tra');
  if (/a$/.test(name)) return name.replace(/a$/, 'e');
  if (/[bcčćdđfghjklmnprsštvzž]$/.test(name)) return `${name}a`;
  return name;
}

/** "Ponesite preporuku kardiologa i neurologa izabranom lekaru da Vam propiše terapiju." */
export function reminderText(specialtiesGenitive: string[], lang: 'sr' | 'en'): string {
  const names = [...new Set(specialtiesGenitive)];
  const list =
    names.length <= 1
      ? (names[0] ?? '')
      : `${names.slice(0, -1).join(', ')} ${lang === 'sr' ? 'i' : 'and'} ${names[names.length - 1]}`;
  if (lang === 'en') {
    return `Take the ${list ? `${list}'s ` : ''}recommendation to your general practitioner to have the therapy prescribed.`;
  }
  return `Ponesite preporuku ${list ? `${list} ` : 'specijaliste '}izabranom lekaru da Vam propiše terapiju.`;
}
