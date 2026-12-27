import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from './ui/Text';
import type { Series } from '../features/reports/labs';
import { theme, themed } from '../theme';

const HEIGHT = 220;
const PAD_TOP = 34;
const PAD_BOTTOM = 34;
const PAD_X = 36;
const DOT = 14;

/**
 * The copied values of one quantity over time: dates on the time axis, values on the other.
 * Neutral colours, no arrows and no verdicts. The printed reference range is a light band,
 * drawn only when the reports printed one.
 */
export function TrendChart({ series, rangeLabel }: { series: Series; rangeLabel?: string }) {
  const [width, setWidth] = useState(0);
  const pts = series.points;
  const ranges = pts.map((p) => p.range).filter((r): r is NonNullable<typeof r> => !!r);
  const latestRange = ranges[ranges.length - 1];

  const values = pts.map((p) => p.value);
  if (latestRange?.[0] !== undefined) values.push(latestRange[0]);
  if (latestRange?.[1] !== undefined) values.push(latestRange[1]);
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const span = max - min;
  min -= span * 0.1;
  max += span * 0.1;

  const first = pts[0].day;
  const last = pts[pts.length - 1].day;
  const plotW = Math.max(1, width - PAD_X * 2);
  const plotH = HEIGHT - PAD_TOP - PAD_BOTTOM;
  const x = (day: number) => PAD_X + (last === first ? plotW / 2 : ((day - first) / (last - first)) * plotW);
  const y = (v: number) => PAD_TOP + (1 - (v - min) / (max - min)) * plotH;

  return (
    <View>
      <View style={styles.box} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {width > 0 ? (
          <>
            {latestRange ? (
              <View
                style={[
                  styles.band,
                  {
                    top: y(latestRange[1] ?? max),
                    height: y(latestRange[0] ?? min) - y(latestRange[1] ?? max),
                  },
                ]}
              />
            ) : null}
            {pts.slice(1).map((p, i) => {
              const a = pts[i];
              const x1 = x(a.day);
              const y1 = y(a.value);
              const x2 = x(p.day);
              const y2 = y(p.value);
              const len = Math.hypot(x2 - x1, y2 - y1);
              const angle = Math.atan2(y2 - y1, x2 - x1);
              return (
                <View
                  key={`l${i}`}
                  style={[
                    styles.line,
                    {
                      width: len,
                      left: (x1 + x2) / 2 - len / 2,
                      top: (y1 + y2) / 2 - 1.5,
                      transform: [{ rotate: `${angle}rad` }],
                    },
                  ]}
                />
              );
            })}
            {pts.map((p, i) => (
              <View
                key={`p${i}`}
                style={{ position: 'absolute', left: x(p.day) - 50, top: y(p.value) - 30, width: 100 }}
              >
                <Text style={styles.value}>
                  {p.printed}
                  {p.flag ? ` ${p.flag}` : ''}
                </Text>
                <View style={[styles.dot, p.flag ? styles.dotFlagged : null]} />
              </View>
            ))}
            {pts.map((p, i) => (
              <Text key={`d${i}`} style={[styles.date, { left: x(p.day) - 50, top: HEIGHT - PAD_BOTTOM + 8 }]}>
                {p.date.slice(0, 6)}
                {'\n'}
                {p.date.slice(6)}
              </Text>
            ))}
          </>
        ) : null}
      </View>
      {latestRange && rangeLabel ? <Text style={styles.note}>{rangeLabel}</Text> : null}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  box: {
    height: HEIGHT + 20,
    backgroundColor: theme.color.surface,
    borderRadius: theme.radius,
    overflow: 'hidden',
  },
  band: { position: 'absolute', left: 0, right: 0, backgroundColor: theme.color.tabActiveBg },
  line: { position: 'absolute', height: 3, backgroundColor: theme.color.primary },
  dot: {
    alignSelf: 'center',
    width: DOT,
    height: DOT,
    borderRadius: DOT / 2,
    marginTop: 2,
    backgroundColor: theme.color.primary,
  },
  dotFlagged: { backgroundColor: theme.color.surface, borderWidth: 3, borderColor: theme.color.primary },
  value: { textAlign: 'center', fontSize: theme.font.small - 1, color: theme.color.text, fontWeight: '700' },
  date: { position: 'absolute', width: 100, textAlign: 'center', fontSize: 13, color: theme.color.textMuted },
  note: { fontSize: theme.font.small, color: theme.color.textMuted, marginTop: theme.space.xs },
}));
