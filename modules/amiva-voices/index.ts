import { requireOptionalNativeModule } from 'expo';

export interface LocalVoice {
  identifier: string;
  name: string;
  language: string;
  quality: 'Enhanced' | 'Default';
}

const native = requireOptionalNativeModule<{ localVoices(): Promise<LocalVoice[]> }>('AmivaVoices');

/** Installed voices that read without the internet; null where the check is not available (iOS). */
export async function localVoices(): Promise<LocalVoice[] | null> {
  return native ? native.localVoices() : null;
}
