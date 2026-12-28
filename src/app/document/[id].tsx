import { File } from 'expo-file-system';
import { Label } from '../../components/ui/Label';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../../components/ui/Text';
import { KindPicker } from '../../components/KindPicker';
import { DateField } from '../../components/ui/DateField';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { findAuthorSpecialty, findNextVisit } from '../../features/appointments/parse';
import { appointmentFromDocument, type Appointment } from '../../features/appointments/store';
import { formatMedicine, kindLabel, parseDocument } from '../../features/documents/parse';
import { findTakenDate, formatResultValue, isResult, resultValues } from '../../features/reports/labs';
import {
  deleteDocument,
  documentPages,
  getDocument,
  setDocumentDate,
  setDocumentKind,
  type StoredDocument,
} from '../../features/documents/store';
import { getDocumentNote, setDocumentNote } from '../../features/questions/store';
import { useI18n } from '../../i18n/I18nProvider';
import type { StringKey } from '../../i18n/strings';
import { theme, themed } from '../../theme';
import { KeyboardSafe } from '../../components/KeyboardSafe';
import { VaultImage } from '../../components/VaultImage';
import { keepPlainWhileAway, plainUri } from '../../features/privacy/vault';

/** One document: preview, what was read from it, the full text, and delete. */
export default function DocumentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useSQLiteContext();
  const { t, lang } = useI18n();
  const [doc, setDoc] = useState<StoredDocument | null>(null);
  const [question, setQuestion] = useState('');
  const [savedQuestion, setSavedQuestion] = useState('');
  const [visitSaved, setVisitSaved] = useState<Appointment | null>(null);

  useFocusEffect(
    useCallback(() => {
      getDocument(db, Number(id)).then(async (d) => {
        const note = d ? await getDocumentNote(db, d.id) : '';
        setDoc(d);
        setQuestion(note);
        setSavedQuestion(note);
        setVisitSaved(d ? await appointmentFromDocument(db, d.id) : null);
      });
    }, [db, id]),
  );

  // Saved by itself a moment after typing stops, so nothing is lost when leaving the screen.
  useEffect(() => {
    if (!doc || question.trim() === savedQuestion) return;
    const timer = setTimeout(() => {
      setDocumentNote(db, doc.id, question.trim()).then(() => setSavedQuestion(question.trim()));
    }, 600);
    return () => clearTimeout(timer);
  }, [db, doc, question, savedQuestion]);

  if (!doc) return <Stack.Screen options={{ title: t('document.title') }} />;

  const values = resultValues(doc.text);
  const visit = doc.parsed.kind !== 'referral' ? findNextVisit(doc.text, doc.parsed.date, new Date()) : undefined;

  async function pickKind(kind: StoredDocument['parsed']['kind']) {
    if (!doc) return;
    await setDocumentKind(db, doc.id, kind);
    setDoc(await getDocument(db, doc.id));
  }

  function addVisit() {
    if (!doc || !visit) return;
    const specialty = findAuthorSpecialty(doc.text)?.key;
    router.push({
      pathname: '/appointments/edit',
      params: {
        source: 'document',
        sourceId: String(doc.id),
        date: visit.date,
        ...(visit.time ? { time: visit.time } : {}),
        ...(specialty ? { specialty } : {}),
        ...(doc.parsed.doctor ? { doctor: doc.parsed.doctor } : {}),
        ...(doc.parsed.institution ? { institution: doc.parsed.institution } : {}),
        quote: visit.quote,
        ...(visit.approx ? { approx: '1' } : {}),
      },
    });
  }
  const taken = isResult(doc.parsed.kind) ? findTakenDate(doc.text) : undefined;
  const fields: [StringKey, string | undefined][] = [
    ['field.kind', kindLabel(doc.parsed.kind, lang)],
    ['field.doctor', doc.parsed.doctor],
    ['field.institution', doc.parsed.institution],
  ];

  // The date read from the text, to go back to after a wrong one was corrected.
  const readDate = parseDocument(doc.text).date;

  async function changeDate(d: string | null) {
    if (!doc) return;
    await setDocumentDate(db, doc.id, d);
    setDoc(await getDocument(db, doc.id));
  }

  function confirmDelete() {
    if (!doc) return;
    Alert.alert(t('document.delete'), t('document.deleteConfirm'), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('delete'),
        style: 'destructive',
        onPress: async () => {
          await deleteDocument(db, doc);
          router.back();
        },
      },
    ]);
  }

  async function openOriginal() {
    if (!doc) return;
    // Pictures and PDFs open in our own viewer with pinch-to-zoom; other files in the phone's app.
    if (documentPages(doc).length) {
      router.push({ pathname: '/viewer/[id]', params: { id: String(doc.id) } });
      return;
    }
    // The phone's app gets a decrypted copy, kept until Amiva is opened again.
    const file = new File(await plainUri(doc.filePath));
    if (await file.canPreview({ mimeType: doc.mimeType })) {
      keepPlainWhileAway();
      await file.preview({ title: doc.name, mimeType: doc.mimeType });
    }
  }

  return (
    <KeyboardSafe>
      <ScrollView contentContainerStyle={styles.page}>
        <Stack.Screen options={{ title: t('document.title') }} />
        {doc.previewPath ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t('document.open')} onPress={openOriginal}>
            <VaultImage uri={doc.previewPath} style={styles.preview} resizeMode="contain" />
          </Pressable>
        ) : null}
        <Text style={styles.name}>{doc.name}</Text>

        <Text accessibilityRole="header" style={styles.heading}>{t('doc.kindTitle')}</Text>
        <KindPicker kind={doc.parsed.kind} onPick={pickKind} />
        {doc.parsed.kind === 'referral' ? (
          <Button
            label={t('doc.referralCheck')}
            icon="edit"
            variant="secondary"
            onPress={() => router.push({ pathname: '/referral/edit', params: { docId: String(doc.id) } })}
          />
        ) : null}

        <Text accessibilityRole="header" style={styles.heading}>{t('doc.dateEdit')}</Text>
        <DateField
          label={t('doc.dateAsk')}
          value={doc.parsed.date ?? ''}
          onChange={(d) => changeDate(d || null)}
          hint={doc.dateFrom === 'read' ? t('doc.dateRead') : doc.dateFrom === 'user' ? t('doc.dateUser') : t('doc.dateHint')}
        />
        {doc.dateFrom === 'user' && readDate ? (
          <Button label={`${t('doc.dateReset')} (${readDate}.)`} variant="text" onPress={() => changeDate(null)} />
        ) : null}

        {visit ? (
          <>
            <Text accessibilityRole="header" style={styles.heading}>{t('visit.fromReport')}</Text>
            <View style={styles.card}>
              <Text style={[styles.text, styles.quote]}>„{visit.quote}“</Text>
              <Text style={[styles.text, styles.label]}>
                {visit.date}.{visit.time ? ` ${t('appt.at')} ${visit.time}` : ''}
              </Text>
              {visit.approx ? <Badge label={t('visit.approx')} tone="attention" icon="clock" /> : null}
              <Text style={styles.note}>{visit.approx ? t('visit.approxHint') : t('visit.quoteNote')}</Text>
              {visitSaved ? (
                <Badge label={t('visit.added')} tone="success" icon="check" />
              ) : (
                <Button label={t('visit.add')} icon="today" compact onPress={addVisit} />
              )}
            </View>
          </>
        ) : null}

        <Text accessibilityRole="header" style={styles.heading}>{t('document.read')}</Text>
        <View style={styles.card}>
          {fields
            .filter(([, v]) => v)
            .map(([k, v]) => (
              <Text key={k} style={styles.text}>
                <Text style={styles.label}>{t(k)}: </Text>
                {v}
              </Text>
            ))}
          {doc.parsed.medicines.length ? (
            <>
              <Text style={[styles.text, styles.label]}>{t('field.medicines')}:</Text>
              {doc.parsed.medicines.map((m) => (
                <Text key={m.name} style={styles.text}>
                  • {formatMedicine(m)}
                </Text>
              ))}
            </>
          ) : null}
        </View>

        {values.length || doc.parsed.conclusion ? (
          <>
            <Text accessibilityRole="header" style={styles.heading}>{t('document.values')}</Text>
            <View style={styles.card}>
              {taken ? (
                <Text style={styles.text}>
                  <Text style={styles.label}>{t('field.date')}: </Text>
                  {taken.date}. ({t(taken.source === 'taken' ? 'reports.taken' : 'reports.issued')})
                </Text>
              ) : null}
              {values.map((v) => (
                <Text key={v.label} style={[styles.text, v.flag ? styles.flagged : null]}>
                  • {formatResultValue(v, t('reports.ref'))}
                  {v.flag ? `  — ${t('reports.flagged').toLowerCase()}` : ''}
                </Text>
              ))}
              {doc.parsed.conclusion ? (
                <Text style={styles.text}>
                  <Text style={styles.label}>{t('document.conclusion')}: </Text>„{doc.parsed.conclusion}“
                </Text>
              ) : null}
              {isResult(doc.parsed.kind) && doc.parsed.doctor ? (
                <Text style={styles.text}>
                  <Text style={styles.label}>{t('reports.readBy')}: </Text>
                  {doc.parsed.doctor}
                </Text>
              ) : null}
              <Text style={styles.note}>{t('document.valuesNote')}</Text>
            </View>
          </>
        ) : null}
        {doc.parsed.graphic || !doc.text.trim() ? <Text style={styles.note}>{t('document.graphicNote')}</Text> : null}

        <Text accessibilityRole="header" style={styles.heading}>{t('document.question')}</Text>
        <View style={styles.card}>
          <TextInput
            accessibilityLabel={t('document.question')}
            placeholder={t('document.questionHint')}
            value={question}
            onChangeText={setQuestion}
            multiline
            style={styles.input}
          />
          {savedQuestion && question.trim() === savedQuestion ? (
            <Label icon="check" style={styles.note}>{t('document.questionSaved')}</Label>
          ) : null}
        </View>

        <Text accessibilityRole="header" style={styles.heading}>{t('document.fullText')}</Text>
        <View style={styles.card}>
          <Text style={styles.small} selectable>
            {doc.text.trim() || t('document.noText')}
          </Text>
        </View>

        <Pressable accessibilityRole="button" style={styles.button} onPress={openOriginal}>
          <Text style={styles.buttonText}>{t('document.open')}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" style={[styles.button, styles.danger]} onPress={confirmDelete}>
          <Text style={[styles.buttonText, styles.dangerText]}>{t('document.delete')}</Text>
        </Pressable>
      </ScrollView>
    </KeyboardSafe>
  );
}

