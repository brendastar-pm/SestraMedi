import { Directory, Paths } from 'expo-file-system';
import { useEffect, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { Text } from './ui/Text';
import { encryptExistingFiles, purgePlain, refreshVaultViews } from '../features/privacy/vault';
import { useI18n } from '../i18n/I18nProvider';
import { theme, themed } from '../theme';

/** Plain copies left in the cache: the camera, the file picker, OCR work, unfinished dictation. */
const PLAIN_CACHES = ['ImagePicker', 'DocumentPicker', 'incoming', 'Audio', 'AudioStream'];

function purgeAll(reason: 'start' | 'background') {
  purgePlain(reason);
  if (reason === 'background') return;
  for (const name of PLAIN_CACHES) {
    try {
      const d = new Directory(Paths.cache, name);
      if (d.exists) d.delete();
    } catch (e) {
      console.warn('Emptying a cache folder failed', name, e);
    }
  }
}

/**
 * Empties the decrypted cache when the app starts and goes to the background, and encrypts the
 * documents and recordings stored before encryption existed, showing how far it is.
 */
export function FileVault() {
  const { t } = useI18n();
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  useEffect(() => {
    purgeAll('start');
    encryptExistingFiles((done, total) => setProgress(done < total ? { done, total } : null))
      .then(() => setProgress(null))
      .catch((e) => console.warn('Encrypting stored files failed', e));
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background') purgeAll('background');
      if (s === 'active') refreshVaultViews();
    });
    return () => sub.remove();
  }, []);

  if (!progress) return null;
  return (
    <View style={styles.banner} accessibilityLiveRegion="polite">
      <Text style={styles.text}>
        {t('vault.migrating').replace('{done}', String(progress.done)).replace('{total}', String(progress.total))}
      </Text>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  banner: {
    position: 'absolute',
    left: theme.space.md,
    right: theme.space.md,
    bottom: theme.space.xl,
    padding: theme.space.md,
    borderRadius: theme.radii.card,
    backgroundColor: theme.color.text,
  },
  text: { ...theme.type.body, color: theme.color.surface },
}));
