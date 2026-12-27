import { Stack, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Icon } from '../../components/ui/Icon';
import { Label } from '../../components/ui/Label';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../../components/ui/Text';
import { KIND_ICON_NAME, durationText, frequencyText, reasonText, rulesText } from '../../features/therapy/labels';
import {
  getTherapyItem,
  setTherapyChoice,
  setPrescribed,
  setTherapyStopped,
  updateTherapyItem,
  type TherapyItem,
} from '../../features/therapy/store';
import { useI18n } from '../../i18n/I18nProvider';
import type { StringKey } from '../../i18n/strings';
import { theme, themed } from '../../theme';
import { KeyboardSafe } from '../../components/KeyboardSafe';
import { Badge } from '../../components/ui/Badge';
import { Button as UiButton } from '../../components/ui/Button';
import { formatDmy } from '../../features/forms/datetime';

/** One therapy item: what it is, where it came from, and when it is taken. */
export default function TherapyItemScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useSQLiteContext();
  const { t } = useI18n();
  const [item, setItem] = useState<TherapyItem | null>(null);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ name: '', dose: '', instructions: '' });

  const reload = useCallback(() => {
    getTherapyItem(db, Number(id)).then(setItem);
  }, [db, id]);
  useFocusEffect(reload);

  if (!item) return null;
  const plan = item.plan;
  const flexible = !plan.fixed && plan.times.length > 0;

  async function move(shiftMinutes: number, weekday: number | null) {
    await setTherapyChoice(db, item!.id, { shiftMinutes, weekday });
    reload();
  }

  async function save() {
    await updateTherapyItem(db, item!.id, { name: form.name, dose: form.dose, instructions: form.instructions });
    setEditing(false);
    reload();
  }

  return (
    <KeyboardSafe>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <Stack.Screen options={{ title: t(`kind.${item.kind}` as StringKey) }} />
        <View style={styles.header}>
          <View style={styles.icon}>
            <Icon name={KIND_ICON_NAME[item.kind]} size={28} />
          </View>
          <Text style={styles.title}>{[item.name, item.dose].filter(Boolean).join(' ')}</Text>
        </View>

        {item.needsReview ? <Label icon="alert" style={styles.warning}>{t('therapy.reviewHint')}</Label> : null}
        {item.prescribedStatus ? (
          <View style={styles.gpBox}>
            {item.prescribedStatus === 'pending' ? (
              <>
                <Badge icon="clock" tone="attention" label={t('therapy.waitingGp')} />
                <Text style={styles.gpText}>{t('therapy.gpNote')}</Text>
                <UiButton
                  label={t('therapy.markPrescribed')}
                  icon="check"
                  onPress={async () => {
                    await setPrescribed(db, item.id, formatDmy(new Date()));
                    reload();
                  }}
                />
              </>
            ) : (
              <>
                <Badge
                  icon="check"
                  tone="success"
                  label={`${t('therapy.prescribedByGp')}${item.prescribedOn ? ` ${item.prescribedOn}` : ''}`}
                />
                <UiButton
                  label={t('therapy.markPending')}
                  variant="secondary"
                  compact
                  onPress={async () => {
                    await setPrescribed(db, item.id, null);
                    reload();
                  }}
                />
              </>
            )}
          </View>
        ) : null}
        {item.edited ? <Label icon="edit" style={styles.muted}>{t('therapy.edited')}</Label> : null}

        {editing ? (
          <View style={styles.card}>
            <Field label={t('therapy.name')} value={form.name} onChange={(name) => setForm({ ...form, name })} />
            <Field label={t('therapy.dose')} value={form.dose} onChange={(dose) => setForm({ ...form, dose })} />
            <Field
              label={t('therapy.instructions')}
              value={form.instructions}
              onChange={(instructions) => setForm({ ...form, instructions })}
              multiline
            />
            <View style={styles.row}>
              <Button label={t('cancel')} onPress={() => setEditing(false)} secondary />
              <Button label={t('therapy.save')} onPress={save} disabled={!form.name.trim()} />
            </View>
          </View>
        ) : (
          <View style={styles.card}>
            <Info label={t('therapy.instructions')} value={item.instructions || '—'} />
            <Info label={t('therapy.frequency')} value={frequencyText(item, t)} />
            <Info label={t('therapy.rules')} value={rulesText(item, t)} />
            <Info label={t('therapy.duration')} value={durationText(item, t)} />
            <Button
              label={t('therapy.edit')}
              secondary
              onPress={() => {
                setForm({ name: item.name, dose: item.dose ?? '', instructions: item.instructions });
                setEditing(true);
              }}
            />
          </View>
        )}

        <Text accessibilityRole="header" style={styles.heading}>{t('therapy.times')}</Text>
        <View style={styles.card}>
          {plan.times.length ? <Text style={styles.times}>{plan.times.join('   ')}</Text> : null}
          {plan.weekday !== undefined ? <Text style={styles.value}>{t(`day.${plan.weekday}` as StringKey)}</Text> : null}
          <Text style={styles.badgeLine}>
            {flexible ? t('schedule.flexible') : plan.times.length ? t('schedule.fixed') : ''}
          </Text>
          <Text style={styles.value}>{reasonText(item, t)}</Text>
          {flexible ? (
            <>
              <View style={styles.row}>
                <Button
                  label={`− ${t('move.earlier')}`}
                  secondary
                  onPress={() => move(item.shiftMinutes - 30, item.weekday)}
                />
                <Button
                  label={`+ ${t('move.later')}`}
                  secondary
                  onPress={() => move(item.shiftMinutes + 30, item.weekday)}
                />
              </View>
              {plan.weekday !== undefined ? (
                <>
                  <Text style={styles.label}>{t('move.day')}</Text>
                  <View style={styles.days}>
                    {[0, 1, 2, 3, 4, 5, 6].map((d) => (
                      <Pressable
                        key={d}
                        accessibilityRole="button"
                        accessibilityState={{ selected: plan.weekday === d }}
                        style={[styles.day, plan.weekday === d && styles.daySelected]}
                        onPress={() => move(item.shiftMinutes, d)}
                      >
                        <Text style={[styles.dayText, plan.weekday === d && styles.daySelectedText]}>
                          {t(`day.${d}` as StringKey)}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </>
              ) : null}
              {item.shiftMinutes || item.weekday !== null ? (
                <Button label={t('move.reset')} secondary onPress={() => move(0, null)} />
              ) : null}
            </>
          ) : null}
        </View>

        <Text accessibilityRole="header" style={styles.heading}>{t('therapy.from')}</Text>
        <View style={styles.card}>
          {item.documentId ? (
            <Pressable
              accessibilityRole="link"
              onPress={() => router.push({ pathname: '/document/[id]', params: { id: String(item.documentId) } })}
              style={styles.docLink}
            >
              <Label icon="doc" style={styles.link}>{item.documentName ?? t('therapy.openDocument')}</Label>
            </Pressable>
          ) : null}
          <Info label={t('therapy.prescriber')} value={item.doctor ?? '—'} />
          <Info label={t('therapy.date')} value={item.startDate ?? '—'} />
          <Info label={t('therapy.institution')} value={item.institution ?? '—'} />
          <Info label={t('therapy.diagnosis')} value={item.diagnosis ?? '—'} />
          {item.sourceLine ? <Info label={t('therapy.source')} value={`„${item.sourceLine}“`} /> : null}
        </View>

        <Button
          label={item.stopped ? t('therapy.resume') : t('therapy.stop')}
          secondary
          onPress={async () => {
            await setTherapyStopped(db, item.id, !item.stopped);
            reload();
          }}
        />
      </ScrollView>
    </KeyboardSafe>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.info}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value} selectable>
        {value}
      </Text>
    </View>
  );
}

