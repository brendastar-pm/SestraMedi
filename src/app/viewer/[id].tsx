import { Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../../components/ui/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ZoomableImage } from '../../components/ZoomableImage';
import { documentPages, getDocument } from '../../features/documents/store';
import { useI18n } from '../../i18n/I18nProvider';
import { theme, themed } from '../../theme';

/** The original document, page by page, with pinch-to-zoom. */
export default function ViewerScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useSQLiteContext();
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const [title, setTitle] = useState('');
  const [pages, setPages] = useState<string[]>([]);
  const [page, setPage] = useState(0);

  useEffect(() => {
    getDocument(db, Number(id)).then((doc) => {
      if (!doc) return;
      setTitle(doc.name);
      setPages(documentPages(doc));
    });
  }, [db, id]);

  const total = pages.length;
  return (
    <View style={styles.page}>
      <Stack.Screen options={{ title }} />
      {total ? <ZoomableImage uri={pages[page]} accessibilityLabel={title} /> : <View style={styles.flex} />}
      <View style={[styles.footer, { paddingBottom: insets.bottom + theme.space.sm }]}>
        <Text style={styles.hint}>{t('viewer.hint')}</Text>
        {total > 1 ? (
          <View style={styles.nav}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('viewer.prev')}
              disabled={page === 0}
              style={[styles.navButton, page === 0 && styles.disabled]}
              onPress={() => setPage((p) => p - 1)}
            >
              <Text style={styles.navText}>‹</Text>
            </Pressable>
            <Text style={styles.pageText}>
              {t('viewer.page').replace('{current}', String(page + 1)).replace('{total}', String(total))}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('viewer.next')}
              disabled={page === total - 1}
              style={[styles.navButton, page === total - 1 && styles.disabled]}
              onPress={() => setPage((p) => p + 1)}
            >
              <Text style={styles.navText}>›</Text>
            </Pressable>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  page: { flex: 1, backgroundColor: '#1A1A1A' },
  flex: { flex: 1 },
  footer: { padding: theme.space.sm, gap: theme.space.sm, backgroundColor: theme.color.surface },
  hint: { fontSize: theme.font.small, color: theme.color.textMuted, textAlign: 'center' },
  nav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  navButton: {
    width: theme.touch + 16,
    height: theme.touch,
    borderRadius: theme.radius,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.color.primary,
  },
  disabled: { opacity: 0.35 },
  navText: { fontSize: 32, color: theme.color.onPrimary, lineHeight: 36 },
  pageText: { fontSize: theme.font.body, color: theme.color.text },
}));
