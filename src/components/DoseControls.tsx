import { router } from 'expo-router';
import { calendarChanged } from '../features/calendar/sync';
import { useSQLiteContext } from 'expo-sqlite';
import { createContext, useContext, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Badge } from './ui/Badge';
import { Button } from './ui/Button';
import { Text } from './ui/Text';
import { TimeField } from './ui/TimeField';
import { setVisitStatus, type Appointment } from '../features/appointments/store';
import { defaultTakenAt, doseState, findMark, visitMarks, type DoseLogEntry, type VisitMark } from '../features/therapy/adherence';
import { markDose, unmarkDose } from '../features/therapy/doses';
import { useI18n } from '../i18n/I18nProvider';
import { theme, themed } from '../theme';

/** The day shown on "Danas", what is written down for it, and how to load it again. */
export const DayLog = createContext<{ date: string; log: DoseLogEntry[]; reload: () => void } | null>(null);

/** "Popila sam" / "Nisam popila" for one dose, and what was written down, with "Poništi". */
export function DoseControls({ therapyId, planned, name }: { therapyId: number; planned: string; name: string }) {
  const ctx = useContext(DayLog);
  const db = useSQLiteContext();
  const { t } = useI18n();
  const [editing, setEditing] = useState<string | null>(null);
  if (!ctx) return null;
  const { date, log, reload } = ctx;
  const mark = findMark(log, therapyId, date, planned);
  const now = new Date();
  const state = doseState(date, planned, mark, now);
  if (state === 'later' && date > ctxToday()) return null;

  const take = async (at: string) => {
    await markDose(db, therapyId, date, planned, 'taken', at);
    setEditing(null);
    reload();
  };

  if (editing !== null) {
    const valid = /^([01]\d|2[0-3]):[0-5]\d$/.test(editing);
    return (
      <View style={styles.box}>
        <TimeField label={t('dose.when')} value={editing} onChange={setEditing} />
        <View style={styles.row}>
          <Button compact label={t('dose.save')} disabled={!valid} onPress={() => take(editing)} />
          <Button compact variant="text" label={t('dose.cancel')} onPress={() => setEditing(null)} />
        </View>
      </View>
    );
  }

  if (mark) {
    return (
      <View style={styles.row}>
        {mark.status === 'taken' ? (
          <Pressable
            accessibilityRole="button"
            accessibilityHint={t('dose.changeTime')}
            onPress={() => setEditing(mark.takenAt ?? planned)}
          >
            <Badge icon="check" tone="success" label={t('dose.takenAt').replace('{time}', mark.takenAt ?? '')} />
          </Pressable>
        ) : (
          <Badge label={t('dose.skipped')} tone="neutral" />
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${t('dose.undo')}: ${name}`}
          style={styles.link}
          onPress={async () => {
            await unmarkDose(db, therapyId, date, planned);
            reload();
          }}
        >
          <Text style={styles.linkText}>{t('dose.undo')}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.row}>
      {state === 'now' ? <Badge icon="clock" tone="info" label={t('dose.now')} /> : null}
      {state === 'unmarked' ? <Badge label={t('dose.unmarked')} tone="neutral" /> : null}
      <Button
        compact
        icon="check"
        label={t('dose.take')}
        accessibilityLabel={`${t('dose.take')}: ${name}`}
        onPress={() => take(defaultTakenAt(date, planned, now))}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${t('dose.skip')}: ${name}`}
        style={styles.link}
        onPress={async () => {
          await markDose(db, therapyId, date, planned, 'skipped', null);
          reload();
        }}
      >
        <Text style={styles.linkText}>{t('dose.skipShort')}</Text>
      </Pressable>
    </View>
  );
}

function ctxToday(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const VISIT_LABEL: Record<VisitMark, 'visit.attended' | 'visit.missed' | 'visit.cancelled'> = {
  attended: 'visit.attended',
  missed: 'visit.missed',
  cancelled: 'visit.cancelled',
};
const VISIT_BUTTON: Record<VisitMark, 'visit.markAttended' | 'visit.markMissed' | 'visit.markCancelled'> = {
  attended: 'visit.markAttended',
  missed: 'visit.markMissed',
  cancelled: 'visit.markCancelled',
};

/** "Bila sam na pregledu" / "Nisam bila" / "Otkazano"; after a visit, a way to add the report. */
export function VisitControls({ a, onChange }: { a: Appointment; onChange: () => void }) {
  const db = useSQLiteContext();
  const { t, lang } = useI18n();
  const set = async (s: VisitMark | null) => {
    await setVisitStatus(db, a.id, s);
    calendarChanged(db, lang);
    onChange();
  };
  if (a.visitStatus) {
    return (
      <View style={styles.box}>
        <View style={styles.row}>
          <Badge
            icon={a.visitStatus === 'attended' ? 'check' : undefined}
            tone={a.visitStatus === 'attended' ? 'success' : 'neutral'}
            label={t(VISIT_LABEL[a.visitStatus])}
          />
          <Pressable accessibilityRole="button" style={styles.link} onPress={() => set(null)}>
            <Text style={styles.linkText}>{t('dose.undo')}</Text>
          </Pressable>
        </View>
        {a.visitStatus === 'attended' ? (
          <View style={styles.row}>
            <Pressable accessibilityRole="link" style={styles.link} onPress={() => router.push('/documents')}>
              <Text style={styles.linkText}>{t('visit.addReport')}</Text>
            </Pressable>
            <Pressable accessibilityRole="link" style={styles.link} onPress={() => router.push('/questions')}>
              <Text style={styles.linkText}>{t('visit.answers')}</Text>
            </Pressable>
          </View>
        ) : null}
      </View>
    );
  }
  const marks = visitMarks(a.date, new Date());
  if (a.approx) return null;
  return (
    <View style={styles.row}>
      {marks.map((m) => (
        <Button
          key={m}
          compact
          variant={m === 'attended' ? 'primary' : 'secondary'}
          label={t(VISIT_BUTTON[m])}
          onPress={() => set(m)}
        />
      ))}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  box: { gap: theme.space.xs, paddingTop: 6 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: theme.space.md, rowGap: theme.space.xs, paddingTop: 4 },
  link: { minHeight: theme.touchMin, justifyContent: 'center' },
  linkText: { ...theme.type.strong, color: theme.color.primary, textDecorationLine: 'underline' },
}));
