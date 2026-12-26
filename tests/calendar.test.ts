/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  defaultCalendar,
  eventFor,
  eventKey,
  logSummary,
  type CalendarAppointment,
} from '../src/features/calendar/mapping.ts';

const base: CalendarAppointment = {
  id: 1,
  date: '2027-01-12',
  time: '10:30',
  specialty: 'cardiology',
  doctor: 'dr Petrović',
  institution: 'Dom zdravlja Zvezdara',
  address: 'Olge Jovanović 11',
  approx: false,
  visitStatus: null,
};

test('a timed appointment: title, place, 30 minutes, notes only "Dodato iz aplikacije Amiva"', () => {
  const e = eventFor(base, 'sr', false)!;
  assert.equal(e.title, 'Pregled – kardiolog, dr Petrović');
  assert.equal(e.location, 'Dom zdravlja Zvezdara, Olge Jovanović 11');
  assert.equal(e.notes, 'Dodato iz aplikacije Amiva');
  assert.equal(e.allDay, false);
  assert.equal(e.startDate.getHours(), 10);
  assert.equal(e.startDate.getMinutes(), 30);
  assert.equal((e.endDate.getTime() - e.startDate.getTime()) / 60000, 30);
  assert.deepEqual(e.alarms, []);
  assert.equal(eventFor(base, 'en', false)!.title, 'Appointment – cardiologist, dr Petrović');
});

test('reminders 1 day and 2 hours before, only when asked', () => {
  assert.deepEqual(
    eventFor(base, 'sr', true)!.alarms.map((a) => a.relativeOffset),
    [-1440, -120],
  );
});

test('no time: an all-day event; approximate or cancelled: none', () => {
  const e = eventFor({ ...base, time: null, doctor: null, specialty: null }, 'sr', false)!;
  assert.equal(e.allDay, true);
  assert.equal(e.title, 'Pregled');
  assert.equal(e.endDate.getDate(), 13);
  assert.equal(eventFor({ ...base, approx: true }, 'sr', false), null);
  assert.equal(eventFor({ ...base, visitStatus: 'cancelled' }, 'sr', false), null);
  assert.notEqual(eventFor({ ...base, visitStatus: 'attended' }, 'sr', false), null);
});

test('the key changes only with what the calendar shows', () => {
  const k = eventKey(eventFor(base, 'sr', false));
  assert.equal(eventKey(eventFor({ ...base, visitStatus: 'attended' }, 'sr', false)), k);
  assert.notEqual(eventKey(eventFor({ ...base, time: '11:00' }, 'sr', false)), k);
  assert.notEqual(eventKey(eventFor(base, 'sr', true)), k);
  assert.equal(eventKey(null), '');
});

test('log summary and the calendar offered first', () => {
  assert.equal(
    logSummary('add', 'Pregled – kardiolog', new Date(2027, 0, 12, 10, 30), 'sr'),
    'Dodat: Pregled – kardiolog 12.01.2027',
  );
  const c = (id: string, o: Partial<{ isPrimary: boolean; isGoogle: boolean; writable: boolean }>) => ({
    id,
    title: id,
    account: 'a',
    isPrimary: false,
    isGoogle: false,
    writable: true,
    ...o,
  });
  assert.equal(defaultCalendar([c('local', { isPrimary: true }), c('g', { isGoogle: true }), c('gp', { isGoogle: true, isPrimary: true })])!.id, 'gp');
  assert.equal(defaultCalendar([c('ro', { isGoogle: true, isPrimary: true, writable: false }), c('local', {})])!.id, 'local');
  assert.equal(defaultCalendar([]), null);
});