function Field(props: { label: string; value: string; onChange: (v: string) => void; multiline?: boolean }) {
  return (
    <View style={styles.info}>
      <Text style={styles.label}>{props.label}</Text>
      <TextInput
        accessibilityLabel={props.label}
        value={props.value}
        onChangeText={props.onChange}
        multiline={props.multiline}
        style={[styles.input, props.multiline && styles.inputMulti]}
      />
    </View>
  );
}

function Button(props: { label: string; onPress: () => void; secondary?: boolean; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={props.disabled}
      onPress={props.onPress}
      style={[styles.button, props.secondary && styles.buttonSecondary, props.disabled && styles.disabled]}
    >
      <Text style={[styles.buttonText, props.secondary && styles.buttonSecondaryText]}>{props.label}</Text>
    </Pressable>
  );
}

const styles = themed(() => StyleSheet.create({
  gpBox: { gap: theme.space.sm, padding: theme.space.md, borderRadius: theme.radii.card, backgroundColor: theme.color.surface },
  gpText: { ...theme.type.body, color: theme.color.text },
  page: { padding: theme.space.md, gap: theme.space.md, paddingBottom: theme.space.lg * 2 },
  header: { flexDirection: 'row', alignItems: 'center', gap: theme.space.md },
  icon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: theme.color.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { flex: 1, fontSize: theme.font.title, fontWeight: '700', color: theme.color.text },
  warning: {
    fontSize: theme.font.small,
    color: theme.color.attentionText,
    backgroundColor: theme.color.attentionBg,
    padding: theme.space.md,
    borderRadius: theme.radius,
  },
  muted: { fontSize: theme.font.small, color: theme.color.textMuted },
  heading: { fontSize: theme.font.title, fontWeight: '600', color: theme.color.text },
  card: {
    backgroundColor: theme.color.surface,
    borderRadius: theme.radius,
    padding: theme.space.md,
    gap: theme.space.md,
  },
  info: { gap: 2 },
  label: { fontSize: theme.font.small, color: theme.color.textMuted },
  value: { fontSize: theme.font.body, color: theme.color.text },
  times: { fontSize: 30, fontWeight: '700', color: theme.color.primary },
  badgeLine: { fontSize: theme.font.body, color: theme.color.text, fontWeight: '600' },
  row: { flexDirection: 'row', gap: theme.space.sm, flexWrap: 'wrap' },
  days: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.space.xs },
  day: {
    minWidth: theme.touch,
    minHeight: theme.touch,
    borderRadius: theme.radius,
    borderWidth: theme.stroke,
    borderColor: theme.color.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  daySelected: { backgroundColor: theme.color.primary, borderColor: theme.color.primary },
  dayText: { fontSize: theme.font.small, color: theme.color.text },
  daySelectedText: { color: theme.color.onPrimary },
  docLink: { minHeight: theme.touch, justifyContent: 'center' },
  link: { fontSize: theme.font.body, color: theme.color.primary, textDecorationLine: 'underline' },
  input: {
    minHeight: theme.touch,
    borderWidth: theme.stroke,
    borderColor: theme.color.border,
    borderRadius: 12,
    paddingHorizontal: theme.space.md,
    fontSize: theme.font.body,
    color: theme.color.text,
  },
  inputMulti: { minHeight: theme.touch * 2, textAlignVertical: 'top', paddingTop: theme.space.sm },
  button: {
    flexGrow: 1,
    minHeight: theme.touch,
    borderRadius: theme.radius,
    backgroundColor: theme.color.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.space.md,
  },
  buttonSecondary: { backgroundColor: theme.color.surface, borderWidth: theme.stroke, borderColor: theme.color.primary },
  buttonText: { fontSize: theme.font.body, color: theme.color.onPrimary, fontWeight: '600' },
  buttonSecondaryText: { color: theme.color.primary },
  disabled: { opacity: 0.4 },
}));
