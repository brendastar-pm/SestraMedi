import { router, useLocalSearchParams, type Href } from 'expo-router';
import { calendarChanged } from '../features/calendar/sync';
import { useEffect, useRef, useState } from 'react';
import { readKept, useKept, writeKept } from '../components/useKept';
import { AccessibilityInfo, ActivityIndicator, FlatList, Keyboard, Pressable, StyleSheet, View } from 'react-native';
import { KeyboardSafe } from '../components/KeyboardSafe';
import { ActionCard, type ActionRequest } from '../components/ActionCard';
import { TherapyOfferCard } from '../components/TherapyOfferCard';
import type { TherapyOffer } from '../features/therapy/offer';
import { parseCommand } from '../features/actions/parse';
import { actionById, type ActionId } from '../features/actions/registry';
import type { ActionUi } from '../features/actions/run';
import type { MilaData } from '../features/nurse/answer';
import { DoseReminderCard } from '../components/DoseReminderCard';
import type { DoseData } from '../features/therapy/notify';
import { loadMilaData } from '../features/nurse/data';
import { gpReminderText, pendingPrescriptions } from '../components/GpReminder';
import { listTherapy, syncPrescribing } from '../features/therapy/store';
import { KindPicker } from '../components/KindPicker';
import { useDictation } from '../components/useDictation';
import { Icon } from '../components/ui/Icon';
import { Text, TextInput } from '../components/ui/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AttachSheet } from '../components/AttachSheet';
import { chatSummary } from '../features/documents/parse';
import { isLongMessage, LONG_LINES } from '../features/nurse/long';
import { loadHistory, saveHistory } from '../features/nurse/historyStore';
import type { DocKind } from '../features/documents/parse';
import { isReadable, setDocumentDate, setDocumentKind, type StoredDocument } from '../features/documents/store';
import { DateField } from '../components/ui/DateField';
import { Button } from '../components/ui/Button';
import { progressLabel, useDocumentUpload, type UploadSource } from '../features/documents/useDocumentUpload';
import { useSQLiteContext } from 'expo-sqlite';
import {
  findAuthorSpecialty,
  findNextVisit,
  specialtyByKey,
  type AppointmentDraft,
} from '../features/appointments/parse';
import { addAppointment, listAppointments } from '../features/appointments/store';
import { getSetting, setSetting } from '../data/db';
import { gpVisitAhead, joinIds, parseIds, postInChat } from '../features/therapy/gpNotice';
import { linkPages, PAGE_ROUTE } from '../features/nurse/links';
import { respond } from '../features/nurse/respond';
import { classify } from '../features/nurse/safety';
import { useI18n } from '../i18n/I18nProvider';
import { theme, themed } from '../theme';
import { useDisplay } from '../features/display/DisplayProvider';
import { speak, stopSpeaking, useScreenReader, useSpeaking } from '../features/speech/speak';
import { VaultImage } from '../components/VaultImage';

interface Message {
  id: string;
  author: 'nurse' | 'user';
  body: string;
  /** A document the user attached: tapping the bubble opens it. */
  doc?: { id: number; preview: string | null };
  /** An appointment read from the user's message or a report, saved only after "Upiši". */
  appointment?: {
    draft: AppointmentDraft;
    state: 'ask' | 'saved' | 'declined';
    /** The appointment written down, to open it. */
    savedId?: number;
    /** Read from this document: its words, and whether the date is only counted ("za 3 meseca"). */
    sourceId?: number;
    quote?: string;
    approx?: boolean;
  };
  /** After an upload: what the document is, which the user can change ("Uput"). */
  kindOf?: { docId: number; kind: DocKind; date?: string; askDate?: boolean };
  /** Places in the app this message is about: where the label appears in the text, it becomes a link. */
  links?: { label: string; href: Href }[];
  /** A medicine reminder opened from its notification. */
  dose?: DoseData;
  /** A change Mila will make after the user says yes. */
  action?: { request: ActionRequest; data: MilaData; text: string };
  /** Nothing fitted: the closest actions, to pick from. */
  suggest?: ActionId[];
  /** Medicines read from a document, waiting for the user's yes. */
  offer?: TherapyOffer;
}


