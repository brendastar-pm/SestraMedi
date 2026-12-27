import { useEffect, useState } from 'react';
import { onVaultPurge, plainUri } from '../features/privacy/vault';

/**
 * The decrypted copy of a stored file, for an image or a player; null while it is being made.
 * Made again after the cache is emptied (when the app comes back from the background).
 */
export function usePlainUri(uri: string | null | undefined): string | null {
  const [state, setState] = useState<{ src: string; plain: string } | null>(null);
  const [epoch, setEpoch] = useState(0);
  useEffect(() => onVaultPurge(() => setEpoch((e) => e + 1)), []);
  useEffect(() => {
    if (!uri) return;
    let live = true;
    plainUri(uri)
      .then((plain) => live && setState({ src: uri, plain }))
      .catch((e) => console.warn('Opening an encrypted file failed', e));
    return () => {
      live = false;
    };
  }, [uri, epoch]);
  return uri && state?.src === uri ? state.plain : null;
}
