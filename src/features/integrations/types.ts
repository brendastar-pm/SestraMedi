/**
 * Places where SestraMedi will connect to something outside the phone. Only the shapes are here:
 * nothing is implemented and nothing is sent until Ana decides how (see docs/PRIVACY.md).
 */

/** A recorded answer turned into text, and a short summary of it. */
export interface Transcript {
  /** Word for word, as recognized. */
  text: string;
  /** Marked in the app as automatic: "check against the recording". Never changes therapy. */
  summary?: string;
  /** 'device' (e.g. Whisper on the phone) or 'cloud' (only with consent before each upload). */
  where: 'device' | 'cloud';
}

export interface AnswerTranscriber {
  /** False until the model is on the phone, or the user has consented to the cloud service. */
  available(): Promise<boolean>;
  transcribe(audioUri: string, lang: 'sr' | 'en'): Promise<Transcript>;
}

/** An appointment as it would appear in a calendar. */
export interface CalendarEvent {
  /** Stable id, so an event is updated instead of added twice. */
  key: string;
  title: string;
  start: Date;
  /** Minutes; the default visit length when unknown. */
  durationMinutes: number;
  location?: string;
  notes?: string;
}

export interface CalendarSync {
  /** "SestraMedi termini": a calendar of its own, created once. */
  ensureCalendar(): Promise<string>;
  /** Adds new events, updates changed ones, removes the ones no longer in the app. */
  sync(events: CalendarEvent[]): Promise<{ added: number; updated: number; removed: number }>;
}
