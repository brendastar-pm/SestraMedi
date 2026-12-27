/**
 * Amiva design system v1 ("Amiva – dizajn sistem aplikacije"). Measured for a 360 × 760 dp screen.
 * Rules for 60+: text at least 15, body 18; touch at least 48, main buttons 56; a status always
 * has a word and an icon, never colour alone; one main action per card; no shadows.
 */
export type Look = 'standard' | 'contrast' | 'dark';

/** The standard palette, as designed. */
const standard = {
  text: '#14323A', // all text and icons
  textMuted: '#3C5156', // descriptions, times, labels (7:1 on every background)
  primary: '#215657', // main action, active tab; white text on it 7:1 (WCAG AAA 1.4.6)
  onPrimary: '#FFFFFF',
  success: '#00A486', // the mark, confirmation icons (never behind text)
  info: '#0372BC', // appointments, noon icons
  attention: '#FF9933', // reminder frame, dots: never text
  background: '#F8F4F0',
  surface: '#FFFFFF',
  userBubble: '#E3F0F8',
  nurseBubble: '#FFFFFF',
  successBg: '#E0F5EF',
  successText: '#095B4A',
  attentionBg: '#FFEBD6',
  attentionSoft: '#FFF4E8',
  attentionText: '#7B3D00',
  errorBg: '#FDECEA',
  danger: '#9B1E15',
  infoBg: '#E3F0F8',
  infoText: '#025288',
  neutralBg: '#F1ECE6',
  tabActiveBg: '#E1EFEE',
  border: '#E6DED5', // bars, cards (decoration only)
  inputBorder: '#71878B', // the edge of a field: 3:1 on every background (WCAG 1.4.11)
  divider: '#EEE8E1', // lines inside a card
};

export type Palette = { [K in keyof typeof standard]: string };

/**
 * Jak kontrast: white page, near-black text, no tinted fills behind words (a status keeps its
 * word, icon and a 2 dp edge), field and card edges dark.
 */
const contrastPalette: Palette = {
  text: '#000000',
  textMuted: '#1D2B2F',
  primary: '#0A3536',
  onPrimary: '#FFFFFF',
  success: '#006B57',
  info: '#00508A',
  attention: '#B35400',
  background: '#FFFFFF',
  surface: '#FFFFFF',
  userBubble: '#FFFFFF',
  nurseBubble: '#FFFFFF',
  successBg: '#FFFFFF',
  successText: '#003D31',
  attentionBg: '#FFFFFF',
  attentionSoft: '#FFFFFF',
  attentionText: '#4F2700',
  errorBg: '#FFFFFF',
  danger: '#7A0E07',
  infoBg: '#FFFFFF',
  infoText: '#003560',
  neutralBg: '#FFFFFF',
  tabActiveBg: '#FFFFFF',
  border: '#000000',
  inputBorder: '#000000',
  divider: '#5E6E71',
};

/** Tamni: dark page, light text; the same 7:1 and 3:1 rules as the standard look. */
const darkPalette: Palette = {
  text: '#EEF4F3',
  textMuted: '#C2D0D1',
  primary: '#8ED3CD',
  onPrimary: '#082224',
  success: '#3FD1B1',
  info: '#6EB9F2',
  attention: '#FFAA5C',
  background: '#0E181A',
  surface: '#172326',
  userBubble: '#16303C',
  nurseBubble: '#172326',
  successBg: '#10302A',
  successText: '#A6EBD9',
  attentionBg: '#33220F',
  attentionSoft: '#2B1E12',
  attentionText: '#FFD2A3',
  errorBg: '#361614',
  danger: '#FFB3AA',
  infoBg: '#10283A',
  infoText: '#AFD8F7',
  neutralBg: '#1F2D30',
  tabActiveBg: '#1D3739',
  border: '#33464A',
  inputBorder: '#8BA0A3',
  divider: '#263639',
};

export const PALETTES: Record<Look, Palette> = { standard, contrast: contrastPalette, dark: darkPalette };

/** Veličina slova in the app, on top of the phone's own letter size. */
export const TEXT_STEPS = [1, 1.15, 1.3, 1.5] as const;
/** The app's step times the phone's size never goes past this, so lines still wrap and fit. */
export const MAX_TEXT_SCALE = 2;

