import type { SQLiteDatabase } from 'expo-sqlite';

/** Separate purposes, each with its own explicit consent (GDPR art. 7 and 9). */
export const PURPOSES = ['health_data', 'ai_cloud', 'cloud_backup', 'analytics', 'calendar_sync'] as const;
export type Purpose = (typeof PURPOSES)[number];

export type Consents = Record<Purpose, boolean>;

/** Everything is off until the user says yes. */
export const DEFAULT_CONSENTS: Consents = {
  health_data: false,
  ai_cloud: false,
  cloud_backup: false,
  analytics: false,
  calendar_sync: false,
};

export async function loadConsents(db: SQLiteDatabase): Promise<Consents> {
  const rows = await db.getAllAsync<{ purpose: Purpose; granted: number }>(
    'SELECT purpose, granted FROM consents',
  );
  const result = { ...DEFAULT_CONSENTS };
  for (const r of rows) if (r.purpose in result) result[r.purpose] = r.granted === 1;
  return result;
}

export async function setConsent(db: SQLiteDatabase, purpose: Purpose, granted: boolean) {
  await db.runAsync(
    `INSERT INTO consents (purpose, granted, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(purpose) DO UPDATE SET granted = excluded.granted, updated_at = excluded.updated_at`,
    purpose,
    granted ? 1 : 0,
  );
}
