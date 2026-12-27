import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useRef } from 'react';
import { readKept, useKept, writeKept } from './useKept';
import { Pressable, StyleSheet, View } from 'react-native';
import { Icon } from './ui/Icon';
import { Text } from './ui/Text';
import { askFor, formFor, minuteChoices, reasonChoices, type Choice } from '../features/actions/parse';
import { actionById, confirmText, secondConfirm, type ActionId, type ParamName, type Params } from '../features/actions/registry';
import { DELAY_SECONDS, logAction, runAction, setLogStatus, UNDO_SECONDS, type ActionUi, type Done } from '../features/actions/run';
import type { MilaData } from '../features/nurse/answer';
import { useI18n } from '../i18n/I18nProvider';
import { theme, themed } from '../theme';

export interface ActionRequest {
  id: ActionId;
  params: Params;
  missing: ParamName[];
  choices?: Choice[];
}

type State =
  | { s: 'ask' }
  | { s: 'sure' }
  | { s: 'waiting'; left: number }
  | { s: 'done'; summary: string; left: number; undo?: () => Promise<void> }
  | { s: 'undone' }
  | { s: 'cancelled' }
  | { s: 'failed'; why: string };

/**
 * One change Mila is about to make: what exactly, "Da, uradi" / "Izmeni" / "Otkaži"; a second
 * question for deleting or for what leaves the app; then "Poništi" for a minute. Something that
 * cannot be taken back (deleting a document) waits 30 seconds with "Poništi" before it happens.
 */
