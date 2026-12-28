/**
 * The conversation kept between app starts, in the encrypted database (table messages).
 * Pure: which parts of a message are kept. Cards that wait for a yes (an action, medicines to add,
 * a dose reminder, an appointment to write down) are not: after a restart they could be out of date.
 * Their text stays. Tested in tests/history.test.ts.
 */

/** As much of a chat message as this module needs to know. */
export interface ChatMessage {
  id: string;
  author: 'nurse' | 'user';
  body: string;
  appointment?: { state: 'ask' | 'saved' | 'declined' };
  action?: unknown;
  suggest?: unknown;
  offer?: unknown;
  dose?: unknown;
}

/** The most messages kept; older ones go first. */
export const KEEP_MESSAGES = 300;

/** The message as saved, or null when nothing of it is worth keeping. */
export function toSaved<M extends ChatMessage>(m: M): M | null {
  const { action, suggest, offer, dose, ...rest } = m;
  void action;
  void suggest;
  void offer;
  void dose;
  const kept = { ...rest } as M;
  if (kept.appointment?.state === 'ask') delete kept.appointment;
  const hasMore = Object.keys(kept).some((k) => !['id', 'author', 'body'].includes(k));
  return kept.body.trim() || hasMore ? kept : null;
}

/** The last KEEP_MESSAGES messages worth keeping, in order. */
export function savedHistory<M extends ChatMessage>(messages: M[]): M[] {
  return messages
    .map(toSaved)
    .filter((m): m is M => m !== null)
    .slice(-KEEP_MESSAGES);
}
