import { useEffect, useState } from 'react';
import {
  Animated,
  PanResponder,
  StyleSheet,
  View,
  type GestureResponderEvent,
  type PanResponderInstance,
} from 'react-native';
import { DOUBLE_TAP_SCALE, clampOffset, distance, pinchScale, type Point } from '../features/documents/zoom';
import { usePlainUri } from './usePlainUri';

const DOUBLE_TAP_MS = 300;

function touchesOf(e: GestureResponderEvent): Point[] {
  return e.nativeEvent.touches.map((t) => ({ x: t.pageX, y: t.pageY }));
}

/** Gesture state for one picture: pinch to zoom, drag when zoomed, double tap to toggle. */
class PinchController {
  readonly scaleAnim = new Animated.Value(1);
  readonly xAnim = new Animated.Value(0);
  readonly yAnim = new Animated.Value(0);
  readonly responder: PanResponderInstance;

  private width = 1;
  private height = 1;
  private scale = 1;
  private x = 0;
  private y = 0;
  private start = { scale: 1, x: 0, y: 0, dist: 0, mid: { x: 0, y: 0 } as Point, fingers: 0 };
  private lastTap = 0;
  private moved = false;

  constructor() {
    this.responder = PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        this.moved = false;
        this.begin(touchesOf(e));
      },
      onPanResponderMove: (e) => this.move(touchesOf(e)),
      onPanResponderRelease: (e) => this.release(e.nativeEvent.timestamp),
    });
  }

  setSize(width: number, height: number) {
    this.width = width;
    this.height = height;
  }

  reset() {
    this.set(1, 0, 0);
  }

  private set(scale: number, x: number, y: number) {
    this.scale = scale;
    this.x = clampOffset(x, scale, this.width);
    this.y = clampOffset(y, scale, this.height);
    this.scaleAnim.setValue(this.scale);
    this.xAnim.setValue(this.x);
    this.yAnim.setValue(this.y);
  }

  private animateTo(scale: number) {
    this.scale = scale;
    this.x = 0;
    this.y = 0;
    Animated.parallel([
      Animated.spring(this.scaleAnim, { toValue: scale, useNativeDriver: true }),
      Animated.spring(this.xAnim, { toValue: 0, useNativeDriver: true }),
      Animated.spring(this.yAnim, { toValue: 0, useNativeDriver: true }),
    ]).start();
  }

  private begin(touches: Point[]) {
    const [a, b] = touches;
    this.start = {
      scale: this.scale,
      x: this.x,
      y: this.y,
      fingers: touches.length,
      dist: b ? distance(a, b) : 0,
      mid: b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : a,
    };
  }

  private move(touches: Point[]) {
    if (touches.length === 0) return;
    if (touches.length !== this.start.fingers) this.begin(touches);
    const st = this.start;
    if (touches.length >= 2) {
      const [a, b] = touches;
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      this.set(pinchScale(st.scale, st.dist, distance(a, b)), st.x + mid.x - st.mid.x, st.y + mid.y - st.mid.y);
      this.moved = true;
      return;
    }
    const dx = touches[0].x - st.mid.x;
    const dy = touches[0].y - st.mid.y;
    if (Math.abs(dx) + Math.abs(dy) > 6) this.moved = true;
    if (this.scale > 1) this.set(this.scale, st.x + dx, st.y + dy);
  }

  private release(timestamp: number) {
    this.start.fingers = 0;
    if (this.scale <= 1.02) this.animateTo(1);
    if (this.moved) return;
    if (timestamp - this.lastTap < DOUBLE_TAP_MS) {
      this.lastTap = 0;
      this.animateTo(this.scale > 1 ? 1 : DOUBLE_TAP_SCALE);
    } else {
      this.lastTap = timestamp;
    }
  }
}

/**
 * A picture that can be zoomed with two fingers (pinch), moved with one finger when zoomed,
 * and zoomed in or back with a double tap. Built on PanResponder, without extra native modules.
 */
export function ZoomableImage({ uri, accessibilityLabel }: { uri: string; accessibilityLabel?: string }) {
  const [zoom] = useState(() => new PinchController());
  // The page is stored encrypted: show its decrypted copy.
  const plain = usePlainUri(uri);

  // A new page starts unzoomed.
  useEffect(() => zoom.reset(), [uri, zoom]);

  return (
    <View
      style={styles.box}
      onLayout={(e) => zoom.setSize(e.nativeEvent.layout.width, e.nativeEvent.layout.height)}
      {...zoom.responder.panHandlers}
    >
      <Animated.Image
        accessibilityLabel={accessibilityLabel}
        source={plain ? { uri: plain } : undefined}
        resizeMode="contain"
        style={[
          styles.image,
          { transform: [{ translateX: zoom.xAnim }, { translateY: zoom.yAnim }, { scale: zoom.scaleAnim }] },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flex: 1, overflow: 'hidden' },
  image: { width: '100%', height: '100%' },
});
