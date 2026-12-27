import { useEffect, useState } from 'react';
import { Label } from '../components/ui/Label';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { Text } from '../components/ui/Text';
import { useSQLiteContext } from 'expo-sqlite';
import { deleteAllData } from '../data/db';
import { deleteModel, MODEL_MB, modelReady } from '../features/questions/whisper';
import {
  DEFAULT_CONSENTS,
  PURPOSES,
  loadConsents,
  setConsent,
  type Consents,
  type Purpose,
} from '../features/privacy/consent';
import { useI18n } from '../i18n/I18nProvider';
import type { StringKey } from '../i18n/strings';
import { theme, themed } from '../theme';

/** GDPR privacy center: consents (art. 7, 9), access, export, retention, log, erasure. */
export default function PrivacyScreen() {
  const db = useSQLiteContext();
  const { t } = useI18n();
  const [consents, setConsents] = useState<Consents>(DEFAULT_CONSENTS);
  const [hasModel, setHasModel] = useState(() => modelReady());

  useEffect(() => {
    loadConsents(db).then(setConsents);
  }, [db]);

  async function toggle(purpose: Purpose, granted: boolean) {
    setConsents((c) => ({ ...c, [purpose]: granted }));
    await setConsent(db, purpose, granted);
  }

  function confirmDelete() {
    Alert.alert(t('privacy.deleteAll'), t('privacy.deleteConfirm'), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('delete'),
        style: 'destructive',
        onPress: async () => {
          await deleteAllData(db);
          setConsents(DEFAULT_CONSENTS);
          Alert.alert(t('privacy.deleted'));
        },
      },
    ]);
  }

  // TODO(phase 1): view, export (PDF + JSON/ZIP), retention and disclosure log screens.
  const actions: StringKey[] = ['privacy.view', 'privacy.export', 'privacy.retention', 'privacy.log'];

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Text style={styles.intro}>{t('privacy.intro')}</Text>

      <Text accessibilityRole="header" style={styles.heading}>{t('privacy.consents')}</Text>
      {PURPOSES.map((p) => (
        <View key={p} style={styles.row}>
          <Text style={styles.label}>{t(`consent.${p}` as StringKey)}</Text>
          <Switch
            value={consents[p]}
            onValueChange={(v) => toggle(p, v)}
            accessibilityLabel={t(`consent.${p}` as StringKey)}
          />
        </View>
      ))}

      <Text accessibilityRole="header" style={styles.heading}>{t('privacy.myData')}</Text>
      {actions.map((a) => (
        <Pressable key={a} style={styles.row} accessibilityRole="button" onPress={() => Alert.alert(t('comingSoon'))}>
          <Text style={styles.label}>{t(a)}</Text>
        </Pressable>
      ))}
      <Text accessibilityRole="header" style={styles.heading}>{t('privacy.model')}</Text>
      <Text style={styles.intro}>
        {hasModel ? t('privacy.modelOn').replace('{mb}', String(MODEL_MB)) : t('privacy.modelOff')}
      </Text>
      {hasModel ? (
        <Pressable
          style={styles.row}
          accessibilityRole="button"
          onPress={async () => {
            await deleteModel();
            setHasModel(modelReady());
            Alert.alert(t('privacy.modelDeleted'));
          }}
        >
          <Label icon="trash" style={styles.label}>{t('privacy.modelDelete')}</Label>
        </Pressable>
      ) : null}

      <Pressable style={[styles.row, styles.danger]} accessibilityRole="button" onPress={confirmDelete}>
        <Text style={[styles.label, { color: theme.color.danger }]}>{t('privacy.deleteAll')}</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = themed(() => StyleSheet.create({
  page: { padding: theme.space.md, gap: theme.space.sm },
  intro: { fontSize: theme.font.body, color: theme.color.text, lineHeight: 28 },
  heading: { fontSize: theme.font.title, fontWeight: '600', color: theme.color.text, marginTop: theme.space.lg },
  row: {
    minHeight: theme.touch + 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.space.md,
    paddingHorizontal: theme.space.lg,
    paddingVertical: theme.space.sm,
    borderRadius: theme.radius,
    backgroundColor: theme.color.surface,
  },
  label: { flex: 1, fontSize: theme.font.body, color: theme.color.text },
  danger: { borderWidth: theme.stroke, borderColor: theme.color.danger },
}));
