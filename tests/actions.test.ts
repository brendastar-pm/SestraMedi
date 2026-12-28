/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { parseCommand, type ActionData } from '../src/features/actions/parse.ts';
import { ACTIONS, NOT_ACTIONS, actionById, confirmText, helpFromRegistry, secondConfirm } from '../src/features/actions/registry.ts';
import { classify } from '../src/features/nurse/safety.ts';
import { readInstructions, planItem } from '../src/features/therapy/schedule.ts';

// Saturday 26 December 2026, 10:00.
const NOW = new Date(2026, 11, 26, 10, 0);

function med(id: number, name: string, dose: string, instructions: string, extra: object = {}) {
  const parsed = readInstructions(instructions);
  return {
    id,
    name,
    dose,
    kind: 'medication',
    active: true,
    pending: false,
    doctor: null,
    instructions,
    asNeeded: !!parsed.asNeeded,
    startDate: '01.12.2026',
    stopped: false,
    parsed,
    plan: planItem('medication', parsed),
    ...extra,
  };
}

const DATA: ActionData = {
  meds: [
    med(1, 'Concor', '5 mg', 'ujutru'),
    med(2, 'Pantoprazol', '20 mg', 'pre doručka'),
    med(3, 'Spiriva', '18 mcg', '1x1', { pending: true }),
    med(4, 'Tritace', '5 mg', 'uveče'),
    med(5, 'Tritace', '2.5 mg', 'uveče'),
    med(6, 'Lasix', '40 mg', '2x1'),
  ],
  appointments: [
    { id: 5, date: '2027-01-08', time: '11:15', specialty: 'cardiology', doctor: 'dr Jelena Marković', institution: 'KBC Zvezdara', address: null, note: null, approx: false },
    { id: 6, date: '2026-12-24', time: '09:00', specialty: 'pulmonology', doctor: null, institution: null, address: null, note: null, approx: false },
    { id: 7, date: '2027-02-10', time: null, specialty: 'cardiology', doctor: null, institution: null, address: null, note: null, approx: true },
  ],
  referrals: [{ documentId: 9, name: 'Uput', specialty: 'cardiology', validUntil: '04.01.2027', status: 'expiring', days: 9 }],
  questions: [
    { id: 1, text: 'Da li mogu da nastavim šetnje?', specialty: 'cardiology', doctor: null, answered: false },
    { id: 2, text: 'Koliko kiseonika da koristim noću?', specialty: 'pulmonology', doctor: null, answered: false },
    { id: 3, text: 'Kada je sledeća kontrola?', specialty: 'cardiology', doctor: null, answered: true },
  ],
  metrics: [],
  documents: [
    { id: 9, name: 'Uput kardiolog', text: '', date: '20.12.2026' },
    { id: 12, name: 'Otpusna lista KBC', text: '', date: '19.08.2026' },
    { id: 14, name: 'Laboratorijski nalaz', text: '', date: '12.11.2026' },
  ],
  specialtyName: (k) => ({ cardiology: 'kardiolog', pulmonology: 'pulmolog', gp: 'lekar opšte prakse' })[k] ?? k,
  specialties: [
    { key: 'cardiology', re: /kardiolo|cardiolo/ },
    { key: 'pulmonology', re: /pulmolo/ },
    { key: 'gp', re: /opste prakse|izabran/ },
  ],
};

const p = (text: string) => parseCommand(text, DATA, 'sr', NOW);
function act(text: string) {
  const r = p(text);
  assert.equal(r.kind, 'action', `${text} → ${JSON.stringify(r)}`);
  return r as Extract<ReturnType<typeof p>, { kind: 'action' }>;
}

