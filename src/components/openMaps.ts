import { Alert, Linking } from 'react-native';
import { mapsUrl } from '../features/appointments/parse';
import type { StringKey } from '../i18n/strings';

/** Opens Google Maps for an institution, after saying what is sent there. */
export function openMaps(t: (k: StringKey) => string, institution?: string | null, address?: string | null): void {
  const url = mapsUrl(institution, address);
  if (!url) return;
  Alert.alert(t('appt.mapsTitle'), t('appt.mapsNote'), [
    { text: t('cancel'), style: 'cancel' },
    { text: t('appt.openMaps'), onPress: () => Linking.openURL(url) },
  ]);
}
