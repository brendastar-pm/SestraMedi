import { router, useFocusEffect } from 'expo-router';
import { calendarChanged } from '../../features/calendar/sync';
import { ScreenTitle } from '../../components/ui/ScreenTitle';
import { Label } from '../../components/ui/Label';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../components/ui/Text';
import { AttachSheet } from '../../components/AttachSheet';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Icon, type IconName } from '../../components/ui/Icon';
import { setDocumentKind, listDocuments } from '../../features/documents/store';
import { progressLabel, useDocumentUpload, type UploadSource } from '../../features/documents/useDocumentUpload';
import { mapsUrl, specialtyByKey, specialtyForSr } from '../../features/appointments/parse';
import {
  deleteAppointment,
  fromIso,
  listAppointments,
  listReferrals,
  syncReferralAppointments,
  type Appointment,
  type Referral,
} from '../../features/appointments/store';
import { openMaps } from '../../components/openMaps';
import { questionsForVisit } from '../../features/questions/auto';
import { listQuestions, syncProposedQuestions, type Question } from '../../features/questions/store';
import { useI18n } from '../../i18n/I18nProvider';
import { theme, themed } from '../../theme';

function todayIso(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Referrals read from the documents, and appointments: from referrals, typed here or confirmed in the chat. */
export default function AppointmentsScreen() {
  const db = useSQLiteContext();
  const { t, lang } = useI18n();
  const [referrals, setReferrals] = useState<Referral[] | null>(null);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [adding, setAdding] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [docKinds, setDocKinds] = useState<Map<number, string>>(new Map());
  const { upload, busy, progress } = useDocumentUpload();

  const reload = useCallback(() => {
    syncReferralAppointments(db)
      .then(() => syncProposedQuestions(db))
      .then(() => Promise.all([listReferrals(db), listAppointments(db), listQuestions(db), listDocuments(db)]))
      .then(([r, a, q, d]) => {
        setReferrals(r);
        setAppointments(a);
        setQuestions(q);
        setDocKinds(new Map(d.map((x) => [x.id, x.parsed.kind])));
      })
      .catch((e) => console.warn('Loading appointments failed', e));
  }, [db]);
  useFocusEffect(reload);

  if (!referrals) return null;
  const today = todayIso();
  const upcoming = appointments.filter((a) => a.date >= today);
  const past = appointments.filter((a) => a.date < today).reverse();
  const specialtyName = (key: string | null | undefined) => {
    const s = specialtyByKey(key);
    return s ? (lang === 'sr' ? s.sr : s.en) : null;
  };

  function weekday(iso: string): string {
    const [y, m, d] = iso.split('-').map(Number);
    // day.full.0 is Monday; getDay() counts from Sunday.
    const day = (new Date(y, m - 1, d).getDay() + 6) % 7;
    return t(`day.full.${day}` as 'day.full.0');
  }

  function renderAppointment(a: Appointment, isPast: boolean) {
    const who = [a.doctor, specialtyName(a.specialty)].filter(Boolean).join(', ');
    const where = [a.institution, a.address].filter(Boolean).join(', ');
    return (
      <View key={a.id} style={[styles.card, isPast && styles.past]}>
        <Pressable
          accessibilityRole="button"
          style={styles.source}
          onPress={() => router.push({ pathname: '/appointments/[id]', params: { id: String(a.id) } })}
        >
          <Text style={styles.when}>
            {weekday(a.date)}, {fromIso(a.date)}.{a.time ? ` ${t('appt.at')} ${a.time}` : ''} ›
          </Text>
        </Pressable>
        <Text style={styles.body}>{who || t('appt.doctorUnknown')}</Text>
        {where ? <Text style={styles.body}>{where}</Text> : null}
        {!a.address && !isPast ? <Text style={styles.meta}>{t('appt.noAddress')}</Text> : null}
        {a.approx ? <Badge label={t('visit.approx')} tone="attention" icon="clock" /> : null}
        {a.quote ? <Text style={styles.quote}>„{a.quote}“</Text> : null}
        {a.note ? <Text style={styles.meta}>{a.note}</Text> : null}
        <Text style={styles.meta}>
          {a.sourceType === 'document' && a.sourceId && docKinds.get(a.sourceId) !== 'referral'
            ? t('appt.source.report')
            : t(`appt.source.${a.sourceType}`)}
        </Text>
        {!isPast ? (
          <Pressable
            accessibilityRole="button"
            style={[styles.small, styles.questions]}
            onPress={() => router.push({ pathname: '/appointments/[id]', params: { id: String(a.id) } })}
          >
            <Label icon="question" style={styles.smallText}>
              {t('visit.questions')} ({questionsForVisit(questions, a).length})
            </Label>
          </Pressable>
        ) : null}
        <View style={styles.row}>
          {mapsUrl(a.institution, a.address) ? (
            <Pressable
              accessibilityRole="link"
              style={[styles.small, styles.primary]}
              onPress={() => openMaps(t, a.institution, a.address)}
            >
              <Label icon="pin" style={[styles.smallText, styles.primaryText]}>{t('appt.openMaps')}</Label>
            </Pressable>
          ) : null}
          <Pressable
            accessibilityRole="button"
            style={styles.small}
            onPress={() => router.push({ pathname: '/appointments/edit', params: { id: String(a.id) } })}
          >
            <Label icon="edit" style={styles.smallText}>{t('appt.edit')}</Label>
          </Pressable>
          {a.sourceType === 'document' && a.sourceId ? (
            <Pressable
              accessibilityRole="button"
              style={styles.small}
              onPress={() => router.push({ pathname: '/document/[id]', params: { id: String(a.sourceId) } })}
            >
              <Label icon="doc" style={styles.smallText}>
                {docKinds.get(a.sourceId) === 'referral' ? t('appt.referral') : t('appt.sourceDoc')}
              </Label>
            </Pressable>
          ) : null}
          <Pressable
            accessibilityRole="button"
            style={styles.small}
            onPress={() =>
              Alert.alert(t('appt.delete'), `${fromIso(a.date)} ${who}`, [
                { text: t('cancel'), style: 'cancel' },
                {
                  text: t('appt.delete'),
                  style: 'destructive',
                  onPress: async () => {
                    await deleteAppointment(db, a.id);
                    calendarChanged(db, lang);
                    reload();
                  },
                },
              ])
            }
          >
            <Text style={styles.smallText}>{t('appt.delete')}</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  function statusText(r: Referral): string {
    if (r.status === 'expired') return t('referral.expired');
    if (r.status === 'expiring') return t('referral.expiring').replace('{n}', String(r.days));
    if (r.status === 'valid') return t('referral.valid');
    return t('referral.unknown');
  }

  /** A photographed or chosen referral: stored like any document, marked "Uput", then checked in the form. */
  async function addFromPaper(source: UploadSource) {
    const docs = await upload(source, () => {});
    for (const d of docs) await setDocumentKind(db, d.id, 'referral');
    if (docs.length === 1) router.push({ pathname: '/referral/edit', params: { docId: String(docs[0].id) } });
    else reload();
  }

  const ADD: { icon: IconName; label: 'referral.byHand' | 'referral.byVoice' | 'referral.byPhoto'; go: () => void }[] = [
    { icon: 'edit', label: 'referral.byHand', go: () => router.push('/referral/edit') },
    { icon: 'mic', label: 'referral.byVoice', go: () => router.push({ pathname: '/referral/edit', params: { voice: '1' } }) },
    { icon: 'camera', label: 'referral.byPhoto', go: () => setSheetOpen(true) },
  ];

  return (
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <ScreenTitle title={t('section.appointments')} />
      <Button label={t('appt.add')} icon="plus" onPress={() => router.push('/appointments/edit')} />
      <Button label={t('referral.add')} icon="plus" variant="secondary" onPress={() => setAdding((v) => !v)} />
      {adding ? (
        <View style={styles.card}>
          <Text style={styles.when}>{t('referral.addTitle')}</Text>
          {ADD.map((o) => (
            <Pressable
              key={o.label}
              accessibilityRole="button"
              style={styles.option}
              onPress={() => {
                setAdding(false);
                o.go();
              }}
            >
              <View style={styles.optionIcon}>
                <Icon name={o.icon} color={theme.color.primary} />
              </View>
              <Text style={styles.optionText}>{t(o.label)}</Text>
              <Icon name="chevron" size={20} color={theme.color.textMuted} />
            </Pressable>
          ))}
        </View>
      ) : null}
      {busy ? <Text style={styles.meta}>{progressLabel(progress, t)}</Text> : null}
      <AttachSheet visible={sheetOpen} onClose={() => setSheetOpen(false)} onPick={addFromPaper} />
      <Text style={styles.note}>{t('appt.chatHint')}</Text>

      <Text accessibilityRole="header" style={styles.heading}>{t('appt.upcoming')}</Text>
      {upcoming.length ? (
        upcoming.map((a) => renderAppointment(a, false))
      ) : (
        <Text style={styles.empty}>{t('appt.none')}</Text>
      )}

      <Text accessibilityRole="header" style={styles.heading}>{t('referral.title')}</Text>
      {referrals.length === 0 ? <Text style={styles.empty}>{t('referral.none')}</Text> : null}
      {referrals.map((r) => {
        const spec = lang === 'sr' ? specialtyForSr(r.info.specialty) || null : specialtyName(r.info.specialty);
        return (
          <View key={r.document.id} style={[styles.card, r.status === 'expired' && styles.past]}>
            <Text style={styles.when}>
              {t('referral.for')} {spec ?? t('referral.specialtyUnknown')}
            </Text>
            {r.doctor ? (
              <Text style={styles.body}>
                {r.doctor.name}{' '}
                <Text style={styles.meta}>
                  ({t(r.doctor.basis === 'repeated' ? 'referral.doctorRepeated' : 'referral.doctorLater')})
                </Text>
              </Text>
            ) : null}
            <Text style={styles.body}>
              {t('referral.issued')}: {r.info.issuedOn ?? t('referral.dateUnknown')}
            </Text>
            {r.issuedBy ? (
              <Text style={styles.body}>
                {t('referral.issuedBy')}: {r.issuedBy}
              </Text>
            ) : null}
            <Text style={styles.body}>
              {t('referral.validUntil')}: {r.validUntil ?? '—'}
            </Text>
            {r.validityAssumed ? <Text style={styles.meta}>{t('referral.assumed')}</Text> : null}
            {r.info.institution ? <Text style={styles.body}>{r.info.institution}</Text> : null}
            {r.note ? <Text style={styles.meta}>{r.note}</Text> : null}
            <Text style={[styles.status, r.status === 'expiring' && styles.warn]}>{statusText(r)}</Text>
            {r.info.appointment ? (
              <Label icon="today" style={styles.body}>
                {t('referral.scheduled')}: {r.info.appointment.date}
                {r.info.appointment.time ? ` ${t('appt.at')} ${r.info.appointment.time}` : ''}
              </Label>
            ) : null}
            <View style={styles.row}>
              <Pressable
                accessibilityRole="button"
                style={styles.small}
                onPress={() => router.push({ pathname: '/referral/edit', params: { docId: String(r.document.id) } })}
              >
                <Label icon="edit" style={styles.smallText}>{t('referral.edit')}</Label>
              </Pressable>
              <Pressable
                accessibilityRole="link"
                style={styles.small}
                onPress={() => router.push({ pathname: '/document/[id]', params: { id: String(r.document.id) } })}
              >
                <Label icon="doc" style={styles.smallText}>{t('appt.sourceDoc')}</Label>
              </Pressable>
            </View>
          </View>
        );
      })}

      {past.length ? (
        <>
          <Text accessibilityRole="header" style={styles.heading}>{t('appt.past')}</Text>
          {past.map((a) => renderAppointment(a, true))}
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = themed(() => StyleSheet.create({
  page: { padding: theme.space.md, gap: theme.space.sm, paddingBottom: theme.space.lg * 2 },
  note: { fontSize: theme.font.small, color: theme.color.textMuted },
  heading: { fontSize: theme.font.title, fontWeight: '700', color: theme.color.text, marginTop: theme.space.md },
  empty: { fontSize: theme.font.body, color: theme.color.textMuted },
  card: { padding: theme.space.md, borderRadius: theme.radius, backgroundColor: theme.color.surface, gap: 6 },
  past: { opacity: 0.7 },
  when: { fontSize: theme.font.body, fontWeight: '700', color: theme.color.text },
  body: { fontSize: theme.font.body, color: theme.color.text },
  meta: { fontSize: theme.font.small, color: theme.color.textMuted },
  status: { fontSize: theme.font.body, color: theme.color.text, fontWeight: '600' },
  warn: { color: theme.color.attentionText },
  error: { fontSize: theme.font.small, color: theme.color.danger },
  link: { fontSize: theme.font.body, color: theme.color.primary, fontWeight: '600' },
  source: { minHeight: theme.touch, justifyContent: 'center' },
  questions: { alignSelf: 'flex-start' },
  quote: { fontSize: 16, lineHeight: 22, fontStyle: 'italic', color: theme.color.text },
  option: { flexDirection: 'row', alignItems: 'center', gap: theme.space.gap, minHeight: theme.touch },
  optionIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: theme.color.tabActiveBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionText: { flex: 1, ...theme.type.strong, color: theme.color.text },
  gap: { gap: theme.space.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.space.sm },
  input: {
    minHeight: theme.touch,
    borderWidth: theme.stroke,
    borderColor: theme.color.border,
    borderRadius: 12,
    paddingHorizontal: theme.space.sm,
    fontSize: theme.font.body,
    color: theme.color.text,
    backgroundColor: theme.color.surface,
  },
  button: {
    minHeight: theme.touch,
    borderRadius: theme.radius,
    backgroundColor: theme.color.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { fontSize: theme.font.body, color: theme.color.onPrimary, fontWeight: '600' },
  small: {
    minHeight: theme.touch,
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius,
    borderWidth: 2,
    borderColor: theme.color.primary,
    justifyContent: 'center',
  },
  smallText: { fontSize: theme.font.small, color: theme.color.primary, fontWeight: '600' },
  primary: { backgroundColor: theme.color.primary },
  primaryText: { color: theme.color.onPrimary },
}));
