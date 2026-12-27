import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { useKept } from './useKept';
import { Pressable, StyleSheet, View } from 'react-native';
import { Icon } from './ui/Icon';
import { Text, TextInput } from './ui/Text';
import { logAction, setLogStatus, UNDO_SECONDS } from '../features/actions/run';
import { itemsSr, type OfferItem, type TherapyOffer } from '../features/therapy/offer';
import { addTherapyItems, offerAgain, removeTherapyImport } from '../features/therapy/store';
import { rescheduleReminders } from '../features/therapy/notify';
import { specialtyByKey } from '../features/appointments/parse';
import { useI18n } from '../i18n/I18nProvider';
import { theme, themed } from '../theme';

type Item = OfferItem & { on: boolean; edited?: boolean };
type State = { s: 'ask' } | { s: 'done'; ids: number[]; n: number; log: number; undo: boolean } | { s: 'undone' } | { s: 'later' };

/**
 * The medicines read from a document, before anything is written: tick, correct, then
 * "Dodaj u Lekove i raspored". After it, "Poništi" for a minute.
 */
export function TherapyOfferCard({
  offer,
  onAnswered,
  label,
}: {
  offer: TherapyOffer;
  onAnswered?: () => void;
  /** A heading shown only while it waits ("Čeka Vašu potvrdu"). */
  label?: string;
}) {
  const db = useSQLiteContext();
  const { t, lang } = useI18n();
  const k = `offer.${offer.documentId}`;
  const [items, setItems] = useKept<Item[]>(`${k}.items`, () => offer.items.map((i) => ({ ...i, on: !i.listed })));
  const [editing, setEditing] = useKept(`${k}.editing`, false);
  const [state, setState] = useKept<State>(`${k}.state`, { s: 'ask' });
  const [hint, setHint] = useState(false);

  useEffect(() => {
    if (state.s !== 'done' || !state.undo) return;
    const timer = setTimeout(() => setState({ ...state, undo: false }), UNDO_SECONDS * 1000);
    return () => clearTimeout(timer);
    // One timer per yes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.s]);

  const chosen = items.filter((i) => i.on && i.name.trim());
  const spec = specialtyByKey(offer.authorSpecialty);
  const doctor = [offer.doctor, spec ? spec[lang] : null].filter(Boolean).join(', ');
  const edit = (key: string, patch: Partial<Item>) =>
    setItems((all) => all.map((i) => (i.key === key ? { ...i, ...patch, edited: true } : i)));

  async function add() {
    if (!chosen.length) return setHint(true);
    const ids = await addTherapyItems(db, offer.documentId, chosen);
    const names = chosen.map((i) => [i.name, i.dose].filter(Boolean).join(' ')).join(', ');
    const log = await logAction(db, 'therapy.fromDocument', { documentId: offer.documentId, documentName: offer.documentName }, names, 'done');
    rescheduleReminders(db, lang);
    setState({ s: 'done', ids, n: ids.length, log, undo: true });
    onAnswered?.();
  }

  async function undo() {
    if (state.s !== 'done') return;
    await removeTherapyImport(db, offer.documentId, state.ids);
    await setLogStatus(db, state.log, 'undone');
    rescheduleReminders(db, lang);
    setState({ s: 'undone' });
    onAnswered?.();
  }

  async function later() {
    await offerAgain(db, offer.documentId);
    setState({ s: 'later' });
    onAnswered?.();
  }

  if (state.s === 'later' || state.s === 'undone')
    return <Text style={styles.muted}>{t(state.s === 'later' ? 'offer.later' : 'offer.undone')}</Text>;
  if (state.s === 'done')
    return (
      <View style={styles.card}>
        <View style={styles.row}>
          <Icon name="check" size={24} color={theme.color.primary} />
          <Text style={[styles.text, styles.flex]}>{t('offer.added').replace('{n}', String(state.n))}</Text>
        </View>
        {state.undo ? (
          <Btn label={t('act.undo')} hint={t('act.undoHint').replace('{n}', String(UNDO_SECONDS))} onPress={undo} />
        ) : null}
      </View>
    );

  const read = t('offer.read')
    .replace('{doc}', offer.documentName)
    .replace('{items}', lang === 'sr' ? itemsSr(items.length) : `${items.length} item${items.length === 1 ? '' : 's'}`);
  return (
    <View style={styles.card}>
      {label ? <Text accessibilityRole="header" style={styles.heading}>{label}</Text> : null}
      <Text style={styles.text}>{read}</Text>
      {doctor ? <Text style={styles.muted}>{t('offer.doctor').replace('{doctor}', doctor)}</Text> : null}
      {items.map((i) => (
        <View key={i.key} style={styles.item}>
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: i.on }}
            accessibilityLabel={[i.name, i.dose, i.instructions !== i.name ? i.instructions : ''].filter(Boolean).join(', ')}
            style={styles.check}
            onPress={() => {
              setHint(false);
              setItems((all) => all.map((x) => (x.key === i.key ? { ...x, on: !x.on } : x)));
            }}
          >
            <View style={[styles.box, i.on && styles.boxOn]}>
              {i.on ? <Icon name="check" size={22} color={theme.color.onPrimary} /> : null}
            </View>
            <View style={styles.flex}>
              <Text style={styles.name}>{[i.name, i.dose].filter(Boolean).join(' ')}</Text>
              {i.instructions && i.instructions !== i.name ? <Text style={styles.text}>{i.instructions}</Text> : null}
            </View>
          </Pressable>
          {i.status === 'pending' ? <Text style={styles.note}>{t('offer.pending')}</Text> : null}
          {i.status === 'prescribed' ? <Text style={styles.note}>{t('offer.prescribed')}</Text> : null}
          {i.listed ? <Text style={styles.note}>{t('offer.listed')}</Text> : null}
          {i.needsReview && !i.edited ? (
            <View style={styles.warn}>
              <Text style={styles.text}>{t('offer.check')}</Text>
              <Text style={styles.muted}>{t('offer.line').replace('{line}', i.sourceLine)}</Text>
            </View>
          ) : null}
          {editing ? (
            <View style={styles.fields}>
              <Field label={t('offer.name')} value={i.name} onChange={(v) => edit(i.key, { name: v })} />
              <Field label={t('offer.dose')} value={i.dose ?? ''} onChange={(v) => edit(i.key, { dose: v })} />
              <Field label={t('offer.how')} value={i.instructions} onChange={(v) => edit(i.key, { instructions: v })} />
            </View>
          ) : null}
        </View>
      ))}
      {hint ? (
        <Text accessibilityLiveRegion="polite" style={styles.text}>
          {t('offer.none')}
        </Text>
      ) : null}
      <View style={styles.row}>
        <Btn primary label={t('offer.add')} onPress={add} />
        <Btn label={editing ? t('offer.editDone') : t('offer.edit')} onPress={() => setEditing((e) => !e)} />
        <Btn label={t('offer.notNow')} onPress={later} />
      </View>
    </View>
  );
}