test('doses: Latin, Cyrillic, without diacritics, with a time, a part of the day or none', () => {
  const a = act('Popila sam Concor u 8:10');
  assert.equal(a.id, 'dose.taken');
  assert.deepEqual(a.params.doses?.map((d) => d.therapyId), [1]);
  assert.equal(a.params.time, '08:10');
  assert.equal(a.params.date, '2026-12-26');
  assert.deepEqual(act('Попила сам конкор').params.doses?.map((d) => d.therapyId), [1]);
  assert.deepEqual(act('popila sam concor').params.doses?.map((d) => d.therapyId), [1]);
  const morning = act('Popila sam jutarnje lekove').params.doses!.map((d) => d.therapyId).sort();
  assert.ok(morning.includes(1) && morning.includes(2) && !morning.includes(4));
  const y = act('Nisam popila Lasix juče');
  assert.equal(y.id, 'dose.skipped');
  assert.equal(y.params.date, '2026-12-25');
  assert.deepEqual(act('Popila sam Tritace 2,5').params.doses?.map((d) => d.therapyId), [5]);
  assert.equal(act('Poništi oznaku za Concor').id, 'dose.undo');
  const s = act('Podseti me za 30 minuta za lekove');
  assert.equal(s.id, 'reminder.snooze');
  assert.equal(s.params.minutes, 30);
});

test('ambiguity: "Concor" with two Concors asks which', () => {
  const data = { ...DATA, meds: [...DATA.meds, med(9, 'Concor Cor', '1,25 mg', 'ujutru')] };
  const r = parseCommand('Popila sam Concor', data, 'sr', NOW);
  assert.equal(r.kind, 'action');
  if (r.kind !== 'action') return;
  assert.deepEqual(r.missing, ['doses']);
  assert.deepEqual(r.choices?.map((c) => c.label), ['Concor 5 mg', 'Concor Cor 1,25 mg']);
  assert.deepEqual(r.choices?.[1].params.doses?.map((d) => d.therapyId), [9]);
  const one = parseCommand('Popila sam Concor 5', data, 'sr', NOW);
  assert.equal(one.kind === 'action' && one.params.doses?.length, 1);
});

test('medicines from a document open the check card, never write directly', () => {
  const r = parseCommand('Dodaj lekove iz otpusne liste', DATA, 'sr', NOW);
  assert.equal(r.kind, 'action');
  if (r.kind !== 'action') return;
  assert.equal(r.id, 'therapy.fromDocument');
  assert.equal(actionById(r.id).opensScreen, true);
  assert.equal(r.params.documentId, 12);
});

test('Ana’s examples: an appointment on a date; "skloni ... višak je" removes that dose', () => {
  const a = act('Dodaj termin za kardiologa za 25.12.2026');
  assert.equal(a.id, 'appointment.add');
  assert.equal(a.params.date, '2026-12-25');
  assert.equal(a.params.specialty, 'cardiology');
  for (const q of ['Skloni lek Tritace u dozi 2.5mg, višak je', 'skloni lek tritace 2,5 mg visak je']) {
    const r = act(q);
    assert.equal(r.id, 'med.remove');
    assert.equal(r.params.medId, 5, q);
    assert.equal(r.params.reason, 'duplicate', q);
    assert.deepEqual(r.missing, []);
  }
  assert.equal(confirmText('med.remove', { medId: 5, medName: 'Tritace 2.5 mg' }, 'sr'), 'Da uklonim Tritace 2.5 mg sa spiska? Ostaje sačuvan i može da se vrati.');
});

test('a question about the doses is answered, not done', () => {
  assert.equal(p('Da li sam popila Concor?').kind, 'none');
  assert.equal(p('Koje lekove pijem sutra?').kind, 'none');
});

