import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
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

async function pick(source: UploadSource, t: ReturnType<typeof useI18n>['t']): Promise<PickedFile | null> {
  if (source === 'file' || source === 'cloud') {
    // Android's system file picker (Storage Access Framework). It also lists cloud providers
    // the user is signed in to, such as Google Drive and Google Photos, in its side menu.
    const res = await DocumentPicker.getDocumentAsync({
      type: source === 'file' ? '*/*' : ['application/pdf', 'image/*'],
      copyToCacheDirectory: true,
    });
    if (res.canceled || !res.assets[0]) return null;
    const a = res.assets[0];
    return { uri: a.uri, name: a.name, mimeType: a.mimeType };
  }
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) {
    Alert.alert(t('attach.cameraDenied'));
    return null;
  }
  const res = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 });
  if (res.canceled || !res.assets[0]) return null;
  const a = res.assets[0];
  return { uri: a.uri, name: a.fileName ?? a.uri.split('/').pop() ?? 'slika.jpg', mimeType: a.mimeType };
}

/** Picks a document, checks consent, stores it locally and reads its text on the device. */
export function useDocumentUpload() {
  const db = useSQLiteContext();
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);

  async function upload(source: UploadSource): Promise<StoredDocument | null> {
    const consents = await loadConsents(db);
    if (!consents.health_data) {
      if (!(await askConsent(t))) return null;
      await setConsent(db, 'health_data', true);
    }
    const file = await pick(source, t);
    if (!file) return null;
    setBusy(true);
    try {
      return await addDocument(db, file);
    } catch (e) {
      console.warn('Saving document failed', e);
      Alert.alert(t('attach.failed'));
      return null;
    } finally {
      setBusy(false);
    }
  }

  return { upload, busy };
}