function Field({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <View>
      <Text style={styles.label}>{label}</Text>
      <TextInput accessibilityLabel={label} style={styles.input} value={value} onChangeText={onChange} />
    </View>
  );
}

function Btn({ label, primary, onPress, hint }: { label: string; primary?: boolean; onPress: () => void; hint?: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityHint={hint} style={[styles.button, primary && styles.primary]} onPress={onPress}>
      <Text style={[styles.buttonText, primary && styles.primaryText]}>{label}</Text>
    </Pressable>
  );
}

const styles = themed(() => StyleSheet.create({
  card: { gap: theme.space.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: theme.space.sm },
  flex: { flex: 1 },
  text: { ...theme.type.body, color: theme.color.text },
  muted: { ...theme.type.body, color: theme.color.textMuted },
  name: { ...theme.type.body, color: theme.color.text, fontWeight: '800' },
  note: { ...theme.type.body, color: theme.color.textMuted, paddingLeft: 52 },
  label: { ...theme.type.body, color: theme.color.textMuted },
  heading: { ...theme.type.label, color: theme.color.textMuted },
  item: { gap: 4, paddingVertical: theme.space.sm, borderTopWidth: theme.stroke, borderTopColor: theme.color.border },
  check: { flexDirection: 'row', alignItems: 'center', gap: theme.space.sm, minHeight: theme.touch },
  box: {
    width: 40,
    height: 40,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: theme.color.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { backgroundColor: theme.color.primary, borderColor: theme.color.primary },
  warn: { borderLeftWidth: 4, borderLeftColor: theme.color.danger, paddingLeft: theme.space.sm, marginLeft: 52 },
  fields: { gap: theme.space.sm, paddingLeft: 52 },
  input: {
    minHeight: theme.touch,
    borderWidth: theme.stroke,
    borderColor: theme.color.border,
    borderRadius: 12,
    paddingHorizontal: theme.space.md,
    fontSize: theme.font.body,
    color: theme.color.text,
  },
  button: {
    minHeight: theme.touch,
    paddingHorizontal: 20,
    borderRadius: 28,
    borderWidth: 2,
    borderColor: theme.color.text,
    backgroundColor: theme.color.surface,
    justifyContent: 'center',
  },
  primary: { backgroundColor: theme.color.primary, borderColor: theme.color.primary },
  buttonText: { fontSize: 18, color: theme.color.text, fontWeight: '800' },
  primaryText: { color: theme.color.onPrimary },
}));
