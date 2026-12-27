import { useEffect, useState } from 'react';
import { AppState, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Button } from '../components/ui/Button';
import { Icon, type IconName } from '../components/ui/Icon';
import { ScreenTitle } from '../components/ui/ScreenTitle';
import { Text } from '../components/ui/Text';
import { readKept, writeKept } from '../components/useKept';
import { useDisplay, type LookChoice } from '../features/display/DisplayProvider';
import { openSpeechSettings, refreshVoices, speak, stopSpeaking, useScreenReader, useSpeaking, voiceState, type VoiceState } from '../features/speech/speak';
import type { ReadRate } from '../features/speech/text';
import { useI18n } from '../i18n/I18nProvider';
import type { StringKey } from '../i18n/strings';
import { theme, themed, TEXT_STEPS } from '../theme';

const LOOKS: { look: LookChoice; desc?: StringKey }[] = [
  { look: 'standard' },
  { look: 'contrast', desc: 'display.look.contrastDesc' },
  { look: 'dark', desc: 'display.look.darkDesc' },
  { look: 'system', desc: 'display.look.systemDesc' },
];

function Choice({ label, desc, selected, onPress, icon }: { label: string; desc?: string; selected: boolean; onPress: () => void; icon?: IconName }) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={desc ? `${label}. ${desc}` : label}
      onPress={onPress}
      style={[styles.choice, selected && styles.selected]}
    >
      <View style={[styles.dot, selected && styles.dotOn]}>{selected ? <View style={styles.dotInner} /> : null}</View>
      {icon ? <Icon name={icon} color={theme.color.primary} /> : null}
      <View style={styles.flex}>
        <Text style={[styles.label, selected && styles.bold]}>{label}</Text>
        {desc ? <Text style={styles.desc}>{desc}</Text> : null}
      </View>
    </Pressable>
  );
}

/** Izgled i čitanje: text size, look, and Mila reading aloud. Every change shows at once. */
export default function DisplayScreen() {
  const { t, lang } = useI18n();
  const d = useDisplay();
  const screenReader = useScreenReader();
  const speaking = useSpeaking();
  const [voice, setVoice] = useState<VoiceState | null>(null);

  useEffect(() => {
    let live = true;
    const check = () => voiceState(lang).then((v) => live && setVoice(v));
    check();
    // Back from the phone's speech settings: look for the new voice.
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') {
        refreshVoices();
        check();
      }
    });
    return () => {
      live = false;
      sub.remove();
    };
  }, [lang]);

  const sizeKeys: StringKey[] = ['display.size0', 'display.size1', 'display.size2', 'display.size3'];
  const rates: ReadRate[] = ['slow', 'normal'];
  const trying = speaking === 'try';

  return (
    // Drawn again after every change: it opens where it was.
    <ScrollView
      contentContainerStyle={styles.page}
      contentOffset={{ x: 0, y: readKept('display.scroll', 0) }}
      onScroll={(e) => writeKept('display.scroll', e.nativeEvent.contentOffset.y)}
      scrollEventThrottle={100}
    >
      <ScreenTitle title={t('section.display')} />

      <View style={styles.card}>
        <Text accessibilityRole="header" style={styles.heading}>{t('display.textSize')}</Text>
        <View accessibilityRole="radiogroup" style={styles.group}>
          {TEXT_STEPS.map((_, i) => (
            <Choice key={i} label={t(sizeKeys[i])} selected={d.textStep === i} onPress={() => d.setTextStep(i)} />
          ))}
        </View>
        <View style={styles.preview}>
          <Text style={styles.previewText}>{t('display.preview')}</Text>
        </View>
        <Text style={styles.desc}>{t('display.textSizeHint')}</Text>
      </View>

      <View style={styles.card}>
        <Text accessibilityRole="header" style={styles.heading}>{t('display.look')}</Text>
        <View accessibilityRole="radiogroup" style={styles.group}>
          {LOOKS.map((o) => (
            <Choice
              key={o.look}
              label={t(`display.look.${o.look}` as StringKey)}
              desc={o.desc ? t(o.desc) : undefined}
              selected={d.look === o.look}
              onPress={() => d.setLook(o.look)}
            />
          ))}
        </View>
      </View>

      <View style={styles.card}>
        <Text accessibilityRole="header" style={styles.heading}>{t('display.read')}</Text>
        <Pressable
          accessibilityRole="switch"
          accessibilityState={{ checked: d.readAloud }}
          accessibilityLabel={t('display.readAloud')}
          onPress={() => d.setReadAloud(!d.readAloud)}
          style={[styles.choice, d.readAloud && styles.selected]}
        >
          <View style={styles.flex}>
            <Text style={[styles.label, styles.bold]}>{t('display.readAloud')}</Text>
            <Text style={styles.desc}>{t('display.readAloudDesc')}</Text>
          </View>
          <View style={[styles.track, d.readAloud && styles.trackOn]}>
            <View style={[styles.knob, d.readAloud && styles.knobOn]} />
          </View>
        </Pressable>
        {d.readAloud && screenReader ? <Text style={styles.note}>{t('display.readTalkBack')}</Text> : null}

        <Text style={styles.sub}>{t('display.rate')}</Text>
        <View accessibilityRole="radiogroup" style={styles.group}>
          {rates.map((r) => (
            <Choice key={r} label={t(`display.rate.${r}` as StringKey)} selected={d.readRate === r} onPress={() => d.setReadRate(r)} />
          ))}
        </View>

        {voice === 'none' || voice === 'close' ? (
          <View style={styles.warn} accessibilityLiveRegion="polite">
            <Icon name="alert" color={theme.color.attentionText} />
            <Text style={[styles.flex, styles.warnText]}>{t(voice === 'none' ? 'display.voiceNone' : 'display.voiceClose')}</Text>
          </View>
        ) : null}
        {voice === 'none' || voice === 'close' ? (
          <Button variant="secondary" icon="gear" label={t('display.voiceSettings')} onPress={openSpeechSettings} />
        ) : null}
        {voice !== 'none' ? (
          <Button
            variant="secondary"
            icon={trying ? 'stop' : 'speaker'}
            label={trying ? t('chat.readStop') : t('display.try')}
            onPress={() => (trying ? stopSpeaking() : speak('try', t('display.trySample'), lang, d.readRate))}
          />
        ) : null}
        <Text style={styles.desc}>{t('display.private')}</Text>
      </View>
    </ScrollView>
  );
}

