/**
 * Questions for the doctor that the app proposes from what it could not find in the documents:
 * a medicine without how often or when, without a duration, the same medicine with different
 * doses, a result without a date, a value without a unit. They only ask; they never answer.
 *
 * Pure module: no React/Expo imports, tested in tests/questions.test.ts.
 */

export type Topic = 'therapy' | 'results' | 'schedule' | 'appointments' | 'documents' | 'other';

export interface ProposedQuestion {
  /** Stable key, so a question is proposed once and stays answered once answered. */
  autoKey: string;
  topic: Topic;
  /** Medicine name, when the question is about one medicine. */
  subject?: string;
  sr: string;
  en: string;
  source: { type: 'therapy' | 'document'; id: number };
}

export interface TherapyFacts {
  id: number;
  kind: string;
  name: string;
  dose: string | null;
  active: boolean;
  timesPerDay?: number;
  everyHours?: number;
  weekly?: boolean;
  asNeeded?: boolean;
  hasTiming: boolean;
  hasDuration: boolean;
}

export interface ResultFacts {
  documentId: number;
  name: string;
  hasDate: boolean;
  valuesWithoutUnit: string[];
}

function fold(text: string): string {
  return text.toLowerCase().replace(/đ/g, 'dj').normalize('NFD').replace(/[̀-ͯ]/g, '');
}

export interface ReferralFacts {
  documentId: number;
  /** "kardiologa" / "cardiologist"; empty when the specialty was not read. */
  forSr: string;
  forEn: string;
  /** dd.mm.yyyy */
  validUntil: string;
  /** Days left; the question is proposed from 14 days before the end. */
  daysLeft: number;
  hasAppointment: boolean;
}

export function proposeQuestions(
  therapy: TherapyFacts[],
  results: ResultFacts[],
  referrals: ReferralFacts[] = [],
): ProposedQuestion[] {
  const out: ProposedQuestion[] = [];
  const meds = therapy.filter((t) => t.kind === 'medication' && t.active);

  for (const t of meds) {
    const label = [t.name, t.dose].filter(Boolean).join(' ');
    const source = { type: 'therapy' as const, id: t.id };
    const known = t.timesPerDay || t.everyHours || t.weekly || t.asNeeded;
    if (!known) {
      out.push({
        autoKey: `therapy:${t.id}:frequency`,
        topic: 'therapy',
        subject: t.name,
        sr: `Koliko često i kada da uzimam ${label}?`,
        en: `How often and when should I take ${label}?`,
        source,
      });
    } else if (!t.hasTiming && !t.asNeeded) {
      out.push({
        autoKey: `therapy:${t.id}:timing`,
        topic: 'schedule',
        subject: t.name,
        sr: `U koje doba dana da uzimam ${label}? Pre ili posle jela?`,
        en: `At what time of day should I take ${label}? Before or after meals?`,
        source,
      });
    }
    // One question at a time: "how long" only once it is known how often.
    if (known && !t.hasDuration && !t.asNeeded) {
      out.push({
        autoKey: `therapy:${t.id}:duration`,
        topic: 'therapy',
        subject: t.name,
        sr: `Koliko dugo da uzimam ${label}?`,
        en: `For how long should I take ${label}?`,
        source,
      });
    }
  }

  // The same medicine in several documents with different doses.
  const byName = new Map<string, TherapyFacts[]>();
  for (const t of meds) byName.set(fold(t.name), [...(byName.get(fold(t.name)) ?? []), t]);
  for (const [key, group] of byName) {
    const doses = [...new Set(group.map((g) => g.dose).filter((d): d is string => !!d))];
    if (doses.length < 2) continue;
    const name = group[0].name;
    out.push({
      autoKey: `dose:${key}:${doses.join('|')}`,
      topic: 'therapy',
      subject: name,
      sr: `Koja doza leka ${name} važi: ${doses.join(' ili ')}?`,
      en: `Which dose of ${name} applies: ${doses.join(' or ')}?`,
      source: { type: 'therapy', id: group[group.length - 1].id },
    });
  }

  for (const r of results) {
    const source = { type: 'document' as const, id: r.documentId };
    if (!r.hasDate) {
      out.push({
        autoKey: `doc:${r.documentId}:date`,
        topic: 'documents',
        sr: `Kog datuma je urađen nalaz „${r.name}“? Datum nije pročitan.`,
        en: `On what date was the result "${r.name}" taken? The date could not be read.`,
        source,
      });
    }
    if (r.valuesWithoutUnit.length) {
      out.push({
        autoKey: `doc:${r.documentId}:units`,
        topic: 'results',
        sr: `U kojoj jedinici su vrednosti ${r.valuesWithoutUnit.join(', ')} na nalazu „${r.name}“?`,
        en: `In what unit are the values ${r.valuesWithoutUnit.join(', ')} on the result "${r.name}"?`,
        source,
      });
    }
  }
  // Logistics only: a referral close to its end without a scheduled appointment.
  for (const r of referrals) {
    if (r.hasAppointment || r.daysLeft > 14 || r.daysLeft < -30) continue;
    const ends = r.validUntil.slice(0, 6);
    const forSr = r.forSr ? ` za ${r.forSr}` : '';
    const forEn = r.forEn ? ` for the ${r.forEn}` : '';
    out.push({
      autoKey: `referral:${r.documentId}:expiry:${r.validUntil}`,
      topic: 'appointments',
      sr:
        r.daysLeft < 0
          ? `Uput${forSr} je istekao ${ends} Treba li mi novi uput od izabranog lekara?`
          : `Uput${forSr} ističe ${ends} Treba li mi novi uput od izabranog lekara?`,
      en:
        r.daysLeft < 0
          ? `The referral${forEn} expired on ${r.validUntil}. Do I need a new one from my GP?`
          : `The referral${forEn} expires on ${r.validUntil}. Do I need a new one from my GP?`,
      source: { type: 'document', id: r.documentId },
    });
  }
  return out;
}

