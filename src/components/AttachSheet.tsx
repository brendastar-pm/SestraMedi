import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { Icon, type IconName } from './ui/Icon';
import { Text } from './ui/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { UploadSource } from '../features/documents/useDocumentUpload';
import { useI18n } from '../i18n/I18nProvider';
import type { StringKey } from '../i18n/strings';
import { theme, themed } from '../theme';
import { useReduceMotion } from './ui/useReduceMotion';

const OPTIONS: { source: UploadSource; icon: IconName; label: StringKey; hint?: StringKey }[] = [
  { source: 'camera', icon: 'camera', label: 'attach.camera' },
  { source: 'file', icon: 'folder', label: 'attach.file', hint: 'attach.fileHint' },
  { source: 'cloud', icon: 'cloud', label: 'attach.cloud', hint: 'attach.cloudHint' },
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
  const reduceMotion = useReduceMotion();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType={reduceMotion ? 'none' : 'slide'} onRequestClose={onClose}>
      <Pressable accessibilityRole="button" style={styles.backdrop} onPress={onClose} accessibilityLabel={t('cancel')} />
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
            <View style={styles.icon}>
              <Icon name={o.icon} size={26} />
            </View>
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

const styles = themed(() => StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: {
    backgroundColor: theme.color.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: theme.space.md,
    gap: theme.space.sm,
  },
  title: { fontSize: theme.font.title, color: theme.color.text, fontWeight: '800', marginBottom: theme.space.xs },
  option: {
    minHeight: theme.touch + 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.md,
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius,
    backgroundColor: theme.color.background,
  },
  icon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: theme.color.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  labels: { flex: 1, paddingVertical: theme.space.sm },
  label: { fontSize: theme.font.body, color: theme.color.text },
  hint: { fontSize: theme.font.small, color: theme.color.textMuted },
  cancel: { justifyContent: 'center', backgroundColor: 'transparent' },
  cancelText: { textAlign: 'center', color: theme.color.primary, fontWeight: '600' },
}));
