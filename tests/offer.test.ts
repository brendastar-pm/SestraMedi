import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildOffer, itemsSr } from '../src/features/therapy/offer.ts';

const TEXT = `KBC Zvezdara, Kardiologija
Specijalista kardiologije prim. dr Jelena Marković
Terapija:
Concor Cor 1,25 mg 1x1 ujutru
Tritace 5 mg 1x1 uveče
Izbegavati so`;

const doc = (kind: string, text = TEXT) => ({ id: 7, name: 'Izveštaj kardiologa', kind, text, doctor: 'prim. dr Jelena Marković', institution: 'KBC Zvezdara' });

test('offer: every item read, a specialist recommendation waits for the GP', () => {
  const o = buildOffer(doc('specialist_report'));
  assert.equal(o.authorSpecialty, 'cardiology');
  const meds = o.items.filter((i) => i.kind === 'medication');
  assert.deepEqual(meds.map((i) => [i.name, i.dose]), [['Concor Cor', '1.25 mg'], ['Tritace', '5 mg']]);
  assert.ok(meds.every((i) => i.status === 'pending' && !i.listed));
  assert.ok(o.items.some((i) => i.kind !== 'medication' && i.status === null));
});

test('offer: a prescription is prescribed; what is already listed is unticked', () => {
  const o = buildOffer(doc('prescription'), [{ name: 'concor cor', dose: '1,25 mg' }]);
  const concor = o.items.find((i) => i.name === 'Concor Cor')!;
  assert.equal(concor.status, 'prescribed');
  assert.equal(concor.listed, true);
  assert.equal(o.items.find((i) => i.name === 'Tritace')!.listed, false);
});

test('offer: lab results bring no therapy', () => {
  assert.deepEqual(buildOffer(doc('lab_result')).items, []);
});

test('Serbian count of items', () => {
  assert.deepEqual([1, 2, 4, 5, 11, 12, 21, 22].map(itemsSr), [
    '1 stavku', '2 stavke', '4 stavke', '5 stavki', '11 stavki', '12 stavki', '21 stavku', '22 stavke',
  ]);
});
