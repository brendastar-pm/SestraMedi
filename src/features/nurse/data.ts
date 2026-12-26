import type { SQLiteDatabase } from 'expo-sqlite';
import { SPECIALTIES, specialtyByKey } from '../appointments/parse';
import { listAppointments, listReferrals } from '../appointments/store';
import { findTakenDate, isResult, resultValues } from '../reports/labs';
import { listDocuments } from '../documents/store';
import { kindLabel } from '../documents/parse';
import { listQuestions } from '../questions/store';
import { latestMetrics } from '../reports/metrics';
import { listTherapy, syncPrescribing } from '../therapy/store';
import { fold, type MilaData } from './answer';

/** Everything Mila may answer from, read from the encrypted database on the phone. */
export async function loadMilaData(db: SQLiteDatabase, lang: 'sr' | 'en'): Promise<MilaData> {
  await syncPrescribing(db);
  const [therapy, appointments, referrals, questions, docs] = await Promise.all([
    listTherapy(db),
    listAppointments(db),
    listReferrals(db),
    listQuestions(db),
    listDocuments(db),
  ]);
  // Named as in Dokumenta: "Spirometrija, 05.12.2026", not by the file's name.
  const label = (d: (typeof docs)[number]) => {
    const k = kindLabel(d.parsed.kind, lang);
    return k.charAt(0).toUpperCase() + k.slice(1);
  };
  const title = (d: (typeof docs)[number]) => [label(d), d.parsed.date].filter(Boolean).join(', ');
  const docName = new Map(docs.map((d) => [d.id, title(d)]));
  const results = docs
    .filter((d) => isResult(d.parsed.kind))
    .map((d) => {
      const date = findTakenDate(d.text);
      return { doc: d, documentId: d.id, kind: d.parsed.kind, ...(date ? { date } : {}), values: resultValues(d.text) };
    });
  return {
    meds: therapy.map((t) => ({
      id: t.id,
      name: t.name,
      dose: t.dose,
      kind: t.kind,
      active: t.active,
      pending: t.prescribedStatus === 'pending',
      doctor: t.doctor,
      instructions: t.instructions,
      asNeeded: !!t.parsed.asNeeded,
      startDate: t.startDate,
      stopped: t.stopped,
      parsed: t.parsed,
      plan: t.plan,
    })),
    appointments: appointments.map((a) => ({
      id: a.id,
      date: a.date,
      time: a.time,
      specialty: a.specialty,
      doctor: a.doctor,
      institution: a.institution,
      address: a.address,
      note: a.note,
      approx: a.approx,
    })),
    referrals: referrals.map((r) => ({
      documentId: r.document.id,
      name: r.document.name,
      specialty: r.info.specialty ?? null,
      validUntil: r.validUntil ?? r.info.validUntil ?? null,
      status: r.status,
      ...(r.days !== undefined ? { days: r.days } : {}),
    })),
    questions: questions.map((q) => ({
      id: q.id,
      text: lang === 'sr' ? q.sr : q.en,
      specialty: q.specialty,
      doctor: q.doctor,
      answered: q.answered,
    })),
    metrics: latestMetrics(results, lang, 'recent').map((m) => ({
      name: m.name,
      date: m.date,
      value: m.value,
      ...(m.unit ? { unit: m.unit } : {}),
      ...(m.range ? { range: m.range } : {}),
      documentId: m.documentId,
      documentName: docName.get(m.documentId) ?? '',
    })),
    documents: docs.map((d) => ({
      id: d.id,
      name: label(d),
      text: [d.name, d.parsed.doctor, d.parsed.institution, d.text].filter(Boolean).join('\n'),
      date: d.parsed.date ?? null,
    })),
    specialtyName: (key) => {
      const s = specialtyByKey(key);
      return s ? (lang === 'sr' ? s.sr : s.en) : key;
    },
    // The patterns are written for text without diacritics; questions are folded the same way.
    specialties: SPECIALTIES.map((s) => ({ key: s.key, re: s.re })),
  };
}

export { fold };
