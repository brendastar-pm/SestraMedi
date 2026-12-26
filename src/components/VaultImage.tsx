import { Image, View, type ImageProps } from 'react-native';
import { usePlainUri } from './usePlainUri';

/** An image of a stored (encrypted) file: shown from its decrypted copy in the cache. */
export function VaultImage({ uri, ...props }: Omit<ImageProps, 'source'> & { uri: string }) {
  const plain = usePlainUri(uri);
  if (!plain) return <View style={props.style as never} />;
  return <Image {...props} source={{ uri: plain }} />;
}
