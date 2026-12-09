import { router } from 'expo-router';
import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AttachSheet } from '../components/AttachSheet';
import { documentSummary } from '../features/documents/parse';
import { isReadable, type StoredDocument } from '../features/documents/store';
import { progressLabel, useDocumentUpload, type UploadSource } from '../features/documents/useDocumentUpload';
import { respond } from '../features/nurse/respond';
import { useI18n } from '../i18n/I18nProvider';
import { theme } from '../theme';

interface Message {
  id: string;
  author: 'nurse' | 'user';
  body: string;
  /** A document the user attached: tapping the bubble opens it. */
  doc?: { id: number; preview: string | null };
}

/** Main screen: a chat with the nurse. Reminders will arrive here as cards (phase 2). */
export default function ChatScreen() {
  const { t, lang } = useI18n();
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState('');
  const listRef = useRef<FlatList<Message>>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const { upload, busy, progress } = useDocumentUpload();
  // TODO(phase 1): load and save messages in the encrypted database.
  const [messages, setMessages] = useState<Message[]>([
    { id: 'greeting', author: 'nurse', body: t('nurseGreeting') },
  ]);

  async function send() {
    const text = draft.trim();
    if (!text) return;
    setDraft('');
    const now = Date.now();
    setMessages((m) => [...m, { id: `u${now}`, author: 'user', body: text }]);
    // TODO(phase 2): contacts come from the patient's profile.
    const reply = await respond(text, { lang, contacts: [], fallback: t('aiNotConnected') });
    setMessages((m) => [...m, { id: `n${now}`, author: 'nurse', body: reply }]);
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
      { id: `d${now}`, author: 'user', body: `📄 ${doc.name}`, doc: { id: doc.id, preview: doc.previewPath } },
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
        {/* TODO(phase 1): voice recording. */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('attach')}
          disabled={busy}
          onPress={() => setSheetOpen(true)}
          style={styles.iconButton}
        >
          <Text style={styles.icon}>📎</Text>
        </Pressable>
        <TextInput
          style={styles.input}
          value={draft}
          onChangeText={setDraft}
          placeholder={t('chatPlaceholder')}
          onSubmitEditing={send}
          returnKeyType="send"
        />
        {draft ? (
          <Pressable accessibilityLabel={t('send')} onPress={send} style={[styles.iconButton, styles.primary]}>
            <Text style={[styles.icon, { color: theme.color.onPrimary }]}>➤</Text>
          </Pressable>
        ) : (
          <Pressable accessibilityLabel={t('voice')} style={[styles.iconButton, styles.primary]}>
            <Text style={styles.icon}>🎤</Text>
          </Pressable>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  list: { padding: theme.space.md, gap: theme.space.sm },
  bubble: { maxWidth: '85%', padding: theme.space.md, borderRadius: theme.radius },
  nurse: { alignSelf: 'flex-start', backgroundColor: theme.color.nurseBubble },
  user: { alignSelf: 'flex-end', backgroundColor: theme.color.userBubble },
  row: { flexDirection: 'row', alignItems: 'center', gap: theme.space.sm },
  thumb: { width: 200, height: 150, borderRadius: theme.radius / 2, marginBottom: theme.space.sm },
  bubbleText: { fontSize: theme.font.body, color: theme.color.text, lineHeight: 28 },
  composer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.sm,
    paddingHorizontal: theme.space.sm,
    paddingTop: theme.space.sm,
    backgroundColor: theme.color.surface,
    borderTopWidth: 1,
    borderTopColor: theme.color.border,
  },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: theme.touch,
    fontSize: theme.font.body,
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius,
    backgroundColor: theme.color.background,
    color: theme.color.text,
  },
  iconButton: {
    width: theme.touch,
    height: theme.touch,
    borderRadius: theme.touch / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary: { backgroundColor: theme.color.primary },
  icon: { fontSize: 26 },
});
