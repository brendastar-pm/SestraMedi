import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { offerTherapy } from '../therapy/store';
import type { TherapyOffer } from '../therapy/offer';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Alert } from 'react-native';
import { useI18n } from '../../i18n/I18nProvider';
import { loadConsents, setConsent } from '../privacy/consent';
import { addDocument, type PickedFile, type StoredDocument } from './store';

export type UploadSource = 'camera' | 'file' | 'cloud';

/** Storing a document needs the health-data consent (GDPR art. 9). Asks once, in plain words. */
function askConsent(t: ReturnType<typeof useI18n>['t']): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(
      t('attach.needConsentTitle'),
      t('attach.needConsent'),
      [
        { text: t('cancel'), style: 'cancel', onPress: () => resolve(false) },
        { text: t('attach.allow'), onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}

async function pick(source: UploadSource, t: ReturnType<typeof useI18n>['t']): Promise<PickedFile[]> {
  if (source === 'file' || source === 'cloud') {
    // Android's system file picker (Storage Access Framework). It also lists cloud providers
    // the user is signed in to, such as Google Drive and Google Photos, in its side menu.
    const res = await DocumentPicker.getDocumentAsync({
      type: source === 'file' ? '*/*' : ['application/pdf', 'image/*'],
      copyToCacheDirectory: true,
      multiple: true,
    });
    if (res.canceled) return [];
    return res.assets.map((a) => ({ uri: a.uri, name: a.name, mimeType: a.mimeType }));
  }
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) {
    Alert.alert(t('attach.cameraDenied'));
    return [];
  }
  const res = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 });
  if (res.canceled || !res.assets[0]) return [];
  const a = res.assets[0];
  return [{ uri: a.uri, name: a.fileName ?? a.uri.split('/').pop() ?? 'slika.jpg', mimeType: a.mimeType }];
}

export interface UploadProgress {
  current: number;
  total: number;
}

/**
 * Picks one or more documents, checks consent, stores them locally and reads their text
 * on the device, one by one. `onSaved` is called after each document, so the screen can
 * show it right away.
 */
export function useDocumentUpload() {
  const db = useSQLiteContext();
  const { t } = useI18n();
  const [progress, setProgress] = useState<UploadProgress | null>(null);

  async function upload(
    source: UploadSource,
    onSaved?: (doc: StoredDocument, offer: TherapyOffer | null) => void,
  ): Promise<StoredDocument[]> {
    const consents = await loadConsents(db);
    if (!consents.health_data) {
      if (!(await askConsent(t))) return [];
      await setConsent(db, 'health_data', true);
    }
    const files = await pick(source, t);
    const saved: StoredDocument[] = [];
    let failed = 0;
    for (const [i, file] of files.entries()) {
      setProgress({ current: i + 1, total: files.length });
      try {
        const doc = await addDocument(db, file);
        // Nothing goes to "Lekovi" before the user checks it: the chat shows what was read.
        const offer = await offerTherapy(db, doc.id);
        saved.push(doc);
        onSaved?.(doc, offer);
      } catch (e) {
        console.warn('Saving document failed', e);
        failed += 1;
      }
    }
    setProgress(null);
    if (failed) Alert.alert(t('attach.failed'));
    return saved;
  }

  return { upload, busy: progress !== null, progress };
}

/** "Čitam dokument…" or "Čitam dokument 2 od 3…". */
export function progressLabel(progress: UploadProgress | null, t: ReturnType<typeof useI18n>['t']): string {
  if (!progress || progress.total <= 1) return t('attach.reading');
  return t('attach.readingMany')
    .replace('{current}', String(progress.current))
    .replace('{total}', String(progress.total));
}
