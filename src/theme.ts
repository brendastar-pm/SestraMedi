/** Large, high-contrast defaults for older users. Port exact tokens from the prototype. */
export const theme = {
  color: {
    background: '#F6F4EF',
    surface: '#FFFFFF',
    primary: '#0F6E66',
    onPrimary: '#FFFFFF',
    text: '#1A1A1A',
    textMuted: '#555555',
    nurseBubble: '#FFFFFF',
    userBubble: '#D7EFEA',
    danger: '#B42318',
    border: '#D9D4CA',
  },
  font: { body: 20, small: 17, title: 24 },
  space: { xs: 4, sm: 8, md: 16, lg: 24 },
  radius: 16,
  /** Minimum touch target in dp. */
  touch: 56,
} as const;
