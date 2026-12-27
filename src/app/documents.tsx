import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { AttachSheet } from '../components/AttachSheet';
import { Button } from '../components/ui/Button';
import { ScreenTitle } from '../components/ui/ScreenTitle';
import { Icon } from '../components/ui/Icon';
import { Text, TextInput } from '../components/ui/Text';
import { matchesFilter, matchesSearch, type DocFilter } from '../features/documents/filter';
import { kindLabel } from '../features/documents/parse';
import { deleteDocument, listDocuments, type StoredDocument } from '../features/documents/store';
import { progressLabel, useDocumentUpload, type UploadSource } from '../features/documents/useDocumentUpload';
import { useI18n } from '../i18n/I18nProvider';
import { theme, themed } from '../theme';
import { VaultImage } from '../components/VaultImage';

const FILTERS: { value: DocFilter; label: 'docs.all' | 'docs.reports' | 'docs.referrals' | 'docs.prescriptions' }[] = [
  { value: 'all', label: 'docs.all' },
  { value: 'reports', label: 'docs.reports' },
  { value: 'referrals', label: 'docs.referrals' },
  { value: 'prescriptions', label: 'docs.prescriptions' },
];

function capitalize(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

/** "Dokumenta": every document on this phone, newest first; search, filters, one button to add. */
export default function DocumentsScreen() {
  const db = useSQLiteContext();
  const { t, lang } = useI18n();
  const [docs, setDocs] = useState<StoredDocument[]>([]);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<DocFilter>('all');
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

  const shown = docs.filter(
    (d) =>
      matchesFilter(d.parsed.kind, filter) &&
      matchesSearch([kindLabel(d.parsed.kind, lang), d.parsed.doctor, d.parsed.date, d.name], query),
  );

  return (
    <View style={styles.flex}>
      <FlatList
        contentContainerStyle={styles.list}
        data={shown}
        keyExtractor={(d) => String(d.id)}
        ListHeaderComponent={
          <View style={styles.header}>
            <ScreenTitle title={t('section.documents')} />
            <View style={styles.search}>
              <Icon name="search" color={theme.color.textMuted} />
              <TextInput
                style={styles.searchInput}
                value={query}
                onChangeText={setQuery}
                placeholder={t('docs.search')}
                placeholderTextColor={theme.color.textMuted}
                accessibilityLabel={t('docs.search')}
              />
            </View>
            <View style={styles.chips}>
              {FILTERS.map((f) => {
                const on = filter === f.value;
                return (
                  <Pressable
                    key={f.value}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    onPress={() => setFilter(f.value)}
                    style={[styles.chip, on && styles.chipOn]}
                  >
                    <Text style={[styles.chipText, on && styles.chipTextOn]}>{t(f.label)}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        }
        ListEmptyComponent={
          <Text style={styles.note}>{docs.length ? t('docs.none') : t('documents.empty')}</Text>
        }
        renderItem={({ item, index }) => (
          <Pressable
            accessibilityRole="button"
            accessibilityHint={t('document.delete')}
            style={({ pressed }) => [
              styles.row,
              index === 0 && styles.first,
              index === shown.length - 1 && styles.last,
              index > 0 && styles.divider,
              pressed && styles.pressed,
            ]}
            onPress={() => router.push({ pathname: '/document/[id]', params: { id: String(item.id) } })}
            onLongPress={() => confirmDelete(item)}
          >
            {item.previewPath ? (
              <VaultImage uri={item.previewPath} style={styles.tile} />
            ) : (
              <View style={styles.tile}>
                <Icon name="doc" />
              </View>
            )}
            <View style={styles.body}>
              <Text style={styles.title} numberOfLines={3}>
                {capitalize(kindLabel(item.parsed.kind, lang))}
              </Text>
              <Text style={styles.meta} numberOfLines={4}>
                {[item.parsed.doctor, item.parsed.date].filter(Boolean).join(' · ') || item.name}
              </Text>
            </View>
            <Icon name="chevron" size={20} color={theme.color.textMuted} />
          </Pressable>
        )}
        ListFooterComponent={<Text style={styles.note}>{t('documents.local')}</Text>}
      />
      <View style={styles.bottom}>
        {busy ? (
          <View style={styles.busy}>
            <ActivityIndicator color={theme.color.primary} />
            <Text style={styles.meta}>{progressLabel(progress, t)}</Text>
          </View>
        ) : (
          <Button label={t('docs.scan')} icon="camera" onPress={() => setSheetOpen(true)} />
        )}
      </View>
      <AttachSheet visible={sheetOpen} onClose={() => setSheetOpen(false)} onPick={add} />
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  flex: { flex: 1 },
  list: { padding: theme.space.md, paddingBottom: theme.space.lg },
  header: { gap: theme.space.gap, marginBottom: theme.space.gap },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.sm,
    height: 48,
    paddingHorizontal: theme.space.md,
    borderRadius: 24,
    borderWidth: theme.stroke,
    borderColor: theme.color.border,
    backgroundColor: theme.color.surface,
  },
  searchInput: { flex: 1, fontSize: 17, color: theme.color.text, paddingVertical: 0 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.space.sm },
  chip: {
    minHeight: 40,
    paddingHorizontal: theme.space.md,
    borderRadius: 20,
    borderWidth: theme.stroke,
    borderColor: theme.color.border,
    backgroundColor: theme.color.surface,
    justifyContent: 'center',
  },
  chipOn: { backgroundColor: theme.color.text, borderColor: theme.color.text },
  chipText: { fontSize: 15, fontWeight: '700', color: theme.color.text },
  chipTextOn: { color: theme.color.onPrimary },
  note: { ...theme.type.small, fontWeight: '400', color: theme.color.textMuted, marginTop: theme.space.gap },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.gap,
    paddingVertical: 12,
    paddingHorizontal: theme.space.md,
    backgroundColor: theme.color.surface,
  },
  first: { borderTopLeftRadius: theme.radii.card, borderTopRightRadius: theme.radii.card },
  last: { borderBottomLeftRadius: theme.radii.card, borderBottomRightRadius: theme.radii.card },
  divider: { borderTopWidth: theme.stroke, borderTopColor: theme.color.divider },
  pressed: { opacity: 0.8 },
  tile: {
    width: 44,
    height: 52,
    borderRadius: theme.radii.thumb,
    backgroundColor: theme.color.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { flex: 1, gap: 2, minWidth: 0 },
  title: { ...theme.type.strong, color: theme.color.text },
  meta: { fontSize: 15, lineHeight: 20, color: theme.color.textMuted },
  bottom: {
    padding: theme.space.md,
    backgroundColor: theme.color.background,
  },
  busy: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: theme.space.sm, minHeight: theme.touch },
}));
