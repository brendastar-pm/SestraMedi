/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { answer, fold, parseWhen, topicOf, type MilaData } from '../src/features/nurse/answer.ts';
import { classify } from '../src/features/nurse/safety.ts';
import { readInstructions, planItem } from '../src/features/therapy/schedule.ts';

// Saturday 26 December 2026.
const TODAY = new Date(2026, 11, 26, 10, 0);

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

const DATA: MilaData = {
  meds: [
    med(1, 'Concor', '5 mg', 'ujutru'),
    med(2, 'Pantoprazol', '20 mg', 'pre doručka'),
    med(3, 'Fondiga', '10 mg', '1x1', { pending: true }),
  ],
  appointments: [
    { id: 5, date: '2027-01-08', time: '11:15', specialty: 'cardiology', doctor: 'dr Jelena Marković', institution: 'KBC Zvezdara', address: 'Dimitrija Tucovića 161', note: null, approx: false },
    { id: 6, date: '2026-12-27', time: '09:00', specialty: 'gp', doctor: null, institution: 'Dom zdravlja Zvezdara', address: null, note: null, approx: false },
  ],
  referrals: [
    { documentId: 9, name: 'Uput', specialty: 'cardiology', validUntil: '04.01.2027', status: 'expiring', days: 9 },
    { documentId: 10, name: 'Uput', specialty: 'neurology', validUntil: '01.11.2026', status: 'expired' },
  ],
  questions: [
    { id: 1, text: 'Kada da pijem Concor?', specialty: 'cardiology', doctor: null, answered: false },
    { id: 2, text: 'Da li možete da mi propišete Fondiga 10 mg?', specialty: 'gp', doctor: null, answered: false },
  ],
  metrics: [
    { name: 'Holesterol', date: '12.11.2026', value: '6,2', unit: 'mmol/L', range: '3,1–5,2', documentId: 11, documentName: 'Biohemija novembar' },
    { name: 'LDL holesterol', date: '12.11.2026', value: '4,1', unit: 'mmol/L', documentId: 11, documentName: 'Biohemija novembar' },
  ],
  documents: [
    { id: 12, name: 'Otpusna lista KBC', text: 'Otpusna lista ...', date: '19.08.2026' },
    { id: 11, name: 'Biohemija novembar', text: 'Holesterol 6,2', date: '12.11.2026' },
  ],
  specialtyName: (k) => ({ cardiology: 'kardiolog', gp: 'lekar opšte prakse', neurology: 'neurolog' })[k] ?? k,
  specialties: [
    { key: 'cardiology', re: /kardiolo/ },
    { key: 'neurology', re: /neurolo/ },
    { key: 'gp', re: /opste prakse/ },
  ],
};

test('fold reads Cyrillic and Latin with or without diacritics alike', () => {
  assert.equal(fold('Које лекове пијем сутра?'), fold('Koje lekove pijem sutra?'));
  assert.equal(fold('Šta ću sutra'), 'sta cu sutra');
});

test('date words', () => {
  const day = (s: string) => {
    const w = parseWhen(fold(s), TODAY);
    return w?.kind === 'day' ? `${w.date.getDate()}.${w.date.getMonth() + 1}` : w?.kind;
  };
  assert.equal(day('danas'), '26.12');
  assert.equal(day('sutra'), '27.12');
  assert.equal(day('prekosutra'), '28.12');
  assert.equal(day('u ponedeljak'), '28.12');
  assert.equal(day('u nedelju'), '27.12');
  assert.equal(day('ove nedelje'), 'week');
  assert.equal(day('8.1.2027'), '8.1');
  assert.equal(day('lekovi'), undefined);
});

test('topics', () => {
  const t = (s: string) => topicOf(fold(s), DATA);
  assert.equal(t('Koje lekove pijem sutra?'), 'meds_day');
  assert.equal(t('Šta treba da popijem danas'), 'meds_day');
  assert.equal(t('Koja mi je trenutna terapija'), 'therapy');
  assert.equal(t('Kada mi je sledeći pregled'), 'appointment');
  assert.equal(t('Šta da ponesem kod kardiologa'), 'appointment');
  assert.equal(t('Kad mi ističe uput'), 'referrals');
  assert.equal(t('Koja pitanja imam za kardiologa'), 'questions');
  assert.equal(t('Koliki mi je bio holesterol'), 'value');
  assert.equal(t('Nađi otpusnu listu'), 'document');
  assert.equal(t('Pričaj mi o vremenu'), 'help');
});

