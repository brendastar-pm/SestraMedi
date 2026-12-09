import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Image, KeyboardAvoidingView, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Icon } from '../components/ui/Icon';
import { Text, TextInput } from '../components/ui/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AttachSheet } from '../components/AttachSheet';
import { documentSummary } from '../features/documents/parse';
import { isReadable, type StoredDocument } from '../features/documents/store';
import { progressLabel, useDocumentUpload, type UploadSource } from '../features/documents/useDocumentUpload';
import { useSQLiteContext } from 'expo-sqlite';
import { parseAppointmentMessage, specialtyByKey, type AppointmentDraft } from '../features/appointments/parse';
import { addAppointment } from '../features/appointments/store';
import { respond } from '../features/nurse/respond';
import { classify } from '../features/nurse/safety';
import { useI18n } from '../i18n/I18nProvider';
import { theme } from '../theme';

interface Message {
  id: string;
  author: 'nurse' | 'user';
  body: string;
  /** A document the user attached: tapping the bubble opens it. */
  doc?: { id: number; preview: string | null };
  /** An appointment read from the user's message, saved only after "Upiši". */
  appointment?: { draft: AppointmentDraft; state: 'ask' | 'saved' | 'declined' };
}

/** Main screen: a chat with the nurse. Reminders will arrive here as cards (phase 2). */
export default function ChatScreen() {
  const db = useSQLiteContext();
  const { t, lang } = useI18n();
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState('');
  const listRef = useRef<FlatList<Message>>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const { upload, busy, progress } = useDocumentUpload();
  // TODO(phase 1): load and save messages in the encrypted database.
  const [messages, setMessages] = useState<Message[]>([{ id: 'greeting', author: 'nurse', body: t('nurseGreeting') }]);

  async function send() {
    const text = draft.trim();
    if (!text) return;
    setDraft('');
    const now = Date.now();
    setMessages((m) => [...m, { id: `u${now}`, author: 'user', body: text }]);
    // An emergency or a medical question is always answered first by the scope guard.
    const draftAppt = classify(text) === 'allowed' ? parseAppointmentMessage(text, new Date()) : undefined;
    if (draftAppt) {
      setMessages((m) => [
        ...m,
        { id: `n${now}`, author: 'nurse', body: t('appt.chatAsk'), appointment: { draft: draftAppt, state: 'ask' } },
      ]);
      return;
    }
    // TODO(phase 2): contacts come from the patient's profile.
    const reply = await respond(text, { lang, contacts: [], fallback: t('aiNotConnected') });
    setMessages((m) => [...m, { id: `n${now}`, author: 'nurse', body: reply }]);
  }

  function setApptState(id: string, state: 'saved' | 'declined') {
    setMessages((m) =>
      m.map((x) => (x.id === id && x.appointment ? { ...x, appointment: { ...x.appointment, state } } : x)),
    );
  }

  function describe(a: AppointmentDraft): string {
    const s = specialtyByKey(a.specialty);
    return [
      `${a.date}.${a.time ? ` ${t('appt.at')} ${a.time}` : ''}`,
      [a.doctor, s ? (lang === 'sr' ? s.sr : s.en) : null].filter(Boolean).join(', '),
      a.institution ?? '',
    ]
      .filter(Boolean)
      .join('\n');
  }

  async function attach(source: UploadSource) {
    await upload(source, showDocument);
  }

  function showDocument(doc: StoredDocument, therapyCount: number) {
    const now = `${Date.now()}-${doc.id}`;
    const summary = documentSummary(doc.parsed, {
      lang,
      name: doc.name,
      textFound: doc.text.trim().length > 0,
      unsupported: !isReadable(doc.mimeType, doc.name),
      therapyCount,
    });
    setMessages((m) => [
      ...m,
      { id: `d${now}`, author: 'user', body: doc.name, doc: { id: doc.id, preview: doc.previewPath } },
      { id: `s${now}`, author: 'nurse', body: summary },
    ]);
  }

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <FlatList
        ref={listRef}
        onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
        style={styles.flex}
        contentContainerStyle={styles.list}
        data={messages}
        keyExtractor={(m) => m.id}
        renderItem={({ item }) => {
          const bubbleStyle = [styles.bubble, item.author === 'user' ? styles.user : styles.nurse];
          if (item.doc) {
            const { id, preview } = item.doc;
            return (
              <Pressable
                accessibilityRole="button"
                style={bubbleStyle}
                onPress={() => router.push({ pathname: '/document/[id]', params: { id: String(id) } })}
              >
                {preview ? <Image source={{ uri: preview }} style={styles.thumb} resizeMode="cover" /> : null}
                <Text style={styles.bubbleText}>{item.body}</Text>
              </Pressable>
            );
          }
          if (item.appointment) {
            const { draft: a, state } = item.appointment;
            return (
              <View style={[bubbleStyle, styles.card]}>
                <Text style={styles.bubbleText}>{item.body}</Text>
                <Text style={[styles.bubbleText, styles.bold]}>{describe(a)}</Text>
                {state === 'ask' ? (
                  <View style={styles.cardRow}>
                    <Pressable
                      accessibilityRole="button"
                      style={[styles.cardButton, styles.primary]}
                      onPress={async () => {
                        await addAppointment(db, a, 'chat');
                        setApptState(item.id, 'saved');
                      }}
                    >
                      <Text style={[styles.cardButtonText, { color: theme.color.onPrimary }]}>{t('appt.chatYes')}</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      style={styles.cardButton}
                      onPress={() => {
                        setApptState(item.id, 'declined');
                        router.push({
                          pathname: '/appointments/edit',
                          params: { source: 'chat', ...a } as Record<string, string>,
                        });
                      }}
                    >
                      <Text style={styles.cardButtonText}>{t('appt.chatEdit')}</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      style={styles.cardButton}
                      onPress={() => setApptState(item.id, 'declined')}
                    >
                      <Text style={styles.cardButtonText}>{t('appt.chatNo')}</Text>
                    </Pressable>
                  </View>
                ) : state === 'saved' ? (
                  <Pressable
                    accessibilityRole="link"
                    style={styles.cardLink}
                    onPress={() => router.push('/appointments')}
                  >
                    <View style={styles.row}>
                      <Icon name="check" color={theme.color.success} />
                      <Text style={[styles.bubbleText, styles.linkText]}>{t('appt.chatSaved')}</Text>
                      <Icon name="chevron" size={20} color={theme.color.primary} />
                    </View>
                  </Pressable>
                ) : null}
              </View>
            );
          }
          return (
            <View style={bubbleStyle}>
              <Text style={styles.bubbleText}>{item.body}</Text>
            </View>
          );
        }}
        ListFooterComponent={
          busy ? (
            <View style={[styles.bubble, styles.nurse, styles.row]}>
              <ActivityIndicator color={theme.color.primary} />
              <Text style={styles.bubbleText}>{progressLabel(progress, t)}</Text>
            </View>
          ) : undefined
        }
      />
      <AttachSheet visible={sheetOpen} onClose={() => setSheetOpen(false)} onPick={attach} />
      <View style={[styles.composer, { paddingBottom: insets.bottom + theme.space.sm }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('attach')}
          disabled={busy}
          onPress={() => setSheetOpen(true)}
          style={styles.camera}
        >
          <Icon name="camera" />
        </Pressable>
        <TextInput
          style={styles.input}
          value={draft}
          onChangeText={setDraft}
          placeholder={t('chatPlaceholder')}
          placeholderTextColor={theme.color.textMuted}
          onSubmitEditing={send}
          returnKeyType="send"
        />
        {/* TODO(phase 1): voice messages. */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={draft ? t('send') : t('voice')}
          onPress={draft ? send : undefined}
          style={styles.mic}
        >
          <Icon name={draft ? 'send' : 'mic'} size={26} color={theme.color.onPrimary} />
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  list: { padding: theme.space.md, gap: theme.space.gap },
  bubble: { maxWidth: '82%', paddingVertical: 12, paddingHorizontal: 16 },
  nurse: {
    alignSelf: 'flex-start',
    backgroundColor: theme.color.nurseBubble,
    borderRadius: 20,
    borderBottomLeftRadius: 6,
  },
  user: { alignSelf: 'flex-end', backgroundColor: theme.color.userBubble, borderRadius: 20, borderBottomRightRadius: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: theme.space.sm },
  thumb: { width: 200, height: 150, borderRadius: theme.radii.thumb, marginBottom: theme.space.sm },
  bubbleText: { ...theme.type.body, color: theme.color.text },
  card: { gap: theme.space.gap, maxWidth: '92%' },
  bold: { fontWeight: '800' },
  cardRow: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.space.sm },
  cardButton: {
    minHeight: 52,
    paddingHorizontal: 20,
    borderRadius: 26,
    borderWidth: 2,
    borderColor: theme.color.text,
    backgroundColor: theme.color.surface,
    justifyContent: 'center',
  },
  cardButtonText: { fontSize: 18, color: theme.color.text, fontWeight: '800' },
  cardLink: { minHeight: theme.touchMin, justifyContent: 'center' },
  linkText: { color: theme.color.primary, fontWeight: '800' },
  composer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.sm,
    paddingHorizontal: theme.space.gap,
    paddingTop: 10,
    backgroundColor: theme.color.surface,
    borderTopWidth: 1,
    borderTopColor: theme.color.border,
  },
  input: {
    flex: 1,
    minWidth: 0,
    height: 48,
    fontSize: 17,
    paddingHorizontal: theme.space.md,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: theme.color.border,
    backgroundColor: theme.color.background,
    color: theme.color.text,
  },
  camera: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: theme.color.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mic: {
    width: theme.touch,
    height: theme.touch,
    borderRadius: theme.touch / 2,
    backgroundColor: theme.color.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary: { backgroundColor: theme.color.primary, borderColor: theme.color.primary },
});
