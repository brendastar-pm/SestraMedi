/**
 * From what the user wrote (Serbian in Latin or Cyrillic, with or without diacritics, or English)
 * to an action of the registry and its params. When something is missing it says what, when more
 * than one thing fits it lists them, and when nothing fits but the message asks for a change it
 * offers the three closest actions.
 *
 * Pure module: tested in tests/actions.test.ts.
 */
import { parseAppointmentMessage, specialtyByKey, specialtyForSr } from '../appointments/parse.ts';
import { kindLabel, type DocKind } from '../documents/parse.ts';
import { fold, parseWhen, type MilaAppointment, type MilaData, type MilaDocument, type MilaMed, type MilaQuestion } from '../nurse/answer.ts';
import { addDays, dayPlan, isoDate } from '../therapy/day.ts';
import { ACTIONS, type ActionId, type DoseRef, type Lang, type ParamName, type Params } from './registry.ts';

export type ActionData = MilaData & {
  /** Visit marks, when known (for "bila sam"): appointment id → mark. */
  visitStatus?: Record<number, string | null>;
  /** Documents with their kind, for "označi kao uput". */
  documentKinds?: Record<number, string>;
};

export interface Choice {
  label: string;
  params: Params;
}

export type Parsed =
  | { kind: 'action'; id: ActionId; params: Params; missing: ParamName[]; choices?: Choice[]; choiceOf?: ParamName }
  | { kind: 'suggest'; ids: ActionId[] }
  | { kind: 'none' };

// ---------- Words ----------

/** A request to change something, not a question: then a near miss gets suggestions. */
const COMMAND =
  /\b(dodaj|obrisi|izbrisi|ukloni|skloni|upisi|zapisi|zabelezi|promeni|pomeri|premesti|prebaci|oznaci|ukljuci|iskljuci|upali|ugasi|postavi|napravi|otkazi|vrati|ponisti|sacuvaj|zakazi|snimi|slikaj|skeniraj|podesi|podseti|povuci|dozvoli|ispravi|stavi|ubaci|add|delete|remove|mark|turn|set|move|cancel|undo|record|change)\b/;
const QUESTION = /^(da li|jel|je l|jesam li|jesu li|koji|koja|koje|kada|kad|sta|gde|koliko|kako|did i|have i|which|when|what|where|how)\b|\?\s*$/;

const DOCTOR_WORD = /\b(lekar\w*|doktor\w*|dr|specijalist\w*|\w+log\w*|\w+ijatr\w*|doctor|gp)\b/;