test('medicines for tomorrow, with links; a medicine not yet prescribed is not listed', () => {
  const a = answer('Које лекове пијем сутра?', DATA, 'sr', TODAY);
  assert.match(a.body, /^Lekovi – Nedelja, 27\. decembar:/);
  assert.match(a.body, /Concor 5 mg/);
  assert.match(a.body, /Pantoprazol 20 mg/);
  assert.doesNotMatch(a.body, /Fondiga/);
  assert.deepEqual(a.links.find((l) => l.label === 'Concor 5 mg'), { label: 'Concor 5 mg', href: '/therapy/1' });
});

test('current therapy names what still waits for the GP', () => {
  const a = answer('Koja mi je trenutna terapija?', DATA, 'sr', TODAY);
  assert.match(a.body, /Trenutna terapija/);
  assert.match(a.body, /Još nisu propisani kod lekara opšte prakse: Fondiga 10 mg/);
});

test('next appointment: where and what to bring', () => {
  const a = answer('Šta da ponesem kod kardiologa?', DATA, 'sr', TODAY);
  assert.match(a.body, /kardiolog, dr Jelena Marković, 08\.01\.2027\. u 11:15/);
  assert.match(a.body, /Gde: KBC Zvezdara, Dimitrija Tucovića 161/);
  assert.match(a.body, /Ponesite: uput, zdravstvenu knjižicu i ličnu kartu, listu lekova, pitanja za lekara \(1\)/);
  assert.ok(a.links.some((l) => l.href === '/appointments/5'));
  assert.ok(a.links.some((l) => l.href === '/document/9'));
  const next = answer('Kada mi je sledeći pregled?', DATA, 'sr', TODAY);
  assert.match(next.body, /lekar opšte prakse, 27\.12\.2026\. u 09:00/);
});

test('referrals, soonest to expire first', () => {
  const a = answer('Kada mi ističe uput?', DATA, 'sr', TODAY);
  assert.match(a.body, /uput – kardiolog: ističe 04\.01\.2027 \(za 9 d\.\)\n• uput – neurolog: istekao 01\.11\.2026/);
});

test('questions for one doctor', () => {
  const a = answer('Koja pitanja imam za kardiologa?', DATA, 'sr', TODAY);
  assert.match(a.body, /Otvorena pitanja za: kardiolog \(1\):\n• Kada da pijem Concor\?/);
});

test('a value as printed, never judged', () => {
  const a = answer('Koliki mi je bio LDL holesterol?', DATA, 'sr', TODAY);
  assert.match(a.body, /^LDL holesterol: 4,1 mmol\/L, izmereno 12\.11\.2026/);
  const b = answer('Koliki mi je bio holesterol?', DATA, 'sr', TODAY);
  assert.match(b.body, /Na nalazu piše raspon: 3,1–5,2/);
  assert.doesNotMatch(b.body, /povišen|visok|normal/i);
  assert.equal(classify('Da li je moj holesterol normalan?'), 'medical_opinion');
  assert.equal(classify('Да ли је холестерол висок?'), 'medical_opinion');
  assert.equal(classify('Is my cholesterol high?'), 'medical_opinion');
});

test('finding a document', () => {
  const a = answer('Nađi otpusnu listu', DATA, 'sr', TODAY);
  assert.match(a.body, /Našla sam:\n• Otpusna lista KBC, 19\.08\.2026/);
  assert.equal(a.links[0].href, '/document/12');
});

test('an honest list of what Mila can answer, in English too', () => {
  assert.match(answer('Pričaj mi o vremenu', DATA, 'sr', TODAY).body, /Za sada odgovaram iz podataka na ovom telefonu/);
  assert.match(answer('Which medicines do I take tomorrow?', DATA, 'en', TODAY).body, /^Medicines for Sunday, 27 December:/);
});