/** Main screen: a chat with the nurse. Reminders will arrive here as cards (phase 2). */
/** Today as yyyy-mm-dd, on the phone's clock. */
function isoToday(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export default function ChatScreen() {
  const db = useSQLiteContext();
  const { t, lang, setLang } = useI18n();
  const display = useDisplay();
  const [opened, setOpened] = useKept<Record<string, boolean>>('chat.opened', {});
  const ui: ActionUi = {
    navigate: (to) => router.push(to as unknown as Href),
    openAttach: () => setSheetOpen(true),
    setLang,
    lang,
    display: {
      textStep: display.textStep,
      look: display.look,
      readAloud: display.readAloud,
      setTextStep: display.setTextStep,
      setLook: display.setLook,
      setReadAloud: display.setReadAloud,
    },
  };
  // A card waiting for a field the user is typing now ("Koje je pitanje?").
  const [awaiting, setAwaiting] = useKept<{ messageId: string; text: string; needsText: boolean } | null>('chat.awaiting', null);
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState('');
  const listRef = useRef<FlatList<Message>>(null);
  // Drawn again (a new look or text size): open at the latest message, once the list has its rows.
  useEffect(() => {
    const timers = [150, 500, 1000].map((ms) => setTimeout(() => listRef.current?.scrollToEnd({ animated: false }), ms));
    return () => timers.forEach(clearTimeout);
  }, []);

  // While typing, the latest messages stay in view right above the composer.
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => {
      setKeyboardOpen(true);
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 80);
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  const [sheetOpen, setSheetOpen] = useState(false);
  const { upload, busy, progress } = useDocumentUpload();
  // The greeting only in a new chat; the conversation is kept in the encrypted database between starts.
  const [messages, setMessages] = useKept<Message[]>('chat.messages', [{ id: 'greeting', author: 'nurse', body: t('nurseGreeting') }]);
  const [historyLoaded, setHistoryLoaded] = useKept('chat.historyLoaded', false);
  useEffect(() => {
    if (historyLoaded) return;
    loadHistory<Message>(db)
      .then((saved) => {
        if (saved.length) {
          // Whatever came in while loading (a reminder, a shared file) goes after the history.
          setMessages((now) => [...saved, ...now.filter((m) => m.id !== 'greeting' && !saved.some((s) => s.id === m.id))]);
          writeKept('chat.announced', saved[saved.length - 1].id);
        }
      })
      .catch((e) => console.warn('Chat history not loaded', e))
      .finally(() => setHistoryLoaded(true));
  }, [db, historyLoaded, setHistoryLoaded, setMessages]);
  useEffect(() => {
    if (!historyLoaded) return;
    const timer = setTimeout(() => saveHistory(db, messages).catch((e) => console.warn('Chat history not saved', e)), 800);
    return () => clearTimeout(timer);
  }, [db, messages, historyLoaded]);
  const screenReader = useScreenReader();
  const speaking = useSpeaking();
  // Mila's answer is read out by TalkBack without moving focus away from the message box (WCAG 4.1.3).
  useEffect(() => {
    const last = messages[messages.length - 1];
    if (!last || last.id === readKept('chat.announced', 'greeting') || last.author !== 'nurse') return;
    writeKept('chat.announced', last.id);
    const text = last.body || (last.offer ? t('offer.waiting') : last.action ? t('act.checkCard') : '');
    if (!text) return;
    // "Čitaj Miline odgovore naglas" reads it with the phone's voice; with TalkBack on, TalkBack does.
    if (display.readAloud && !screenReader && last.id !== 'greeting') speak(last.id, text, lang, display.readRate);
    else AccessibilityInfo.announceForAccessibility(text);
  }, [messages, t, display.readAloud, display.readRate, screenReader, lang]);

  // Opened from a medicine reminder: the reminder comes into the chat, once per reminder.
  const params = useLocalSearchParams<{ reminder?: string }>();
  const [shownReminder, setShownReminder] = useKept<string | undefined>('chat.reminder', undefined);
  if (params.reminder && params.reminder !== shownReminder) {
    setShownReminder(params.reminder);
    const [date, time, ids] = params.reminder.split('|');
    const dose: DoseData = { kind: 'therapy', date, time, itemIds: (ids ?? '').split(',').filter(Boolean).map(Number) };
    const id = `r${params.reminder}`;
    setMessages((m) => (m.some((x) => x.id === id) ? m : [...m, { id, author: 'nurse', body: '', dose }]));
  }

  // A specialist's medicine still waiting for the GP: Mila reminds once, when the chat opens.
  useEffect(() => {
    // Said once for each medicine waiting for the GP: not again after a restart (see gpNotice).
    syncPrescribing(db)
      .then(() => Promise.all([listTherapy(db), listAppointments(db), getSetting(db, 'gpNotice.told')]))
      .then(async ([items, appts, saved]) => {
        const ids = pendingPrescriptions(items).map((i) => i.id);
        const told = parseIds(saved);
        if (!postInChat(ids, told, gpVisitAhead(appts, isoToday()))) return;
        await setSetting(db, 'gpNotice.told', joinIds([...told, ...ids]));
        const body = `${gpReminderText(items, lang)} ${t('therapy.chatBook')}`;
        setMessages((m) => (m.some((x) => x.id === 'gp') ? m : [...m, { id: 'gp', author: 'nurse', body }]));
      })
      .catch((e) => console.warn('GP reminder failed', e));
    // Once per opening of the chat.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db]);
  const dictation = useDictation((text) => setDraft((d) => (d.trim() ? `${d.trim()} ${text}` : text)));

  const lastActionId = [...messages].reverse().find((m) => m.action)?.id;

  async function send() {
    const text = draft.trim();
    if (!text) return;
    setDraft('');
    const now = Date.now();
    setMessages((m) => [...m, { id: `u${now}`, author: 'user', body: text }]);
    // An emergency or a medical question is always answered first by the scope guard.
    const allowed = classify(text) === 'allowed';
    const data = await loadMilaData(db, lang);
    if (allowed) {
      // An answer to the card's question: read again together with what was asked first.
      const wait = awaiting;
      const joined = wait ? (wait.needsText ? `${wait.text}: ${text}` : `${wait.text} ${text}`) : null;
      let parsed = parseCommand(joined ?? text, data, lang, new Date());
      let source = joined ?? text;
      if (joined && parsed.kind !== 'action') {
        parsed = parseCommand(text, data, lang, new Date());
        source = text;
      }
      setAwaiting(null);
      if (parsed.kind === 'action') {
        const request: ActionRequest = { id: parsed.id, params: parsed.params, missing: parsed.missing, choices: parsed.choices };
        const id = `a${now}`;
        setMessages((m) => [
          ...m.map((x) => (wait && x.id === wait.messageId ? { ...x, action: undefined, body: t('act.cancelled') } : x)),
          { id, author: 'nurse', body: '', action: { request, data, text: source } },
        ]);
        if (parsed.missing.length && !parsed.choices)
          setAwaiting({ messageId: id, text: source, needsText: parsed.missing.includes('text') });
        return;
      }
      if (parsed.kind === 'suggest') {
        setMessages((m) => [...m, { id: `n${now}`, author: 'nurse', body: t('act.suggest'), suggest: parsed.ids }]);
        return;
      }
    }
    // TODO(phase 2): contacts come from the patient's profile.
    const reply = respond(text, { lang, contacts: [], data });
    setMessages((m) => [
      ...m,
      { id: `n${now}`, author: 'nurse', body: reply.body, links: reply.links.map((l) => ({ label: l.label, href: l.href as Href })) },
    ]);
  }

  function setApptState(id: string, state: 'saved' | 'declined', savedId?: number) {
    setMessages((m) =>
      m.map((x) => (x.id === id && x.appointment ? { ...x, appointment: { ...x.appointment, state, savedId } } : x)),
    );
  }

  /**
   * The message text with links inside the sentence: the places it is about (a document's name)
   * and, in Mila's words, the pages it names ("lekovima", "terminima", "nalazima").
   */
  function renderBody(item: Message) {
    type Piece = { text: string; href?: Href };
    let pieces: Piece[] = [{ text: item.body }];
    for (const l of item.links ?? []) {
      pieces = pieces.flatMap((p) => {
        const at = p.href ? -1 : p.text.indexOf(l.label);
        if (at < 0) return [p];
        return [
          { text: p.text.slice(0, at) },
          { text: l.label, href: l.href },
          { text: p.text.slice(at + l.label.length) },
        ].filter((x) => x.text);
      });
    }
    if (item.author === 'nurse') {
      pieces = pieces.flatMap((p) =>
        p.href
          ? [p]
          : linkPages(p.text).map((s) => (s.page ? { text: s.text, href: PAGE_ROUTE[s.page] as Href } : { text: s.text })),
      );
    }
    const linked = pieces.some((p) => p.href);
    // A very long reply shows its first lines; the rest only when asked, so the chat stays usable.
    const long = isLongMessage(item.body);
    const folded = long && !opened[item.id];
    const text = (
      <Text style={[styles.bubbleText, linked ? styles.linkedText : null]} numberOfLines={folded ? LONG_LINES : undefined}>
        {pieces.map((p, i) =>
          p.href ? (
            <Text
              key={i}
              accessibilityRole="link"
              suppressHighlighting={false}
              style={[styles.linkText, styles.underline]}
              onPress={() => router.push(p.href as Href)}
            >
              {p.text}
            </Text>
          ) : (
            p.text
          ),
        )}
      </Text>
    );
    const toggle = long ? (
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: !folded }}
        onPress={() => setOpened((o) => ({ ...o, [item.id]: folded }))}
        style={({ pressed }) => [styles.readButton, pressed && styles.readPressed]}
      >
        <Text style={styles.readText}>{folded ? t('chat.more') : t('chat.less')}</Text>
      </Pressable>
    ) : null;
    if (item.author !== 'nurse' || !item.body)
      return toggle ? (
        <>
          {text}
          {toggle}
        </>
      ) : (
        text
      );
    const reading = speaking === item.id;
    return (
      <>
        {text}
        {toggle}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={reading ? t('chat.readStop') : t('chat.read')}
          onPress={() => (reading ? stopSpeaking() : speak(item.id, item.body, lang, display.readRate))}
          style={({ pressed }) => [styles.readButton, pressed && styles.readPressed]}
        >
          <Icon name={reading ? 'stop' : 'speaker'} size={22} color={theme.color.primary} />
          <Text style={styles.readText}>{reading ? t('chat.readStop') : t('chat.read')}</Text>
        </Pressable>
      </>
    );
  }

  function setDocDate(id: string, docId: number, date: string) {
    setDocumentDate(db, docId, date || null);
    setMessages((m) => m.map((x) => (x.id === id && x.kindOf ? { ...x, kindOf: { ...x.kindOf, date } } : x)));
  }

  function setKind(id: string, docId: number, kind: DocKind) {
    setDocumentKind(db, docId, kind);
    setMessages((m) => m.map((x) => (x.id === id && x.kindOf ? { ...x, kindOf: { ...x.kindOf, kind } } : x)));
  }

  function describe(a: AppointmentDraft, approx?: boolean): string {
    const s = specialtyByKey(a.specialty);
    return [
      `${a.date}.${a.time ? ` ${t('appt.at')} ${a.time}` : ''}${approx ? ` (${t('visit.approx').toLowerCase()})` : ''}`,
      [a.doctor, s ? (lang === 'sr' ? s.sr : s.en) : null].filter(Boolean).join(', '),
      a.institution ?? '',
    ]
      .filter(Boolean)
      .join('\n');
  }

  async function attach(source: UploadSource) {
    await upload(source, showDocument);
  }

  function showDocument(doc: StoredDocument, offer: TherapyOffer | null) {
    const now = `${Date.now()}-${doc.id}`;
    // A few short lines and "Otvori dokument": never the whole text, however long the report.
    const textFound = doc.text.trim().length > 0;
    const summary = chatSummary(doc.parsed, { lang, textFound, unsupported: !isReadable(doc.mimeType, doc.name) });
    setMessages((m) => [
      ...m,
      { id: `d${now}`, author: 'user', body: doc.name, doc: { id: doc.id, preview: doc.previewPath } },
      {
        id: `s${now}`,
        author: 'nurse',
        body: summary,
        kindOf: { docId: doc.id, kind: doc.parsed.kind, date: doc.parsed.date, askDate: textFound && !doc.parsed.date },
      },
    ]);
    // What was read goes nowhere before the user checks it.
    if (offer) setMessages((m) => [...m, { id: `o${now}`, author: 'nurse', body: '', offer }]);
    // A report often ends with the next visit ("Kontrola za 3 meseca"): offer it, never save it unasked.
    const visit = doc.parsed.kind !== 'referral' ? findNextVisit(doc.text, doc.parsed.date, new Date()) : undefined;
    if (visit) {
      const specialty = findAuthorSpecialty(doc.text)?.key;
      const draft: AppointmentDraft = {
        date: visit.date,
        ...(visit.time ? { time: visit.time } : {}),
        ...(specialty ? { specialty } : {}),
        ...(doc.parsed.doctor ? { doctor: doc.parsed.doctor } : {}),
        ...(doc.parsed.institution ? { institution: doc.parsed.institution } : {}),
      };
      setMessages((m) => [
        ...m,
        {
          id: `v${now}`,
          author: 'nurse',
          body: t('visit.chatAsk'),
          appointment: { draft, state: 'ask', sourceId: doc.id, quote: visit.quote, approx: visit.approx },
        },
      ]);
    }
  }

  return (
    <KeyboardSafe>
      <FlatList
        ref={listRef}
        onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
        style={styles.flex}
        contentContainerStyle={styles.list}
        data={messages}
        keyExtractor={(m) => m.id}
        renderItem={({ item }) => {
          const bubbleStyle = [styles.bubble, item.author === 'user' ? styles.user : styles.nurse];
          if (item.doc) {
            const { id, preview } = item.doc;
            return (
              <Pressable
                accessibilityRole="button"
                style={bubbleStyle}
                onPress={() => router.push({ pathname: '/document/[id]', params: { id: String(id) } })}
              >
                <View style={styles.docRow}>
                  {preview ? <VaultImage uri={preview} style={styles.thumb} resizeMode="cover" /> : <Icon name="doc" />}
                  <Text style={[styles.bubbleText, styles.docName]} numberOfLines={2}>
                    {item.body}
                  </Text>
                </View>
              </Pressable>
            );
          }
          if (item.appointment) {
            const { draft: a, state, sourceId, quote, approx } = item.appointment;
            return (
              <View style={[bubbleStyle, styles.card]}>
                {renderBody(item)}
                {quote ? <Text style={[styles.bubbleText, styles.quote]}>„{quote}“</Text> : null}
                <Text style={[styles.bubbleText, styles.bold]}>{describe(a, approx)}</Text>
                {approx ? <Text style={styles.meta}>{t('visit.approxHint')}</Text> : null}
                {state === 'ask' ? (
                  <View style={styles.cardRow}>
                    <Pressable
                      accessibilityRole="button"
                      style={[styles.cardButton, styles.primary]}
                      onPress={async () => {
                        const saved = await addAppointment(
                          db,
                          { ...a, approx: !!approx, quote: quote ?? null },
                          sourceId ? 'document' : 'chat',
                          sourceId ?? null,
                        );
                        setApptState(item.id, 'saved', saved);
                        calendarChanged(db, lang);
                      }}
                    >
                      <Text style={[styles.cardButtonText, { color: theme.color.onPrimary }]}>{t('appt.chatYes')}</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      style={styles.cardButton}
                      onPress={() => {
                        setApptState(item.id, 'declined');
                        router.push({
                          pathname: '/appointments/edit',
                          params: {
                            source: sourceId ? 'document' : 'chat',
                            ...a,
                            ...(sourceId ? { sourceId: String(sourceId) } : {}),
                            ...(quote ? { quote } : {}),
                            ...(approx ? { approx: '1' } : {}),
                          } as Record<string, string>,
                        });
                      }}
                    >
                      <Text style={styles.cardButtonText}>{t('appt.chatEdit')}</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      style={styles.cardButton}
                      onPress={() => setApptState(item.id, 'declined')}
                    >
                      <Text style={styles.cardButtonText}>{t('appt.chatNo')}</Text>
                    </Pressable>
                  </View>
                ) : state === 'saved' ? (
                  <Pressable
                    accessibilityRole="link"
                    style={styles.cardLink}
                    onPress={() =>
                      item.appointment?.savedId
                        ? router.push({
                            pathname: '/appointments/[id]',
                            params: { id: String(item.appointment.savedId) },
                          })
                        : router.push('/appointments')
                    }
                  >
                    <View style={styles.row}>
                      <Icon name="check" color={theme.color.success} />
                      <Text style={[styles.bubbleText, styles.linkText]}>{t('appt.chatSaved')}</Text>
                      <Icon name="chevron" size={20} color={theme.color.primary} />
                    </View>
                  </Pressable>
                ) : null}
              </View>
            );
          }
          if (item.offer) {
            return (
              <View style={[bubbleStyle, styles.card, styles.wide]}>
                <TherapyOfferCard offer={item.offer} />
              </View>
            );
          }
          if (item.action) {
            const { request, data } = item.action;
            return (
              <View style={[bubbleStyle, styles.card, styles.wide]}>
                <ActionCard
                  keepKey={item.id}
                  active={item.id === lastActionId}
                  request={request}
                  data={data}
                  ui={ui}
                  onAnswered={() => setAwaiting((w) => (w?.messageId === item.id ? null : w))}
                />
              </View>
            );
          }
          if (item.suggest) {
            return (
              <View style={[bubbleStyle, styles.card]}>
                {renderBody(item)}
                <View style={styles.cardRow}>
                  {item.suggest.map((id) => {
                    const a = actionById(id);
                    // The first example, without the quotes, goes into the composer to edit and send.
                    const example = a.example[lang].match(/[„“"]([^“”"]+)[“”"]/)?.[1] ?? '';
                    return (
                      <Pressable
                        key={id}
                        accessibilityRole="button"
                        accessibilityHint={t('act.suggestHint')}
                        style={styles.cardButton}
                        onPress={() => setDraft(example)}
                      >
                        <Text style={styles.cardButtonText}>{a.title[lang]}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            );
          }
          if (item.dose) {
            return (
              <View style={[bubbleStyle, styles.card]}>
                <DoseReminderCard dose={item.dose} />
              </View>
            );
          }
          if (item.kindOf) {
            const { docId, kind } = item.kindOf;
            return (
              <View style={[bubbleStyle, styles.card]}>
                {renderBody(item)}
                <Button
                  label={t('chat.openDoc')}
                  icon="doc"
                  variant="secondary"
                  compact
                  onPress={() => router.push({ pathname: '/document/[id]', params: { id: String(docId) } })}
                />
                {item.kindOf.askDate ? (
                  <DateField
                    label={t('doc.dateAsk')}
                    hint={t('doc.dateHint')}
                    value={item.kindOf.date ?? ''}
                    onChange={(d) => setDocDate(item.id, docId, d)}
                  />
                ) : null}
                <Text style={styles.meta}>{t('chat.kindAsk')}</Text>
                <KindPicker kind={kind} onPick={(k) => setKind(item.id, docId, k)} />
                {kind === 'referral' ? (
                  <Pressable
                    accessibilityRole="link"
                    style={styles.cardLink}
                    onPress={() => router.push({ pathname: '/referral/edit', params: { docId: String(docId) } })}
                  >
                    <View style={styles.row}>
                      <Text style={[styles.bubbleText, styles.linkText]}>{t('doc.referralCheck')}</Text>
                      <Icon name="chevron" size={20} color={theme.color.primary} />
                    </View>
                  </Pressable>
                ) : null}
              </View>
            );
          }
          return <View style={bubbleStyle}>{renderBody(item)}</View>;
        }}
        ListFooterComponent={
          busy ? (
            <View style={[styles.bubble, styles.nurse, styles.row]}>
              <ActivityIndicator color={theme.color.primary} />
              <Text style={styles.bubbleText}>{progressLabel(progress, t)}</Text>
            </View>
          ) : undefined
        }
      />
      <AttachSheet visible={sheetOpen} onClose={() => setSheetOpen(false)} onPick={attach} />
      {dictation.state !== 'idle' ? (
        <View style={styles.dictation} accessibilityLiveRegion="polite">
          {dictation.state === 'recording' ? (
            <Icon name="record" size={20} color={theme.color.danger} />
          ) : (
            <ActivityIndicator color={theme.color.primary} />
          )}
          <Text style={styles.dictationText}>
            {dictation.state === 'recording'
              ? `${mmss(dictation.elapsed)} · ${t('mic.recording')}`
              : dictation.state === 'download'
                ? `${t('mic.downloading')} ${Math.round(dictation.progress * 100)}%`
                : t('mic.working')}
          </Text>
        </View>
      ) : null}
      <View style={[styles.composer, { paddingBottom: (keyboardOpen ? 0 : insets.bottom) + theme.space.sm }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('attach')}
          disabled={busy}
          onPress={() => setSheetOpen(true)}
          style={styles.camera}
        >
          <Icon name="camera" />
        </Pressable>
        <TextInput
          style={styles.input}
          value={draft}
          onChangeText={setDraft}
          placeholder={t('chatPlaceholder')}
          placeholderTextColor={theme.color.textMuted}
          onSubmitEditing={send}
          returnKeyType="send"
        />
        {/* Speak instead of typing: the words come into the field (made on the phone), to check and send. */}
        {draft && dictation.state === 'idle' ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t('send')} onPress={send} style={styles.mic}>
            <Icon name="send" size={26} color={theme.color.onPrimary} />
          </Pressable>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={dictation.state === 'recording' ? t('mic.stop') : t('voice')}
            accessibilityState={{ busy: dictation.state === 'download' || dictation.state === 'transcribe' }}
            disabled={dictation.state === 'download' || dictation.state === 'transcribe'}
            onPress={() => {
              stopSpeaking();
              dictation.toggle();
            }}
            style={[styles.mic, dictation.state === 'recording' && styles.micOn]}
          >
            <Icon name={dictation.state === 'recording' ? 'stop' : 'mic'} size={26} color={theme.color.onPrimary} />
          </Pressable>
        )}
      </View>
    </KeyboardSafe>
  );
}

function mmss(seconds: number): string {
  const s = Math.floor(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

const styles = themed(() => StyleSheet.create({
  flex: { flex: 1 },
  quote: { fontStyle: 'italic' },
  underline: { textDecorationLine: 'underline' },
  // Links inside a sentence cannot be 48 dp tall: taller lines give each one more room to tap.
  linkedText: { lineHeight: 32 },
  meta: { fontSize: 15, lineHeight: 20, color: theme.color.textMuted },
  dictation: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.sm,
    paddingHorizontal: theme.space.md,
    paddingVertical: 10,
    backgroundColor: theme.color.surface,
    borderTopWidth: theme.stroke,
    borderTopColor: theme.color.border,
  },
  dictationText: { flex: 1, fontSize: 16, fontWeight: '700', color: theme.color.text },
  micOn: { backgroundColor: theme.color.danger },
  list: { padding: theme.space.md, gap: theme.space.gap },
  bubble: { maxWidth: '82%', paddingVertical: 12, paddingHorizontal: 16 },
  nurse: {
    alignSelf: 'flex-start',
    backgroundColor: theme.color.nurseBubble,
    borderWidth: theme.look === 'standard' ? 0 : theme.stroke,
    borderColor: theme.color.border,
    borderRadius: 20,
    borderBottomLeftRadius: 6,
  },
  user: {
    alignSelf: 'flex-end',
    backgroundColor: theme.color.userBubble,
    borderRadius: 20,
    borderBottomRightRadius: 6,
    borderWidth: theme.look === 'contrast' ? theme.stroke : 0,
    borderColor: theme.color.border,
  },
  readButton: {
    minHeight: theme.touchMin,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
    marginLeft: -8,
    paddingHorizontal: 8,
    borderRadius: theme.radii.chip,
  },
  readPressed: { backgroundColor: theme.color.tabActiveBg },
  readText: { ...theme.type.small, fontWeight: '800', color: theme.color.primary },
  row: { flexDirection: 'row', alignItems: 'center', gap: theme.space.sm },
  // A small picture of the page: the document itself opens on its own screen.
  thumb: { width: 72, height: 96, borderRadius: theme.radii.thumb },
  docRow: { flexDirection: 'row', alignItems: 'center', gap: theme.space.sm },
  docName: { flexShrink: 1 },
  bubbleText: { ...theme.type.body, color: theme.color.text },
  card: { gap: theme.space.gap, maxWidth: '92%' },
  wide: { width: '92%' },
  bold: { fontWeight: '800' },
  cardRow: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.space.sm },
  cardButton: {
    minHeight: 52,
    paddingHorizontal: 20,
    borderRadius: 26,
    borderWidth: 2,
    borderColor: theme.color.text,
    backgroundColor: theme.color.surface,
    justifyContent: 'center',
  },
  cardButtonText: { fontSize: 18, color: theme.color.text, fontWeight: '800' },
  cardLink: { minHeight: theme.touchMin, justifyContent: 'center' },
  linkText: { color: theme.color.primary, fontWeight: '800' },
  composer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.sm,
    paddingHorizontal: theme.space.gap,
    paddingTop: 10,
    backgroundColor: theme.color.surface,
    borderTopWidth: theme.stroke,
    borderTopColor: theme.color.border,
  },
  input: {
    flex: 1,
    minWidth: 0,
    // Grows with large phone text, so the words typed stay readable.
    minHeight: 48,
    paddingVertical: theme.space.xs,
    fontSize: 17,
    paddingHorizontal: theme.space.md,
    borderRadius: 24,
    borderWidth: theme.stroke,
    borderColor: theme.color.border,
    backgroundColor: theme.color.background,
    color: theme.color.text,
  },
  camera: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: theme.color.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mic: {
    width: theme.touch,
    height: theme.touch,
    borderRadius: theme.touch / 2,
    backgroundColor: theme.color.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary: { backgroundColor: theme.color.primary, borderColor: theme.color.primary },
}));
