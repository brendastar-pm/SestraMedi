import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { theme } from '../../theme';

/** Amiva line icons: 24 dp, stroke 2, round ends (design system §04). */
const ICONS = {
  chat: <Path d="M4 5h16v11H10l-6 4z" />,
  today: (
    <>
      <Rect x="3" y="5" width="18" height="16" rx="3" />
      <Path d="M3 10h18M8 3v4M16 3v4" />
    </>
  ),
  doc: (
    <>
      <Path d="M6 3h9l4 4v14H6z" />
      <Path d="M14 3v5h5M9 13h6M9 17h6" />
    </>
  ),
  more: (
    <>
      <Circle cx="5" cy="12" r="1.2" />
      <Circle cx="12" cy="12" r="1.2" />
      <Circle cx="19" cy="12" r="1.2" />
    </>
  ),
  mic: (
    <>
      <Rect x="9" y="3" width="6" height="11" rx="3" />
      <Path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
    </>
  ),
  camera: (
    <>
      <Path d="M4 8h3l2-3h6l2 3h3v11H4z" />
      <Circle cx="12" cy="13" r="3.5" />
    </>
  ),
  check: <Path d="M5 12.5l4.5 4.5L19 7.5" />,
  clock: (
    <>
      <Circle cx="12" cy="12" r="9" />
      <Path d="M12 7v5l3 2" />
    </>
  ),
  pill: (
    <>
      <Rect x="3" y="8.5" width="18" height="7" rx="3.5" transform="rotate(-45 12 12)" />
      <Path d="M9.5 9.5l5 5" />
    </>
  ),
  pin: (
    <>
      <Path d="M12 21s-6-5.3-6-11a6 6 0 0 1 12 0c0 5.7-6 11-6 11z" />
      <Circle cx="12" cy="10" r="2" />
    </>
  ),
  bell: (
    <>
      <Path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" />
      <Path d="M10 20.5a2 2 0 0 0 4 0" />
    </>
  ),
  sun: (
    <>
      <Circle cx="12" cy="12" r="4" />
      <Path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5" />
    </>
  ),
  noon: (
    <>
      <Circle cx="12" cy="12" r="5" />
      <Path d="M12 3v2M12 19v2M3 12h2M19 12h2" />
    </>
  ),
  moon: <Path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />,
  search: (
    <>
      <Circle cx="11" cy="11" r="6.5" />
      <Path d="M16 16l4.5 4.5" />
    </>
  ),
  lung: <Path d="M12 4v8M12 10c-2 0-3-3-5-3S3 12 3 16s2 4 4 4 3-2 3-5v-3M12 10c2 0 3-3 5-3s4 5 4 9-2 4-4 4-3-2-3-5v-3" />,
  send: <Path d="M4 12l16-8-6 16-2.5-6.5z" />,
  back: <Path d="M15 6l-6 6 6 6" />,
  chevron: <Path d="M9 6l6 6-6 6" />,
  plus: <Path d="M12 5v14M5 12h14" />,
  stethoscope: (
    <>
      <Path d="M6 3v6a5 5 0 0 0 10 0V3" />
      <Path d="M11 14v2a4 4 0 0 0 8 0v-2" />
      <Circle cx="19" cy="12" r="2" />
    </>
  ),
  question: (
    <>
      <Circle cx="12" cy="12" r="9" />
      <Path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7M12 17h.01" />
    </>
  ),
  chart: <Path d="M4 20V4M4 20h16M8 16l4-5 3 3 5-6" />,
  lock: (
    <>
      <Rect x="5" y="10" width="14" height="10" rx="2" />
      <Path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </>
  ),
  globe: (
    <>
      <Circle cx="12" cy="12" r="9" />
      <Path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18" />
    </>
  ),
  trash: <Path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" />,
  edit: <Path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4" />,
  play: <Path d="M8 5l11 7-11 7z" />,
  pause: <Path d="M8 5v14M16 5v14" />,
  stop: <Rect x="6" y="6" width="12" height="12" rx="2" />,
  leaf: <Path d="M5 19c0-8 5-14 15-14 0 10-6 15-14 15M5 19l7-7" />,
  walk: (
    <>
      <Circle cx="13" cy="4.5" r="1.8" />
      <Path d="M10 21l2-6-2-3 1-4 4 3h3M12 15l3 2 1 4M10 8L7 11" />
    </>
  ),
  menu: <Path d="M4 7h16M4 12h16M4 17h16" />,
  alert: (
    <>
      <Path d="M12 4l9 16H3z" />
      <Path d="M12 10v4M12 17h.01" />
    </>
  ),
  record: <Circle cx="12" cy="12" r="6" fill="currentColor" />,
  folder: <Path d="M3 6h6l2 2h10v11H3z" />,
  cloud: <Path d="M7 18a4 4 0 0 1-.5-8A6 6 0 0 1 18 9a4.5 4.5 0 0 1 0 9z" />,
  gear: (
    <>
      <Circle cx="12" cy="12" r="3" />
      <Path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9L7 7M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" />
    </>
  ),
  close: <Path d="M6 6l12 12M18 6L6 18" />,
  speaker: (
    <>
      <Path d="M4 9h4l5-4v14l-5-4H4z" />
      <Path d="M16.5 8.5a5 5 0 0 1 0 7M19.5 5.5a9 9 0 0 1 0 13" />
    </>
  ),
  textSize: <Path d="M3 19l5-13 5 13M4.8 14.5h6.4M14 19l3.5-9 3.5 9M15.2 16h4.6" />,
  contrast: (
    <>
      <Circle cx="12" cy="12" r="9" />
      <Path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" />
    </>
  ),
} as const;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 24, color = theme.color.text, strokeWidth = 2 }: {
  name: IconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
}) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      color={color}
      accessible={false}
    >
      {ICONS[name]}
    </Svg>
  );
}

/** The Amiva mark: green and blue arcs, open at the top, with an orange dot. */
export function AmivaMark({ size = 32 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" accessible={false}>
      <Path d="M20.6 77.0A34 34 0 0 1 38.4 28.1" fill="none" stroke="#00A486" strokeWidth={13} strokeLinecap="round" />
      <Path d="M79.4 77.0A34 34 0 0 0 61.6 28.1" fill="none" stroke="#0372BC" strokeWidth={13} strokeLinecap="round" />
      <Circle cx="50" cy="64" r="11.5" fill="#FF9933" />
    </Svg>
  );
}
