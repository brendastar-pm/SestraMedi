/**
 * Amiva brand: large, high-contrast defaults for older users (WCAG AA, 56 dp targets).
 * Orange is an accent only (dots, highlights), never text: it is too light to read on cream.
 */
export const theme = {
  color: {
    background: '#F8F4F0', // cream
    surface: '#FFFFFF',
    primary: '#2F7A7C', // petrol: buttons, header (white text 5.0:1)
    onPrimary: '#FFFFFF',
    text: '#14323A', // dark petrol (12.4:1 on cream)
    textMuted: '#4A6168', // 6.0:1 on cream
    nurseBubble: '#FFFFFF',
    userBubble: '#E3F0F8', // light blue
    danger: '#B42318',
    border: '#D8D2CA',
    green: '#00A486', // accents and borders only, not behind body text
    blue: '#0372BC', // links (4.6:1 on cream)
    orange: '#FF9933', // accent only, never text
    lightBlue: '#E3F0F8',
  },
  fontFamily: 'Nunito',
  font: { body: 20, small: 17, title: 24 },
  space: { xs: 4, sm: 8, md: 16, lg: 24 },
  radius: 16,
  /** Minimum touch target in dp. */
  touch: 56,
} as const;
