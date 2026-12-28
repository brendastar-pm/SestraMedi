/**
 * "Ponesite preporuku … izabranom lekaru": when Mila says it in the chat, and when the card on
 * Danas shows. Pure, tested in tests/gpNotice.test.ts.
 *
 * The chat says it once for each medicine waiting for the GP's prescription: not again after a
 * restart, only when a new one is waiting. Not while a visit to the GP is booked ahead.
 * The card on Danas shows until "Sakrij", and again when a new medicine is waiting.
 */

/** "3,7,12": the ids already told about (or hidden), as kept in the settings. */
export function parseIds(saved: string | null | undefined): Set<number> {
  return new Set((saved ?? '').split(',').map(Number).filter((n) => Number.isInteger(n) && n > 0));
}

export function joinIds(ids: Iterable<number>): string {
  return [...new Set(ids)].sort((a, b) => a - b).join(',');
}

/** Some waiting medicine has not been told about yet. */
export function hasNew(pendingIds: number[], told: Set<number>): boolean {
  return pendingIds.some((id) => !told.has(id));
}

/** A visit to the general practitioner on or after today. */
export function gpVisitAhead(appointments: { date: string; specialty: string | null }[], todayIso: string): boolean {
  return appointments.some((a) => a.specialty === 'gp' && a.date >= todayIso);
}

export function postInChat(pendingIds: number[], told: Set<number>, gpBooked: boolean): boolean {
  return pendingIds.length > 0 && !gpBooked && hasNew(pendingIds, told);
}

export function showOnToday(pendingIds: number[], hidden: Set<number>): boolean {
  return pendingIds.length > 0 && hasNew(pendingIds, hidden);
}