const styles = themed(() => StyleSheet.create({
  page: { padding: theme.space.md, gap: theme.space.md, paddingBottom: theme.space.xl },
  card: {
    backgroundColor: theme.color.surface,
    borderRadius: theme.radius,
    borderWidth: theme.stroke,
    borderColor: theme.color.border,
    padding: theme.space.md,
    gap: theme.space.gap,
  },
  heading: { ...theme.type.title, color: theme.color.text },
  sub: { ...theme.type.strong, color: theme.color.text, marginTop: theme.space.sm },
  group: { gap: theme.space.sm },
  flex: { flex: 1 },
  choice: {
    minHeight: theme.touch,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.gap,
    paddingHorizontal: theme.space.md,
    paddingVertical: theme.space.sm,
    borderRadius: theme.radii.chip,
    borderWidth: 2,
    borderColor: theme.color.border,
    backgroundColor: theme.color.surface,
  },
  // In Jak kontrast every edge is black: the chosen one is thicker.
  selected: { borderColor: theme.color.primary, backgroundColor: theme.color.tabActiveBg, borderWidth: theme.look === 'contrast' ? 4 : 2 },
  dot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: theme.color.inputBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotOn: { borderColor: theme.color.primary },
  dotInner: { width: 12, height: 12, borderRadius: 6, backgroundColor: theme.color.primary },
  label: { ...theme.type.body, color: theme.color.text },
  bold: { fontWeight: '800' },
  desc: { ...theme.type.small, color: theme.color.textMuted },
  note: { ...theme.type.small, color: theme.color.infoText },
  preview: {
    backgroundColor: theme.color.nurseBubble,
    borderWidth: theme.stroke,
    borderColor: theme.color.inputBorder,
    borderRadius: theme.radius,
    padding: theme.space.md,
  },
  previewText: { ...theme.type.body, color: theme.color.text },
  track: {
    width: 52,
    height: 32,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: theme.color.inputBorder,
    backgroundColor: theme.color.neutralBg,
    padding: 2,
  },
  trackOn: { backgroundColor: theme.color.primary, borderColor: theme.color.primary },
  knob: { width: 24, height: 24, borderRadius: 12, backgroundColor: theme.color.surface, borderWidth: 1, borderColor: theme.color.inputBorder },
  knobOn: { marginLeft: 20, backgroundColor: theme.color.onPrimary, borderColor: theme.color.onPrimary },
  warn: {
    flexDirection: 'row',
    gap: theme.space.sm,
    padding: theme.space.md,
    borderRadius: theme.radii.chip,
    backgroundColor: theme.color.attentionBg,
    borderWidth: theme.stroke,
    borderColor: theme.color.attention,
  },
  warnText: { ...theme.type.small, color: theme.color.attentionText },
}));