export interface QuestionLike {
  createdAt: string;
  topic: Topic;
  subject: string | null;
  answered: boolean;
}

export type SortOrder = 'newest' | 'oldest';

export interface QuestionFilter {
  /** A topic, or a medicine name ("subject"). Empty: all. */
  topic: Topic | null;
  subject: string | null;
  status: 'open' | 'answered' | 'all';
  order: SortOrder;
}

export function filterQuestions<T extends QuestionLike>(questions: T[], f: QuestionFilter): T[] {
  return questions
    .filter((q) => !f.topic || q.topic === f.topic)
    .filter((q) => !f.subject || (q.subject && fold(q.subject) === fold(f.subject)))
    .filter((q) => f.status === 'all' || (f.status === 'open') !== q.answered)
    .sort((a, b) =>
      f.order === 'newest' ? b.createdAt.localeCompare(a.createdAt) : a.createdAt.localeCompare(b.createdAt),
    );
}

// ---------- Questions for one visit ----------

export interface VisitQuestion {
  answered: boolean;
  specialty: string | null;
  doctor: string | null;
  /** null: matched by specialty or doctor; 0: never matched by itself; > 0: attached to that appointment. */
  appointmentId: number | null;
}

export interface Visit {
  id: number;
  specialty: string | null;
  doctor: string | null;
}

/** "prim. dr Jelena Marković" and "dr Jelena Markovic" are the same doctor. */
export function sameDoctor(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  const key = (s: string) =>
    fold(s)
      .replace(/\b(prim|doc|prof|ass?|mr|sci|med|spec|dr)\b\.?/g, ' ')
      .replace(/[^a-z ]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 1)
      .join(' ');
  return key(a) !== '' && key(a) === key(b);
}

/** Does the question belong to this appointment? Attached to it, or for its specialty or doctor. */
export function isForVisit(q: VisitQuestion, v: Visit): boolean {
  if (q.appointmentId !== null) return q.appointmentId === v.id;
  if (v.specialty && q.specialty === v.specialty) return true;
  return sameDoctor(q.doctor, v.doctor);
}

/** Open questions for the visit; with answered ones when `withAnswered`. */
export function questionsForVisit<T extends VisitQuestion>(questions: T[], v: Visit, withAnswered = false): T[] {
  return questions.filter((q) => (withAnswered || !q.answered) && isForVisit(q, v));
}
