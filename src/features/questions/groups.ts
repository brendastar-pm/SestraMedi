/**
 * Questions for the doctor, grouped by the doctor they are for. Pure: tested in tests/groups.test.ts.
 *
 * A question belongs to the appointment it was attached to, else to its specialty, else to its
 * doctor; questions with none of these go to "Bez lekara". The header shows the next appointment
 * with that doctor, when there is one.
 */
import { isForVisit, sameDoctor, type VisitQuestion } from './auto.ts';

export interface GroupVisit {
  id: number;
  /** YYYY-MM-DD */
  date: string;
  time: string | null;
  specialty: string | null;
  doctor: string | null;
}

export interface QuestionGroup<Q> {
  /** "s:cardiology", "d:<doctor>", or "none". */
  key: string;
  specialty: string | null;
  /** Doctor names seen for this group, as written. */
  doctors: string[];
  next: GroupVisit | null;
  questions: Q[];
  open: number;
}

/**
 * Groups in a fixed order: the general practitioner first, then by the next appointment
 * (soonest first), then the others by name; "Bez lekara" last.
 * `visits` are upcoming appointments, soonest first.
 */
export function groupByDoctor<Q extends VisitQuestion>(
  questions: Q[],
  visits: GroupVisit[],
  nameOf: (specialty: string) => string,
): QuestionGroup<Q>[] {
  const groups: QuestionGroup<Q>[] = [];
  const find = (specialty: string | null, doctor: string | null): QuestionGroup<Q> | undefined =>
    groups.find((g) =>
      specialty ? g.specialty === specialty : doctor ? !g.specialty && g.doctors.some((d) => sameDoctor(d, doctor)) : g.key === 'none',
    );

  for (const q of questions) {
    // An attached appointment decides the doctor.
    const attached = q.appointmentId && q.appointmentId > 0 ? visits.find((v) => v.id === q.appointmentId) : undefined;
    const specialty = attached?.specialty ?? q.specialty ?? null;
    const doctor = attached?.doctor ?? q.doctor ?? null;
    let g = find(specialty, doctor);
    if (!g) {
      g = {
        key: specialty ? `s:${specialty}` : doctor ? `d:${doctor}` : 'none',
        specialty,
        doctors: [],
        next: null,
        questions: [],
        open: 0,
      };
      groups.push(g);
    }
    if (doctor && !g.doctors.some((d) => sameDoctor(d, doctor))) g.doctors.push(doctor);
    g.questions.push(q);
    if (!q.answered) g.open += 1;
  }

  for (const g of groups) {
    if (g.key === 'none') continue;
    g.next =
      visits.find((v) =>
        g.questions.some((q) => !q.answered && isForVisit(q, v)) ||
        (g.specialty ? v.specialty === g.specialty : g.doctors.some((d) => sameDoctor(d, v.doctor))),
      ) ?? null;
  }

  const rank = (g: QuestionGroup<Q>) => (g.specialty === 'gp' ? 0 : g.key === 'none' ? 3 : g.next ? 1 : 2);
  return groups.sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (a.next && b.next ? `${a.next.date}${a.next.time ?? ''}`.localeCompare(`${b.next.date}${b.next.time ?? ''}`) : 0) ||
      title(a, nameOf).localeCompare(title(b, nameOf), 'sr'),
  );
}

/** "Kardiolog · dr Jelena Marković", or the doctor alone. */
export function title<Q>(g: QuestionGroup<Q>, nameOf: (specialty: string) => string): string {
  const spec = g.specialty ? nameOf(g.specialty) : '';
  const name = spec ? spec.charAt(0).toUpperCase() + spec.slice(1) : '';
  return [name, ...g.doctors].filter(Boolean).join(' · ');
}