export function ActionCard({
  request,
  data,
  ui,
  onAnswered,
  active = true,
  keepKey,
}: {
  /** Remembers the card's answer when the screens are drawn again. */
  keepKey?: string;
  /** False once a newer request came: an unanswered card then counts as cancelled. */
  active?: boolean;
  request: ActionRequest;
  data: MilaData;
  ui: ActionUi;
  /** The card no longer waits for the user to type a missing field. */
  onAnswered?: () => void;
}) {
  const db = useSQLiteContext();
  const { t, lang } = useI18n();
  const [req, setReq] = useKept(keepKey && `card.req.${keepKey}`, request);
  const [state, setState] = useKept<State>(keepKey && `card.state.${keepKey}`, { s: 'ask' });
  const logId = useRef<number | null>(keepKey ? readKept<number | null>(`card.log.${keepKey}`, null) : null);
  const spec = actionById(req.id);

  // Opening a screen is not a change: it happens at once.
  const opened = useRef(false);
  useEffect(() => {
    if (spec.opensScreen && !req.missing.length && !opened.current && state.s === 'ask') {
      opened.current = true;
      runAction(db, req.id, req.params, ui, data).catch((e) => console.warn('Opening failed', e));
      setState({ s: 'done', summary: confirmText(req.id, req.params, lang), left: 0 });
      onAnswered?.();
    }
  }, [db, req, spec.opensScreen, ui, data, lang, onAnswered, state.s, setState]);

  // One timer each, not a ticking counter: a number changing every second would be read out by
  // TalkBack again and again. The wait before a delayed action, then how long "Poništi" stays.
  useEffect(() => {
    if (state.s === 'waiting') {
      const timer = setTimeout(() => execute(), DELAY_SECONDS * 1000);
      return () => clearTimeout(timer);
    }
    if (state.s === 'done' && state.left > 0) {
      const timer = setTimeout(() => setState({ ...state, left: 0 }), state.left * 1000);
      return () => clearTimeout(timer);
    }
    // execute only reads the current request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.s]);

  async function execute() {
    try {
      const done: Done = await runAction(db, req.id, req.params, ui, data);
      logId.current = await logAction(db, req.id, req.params, done.summary, 'done');
      if (keepKey) writeKept(`card.log.${keepKey}`, logId.current);
      setState({ s: 'done', summary: done.summary, left: done.undo ? UNDO_SECONDS : 0, undo: done.undo });
    } catch (e) {
      const why = e instanceof Error ? e.message : String(e);
      await logAction(db, req.id, req.params, why, 'failed').catch(() => {});
      setState({ s: 'failed', why });
    }
  }

  function yes() {
    onAnswered?.();
    if (secondConfirm(req.id, lang) && state.s === 'ask') setState({ s: 'sure' });
    else if (spec.delayed) setState({ s: 'waiting', left: DELAY_SECONDS });
    else execute();
  }

  function pick(c: Choice) {
    // "Lekar je ukinuo lek" is not removal: the medicine goes to earlier therapy.
    const id: ActionId = req.id === 'med.remove' && c.params.kind === 'stop' ? 'med.stop' : req.id;
    const params = { ...c.params };
    if (id === 'med.stop') delete params.kind;
    const missing = req.missing.filter((m) => params[m] === undefined);
    setReq({ id, params, missing, choices: undefined });
  }

  const form = formFor(req.id, req.params);
  const missing = req.missing[0];
  const choices: Choice[] | undefined =
    req.choices ?? (missing === 'reason' ? reasonChoices(req.params, lang) : missing === 'minutes' ? minuteChoices(req.params) : undefined);

  if (!active && (state.s === 'ask' || state.s === 'sure')) {
    return (
      <View style={styles.card}>
        <Text style={styles.muted}>{t('act.cancelled')}</Text>
      </View>
    );
  }
  if (state.s === 'ask') {
    if (missing) {
      return (
        <View style={styles.card}>
          <Text style={styles.text}>
            {choices && missing === 'doses' ? askFor(req.id, 'medId', lang) : (askFor(req.id, missing, lang) ?? t('act.useForm'))}
          </Text>
          {choices ? (
            <View style={styles.row} accessibilityRole="radiogroup">
              {choices.map((c, i) => (
                <Btn key={`${i}-${c.label}`} label={c.label} onPress={() => pick(c)} />
              ))}
            </View>
          ) : null}
          <View style={styles.row}>
            {form ? (
              <Btn
                label={t('act.openForm')}
                onPress={() => {
                  onAnswered?.();
                  setState({ s: 'cancelled' });
                  ui.navigate(form);
                }}
              />
            ) : null}
            <Btn
              label={t('act.cancel')}
              onPress={() => {
                onAnswered?.();
                setState({ s: 'cancelled' });
              }}
            />
          </View>
        </View>
      );
    }
    if (spec.opensScreen) return null;
    return (
      <View style={styles.card}>
        <Text style={styles.text}>{confirmText(req.id, req.params, lang)}</Text>
        <View style={styles.row}>
          <Btn primary label={t('act.yes')} onPress={yes} />
          {form ? (
            <Btn
              label={t('act.edit')}
              hint={t('act.editHint')}
              onPress={() => {
                onAnswered?.();
                setState({ s: 'cancelled' });
                ui.navigate(form);
              }}
            />
          ) : null}
          <Btn
            label={t('act.cancel')}
            onPress={() => {
              onAnswered?.();
              setState({ s: 'cancelled' });
            }}
          />
        </View>
      </View>
    );
  }
  if (state.s === 'sure') {
    return (
      <View style={[styles.card, styles.warn]}>
        <View style={styles.row}>
          <Icon name="alert" color={theme.color.danger} />
          <Text style={[styles.text, styles.flex]}>{secondConfirm(req.id, lang)}</Text>
        </View>
        <View style={styles.row}>
          <Btn primary label={t('act.sure')} onPress={() => (spec.delayed ? setState({ s: 'waiting', left: DELAY_SECONDS }) : execute())} />
          <Btn label={t('act.no')} onPress={() => setState({ s: 'cancelled' })} />
        </View>
      </View>
    );
  }
  if (state.s === 'waiting') {
    return (
      <View style={styles.card}>
        <Text style={styles.text} accessibilityLiveRegion="polite">
          {t('act.waiting').replace('{n}', String(DELAY_SECONDS))}
        </Text>
        <Btn
          primary
          label={t('act.undo')}
          onPress={async () => {
            await logAction(db, req.id, req.params, confirmText(req.id, req.params, lang), 'cancelled').catch(() => {});
            setState({ s: 'cancelled' });
          }}
        />
      </View>
    );
  }
  if (state.s === 'done') {
    return (
      <View style={styles.card}>
        <View style={styles.row}>
          <Icon name="check" color={theme.color.success} />
          <Text style={[styles.text, styles.flex]} accessibilityLiveRegion="polite">
            {state.summary}
          </Text>
        </View>
        {state.undo && state.left > 0 ? (
          <Btn
            label={t('act.undo')}
            hint={t('act.undoHint').replace('{n}', String(UNDO_SECONDS))}
            onPress={async () => {
              try {
                await state.undo!();
                if (logId.current) await setLogStatus(db, logId.current, 'undone');
                setState({ s: 'undone' });
              } catch (e) {
                setState({ s: 'failed', why: e instanceof Error ? e.message : String(e) });
              }
            }}
          />
        ) : null}
      </View>
    );
  }
  return (
    <View style={styles.card}>
      <Text style={styles.muted}>
        {state.s === 'undone' ? t('act.undone') : state.s === 'cancelled' ? t('act.cancelled') : t('act.failed').replace('{why}', state.why)}
      </Text>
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
  warn: { borderLeftWidth: 4, borderLeftColor: theme.color.danger, paddingLeft: theme.space.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: theme.space.sm },
  flex: { flex: 1 },
  text: { ...theme.type.body, color: theme.color.text },
  muted: { ...theme.type.body, color: theme.color.textMuted },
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