function words(folded: string): string[] {
  return folded
    .replace(/[^a-z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2);
}

const STOP = new Set(
  'dodaj obrisi izbrisi ukloni pitanje pitanja pitanju odgovor odgovora na za kod lekara doktora vrati premesti mi je sam da li se od iz uz u o i a the to my question answer delete remove move reopen'.split(
    ' ',
  ),
);

// ---------- Entities ----------

function timeIn(folded: string): string | undefined {
  const m =
    folded.match(/\b(\d{1,2})[:.](\d{2})\b(?!\.\d)/) ??
    folded.match(/\b(?:u|at|oko)\s(\d{1,2})(?:\s?(?:h|cas\w*|sati|am|pm))?\b(?![.:]\d)/);
  if (!m) return undefined;
  const h = Number(m[1]);
  const min = m[2] ? Number(m[2]) : 0;
  if (h > 23 || min > 59) return undefined;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

function dateIn(folded: string, today: Date): string | undefined {
  // "15.1." / "15.01.2027" / "1.3.2027." first: parseWhen knows them and the words.
  const w = parseWhen(folded, today);
  return w?.kind === 'day' ? isoDate(w.date) : undefined;
}

/** A date ahead (an appointment, a validity): "20.1." written in December is next January. */
function futureDateIn(folded: string, today: Date): string | undefined {
  const iso = dateIn(folded, today);
  if (!iso) return undefined;
  const explicitYear = /\b\d{1,2}\.\s?\d{1,2}\.\s?\d{4}/.test(folded);
  if (!explicitYear && iso < isoDate(today)) return `${Number(iso.slice(0, 4)) + 1}${iso.slice(4)}`;
  return iso;
}

/** Several medicines found by one name, the dose not said: the user has to pick. */
function sameName(found: MilaMed[]): boolean {
  if (found.length < 2) return false;
  const first = (m: MilaMed) => fold(m.name).split(/\s+/)[0];
  return found.every((m) => first(m) === first(found[0]));
}

function medLabel(m: MilaMed): string {
  return [m.name, m.dose].filter(Boolean).join(' ');
}

/** The medicines named in the text: "concor", "concora", "concoru" all find Concor. */
export function medsIn(folded: string, meds: MilaMed[]): MilaMed[] {
  // Brand names are written as in Latin; said or typed in Cyrillic they are spelled as heard.
  const sound = (x: string) => x.replace(/ph/g, 'f').replace(/ck|q/g, 'k').replace(/x/g, 'ks').replace(/w/g, 'v').replace(/y/g, 'i').replace(/c(?![hk])/g, 'k');
  const text = sound(folded);
  const found = meds.filter((m) => {
    const n = sound(fold(m.name).replace(/[^a-z0-9 ]/g, ' ').trim().split(' ')[0]);
    if (!n || n.length < 3) return false;
    const stem = n.length > 5 ? n.slice(0, -1) : n;
    return new RegExp(`\\b${stem}`).test(text);
  });
  // "Tritace 5" vs "Tritace 2.5": the dose decides when it is written.
  const byDose = found.filter((m) => {
    const num = (m.dose ?? '').match(/\d+(?:[.,]\d+)?/)?.[0];
    return num && new RegExp(`(^|[^\\d.,])${num.replace(/[.,]/, '[.,]')}($|[^\\d.,])`).test(folded);
  });
  return byDose.length ? byDose : found;
}

/** The specialty key with its words for the sentences. */
function sp(key: string | undefined, lang: Lang): Params {
  if (!key) return {};
  const s = specialtyByKey(key);
  if (!s) return { specialty: key };
  return lang === 'sr'
    ? { specialty: key, specialtyName: s.sr, specialtyFor: specialtyForSr(key) }
    : { specialty: key, specialtyName: s.en, specialtyFor: s.en };
}

function specialtyIn(folded: string, data: ActionData): string | undefined {
  return data.specialties.find((s) => s.re.test(folded))?.key;
}

function apptLabel(a: MilaAppointment, data: ActionData, lang: Lang): string {
  const who = [a.specialty ? data.specialtyName(a.specialty) : null, a.doctor].filter(Boolean).join(', ');
  const [y, m, d] = a.date.split('-');
  const when = `${d}.${m}.${y}.${a.time ? ` ${a.time}` : ''}`;
  return lang === 'sr' ? `pregled${who ? ` (${who})` : ''} ${when}` : `appointment${who ? ` (${who})` : ''} ${when}`;
}

/** The appointment meant: by specialty, doctor or date; else the next one (or the last, for "bila sam"). */
function appointmentsIn(folded: string, data: ActionData, today: Date, past: boolean): MilaAppointment[] {
  const t0 = isoDate(today);
  let list = data.appointments.filter((a) => !a.approx || !past);
  const sp = specialtyIn(folded, data);
  if (sp) list = list.filter((a) => a.specialty === sp);
  const surname = data.appointments
    .map((a) => a.doctor)
    .filter((d): d is string => !!d)
    .find((d) => {
      const last = fold(d).split(/\s+/).pop() ?? '';
      return last.length > 3 && folded.includes(last.slice(0, -1));
    });
  if (surname) list = list.filter((a) => a.doctor === surname);
  const day = dateIn(folded, today);
  if (day && list.some((a) => a.date === day)) list = list.filter((a) => a.date === day);
  if (past) {
    const done = list.filter((a) => a.date <= t0).sort((a, b) => b.date.localeCompare(a.date));
    return done.length ? done : list;
  }
  const next = list.filter((a) => a.date >= t0).sort((a, b) => a.date.localeCompare(b.date));
  return next.length ? next : list;
}

function questionsIn(folded: string, questions: MilaQuestion[], answered?: boolean): MilaQuestion[] {
  const ws = words(folded).filter((w) => !STOP.has(w));
  if (!ws.length) return [];
  const scored = questions
    .filter((q) => answered === undefined || q.answered === answered)
    .map((q) => {
      const qw = words(fold(q.text));
      const hits = ws.filter((w) => qw.some((x) => x.startsWith(w.slice(0, Math.max(4, w.length - 2))))).length;
      return { q, hits };
    })
    .filter((s) => s.hits > 0)
    .sort((a, b) => b.hits - a.hits);
  if (!scored.length) return [];
  return scored.filter((s) => s.hits === scored[0].hits).map((s) => s.q);
}

const KIND_WORDS: [RegExp, DocKind][] = [
  [/\buput/, 'referral'],
  [/\botpusn/, 'discharge'],
  [/\brecept/, 'prescription'],
  [/\blab|\bkrvn|\banaliz/, 'lab_result'],
  [/\bekg\b/, 'ecg'],
  [/\bholter/, 'holter'],
  [/\bspirometr/, 'spirometry'],
  [/\bgasn/, 'blood_gas'],
  [/\bultrazvuk|\beho\b/, 'ultrasound'],
  [/\brtg|\brendgen|\bskener|\bct\b|\bmr\b|\bsnimak/, 'imaging'],
  [/\bizvestaj|\bspecijalist/, 'specialist_report'],
];

function documentsIn(folded: string, docs: MilaDocument[], excludeKind = false): MilaDocument[] {
  if (/\b(poslednj\w*|zadnj\w*|last|latest)\b/.test(folded) && docs.length) {
    const kind = excludeKind ? undefined : KIND_WORDS.find(([re]) => re.test(folded));
    const pool = kind ? docs.filter((d) => fold(d.name).includes(fold(kindLabel(kind[1], 'sr')).split(' ')[0])) : docs;
    return [[...(pool.length ? pool : docs)].sort((a, b) => b.id - a.id)[0]];
  }
  const ws = words(folded).filter((w) => !STOP.has(w) && !/^(dokument\w*|obrisi|oznaci|kao|nalaz\w*)$/.test(w));
  const scored = docs
    .map((d) => ({ d, hits: ws.filter((w) => fold(`${d.name} ${d.date ?? ''}`).includes(w.slice(0, Math.max(4, w.length - 1)))).length }))
    .filter((s) => s.hits > 0)
    .sort((a, b) => b.hits - a.hits);
  if (!scored.length) return [];
  return scored.filter((s) => s.hits === scored[0].hits).map((s) => s.d);
}

/** Text after ":" or after the command words: the question or answer itself. */
function freeText(text: string, lead: RegExp): string | undefined {
  const colon = text.indexOf(':');
  if (colon >= 0) {
    const s = text.slice(colon + 1).trim();
    return s || undefined;
  }
  const m = text.match(lead);
  if (!m || m.index === undefined) return undefined;
  const s = text.slice(m.index + m[0].length).replace(/^[\s,.-]+/, '').trim();
  return s.length > 2 ? s : undefined;
}

// ---------- Doses ----------

const SLOT_WORDS: [RegExp, (t: string) => boolean][] = [
  [/\bjutarnj\w*|\bujutru\b|\bjutros\b|\bmorning\b|\bdoruc/, (t) => t < '11:00'],
  [/\bpodnevn\w*|\bu podne\b|\brucak|\brucku|\bnoon|\blunch/, (t) => t >= '11:00' && t < '16:00'],
  [/\bvecernj\w*|\buvece\b|\bvecera?s\b|\bevening\b|\bdinner|\bvecer/, (t) => t >= '16:00'],
];

/** The doses meant: the named medicines that day, or a part of the day, or the ones due now. */
function dosesFor(folded: string, data: ActionData, date: string, now: Date, named: MilaMed[]): DoseRef[] {
  const [y, m, d] = date.split('-').map(Number);
  const plan = dayPlan(
    data.meds.filter((x) => x.active && x.kind === 'medication'),
    [],
    new Date(y, m - 1, d),
  );
  const timed: DoseRef[] = [];
  for (const e of plan.timed) if ('therapy' in e) timed.push({ therapyId: e.therapy.id, planned: e.time, name: medLabel(e.therapy) });
  const untimed: DoseRef[] = [...plan.allDay, ...plan.unknown].map((i) => ({ therapyId: i.id, planned: '', name: medLabel(i) }));
  const all = [...timed, ...untimed];
  if (named.length) {
    const ids = new Set(named.map((x) => x.id));
    const mine = all.filter((x) => ids.has(x.therapyId));
    // Several times a day: the time written, else the one nearest now.
    const time = timeIn(folded);
    const byId = new Map<number, DoseRef[]>();
    for (const x of mine) byId.set(x.therapyId, [...(byId.get(x.therapyId) ?? []), x]);
    const out: DoseRef[] = [];
    for (const [, refs] of byId) {
      if (refs.length === 1) out.push(refs[0]);
      else {
        const slot = SLOT_WORDS.find(([re]) => re.test(folded));
        const near = (ref: number) =>
          refs.reduce((a, b) => (Math.abs(mins(a.planned) - ref) <= Math.abs(mins(b.planned) - ref) ? a : b));
        const bySlot = slot ? refs.find((r) => slot[1](r.planned)) : undefined;
        const pick = bySlot ?? near(time ? mins(time) : nowMins(now));
        out.push(pick);
      }
    }
    // A medicine without a dose that day (as needed): marked without a planned time.
    for (const x of named) if (!byId.has(x.id)) out.push({ therapyId: x.id, planned: '', name: medLabel(x) });
    return out;
  }
  const slot = SLOT_WORDS.find(([re]) => re.test(folded));
  if (slot) return timed.filter((x) => slot[1](x.planned));
  if (/\b(sve|svi|all)\b/.test(folded)) return all;
  // "Popila sam lekove": the time slot nearest now, on that day.
  if (!timed.length) return untimed;
  const ref = date === isoDate(now) ? nowMins(now) : 12 * 60;
  const nearest = timed.reduce((a, b) => (Math.abs(mins(a.planned) - ref) <= Math.abs(mins(b.planned) - ref) ? a : b));
  return timed.filter((x) => x.planned === nearest.planned);
}

function mins(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + (m || 0);
}
function nowMins(d: Date): number {
  return d.getHours() * 60 + d.getMinutes();
}

// ---------- The parser ----------

function action(id: ActionId, params: Params, missing: ParamName[] = [], choices?: Choice[], choiceOf?: ParamName): Parsed {
  return { kind: 'action', id, params, missing, ...(choices ? { choices, choiceOf } : {}) };
}

/** One medicine, or the choice between several (or a question when none is named). */
function oneMed(id: ActionId, found: MilaMed[], params: Params, lang: Lang): Parsed {
  if (found.length === 1) return action(id, { ...params, medId: found[0].id, medName: medLabel(found[0]) });
  if (found.length > 1)
    return action(
      id,
      params,
      ['medId'],
      found.map((m) => ({ label: medLabel(m), params: { ...params, medId: m.id, medName: medLabel(m) } })),
      'medId',
    );
  void lang;
  return action(id, params, ['medId']);
}

function oneAppt(id: ActionId, found: MilaAppointment[], params: Params, data: ActionData, lang: Lang): Parsed {
  if (found.length === 1 || (found.length > 1 && found[0].date !== found[1].date))
    return action(id, { ...params, appointmentId: found[0].id, appointmentName: apptLabel(found[0], data, lang) });
  if (found.length > 1)
    return action(
      id,
      params,
      ['appointmentId'],
      found.slice(0, 4).map((a) => ({
        label: apptLabel(a, data, lang),
        params: { ...params, appointmentId: a.id, appointmentName: apptLabel(a, data, lang) },
      })),
      'appointmentId',
    );
  return action(id, params, ['appointmentId']);
}

function oneQuestion(id: ActionId, found: MilaQuestion[], params: Params): Parsed {
  if (found.length === 1) return action(id, { ...params, questionId: found[0].id, questionText: found[0].text });
  if (found.length > 1)
    return action(
      id,
      params,
      ['questionId'],
      found.slice(0, 4).map((q) => ({ label: q.text, params: { ...params, questionId: q.id, questionText: q.text } })),
      'questionId',
    );
  return action(id, params, ['questionId']);
}

function oneDoc(id: ActionId, found: MilaDocument[], params: Params): Parsed {
  const label = (d: MilaDocument) => (d.date ? `${d.name}, ${d.date}` : d.name);
  if (found.length === 1) return action(id, { ...params, documentId: found[0].id, documentName: label(found[0]) });
  if (found.length > 1)
    return action(
      id,
      params,
      ['documentId'],
      found.slice(0, 4).map((d) => ({ label: label(d), params: { ...params, documentId: d.id, documentName: label(d) } })),
      'documentId',
    );
  return action(id, params, ['documentId']);
}

const PURPOSES: [RegExp, string, Record<Lang, string>][] = [
  [/\bstatistik|\banalitik|\banalytics/, 'analytics', { sr: 'anonimna statistika korišćenja', en: 'anonymous usage statistics' }],
  [/\brezervn|\bbackup|\bkopij/, 'cloud_backup', { sr: 'rezervna kopija u oblaku', en: 'cloud backup' }],
  [/\b(ai|vestack\w*|oblak\w*|cloud)\b/, 'ai_cloud', { sr: 'pomoć veštačke inteligencije u oblaku', en: 'AI help in the cloud' }],
  [/\bkalendar|\bcalendar/, 'calendar_sync', { sr: 'upis pregleda u Google kalendar', en: 'appointments in Google Calendar' }],
  [/\bzdravstven\w* podat|\bhealth data/, 'health_data', { sr: 'čuvanje zdravstvenih podataka', en: 'storing health data' }],
];

const PAGES: [RegExp, string][] = [
  [/\blekov\w*|\bterapij\w*|\bmedicin\w*/, '/therapy'],
  [/\btermin\w*|\bpreglede\b|\bappointments?\b/, '/appointments'],
  [/\bpitanj\w*|\bquestions?\b/, '/questions'],
  [/\bdokument\w*|\bdocuments?\b/, '/documents'],
  [/\bizvestaj\w*|\bspecialist reports?\b/, '/documents?filter=reports'],
  [/\buput\w*|\breferrals?\b/, '/documents?filter=referrals'],
  [/\brecept\w*|\bprescriptions?\b/, '/documents?filter=prescriptions'],
  [/\bnalaz\w*|\breports?\b/, '/reports'],
  [/\bdanas\b|\braspored\w*|\btoday\b|\bschedule\b/, '/schedule'],
  [/\bkalendar\w*|\bcalendar\b/, '/calendar'],
  [/\balarm\w*/, '/alarms'],
  [/\bprivatnost\w*|\bprivacy\b/, '/privacy'],
  [/\bizgled\w*|\bvelicin\w* slova|\bcitanj\w* naglas|\bdisplay\b/, '/display'],
  [/\bpodesavanj\w*|\bsettings\b/, '/settings'],
];

/**
 * The action the text asks for, or suggestions, or none (then Mila answers it as a question).
 * Runs after the scope guard (classify): medical questions never reach it.
 */
export function parseCommand(text: string, data: ActionData, lang: Lang, now: Date): Parsed {
  const t = fold(text).replace(/\s+/g, ' ').trim();
  const asks = QUESTION.test(t) && !COMMAND.test(t.split(' ')[0] ?? '');
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const date = dateIn(t, today) ?? isoDate(today);
  const meds = medsIn(t, data.meds);

  // ----- Navigation -----
  const open = t.match(/^(otvori|idi na|idi u|prikazi( mi)?|pokazi( mi)?( stranu)?|open|go to|show( me)?)\b/);
  if (open) {
    const page = PAGES.find(([re]) => re.test(t.slice(open[0].length)));
    if (page && !/\b(poslednj|zadnj|nalaz od)\b/.test(t)) return action('open.page', { page: page[1] });
  }

  // ----- Medicines from a document -----
  if (/\b(dodaj|upisi|prenesi|unesi|add)\b.*\b(lek\w*|terapij\w*|medicine\w*)\b.*\b(iz|sa|from)\b/.test(t) && !meds.length)
    return oneDoc('therapy.fromDocument', documentsIn(t.replace(/^.*?\b(iz|sa|from)\b/, ''), data.documents), {});

  // ----- Doses -----
  if (!asks) {
    if (/\b(ponisti|obrisi|izbrisi|undo|clear)\b.*\b(oznak\w*|popil\w*|popijen\w*|doz\w*|mark)\b/.test(t) || /\b(ponisti|undo)\b/.test(t) && meds.length) {
      if (sameName(meds))
        return action('dose.undo', { date }, ['doses'], meds.map((m) => ({ label: medLabel(m), params: { date, doses: dosesFor(t, data, date, now, [m]) } })), 'doses');
      const doses = dosesFor(t, data, date, now, meds);
      return action('dose.undo', { date, doses }, doses.length ? [] : ['doses']);
    }
    if (/\bpodseti me\b|\bremind me\b|\bodlozi\b|\bsnooze\b/.test(t)) {
      const n = Number(t.match(/\b(\d{1,3})\s?(min|minut\w*)\b/)?.[1] ?? (/\bpola sata\b|\bhalf an hour\b/.test(t) ? 30 : 0));
      const doses = dosesFor(t, data, isoDate(today), now, meds);
      return action('reminder.snooze', { doses, minutes: n || undefined }, [...(doses.length ? [] : (['doses'] as ParamName[])), ...(n ? [] : (['minutes'] as ParamName[]))]);
    }
    const notTaken = /\b(nisam|nije|nismo|zaboravil[ai] sam da)\s(\w+\s)?(popil\w*|popio|uzel\w*|uzeo|pil[ai])\b|\bpreskocil\w*|\bpropustil\w*|\bdidn'?t take|\bdid not take|\bskipped\b|\bmissed (my|the)\b/.test(t);
    const taken = /\b(popil[ai]|popio|popili|uzel[ai]|uzeo|uzeli|popijen\w*)\b|\bi (took|have taken)\b/.test(t);
    if (notTaken || taken) {
      const time = taken && !notTaken ? timeIn(t) : undefined;
      const id: ActionId = notTaken ? 'dose.skipped' : 'dose.taken';
      // "Concor" when there are "Concor 5 mg" and "Concor Cor 1,25 mg": which one.
      if (sameName(meds)) {
        const base: Params = { date, ...(time ? { time } : {}) };
        return action(
          id,
          base,
          ['doses'],
          meds.map((m) => ({ label: medLabel(m), params: { ...base, doses: dosesFor(t, data, date, now, [m]) } })),
          'doses',
        );
      }
      const doses = dosesFor(t, data, date, now, meds);
      if (meds.length === 0 && /\b(lek|lekove|lekova|terapij|tablet|medicin|pills?)\b|^(popil|popio|uzel|uzeo|i took)/.test(t) === false && !SLOT_WORDS.some(([re]) => re.test(t)))
        return action(id, { date, ...(time ? { time } : {}) }, ['doses']);
      return action(id, { date, doses, ...(time ? { time } : {}) }, doses.length ? [] : ['doses']);
    }
  }

  // ----- Reminders and alarms -----
  if (/\bprobn\w* alarm|\btest(iraj|ni)? alarm|\btest alarm/.test(t)) return action('alarm.test', {});
  if (/\b(ukljuci|upali|aktiviraj|turn on|enable)\b.*\b(podsetni\w*|alarm\w*|reminders?)\b/.test(t)) return action('reminders.on', {});
  if (/\b(iskljuci|ugasi|deaktiviraj|turn off|disable)\b.*\b(podsetni\w*|alarm\w*|reminders?)\b/.test(t)) return action('reminders.off', {});

  // ----- Izgled i čitanje -----
  if (/\b(slova|slov\w*|tekst\w*|font\w*|letters|text)\b/.test(t) && /\b(povecaj|uvecaj|vec[aei]|krupnij\w*|najvec\w*|smanji|umanji|manj[aei]|sitnij\w*|normaln\w*|obicn\w*|velik\w*|bigger|larger|largest|smaller|normal|increase|decrease|enlarge)\b/.test(t)) {
    if (/\b(najvec\w*|largest|biggest|maksimaln\w*)\b/.test(t)) return action('display.textSize', { textStep: 3 });
    if (/\b(normaln\w*|obicn\w*|normal|standard\w*)\b/.test(t)) return action('display.textSize', { textStep: 0 });
    if (/\b(smanji|umanji|manj[aei]|sitnij\w*|smaller|decrease)\b/.test(t)) return action('display.textSize', { textDelta: -1 });
    return action('display.textSize', { textDelta: 1 });
  }
  if (/\b(kontrast\w*|contrast)\b/.test(t)) {
    const off = /\b(iskljuci|ugasi|bez|vrati|turn off|disable|normal\w*|obican|standard\w*)\b/.test(t);
    return action('display.look', { look: off ? 'standard' : 'contrast' });
  }
  if (/\b(tamn\w*|dark)\b.*\b(rezim\w*|izgled\w*|tem\w*|mode|look|theme|ekran\w*|pozadin\w*)\b|\b(rezim\w*|izgled\w*|mode)\b.*\b(tamn\w*|dark)\b|^(tamni|dark mode)$/.test(t)) {
    const off = /\b(iskljuci|ugasi|turn off|disable)\b/.test(t);
    return action('display.look', { look: off ? 'standard' : 'dark' });
  }
  if (/\b(svetl\w*|standardn\w*|light)\b.*\b(rezim\w*|izgled\w*|tem\w*|mode|look|theme)\b/.test(t)) return action('display.look', { look: 'standard' });
  if (/\b(izgled\w*|rezim\w*|look|mode)\b.*\b(kao (na|u) telefonu|like the phone|system)\b/.test(t)) return action('display.look', { look: 'system' });
  if (/\b(citaj\w*|procitaj\w*|cita\w*|izgovaraj\w*|read\w*)\b.*\b(naglas|glasno|aloud|out loud)\b|\b(naglas|aloud)\b.*\b(citanj\w*|reading)\b/.test(t)) {
    const off = /\b(nemoj|ne|bez|iskljuci|ugasi|prestani|stop|stop\w*|don'?t|do not|turn off|disable)\b/.test(t);
    return action('display.readAloud', { on: !off });
  }

  // ----- Privacy -----
  if (/\b(obrisi|izbrisi|delete)\b.*\b(sve|all)\b.*\b(podat\w*|data)\b|\b(obrisi|izbrisi) sve\s*$/.test(t)) return action('privacy.deleteAll', {});
  if (/\b(obrisi|izbrisi|ukloni|delete|remove)\b.*\b(model\w*|glas\w*|speech|voice)\b/.test(t) && !/\bsnim/.test(t)) return action('privacy.deleteModel', {});
  if (/\b(ukloni|obrisi|izbrisi|skloni|remove|delete)\b.*\b(sve|all|everything)\b.*\b(kalendar\w*|calendar)\b/.test(t)) return action('calendar.removeAll', {});
  if (/\b(saglasnost\w*|pristan\w*|consent)\b/.test(t)) {
    const p = PURPOSES.find(([re]) => re.test(t));
    const on = !/\b(povuci|iskljuci|ukini|zabrani|withdraw|turn off|revoke)\b/.test(t);
    if (p) return action('privacy.consent', { purpose: p[1], purposeName: p[2][lang], on });
    return action('privacy.consent', { on }, ['purpose'], PURPOSES.map(([, key, name]) => ({ label: name[lang], params: { purpose: key, purposeName: name[lang], on } })), 'purpose');
  }
  if (/\b(prebaci|promeni|stavi|switch|change)\b.*\b(jezik|language)?\b.*\b(engleski|english|srpski|serbian)\b|^(na engleskom|in english|na srpskom|in serbian)\b/.test(t)) {
    return action('language.set', { lang: /engl/.test(t) ? 'en' : 'sr' });
  }

  // ----- Calendar -----
  if (/\b(podesi|setup|set up)\b.*\bkalendar|\bcalendar settings\b/.test(t)) return action('calendar.settings', {});
  if (/\b(dodaj|upisi|stavi|ubaci|prebaci|add|put)\b.*\b(google )?(kalendar\w*|calendar)\b/.test(t))
    return oneAppt('calendar.addOne', appointmentsIn(t, data, today, false), {}, data, lang);

  // ----- Visits -----
  if (!asks) {
    const visit =
      /\b(bil[ai] sam|bio sam|otisl[ai] sam|otisao sam|i went|i was at)\b/.test(t)
        ? 'attended'
        : /\b(nisam (bil[ai]|bio|otisl[ai]|otisao|stigl[ai])|i didn'?t go|i missed)\b/.test(t)
          ? 'missed'
          : /\b(otkazan\w*|otkazal\w*|otkazao|otkazi|cancel\w*)\b/.test(t) && /\b(pregled\w*|termin\w*|kontrol\w*|appointment|visit)\b/.test(t)
            ? 'cancelled'
            : null;
    if (visit && (DOCTOR_WORD.test(t) || /\b(pregled\w*|termin\w*|kontrol\w*|appointment|visit)\b/.test(t)))
      return oneAppt('visit.mark', appointmentsIn(t, data, today, visit !== 'cancelled'), { status: visit as Params['status'] }, data, lang);
  }

  // ----- Appointments -----
  if (/\b(obrisi|izbrisi|ukloni|delete|remove)\b.*\b(pregled\w*|termin\w*|kontrol\w*|appointment)\b/.test(t))
    return oneAppt('appointment.delete', appointmentsIn(t, data, today, false), {}, data, lang);
  if (/\b(pomeri|premesti|prebaci|promeni|odlozi|move|reschedule)\b.*\b(pregled\w*|termin\w*|kontrol\w*|appointment)\b|\b(pregled|termin)\w* (je )?(pomeren|premesten)\w*/.test(t)) {
    // The new date is the one after "na"/"to"; the appointment is found by specialty or doctor.
    const target = t.match(/\b(?:na|za|to)\s+((?:\d{1,2}\.\s?\d{1,2}\.(?:\s?\d{4}\.?)?)|sutra|prekosutra|ponedelj\w*|utor\w*|sred\w*|cetvrt\w*|petak|subot\w*)/);
    const newDate = target ? futureDateIn(target[1], today) : undefined;
    const time = timeIn(t);
    const found = appointmentsIn(target ? t.replace(target[0], ' ') : t, data, today, false);
    const p = oneAppt('appointment.move', found, { ...(newDate ? { date: newDate } : {}), ...(time ? { time } : {}) }, data, lang);
    if (p.kind === 'action' && !newDate) p.missing.push('date');
    return p;
  }
  const draft = !asks ? parseAppointmentMessage(text, today) : undefined;
  if (draft) {
    const [d, m, y] = draft.date.split('.');
    return action('appointment.add', {
      date: `${y}-${m}-${d}`,
      ...(draft.time ? { time: draft.time } : {}),
      ...sp(draft.specialty, lang),
      ...(draft.doctor ? { doctor: draft.doctor } : {}),
      ...(draft.institution ? { institution: draft.institution } : {}),
    });
  }
  if (/\b(zakazi|upisi|dodaj|zapisi|add)\b.*\b(pregled\w*|termin\w*|kontrol\w*|appointment)\b/.test(t)) {
    return action('appointment.add', sp(specialtyIn(t, data), lang), ['date']);
  }

  // ----- Medicines -----
  if (/\b(propisao|propisala|propisan\w*|prepisao|prepisala|prescribed)\b/.test(t)) {
    const not = /\b(nije|jos nije|not yet|hasn'?t)\b/.test(t);
    return oneMed('med.prescribed', meds, { prescribed: !not }, lang);
  }
  if (/\b(ukinuo|ukinula|ukinut\w*|ukinuli|iskljucio|iskljucila|prekinuo|prekinula|stopped|discontinued)\b/.test(t) && !/\b(ja|sama|sam)\b.*\bprekin/.test(t)) {
    return oneMed('med.stop', meds, { date }, lang);
  }
  if (/\b(vrati|restore|put back)\b/.test(t) && (meds.length || /\b(lek\w*|terapij\w*|medicin\w*)\b/.test(t)) && !/\bpitanj/.test(t))
    return oneMed('med.restore', meds, {}, lang);
  const wrong = /\bpogresn\w*|\bnije tacn\w*|\bwrong(ly)?\b|\bmistake\b/.test(t);
  const dup = /\bduplikat\w*|\bduplo\b|\bdva puta upisan\w*|\bvisak\b|\bsuvis\w*|\bduplicate\b|\bextra\b/.test(t);
  if ((wrong || dup || /\b(obrisi|izbrisi|ukloni|skloni|remove|delete)\b/.test(t)) && (meds.length || /\b(lek|leka|lekove|medicin\w*)\b/.test(t)) && !/\b(pregled|pitanj|dokument|nalaz|slik)/.test(t)) {
    const reason: Params['reason'] | undefined = dup ? 'duplicate' : wrong ? 'wrong' : /\bdrug\w* razlog|\bother\b/.test(t) ? 'other' : undefined;
    const p = oneMed('med.remove', meds, reason ? { reason } : {}, lang);
    if (p.kind === 'action' && !reason) p.missing.push('reason');
    return p;
  }
  if (/\b(izmeni|ispravi|promeni)\b.*\b(doz\w*|doziranj\w*|uputstv\w*|naziv\w*|ime|ime leka|name)\b/.test(t) && !/\bpitanj/.test(t))
    return oneMed('med.edit', meds, {}, lang);
  if (/\b(promeni|pomeri|premesti)\b.*\b(vreme|sat|time)\b/.test(t) && meds.length) return oneMed('med.time', meds, {}, lang);

  // ----- Questions -----
  if (/\b(obrisi|izbrisi|ukloni|delete|remove)\b.*\bpitanj\w*|\bdelete (the )?question/.test(t))
    return oneQuestion('question.delete', questionsIn(t, data.questions), {});
  if (/\b(vrati|ponovo otvori|reopen)\b.*\bpitanj\w*|\breopen\b/.test(t))
    return oneQuestion('question.reopen', questionsIn(t, data.questions, true), {});
  if (/\b(premesti|prebaci|move)\b.*\bpitanj\w*|\bmove (the )?question/.test(t)) {
    const key = specialtyIn(t.replace(/^.*?pitanj\w*/, ''), data) ?? specialtyIn(t, data);
    const day = dateIn(t, today);
    const appt = day ? data.appointments.find((a) => a.date === day) : undefined;
    const p = oneQuestion('question.move', questionsIn(t.replace(/\b(kod|za|to)\s+\w+\s*$/, ''), data.questions, false), {
      ...sp(key, lang),
      ...(appt ? { appointmentId: appt.id, appointmentName: apptLabel(appt, data, lang) } : {}),
    });
    if (p.kind === 'action' && !key && !appt) p.missing.push('specialty');
    return p;
  }
  if (/\b(odgovor\w*|rekao je|rekla je|lekar kaze|answer(ed)?)\b/.test(t) && !asks) {
    const answerText = freeText(text, /\b(odgovor\w*|rekao je|rekla je|answer(ed)?)\b/i);
    const before = text.includes(':') ? fold(text.slice(0, text.indexOf(':'))) : t;
    const p = oneQuestion('question.answer', questionsIn(before, data.questions, false), answerText ? { text: answerText } : {});
    if (p.kind === 'action' && !answerText) p.missing.push('text');
    return p;
  }
  if (/\b(snimi|record)\b/.test(t) && /\b(odgovor|answer|lekar|doctor|pregled)\b/.test(t)) return action('question.record', {});
  if (/\b(dodaj|zapisi|upisi|zabelezi|napisi|add|write down|note)\b.*\bpitanj\w*|^pitanje\b|\bquestion for\b|\bpitacu\b|\bhocu da pitam\b/.test(t)) {
    const key = specialtyIn(t.split(':')[0], data);
    const q = freeText(text, /\b(pitanj\w*|question|pitacu|pitam)\b(\s+(za|for)\s+\S+)?/i);
    return action('question.add', { ...(q ? { text: q } : {}), ...sp(key, lang) }, q ? [] : ['text']);
  }

  // ----- Documents and referrals -----
  if (/\b(slikaj|skeniraj|fotografisi|dodaj|ubaci|posalji|prilozi|add|scan|upload)\b.*\b(dokument\w*|nalaz\w*|izvestaj\w*|papir\w*|sliku|slike|pdf|recept\w*|otpusn\w*|document|report|photo)\b/.test(t) && !/\buput/.test(t))
    return action('document.add', {});
  if (/\b(dodaj|upisi|novi|add)\b.*\buput\w*|\breferral\b.*\b(add|new)\b/.test(t) && !/\bvazi\b/.test(t)) return action('referral.add', {});
  if (/\buput\w*\b.*\b(vazi|vazeci|istice|valid)\b/.test(t)) {
    const day = futureDateIn(t, today);
    const key = specialtyIn(t, data);
    const refs = data.referrals.filter((r) => !key || r.specialty === key);
    const docs = data.documents.filter((d) => refs.some((r) => r.documentId === d.id));
    const p = oneDoc('referral.validity', docs, day ? { date: day } : {});
    if (p.kind === 'action' && !day) p.missing.push('date');
    return p;
  }
  if (/\b(obrisi|izbrisi|ukloni|delete|remove)\b.*\b(dokument\w*|nalaz\w*|izvestaj\w*|otpusn\w*|recept\w*|sliku|slike|pdf|snimak|document|photo|report)\b/.test(t))
    return oneDoc('document.delete', documentsIn(t, data.documents), {});
  if (/\bdatum\w*\b.*\b(dokument\w*|nalaz\w*|izvestaj\w*|otpusn\w*|uput\w*|recept\w*)\b|\bdate of\b/.test(t)) {
    const day = dateIn(t, today);
    const p = oneDoc('document.date', documentsIn(t.replace(/\b\d{1,2}\.\s?\d{1,2}\.(\s?\d{4})?\.?/g, ''), data.documents), day ? { date: day } : {});
    if (p.kind === 'action' && !day) p.missing.push('date');
    return p;
  }
  if (/\b(oznaci|obelezi|promeni vrstu|ovo je|to je|mark)\b.*\b(kao|as)\b/.test(t)) {
    const after = t.split(/\b(kao|as)\b/).pop() ?? '';
    const kind = KIND_WORDS.find(([re]) => re.test(after))?.[1];
    const p = oneDoc('document.kind', documentsIn(t.replace(after, ''), data.documents, true), kind ? { kind, kindName: kindLabel(kind, lang) } : {});
    if (p.kind === 'action' && !kind) p.missing.push('kind');
    return p;
  }
  if (/\buz\b.*\b(dokument\w*|nalaz\w*|izvestaj\w*|otpusn\w*|uput\w*)\b.*\b(zapisi|upisi|dodaj|napisi)\b|\bon the\b.*\b(write|note)\b/.test(t)) {
    const note = freeText(text, /\b(zapiši|zapisi|upiši|upisi|dodaj|napiši|napisi|write|note)\b/i);
    const p = oneDoc('document.note', documentsIn(t.split(':')[0], data.documents), note ? { text: note } : {});
    if (p.kind === 'action' && !note) p.missing.push('text');
    return p;
  }

  if (COMMAND.test(t) && !asks) return { kind: 'suggest', ids: closest(t) };
  return { kind: 'none' };
}

/** The three actions whose words are nearest to the text. */
export function closest(folded: string): ActionId[] {
  const ws = new Set(words(folded));
  return ACTIONS.filter((a) => a.id !== 'open.page')
    .map((a) => {
      const aw = words(fold(`${a.title.sr} ${a.example.sr} ${a.title.en}`));
      const score = aw.filter((w) => [...ws].some((x) => x.slice(0, 4) === w.slice(0, 4))).length / Math.sqrt(aw.length + 1);
      return { id: a.id, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((s) => s.id);
}

/** For "Izmeni": the screen with the form, filled in from the params. */
export function formFor(id: ActionId, p: Params): { pathname: string; params?: Record<string, string> } | null {
  const dmy = (iso?: string) => (iso ? iso.split('-').reverse().join('.') : '');
  switch (id) {
    case 'appointment.add':
      return {
        pathname: '/appointments/edit',
        params: {
          source: 'chat',
          date: dmy(p.date),
          ...(p.time ? { time: p.time } : {}),
          ...(p.specialty ? { specialty: p.specialty } : {}),
          ...(p.doctor ? { doctor: p.doctor } : {}),
          ...(p.institution ? { institution: p.institution } : {}),
        },
      };
    case 'appointment.move':
      return p.appointmentId ? { pathname: '/appointments/edit', params: { id: String(p.appointmentId) } } : { pathname: '/appointments' };
    case 'appointment.delete':
    case 'visit.mark':
    case 'calendar.addOne':
      return p.appointmentId ? { pathname: '/appointments/[id]', params: { id: String(p.appointmentId) } } : { pathname: '/appointments' };
    case 'calendar.removeAll':
    case 'calendar.settings':
      return { pathname: '/calendar' };
    case 'med.prescribed':
    case 'med.stop':
    case 'med.remove':
    case 'med.restore':
    case 'therapy.fromDocument':
      return { pathname: '/therapy', params: p.documentId ? { offer: String(p.documentId) } : {} };
    case 'med.edit':
    case 'med.time':
      return p.medId ? { pathname: '/therapy/[id]', params: { id: String(p.medId) } } : { pathname: '/therapy' };
    case 'dose.taken':
    case 'dose.skipped':
    case 'dose.undo':
    case 'reminder.snooze':
      return { pathname: '/schedule', params: p.date ? { date: p.date } : {} };
    case 'reminders.on':
    case 'reminders.off':
    case 'alarm.test':
      return { pathname: '/alarms' };
    case 'question.add':
    case 'question.answer':
    case 'question.reopen':
    case 'question.delete':
    case 'question.move':
    case 'question.record':
      return { pathname: '/questions' };
    case 'document.kind':
    case 'document.date':
    case 'document.note':
    case 'document.delete':
    case 'referral.validity':
      return p.documentId ? { pathname: '/document/[id]', params: { id: String(p.documentId) } } : { pathname: '/documents' };
    case 'document.add':
      return { pathname: '/documents' };
    case 'referral.add':
      return { pathname: '/referral/edit' };
    case 'privacy.consent':
    case 'privacy.deleteModel':
    case 'privacy.deleteAll':
      return { pathname: '/privacy' };
    case 'language.set':
      return { pathname: '/language' };
    case 'display.textSize':
    case 'display.look':
    case 'display.readAloud':
      return { pathname: '/display' };
    case 'open.page':
      return p.page ? { pathname: p.page } : null;
  }
}

/** The one question Mila asks when a field is missing (null: the form is better). */
export function askFor(id: ActionId, missing: ParamName, lang: Lang): string | null {
  const sr = lang === 'sr';
  switch (missing) {
    case 'medId':
      return sr ? 'Koji lek?' : 'Which medicine?';
    case 'doses':
      return sr ? 'Koji lek ste mislili? Napišite naziv, npr. „Popila sam Concor“.' : 'Which medicine? Write its name, e.g. “I took Concor”.';
    case 'appointmentId':
      return sr ? 'Koji pregled? Napišite lekara ili datum.' : 'Which appointment? Write the doctor or the date.';
    case 'questionId':
      return sr ? 'Koje pitanje? Napišite nekoliko reči iz njega.' : 'Which question? Write a few words from it.';
    case 'documentId':
      return sr ? 'Koji dokument? Napišite naziv ili datum.' : 'Which document? Write its name or date.';
    case 'reason':
      return sr ? 'Zašto ga uklanjate?' : 'Why are you removing it?';
    case 'minutes':
      return sr ? 'Za koliko minuta?' : 'In how many minutes?';
    case 'text':
      return id === 'question.answer'
        ? sr
          ? 'Šta je lekar odgovorio? Napišite posle dve tačke, npr. „Odgovor na pitanje o šetnji: može“.'
          : 'What did the doctor answer? Write it after a colon.'
        : sr
          ? 'Koje je pitanje? Napišite ga posle dve tačke, npr. „Pitanje za kardiologa: …“.'
          : 'What is the question? Write it after a colon, e.g. “Question for the cardiologist: …”.';
    case 'purpose':
      return sr ? 'Koja saglasnost?' : 'Which consent?';
    case 'specialty':
      return sr ? 'Kom lekaru?' : 'Which doctor?';
    case 'kind':
      return sr ? 'Koja vrsta dokumenta (uput, nalaz, otpusna lista…)?' : 'Which type (referral, lab result, discharge…)?';
    default:
      return null;
  }
}

/** Reason chips for med.remove. "Lekar je ukinuo lek" is not removal: it goes to earlier therapy. */
export function reasonChoices(p: Params, lang: Lang): Choice[] {
  const sr = lang === 'sr';
  return [
    { label: sr ? 'Lekar je ukinuo lek' : 'The doctor stopped it', params: { ...p, reason: undefined, kind: 'stop' } },
    { label: sr ? 'Pogrešno upisano' : 'Written wrongly', params: { ...p, reason: 'wrong' } },
    { label: sr ? 'Duplikat' : 'Duplicate', params: { ...p, reason: 'duplicate' } },
    { label: sr ? 'Drugo' : 'Other', params: { ...p, reason: 'other' } },
  ];
}

export function minuteChoices(p: Params): Choice[] {
  return [10, 30, 60].map((n) => ({ label: `${n} min`, params: { ...p, minutes: n } }));
}

export { addDays, specialtyByKey };