/**
 * What the phone's own size may still add for a step: the combined size stays at most
 * MAX_TEXT_SCALE, and is never smaller than the phone's size alone (up to that cap).
 */
export function phoneMultiplierCap(step: number): number {
  return Math.max(1, MAX_TEXT_SCALE / step);
}

/** The combined size the reader sees, for a step and the phone's font scale. */
export function combinedScale(step: number, phoneScale: number): number {
  return step * Math.min(phoneScale, phoneMultiplierCap(step));
}

/**
 * Amiva design system v1. The colours are the chosen look's: they change in place when the look
 * changes, and the screens are drawn again (see `themed`).
 */
export const theme = {
  color: { ...standard } as Palette,
  look: 'standard' as Look,
  /** The app's text step (one of TEXT_STEPS). */
  textScale: 1 as number,
  /** Edge width of cards and fields: 2 in Jak kontrast. */
  stroke: 1,
  fontFamily: 'Nunito',
  /** Six sizes, nothing in between. */
  type: {
    display: { fontSize: 30, fontWeight: '800', lineHeight: 34 },
    title: { fontSize: 22, fontWeight: '800', lineHeight: 28 },
    strong: { fontSize: 18, fontWeight: '800', lineHeight: 24 },
    body: { fontSize: 18, fontWeight: '400', lineHeight: 26 },
    small: { fontSize: 15, fontWeight: '600', lineHeight: 20 },
    label: { fontSize: 14, fontWeight: '700', lineHeight: 17 },
  } as const,
  font: { body: 18, small: 15, title: 22, display: 30, label: 14 },
  /** 4 dp grid; screen edge 16. */
  space: { xs: 4, sm: 8, md: 16, lg: 24, xl: 32, gap: 12 },
  radius: 20, // card
  radii: { chip: 14, card: 20, button: 28, thumb: 10 },
  /** Minimum touch target in dp (main buttons). */
  touch: 56,
  touchMin: 48,
};

let version = 0;

/** Switches the look and text size; screens drawn after this use them. */
export function applyDisplay(look: Look, textScale: number): void {
  Object.assign(theme.color, PALETTES[look]);
  theme.look = look;
  theme.textScale = textScale;
  theme.stroke = look === 'contrast' ? 2 : 1;
  version++;
}

/**
 * A screen's styles, made again from the current look whenever it changed. Use it as
 * `const styles = themed(() => StyleSheet.create({...}))`.
 */
export function themed<T extends object>(make: () => T): T {
  const build = () => edged(make());
  let made = build();
  let at = version;
  return new Proxy({} as T, {
    get(_t, key) {
      if (at !== version) {
        made = build();
        at = version;
      }
      return (made as Record<string | symbol, unknown>)[key];
    },
  });
}

/** Fills that sit on the page: in Jak kontrast they are all white, so they get an edge. */
const FILLS: (keyof Palette)[] = [
  'surface', 'nurseBubble', 'userBubble', 'successBg', 'attentionBg', 'attentionSoft',
  'errorBg', 'infoBg', 'neutralBg', 'tabActiveBg',
];

/**
 * Jak kontrast: every card, chip and bubble (a rounded white fill) gets a 2 dp dark edge, so its
 * shape still shows on the white page and a status keeps its frame without a tint.
 */
function edged<T>(styles: T): T {
  if (theme.look !== 'contrast' || !styles || typeof styles !== 'object' || Array.isArray(styles)) return styles;
  const fills = new Set(FILLS.map((k) => standard[k]).concat(FILLS.map((k) => contrastPalette[k])));
  const out: Record<string, unknown> = {};
  for (const [name, s] of Object.entries(styles as Record<string, unknown>)) {
    const st = s as Record<string, unknown> | null;
    out[name] =
      st && typeof st === 'object' && typeof st.backgroundColor === 'string' && fills.has(st.backgroundColor) && (st.borderRadius as number) > 0 && !st.borderWidth
        ? { ...st, borderWidth: 2, borderColor: st.borderColor ?? contrastPalette.border }
        : s;
  }
  return out as T;
}
