import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { Text } from './ui/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { UploadSource } from '../features/documents/useDocumentUpload';
import { useI18n } from '../i18n/I18nProvider';
import type { StringKey } from '../i18n/strings';
import { theme } from '../theme';

const OPTIONS: { source: UploadSource; icon: string; label: StringKey; hint?: StringKey }[] = [
  { source: 'camera', icon: '📷', label: 'attach.camera' },
  { source: 'file', icon: '📁', label: 'attach.file', hint: 'attach.fileHint' },
  { source: 'cloud', icon: '☁️', label: 'attach.cloud', hint: 'attach.cloudHint' },
];

/** Bottom sheet with large buttons: photograph, a file from the phone, or a file from the cloud. */
export function AttachSheet({
  visible,
  onClose,
  onPick,
}: {
  visible: boolean;
  onClose: () => void;
  onPick: (source: UploadSource) => void;
}) {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel={t('cancel')} />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + theme.space.md }]}>
        <Text style={styles.title}>{t('attachTitle')}</Text>
        {OPTIONS.map((o) => (
          <Pressable
            key={o.source}
            accessibilityRole="button"
            style={styles.option}
            onPress={() => {
              onClose();
              // Let the sheet close first: Android cannot open the picker over a closing dialog.
              setTimeout(() => onPick(o.source), 400);
            }}
          >
            <Text style={styles.icon}>{o.icon}</Text>
            <View style={styles.labels}>
              <Text style={styles.label}>{t(o.label)}</Text>
              {o.hint ? <Text style={styles.hint}>{t(o.hint)}</Text> : null}
            </View>
          </Pressable>
        ))}
        <Text style={styles.hint}>{t('attach.multiHint')}</Text>
        <Pressable accessibilityRole="button" style={[styles.option, styles.cancel]} onPress={onClose}>
          <Text style={[styles.label, styles.cancelText]}>{t('cancel')}</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: {
    backgroundColor: theme.color.surface,
    borderTopLeftRadius: theme.radius * 1.5,
    borderTopRightRadius: theme.radius * 1.5,
    padding: theme.space.md,
    gap: theme.space.sm,
  },
  title: { fontSize: theme.font.title, color: theme.color.text, fontWeight: '600', marginBottom: theme.space.xs },
  option: {
    minHeight: theme.touch + 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.md,
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius,
    backgroundColor: theme.color.background,
  },
  icon: { fontSize: 28 },
  labels: { flex: 1, paddingVertical: theme.space.sm },
  label: { fontSize: theme.font.body, color: theme.color.text },
  hint: { fontSize: theme.font.small, color: theme.color.textMuted },
  cancel: { justifyContent: 'center', backgroundColor: 'transparent' },
  cancelText: { textAlign: 'center', color: theme.color.primary, fontWeight: '600' },
});
