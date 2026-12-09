import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Image, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../components/ui/Text';
import { AttachSheet } from '../components/AttachSheet';
import { kindLabel } from '../features/documents/parse';
import { deleteDocument, listDocuments, type StoredDocument } from '../features/documents/store';
import { progressLabel, useDocumentUpload, type UploadSource } from '../features/documents/useDocumentUpload';
import { useI18n } from '../i18n/I18nProvider';
import { theme } from '../theme';

/** All documents stored on this phone, newest first, with a big "add" button. */
export default function DocumentsScreen() {
  const db = useSQLiteContext();
  const { t, lang } = useI18n();
  const [docs, setDocs] = useState<StoredDocument[]>([]);
  const [sheetOpen, setSheetOpen] = useState(false);
  const { upload, busy, progress } = useDocumentUpload();

  const reload = useCallback(() => {
    listDocuments(db).then(setDocs);
  }, [db]);
  useFocusEffect(reload);

  function confirmDelete(doc: StoredDocument) {
    Alert.alert(t('document.delete'), `${doc.name}\n\n${t('document.deleteConfirm')}`, [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('delete'),
        style: 'destructive',
        onPress: async () => {
          await deleteDocument(db, doc);
          reload();
        },
      },
    ]);
  }

  async function add(source: UploadSource) {
    const docs = await upload(source, () => reload());
    // One document: open it. Several: they are all in the list.
    if (docs.length === 1) router.push({ pathname: '/document/[id]', params: { id: String(docs[0].id) } });
  }

  return (
    <View style={styles.flex}>
      <FlatList
        contentContainerStyle={styles.list}
        data={docs}
        keyExtractor={(d) => String(d.id)}
        ListHeaderComponent={
          <View style={styles.header}>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              style={[styles.addButton, busy && styles.disabled]}
              onPress={() => setSheetOpen(true)}
            >
              {busy ? <ActivityIndicator color={theme.color.onPrimary} /> : <Text style={styles.addIcon}>＋</Text>}
              <Text style={styles.addLabel}>{busy ? progressLabel(progress, t) : t('attachTitle')}</Text>
            </Pressable>
            <Text style={styles.note}>{t('documents.local')}</Text>
          </View>
        }
        ListEmptyComponent={<Text style={styles.note}>{t('documents.empty')}</Text>}
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            style={styles.item}
            onPress={() => router.push({ pathname: '/document/[id]', params: { id: String(item.id) } })}
          >
            {item.previewPath ? (
              <Image source={{ uri: item.previewPath }} style={styles.thumb} />
            ) : (
              <View style={[styles.thumb, styles.thumbEmpty]}>
                <Text style={styles.addIcon}>📄</Text>
              </View>
            )}
            <View style={styles.flex}>
              <Text style={styles.title} numberOfLines={1}>
                {kindLabel(item.parsed.kind, lang)}
              </Text>
              <Text style={styles.meta} numberOfLines={2}>
                {[item.parsed.date, item.parsed.doctor, item.name].filter(Boolean).join(' · ')}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${t('document.delete')}: ${item.name}`}
              hitSlop={8}
              style={styles.deleteButton}
              onPress={() => confirmDelete(item)}
            >
              <Text style={styles.deleteIcon}>🗑️</Text>
            </Pressable>
          </Pressable>
        )}
      />
      <AttachSheet visible={sheetOpen} onClose={() => setSheetOpen(false)} onPick={add} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  list: { padding: theme.space.md, gap: theme.space.sm },
  header: { gap: theme.space.sm, marginBottom: theme.space.sm },
  addButton: {
    minHeight: theme.touch + 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.space.sm,
    borderRadius: theme.radius,
    backgroundColor: theme.color.primary,
  },
  disabled: { opacity: 0.7 },
  addIcon: { fontSize: 26, color: theme.color.onPrimary },
  addLabel: { fontSize: theme.font.body, color: theme.color.onPrimary, fontWeight: '600' },
  note: { fontSize: theme.font.small, color: theme.color.textMuted },
  item: {
    minHeight: theme.touch + 24,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.md,
    padding: theme.space.sm,
    borderRadius: theme.radius,
    backgroundColor: theme.color.surface,
  },
  deleteButton: {
    width: theme.touch,
    height: theme.touch,
    borderRadius: theme.touch / 2,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: theme.color.danger,
  },
  deleteIcon: { fontSize: 24 },
  thumb: { width: 64, height: 80, borderRadius: 8, backgroundColor: theme.color.background },
  thumbEmpty: { alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: theme.font.body, color: theme.color.text, fontWeight: '600' },
  meta: { fontSize: theme.font.small, color: theme.color.textMuted },
});