test('appointments: add, move, delete, visit marks, calendar', () => {
  const add = act('Zakazan mi je pregled kod pulmologa 15.1. u 9');
  assert.equal(add.id, 'appointment.add');
  assert.equal(add.params.date, '2027-01-15');
  assert.equal(add.params.time, '09:00');
  assert.equal(add.params.specialty, 'pulmonology');
  assert.deepEqual(act('Zakaži pregled kod kardiologa').missing, ['date']);
  const mv = act('Pomeri pregled kod kardiologa na 20.1. u 10');
  assert.equal(mv.id, 'appointment.move');
  assert.equal(mv.params.appointmentId, 5);
  assert.equal(mv.params.date, '2027-01-20');
  assert.equal(mv.params.time, '10:00');
  assert.equal(act('Obriši pregled kod kardiologa').params.appointmentId, 5);
  const went = act('Bila sam kod pulmologa');
  assert.equal(went.id, 'visit.mark');
  assert.equal(went.params.status, 'attended');
  assert.equal(went.params.appointmentId, 6);
  assert.equal(act('Nisam bila na pregledu kod pulmologa').params.status, 'missed');
  assert.equal(act('Pregled kod kardiologa je otkazan').params.status, 'cancelled');
  const cal = act('Dodaj pregled kod kardiologa u kalendar');
  assert.equal(cal.id, 'calendar.addOne');
  assert.equal(cal.params.appointmentId, 5);
  assert.equal(act('Ukloni sve preglede iz kalendara').id, 'calendar.removeAll');
});

test('medicines: prescribed, stopped by the doctor, removed with a reason, put back', () => {
  const rx = act('Lekar opšte prakse je propisao Spirivu');
  assert.equal(rx.id, 'med.prescribed');
  assert.equal(rx.params.medId, 3);
  assert.equal(rx.params.prescribed, true);
  assert.equal(act('Spiriva još nije propisana').params.prescribed, false);
  const stop = act('Kardiolog je ukinuo Lasix');
  assert.equal(stop.id, 'med.stop');
  assert.equal(stop.params.medId, 6);
  const wrong = act('Tritace 2.5 je pogrešno upisan');
  assert.equal(wrong.id, 'med.remove');
  assert.equal(wrong.params.reason, 'wrong');
  assert.equal(wrong.params.medId, 5);
  assert.equal(act('Lasix je duplikat').params.reason, 'duplicate');
  assert.deepEqual(act('Obriši Concor').missing, ['reason']);
  assert.equal(act('Vrati Lasix u terapiju').id, 'med.restore');
  assert.equal(act('Ispravi doziranje za Concor').id, 'med.edit');
});

test('ambiguity: two medicines with the same name give a choice', () => {
  const a = act('Obriši Tritace, duplikat je');
  assert.equal(a.id, 'med.remove');
  assert.deepEqual(a.missing, ['medId']);
  assert.deepEqual(a.choices?.map((c) => c.label), ['Tritace 5 mg', 'Tritace 2.5 mg']);
});

test('questions: add, answer, reopen, delete, move', () => {
  const q = act('Dodaj pitanje za kardiologa: da li smem da letim avionom?');
  assert.equal(q.id, 'question.add');
  assert.equal(q.params.text, 'da li smem da letim avionom?');
  assert.equal(q.params.specialty, 'cardiology');
  assert.equal(confirmText(q.id, q.params, 'sr'), 'Da zapišem pitanje za kardiologa: „da li smem da letim avionom?“?');
  assert.deepEqual(act('Zapiši pitanje').missing, ['text']);
  const ans = act('Odgovor na pitanje o šetnji: može, 30 minuta dnevno');
  assert.equal(ans.id, 'question.answer');
  assert.equal(ans.params.questionId, 1);
  assert.equal(ans.params.text, 'može, 30 minuta dnevno');
  assert.equal(act('Vrati pitanje o kontroli').params.questionId, 3);
  assert.equal(act('Obriši pitanje o kiseoniku').params.questionId, 2);
  const mv = act('Premesti pitanje o šetnji kod pulmologa');
  assert.equal(mv.id, 'question.move');
  assert.equal(mv.params.questionId, 1);
  assert.equal(mv.params.specialty, 'pulmonology');
});

