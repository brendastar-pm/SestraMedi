/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupByDoctor, title } from '../src/features/questions/groups.ts';

const q = (id: number, specialty: string | null, doctor: string | null, extra: object = {}) => ({
  id,
  answered: false,
  specialty,
  doctor,
  appointmentId: null as number | null,
  ...extra,
});
const name = (k: string) => ({ cardiology: 'kardiolog', gp: 'lekar opšte prakse', neurology: 'neurolog' })[k] ?? k;

test('questions are grouped by doctor, GP first, then by next visit, "Bez lekara" last', () => {
  const visits = [
    { id: 7, date: '2027-01-08', time: '11:15', specialty: 'neurology', doctor: null },
    { id: 8, date: '2027-02-01', time: '09:00', specialty: 'cardiology', doctor: 'dr Jelena Marković' },
  ];
  const groups = groupByDoctor(
    [
      q(1, 'cardiology', 'prim. dr Jelena Marković'),
      q(2, null, null),
      q(3, 'cardiology', 'dr Jelena Markovic'),
      q(4, 'gp', null),
      q(5, 'neurology', null, { answered: true }),
      q(6, null, 'dr Petar Ilić'),
    ],
    visits,
    name,
  );
  assert.deepEqual(
    groups.map((g) => [g.key, g.questions.map((x) => x.id), g.open, g.next?.id ?? null]),
    [
      ['s:gp', [4], 1, null],
      ['s:neurology', [5], 0, 7],
      ['s:cardiology', [1, 3], 2, 8],
      ['d:dr Petar Ilić', [6], 1, null],
      ['none', [2], 1, null],
    ],
  );
  assert.equal(title(groups[2], name), 'Kardiolog · prim. dr Jelena Marković');
});

test('an attached appointment decides the group', () => {
  const visits = [{ id: 9, date: '2027-03-01', time: null, specialty: 'cardiology', doctor: null }];
  const groups = groupByDoctor([q(1, null, null, { appointmentId: 9 })], visits, name);
  assert.equal(groups[0].key, 's:cardiology');
  assert.equal(groups[0].next?.id, 9);
});
