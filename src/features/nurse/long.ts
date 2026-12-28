/**
 * A chat message longer than this shows its first LONG_LINES lines and "Prikaži ceo odgovor".
 * A bubble taller than the screen would push the newest messages and the message box away.
 */
export const LONG_LINES = 12;
const LONG_CHARS = 600;

export function isLongMessage(text: string | undefined): boolean {
  if (!text) return false;
  return text.length > LONG_CHARS || text.split('\n').length > LONG_LINES;
}
