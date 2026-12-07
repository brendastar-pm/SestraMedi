import { useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { respond } from '../features/nurse/respond';
import { useI18n } from '../i18n/I18nProvider';
import { theme } from '../theme';

interface Message {
  id: string;
  author: 'nurse' | 'user';
  body: string;
}

/** Main screen: a chat with the nurse. Reminders will arrive here as cards (phase 2). */
export default function ChatScreen() {
  const { t, lang } = useI18n();
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState('');
  const listRef = useRef<FlatList<Message>>(null);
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

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <FlatList
        ref={listRef}
        onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
        style={styles.flex}
        contentContainerStyle={styles.list}
        data={messages}
        keyExtractor={(m) => m.id}
        renderItem={({ item }) => (
          <View style={[styles.bubble, item.author === 'user' ? styles.user : styles.nurse]}>
            <Text style={styles.bubbleText}>{item.body}</Text>
          </View>
        )}
      />
      <View style={[styles.composer, { paddingBottom: insets.bottom + theme.space.sm }]}>
        {/* TODO(phase 1): camera, attachments and voice recording. */}
        <Pressable accessibilityLabel={t('camera')} style={styles.iconButton}>
          <Text style={styles.icon}>📷</Text>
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