const styles = themed(() => StyleSheet.create({
  page: { padding: theme.space.md, gap: theme.space.sm },
  preview: { width: '100%', height: 320, borderRadius: theme.radius, backgroundColor: theme.color.surface },
  name: { fontSize: theme.font.small, color: theme.color.textMuted },
  heading: { fontSize: theme.font.title, color: theme.color.text, fontWeight: '600', marginTop: theme.space.md },
  card: {
    padding: theme.space.md,
    borderRadius: theme.radius,
    backgroundColor: theme.color.surface,
    gap: theme.space.xs,
  },
  text: { fontSize: theme.font.body, color: theme.color.text, lineHeight: 28 },
  label: { fontWeight: '600' },
  quote: { fontStyle: 'italic' },
  small: { fontSize: theme.font.small, color: theme.color.text, lineHeight: 24 },
  flagged: { backgroundColor: theme.color.attentionBg, borderRadius: 8, paddingHorizontal: 4 },
  note: { fontSize: theme.font.small, color: theme.color.textMuted, lineHeight: 24 },
  input: {
    minHeight: theme.touch * 2,
    borderWidth: theme.stroke,
    borderColor: theme.color.border,
    borderRadius: 12,
    padding: theme.space.sm,
    fontSize: theme.font.body,
    color: theme.color.text,
    textAlignVertical: 'top',
  },
  button: {
    minHeight: theme.touch,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius,
    borderWidth: 2,
    borderColor: theme.color.primary,
    marginTop: theme.space.sm,
  },
  buttonText: { fontSize: theme.font.body, color: theme.color.primary, fontWeight: '600' },
  danger: { borderColor: theme.color.danger },
  dangerText: { color: theme.color.danger },
}));
