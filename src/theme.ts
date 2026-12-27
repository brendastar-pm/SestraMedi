/**
 * Amiva design system v1 ("Amiva – dizajn sistem aplikacije"). Measured for a 360 × 760 dp screen.
 * Rules for 60+: text at least 15, body 18; touch at least 48, main buttons 56; a status always
 * has a word and an icon, never colour alone; one main action per card; no shadows.
 */
export const theme = {
  color: {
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
  },
  fontFamily: 'Nunito',
  /** Six sizes, nothing in between. */
  type: {
    display: { fontSize: 30, fontWeight: '800', lineHeight: 34 },
    title: { fontSize: 22, fontWeight: '800', lineHeight: 28 },
    strong: { fontSize: 18, fontWeight: '800', lineHeight: 24 },
    body: { fontSize: 18, fontWeight: '400', lineHeight: 26 },
    small: { fontSize: 15, fontWeight: '600', lineHeight: 20 },
    label: { fontSize: 14, fontWeight: '700', lineHeight: 17 },
  },
  font: { body: 18, small: 15, title: 22, display: 30, label: 14 },
  /** 4 dp grid; screen edge 16. */
  space: { xs: 4, sm: 8, md: 16, lg: 24, xl: 32, gap: 12 },
  radius: 20, // card
  radii: { chip: 14, card: 20, button: 28, thumb: 10 },
  /** Minimum touch target in dp (main buttons). */
  touch: 56,
  touchMin: 48,
} as const;