test('documents, referrals, privacy, language, pages', () => {
  assert.equal(act('Slikaj nalaz').id, 'document.add');
  const del = act('Obriši otpusnu listu');
  assert.equal(del.id, 'document.delete');
  assert.equal(del.params.documentId, 12);
  const kind = act('Označi poslednji dokument kao uput');
  assert.equal(kind.id, 'document.kind');
  assert.equal(kind.params.documentId, 14);
  assert.equal(kind.params.kind, 'referral');
  const dt = act('Datum poslednjeg dokumenta je 28.12.2026.');
  assert.equal(dt.id, 'document.date');
  assert.equal(dt.params.documentId, 14);
  assert.equal(dt.params.date, '2026-12-28');
  assert.equal(act('Pokaži izveštaje').params.page, '/documents?filter=reports');
  assert.equal(act('Otvori upute').params.page, '/documents?filter=referrals');
  const v = act('Uput za kardiologa važi do 1.3.2027.');
  assert.equal(v.id, 'referral.validity');
  assert.equal(v.params.documentId, 9);
  assert.equal(v.params.date, '2027-03-01');
  assert.equal(act('Povuci saglasnost za statistiku').params.on, false);
  assert.equal(act('Obriši sve moje podatke').id, 'privacy.deleteAll');
  assert.equal(act('Prebaci na engleski').params.lang, 'en');
  assert.equal(act('Uključi podsetnike').id, 'reminders.on');
  assert.equal(act('Otvori lekove').params.page, '/therapy');
  assert.equal(act('Pošalji probni alarm').id, 'alarm.test');
});

test('nothing fits: a command gets the three closest actions, a question goes to the answers', () => {
  const r = p('Obriši sve alarme za sutra uveče hitno');
  assert.equal(r.kind, r.kind === 'action' ? 'action' : 'suggest');
  const s = p('Promeni nešto tamo');
  assert.equal(s.kind, 'suggest');
  if (s.kind === 'suggest') assert.equal(s.ids.length, 3);
  assert.equal(p('Kada mi je sledeći pregled?').kind, 'none');
});

test('no therapy advice: stopping on one’s own goes to the doctor', () => {
  assert.equal(classify('Prestaću da pijem Concor'), 'medical_opinion');
  assert.equal(classify('Hoću da prestanem sa Lasixom'), 'medical_opinion');
  assert.equal(classify('Necu vise da pijem Tritace'), 'medical_opinion');
  assert.equal(classify('Kardiolog je ukinuo Lasix'), 'allowed');
});

test('every action has words, sr and en, and a second question when it is dangerous', () => {
  for (const a of ACTIONS) {
    assert.ok(a.title.sr && a.title.en && a.example.sr && a.example.en, a.id);
    assert.ok(confirmText(a.id, { doses: [], status: 'attended', reason: 'wrong', lang: 'en' }, 'sr'), a.id);
    if (a.danger !== 'normal' && !a.opensScreen) assert.ok(secondConfirm(a.id, 'sr'), a.id);
  }
  const help = helpFromRegistry('sr');
  for (const a of ACTIONS.filter((x) => x.id !== 'open.page')) assert.ok(help.includes(a.title.sr), a.id);
});

/** The store changes the screens import (by name pattern) must each be an action, or explained. */
test('every store change a screen uses is covered by an action', () => {
  const covered = new Set([...ACTIONS.flatMap((a) => a.covers), ...Object.keys(NOT_ACTIONS)]);
  const files: string[] = [];
  const walk = (d: string) => {
    for (const f of readdirSync(d)) {
      const p2 = join(d, f);
      if (statSync(p2).isDirectory()) walk(p2);
      else if (/\.(ts|tsx)$/.test(f)) files.push(p2);
    }
  };
  walk('src/app');
  walk('src/components');
  const used = new Set<string>();
  for (const f of files) {
    const s = readFileSync(f, 'utf8');
    for (const m of s.matchAll(/import\s*\{([^}]*)\}\s*from\s*'[^']*(features|data)\/[^']*'/g)) {
      for (const raw of m[1].split(',')) {
        const n = raw.replace(/\btype\b/, '').split(' as ')[0].trim();
        if (/^(add|update|delete|set|save|mark|unmark|answer|attach|enable|disable|remove|choose|test|snooze|keep|restore|encrypt|purge)[A-Z]/.test(n))
          used.add(n);
      }
    }
  }
  const missing = [...used].filter((n) => !covered.has(n));
  assert.deepEqual(missing, [], `not covered by any action: ${missing.join(', ')}`);
});
